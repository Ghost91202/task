import type {
  FeedbackAction,
  LearnedPattern,
  TasklingAppEvent,
  TasklingMemory,
  TasklingPreference,
  TasklingStateSnapshot,
  TasklingSuggestion,
} from '../types/taskling';
import {
  computeGrowthStage,
  nudgePersonality,
  syncSkillsWithStage,
} from './tasklingEngine';
import { TASKLING_STAGE_META } from '../types/taskling';

export interface LearningConfig {
  minEvidenceHour: number;
  minEvidenceSubject: number;
  minEvidenceDuration: number;
  minEvidenceAdjustment: number;
  halfLifeDays: number;
  minConfidenceToSuggest: number;
}

export const DEFAULT_LEARNING_CONFIG: LearningConfig = {
  minEvidenceHour: 3,
  minEvidenceSubject: 3,
  minEvidenceDuration: 3,
  minEvidenceAdjustment: 2,
  halfLifeDays: 21,
  minConfidenceToSuggest: 0.45,
};

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function computeRecencyDecay(lastEvidenceIso: string, nowMs: number, halfLifeDays: number): number {
  const lastMs = Date.parse(lastEvidenceIso);
  if (!Number.isFinite(lastMs)) return 0.5;
  const days = Math.max(0, (nowMs - lastMs) / 86_400_000);
  return Math.pow(0.5, days / Math.max(1, halfLifeDays));
}

function roundConfidence(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

function appendMemoryIfMissing(
  memories: TasklingMemory[],
  memory: TasklingMemory
): TasklingMemory[] {
  if (memories.some((m) => m.id === memory.id || (memory.kind !== 'custom' && memory.kind !== 'evolution' && memory.kind !== 'skill_taught' && m.kind === memory.kind))) {
    return memories;
  }
  return [memory, ...memories];
}

function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${period}`;
}

/**
 * Pure, deterministic layered adaptive learning reducer.
 * Handles Layer 1 (event deduplication & aggregation), Layer 2 (statistical pattern recognition
 * with evidence thresholds, recency weighting & confidence decay), and milestone growth.
 */
export function processTasklingEvent(
  snapshot: TasklingStateSnapshot,
  event: TasklingAppEvent,
  config: LearningConfig = DEFAULT_LEARNING_CONFIG
): TasklingStateSnapshot {
  if (!snapshot.identity) return snapshot;
  if (snapshot.processedEventIds.includes(event.id)) return snapshot;

  const nowIso = event.timestamp || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const d = new Date(nowMs);
  const hour = d.getHours();
  const weekday = d.getDay();

  const identity = { ...snapshot.identity, lastActiveAt: nowIso };
  const agg = {
    ...snapshot.eventAggregates,
    hourCounts: { ...snapshot.eventAggregates.hourCounts },
    weekdayCounts: { ...snapshot.eventAggregates.weekdayCounts },
    subjectCounts: { ...snapshot.eventAggregates.subjectCounts },
    focusDurations: [...snapshot.eventAggregates.focusDurations],
    breakDurations: [...snapshot.eventAggregates.breakDurations],
    timerAdjustments: [...snapshot.eventAggregates.timerAdjustments],
    postponedSubjects: { ...snapshot.eventAggregates.postponedSubjects },
    screenVisits: { ...snapshot.eventAggregates.screenVisits },
    sequenceCounts: { ...snapshot.eventAggregates.sequenceCounts },
  };
  let memories = [...snapshot.memories];
  let personality = { ...identity.personality };
  let personalityHistory = [...identity.personalityHistory];
  let growthDelta = 0;
  let xpDelta = 0;

  const canAutoLearn = identity.learningMode !== 'parent_training';

  switch (event.type) {
    case 'SCREEN_VISITED': {
      if (event.screen) {
        agg.screenVisits[event.screen] = (agg.screenVisits[event.screen] ?? 0) + 1;
      }
      break;
    }
    case 'COMPANION_INTERACTED': {
      growthDelta += 1;
      xpDelta += 1;
      if (event.metadata?.style === 'playful') {
        const res = nudgePersonality(personality, 'playful', 2, 'Playful companion interaction', nowIso);
        personality = res.traits;
        personalityHistory = [res.entry, ...personalityHistory].slice(0, 40);
      } else if (event.metadata?.style === 'calm') {
        const res = nudgePersonality(personality, 'calm', 2, 'Calm quiet interaction', nowIso);
        personality = res.traits;
        personalityHistory = [res.entry, ...personalityHistory].slice(0, 40);
      }
      break;
    }
    case 'TASK_CREATED': {
      if (canAutoLearn) {
        const res = nudgePersonality(personality, 'organized', 1, 'Structured task creation', nowIso);
        personality = res.traits;
        personalityHistory = [res.entry, ...personalityHistory].slice(0, 40);
      }
      break;
    }
    case 'TASK_COMPLETED': {
      agg.completedTasks += 1;
      growthDelta += 4;
      xpDelta += 5;
      if (event.subject) {
        agg.subjectCounts[event.subject] = (agg.subjectCounts[event.subject] ?? 0) + 1;
      }
      break;
    }
    case 'TASK_POSTPONED': {
      if (event.subject) {
        agg.postponedSubjects[event.subject] = (agg.postponedSubjects[event.subject] ?? 0) + 1;
      }
      break;
    }
    case 'FOCUS_STARTED': {
      if (canAutoLearn) {
        agg.hourCounts[hour] = (agg.hourCounts[hour] ?? 0) + 1;
        agg.weekdayCounts[weekday] = (agg.weekdayCounts[weekday] ?? 0) + 1;
        if (event.subject) {
          agg.subjectCounts[event.subject] = (agg.subjectCounts[event.subject] ?? 0) + 1;
          if (agg.lastSessionSubject && agg.lastSessionSubject !== event.subject) {
            const seqKey = `${agg.lastSessionSubject} -> ${event.subject}`;
            agg.sequenceCounts[seqKey] = (agg.sequenceCounts[seqKey] ?? 0) + 1;
          }
          agg.lastSessionSubject = event.subject;
        }
        if (
          typeof event.requestedDurationMinutes === 'number' &&
          typeof event.durationMinutes === 'number' &&
          event.requestedDurationMinutes !== event.durationMinutes
        ) {
          agg.timerAdjustments.push({
            from: event.requestedDurationMinutes,
            to: event.durationMinutes,
            timestamp: nowIso,
          });
          if (agg.timerAdjustments.length > 50) agg.timerAdjustments.shift();
        }
      }
      break;
    }
    case 'FOCUS_COMPLETED': {
      const mins = Math.max(1, event.durationMinutes ?? 25);
      agg.completedFocusSessions += 1;
      agg.totalFocusMinutes += mins;
      growthDelta += Math.max(5, Math.min(35, Math.round(mins * 0.45)));
      xpDelta += Math.max(4, Math.round(mins * 0.3));
      if (canAutoLearn) {
        agg.focusDurations.push(mins);
        if (agg.focusDurations.length > 60) agg.focusDurations.shift();
        agg.hourCounts[hour] = (agg.hourCounts[hour] ?? 0) + 1;
        agg.weekdayCounts[weekday] = (agg.weekdayCounts[weekday] ?? 0) + 1;
        if (event.subject) {
          agg.subjectCounts[event.subject] = (agg.subjectCounts[event.subject] ?? 0) + 1;
        }
        const res = nudgePersonality(personality, 'disciplined', 1, 'Completed focus session', nowIso);
        personality = res.traits;
        personalityHistory = [res.entry, ...personalityHistory].slice(0, 40);
      }
      if (agg.completedFocusSessions === 1) {
        memories = appendMemoryIfMissing(memories, {
          id: `mem_first_focus_${identity.id}`,
          kind: 'first_focus',
          title: 'First Focus Session',
          description: `${identity.name} sat beside you for your first ${mins}-minute focus block.`,
          date: nowIso,
          glyph: '⏱️',
          accentColor: '#4C9BE8',
          isPrivate: true,
        });
      }
      if (agg.totalFocusMinutes >= 6000) {
        memories = appendMemoryIfMissing(memories, {
          id: `mem_100h_${identity.id}`,
          kind: 'focus_100h',
          title: '100 Hours Together',
          description: `Reached 100 cumulative hours of focused study with ${identity.name}.`,
          date: nowIso,
          glyph: '🏆',
          accentColor: '#E9B96E',
          isPrivate: true,
        });
      }
      break;
    }
    case 'BREAK_STARTED': {
      if (canAutoLearn && typeof event.breakMinutes === 'number' && event.breakMinutes > 0) {
        agg.breakDurations.push(event.breakMinutes);
        if (agg.breakDurations.length > 40) agg.breakDurations.shift();
      }
      break;
    }
    case 'HABIT_COMPLETED': {
      agg.completedHabits += 1;
      growthDelta += 6;
      xpDelta += 4;
      if (agg.completedHabits === 1) {
        memories = appendMemoryIfMissing(memories, {
          id: `mem_first_habit_${identity.id}`,
          kind: 'first_habit',
          title: 'First Habit Completed',
          description: `Logged your first habit together with ${identity.name}.`,
          date: nowIso,
          glyph: '🌱',
          accentColor: '#65B891',
          isPrivate: true,
        });
      }
      break;
    }
    case 'GOAL_ACHIEVED': {
      agg.completedGoals += 1;
      growthDelta += 14;
      xpDelta += 10;
      if (event.label?.toLowerCase().includes('7') || event.label?.toLowerCase().includes('streak')) {
        memories = appendMemoryIfMissing(memories, {
          id: `mem_streak_7_${identity.id}`,
          kind: 'streak_7',
          title: '7-Day Streak Milestone',
          description: `Celebrated a steady 7-day study rhythm with ${identity.name}.`,
          date: nowIso,
          glyph: '🔥',
          accentColor: '#E88A65',
          isPrivate: true,
        });
      }
      break;
    }
    case 'CHALLENGE_COMPLETED': {
      growthDelta += 16;
      xpDelta += 12;
      memories = appendMemoryIfMissing(memories, {
        id: `mem_challenge_${identity.id}`,
        kind: 'challenge',
        title: 'Challenge Completed',
        description: event.label ? `Finished "${event.label}" together.` : 'Completed a study challenge together.',
        date: nowIso,
        glyph: '✨',
        accentColor: '#A68CF0',
        isPrivate: true,
      });
      break;
    }
    case 'ROUTINE_DEMONSTRATED': {
      growthDelta += 10;
      xpDelta += 12;
      memories = appendMemoryIfMissing(memories, {
        id: `mem_routine_${event.id}`,
        kind: 'skill_taught',
        title: 'New Routine Taught',
        description: event.label ? `Learned the "${event.label}" routine from you.` : 'Learned a demonstrated routine.',
        date: nowIso,
        glyph: '🎓',
        accentColor: '#4FA8B8',
        isPrivate: true,
      });
      break;
    }
    case 'USER_FEEDBACK_RECEIVED': {
      if (event.metadata?.suggestionKind === 'motivation') {
        agg.motivationShown += 1;
        if (event.metadata?.action === 'not_helpful' || event.metadata?.action === 'dont_suggest') {
          agg.motivationDismissals += 1;
        }
      }
      break;
    }
    default:
      break;
  }

  const prevStage = identity.growthStage;
  identity.growthPoints = Math.max(0, identity.growthPoints + growthDelta);
  identity.intelligenceXp = Math.max(0, identity.intelligenceXp + xpDelta);
  identity.personality = personality;
  identity.personalityHistory = personalityHistory;

  if (identity.hasHatched) {
    const nextStage = computeGrowthStage(identity.growthPoints);
    if (nextStage !== prevStage && nextStage !== 'egg') {
      identity.growthStage = nextStage;
      memories = [
        {
          id: `mem_evo_${nextStage}_${identity.id}`,
          kind: 'evolution',
          title: `Grew to ${TASKLING_STAGE_META[nextStage].label}`,
          description: `${identity.name} evolved into the ${TASKLING_STAGE_META[nextStage].label} stage: ${TASKLING_STAGE_META[nextStage].description}`,
          date: nowIso,
          glyph: '⭐',
          accentColor: identity.appearance.primaryColor,
          isPrivate: true,
        },
        ...memories,
      ];
    }
  }

  const skills = syncSkillsWithStage(snapshot.skills, identity.growthStage);
  const processedEventIds = [...snapshot.processedEventIds, event.id].slice(-400);

  const nextSnapshot: TasklingStateSnapshot = {
    ...snapshot,
    identity,
    skills,
    memories,
    eventAggregates: agg,
    processedEventIds,
    updatedAt: nowIso,
  };

  if (canAutoLearn) {
    nextSnapshot.patterns = recomputeLearnedPatterns(nextSnapshot, nowMs, config);
  }

  return nextSnapshot;
}

/**
 * Computes statistical patterns from aggregated event evidence.
 * Respects minimum evidence thresholds, recency decay, and preserves explicit user overrides.
 */
export function recomputeLearnedPatterns(
  snapshot: TasklingStateSnapshot,
  nowMs = Date.now(),
  config: LearningConfig = DEFAULT_LEARNING_CONFIG
): LearnedPattern[] {
  const agg = snapshot.eventAggregates;
  const nowIso = new Date(nowMs).toISOString();
  const prevByKey = new Map(snapshot.patterns.map((p) => [p.key, p]));
  const explicitOverrides = new Set(
    snapshot.preferences.filter((p) => p.active && p.source === 'explicit').map((p) => p.key)
  );

  const patterns: LearnedPattern[] = [];

  const upsert = (p: Omit<LearnedPattern, 'suppressed'>) => {
    const existing = prevByKey.get(p.key);
    if (explicitOverrides.has(p.key)) return;
    patterns.push({
      ...p,
      suppressed: existing?.suppressed ?? false,
    });
  };

  // 1. Preferred study hour
  const hourEntries = Object.entries(agg.hourCounts)
    .map(([h, c]) => ({ hour: Number(h), count: c }))
    .sort((a, b) => b.count - a.count);
  const totalHourCount = hourEntries.reduce((sum, e) => sum + e.count, 0);
  if (hourEntries[0] && hourEntries[0].count >= config.minEvidenceHour) {
    const share = hourEntries[0].count / Math.max(1, totalHourCount);
    const decay = computeRecencyDecay(nowIso, nowMs, config.halfLifeDays);
    upsert({
      id: `pat_hour_${hourEntries[0].hour}`,
      key: 'preferred_study_hour',
      kind: 'preferred_study_hour',
      label: 'Preferred study hour',
      value: formatHour(hourEntries[0].hour),
      numericValue: hourEntries[0].hour,
      confidence: roundConfidence(Math.min(0.96, (0.35 + share * 0.6) * decay)),
      evidenceCount: hourEntries[0].count,
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `Observed ${hourEntries[0].count} of ${totalHourCount} focus events around ${formatHour(hourEntries[0].hour)}.`,
    });
  }

  // 2. Frequent subject
  const subjectEntries = Object.entries(agg.subjectCounts).sort((a, b) => b[1] - a[1]);
  const totalSubjectCount = subjectEntries.reduce((sum, [, c]) => sum + c, 0);
  if (subjectEntries[0] && subjectEntries[0][1] >= config.minEvidenceSubject) {
    const share = subjectEntries[0][1] / Math.max(1, totalSubjectCount);
    upsert({
      id: `pat_subject_${subjectEntries[0][0].toLowerCase().replace(/\s+/g, '_')}`,
      key: 'frequent_subject',
      kind: 'frequent_subject',
      label: 'Frequent study subject',
      value: subjectEntries[0][0],
      confidence: roundConfidence(0.4 + share * 0.55),
      evidenceCount: subjectEntries[0][1],
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `You studied ${subjectEntries[0][0]} ${subjectEntries[0][1]} times recently.`,
    });
  }

  // 3. Average focus duration
  if (agg.focusDurations.length >= config.minEvidenceDuration) {
    const avg = Math.round(
      agg.focusDurations.reduce((s, v) => s + v, 0) / agg.focusDurations.length
    );
    upsert({
      id: 'pat_focus_duration',
      key: 'avg_focus_duration',
      kind: 'avg_focus_duration',
      label: 'Preferred focus duration',
      value: `${avg} min`,
      numericValue: avg,
      confidence: roundConfidence(Math.min(0.92, 0.4 + agg.focusDurations.length * 0.06)),
      evidenceCount: agg.focusDurations.length,
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `Averaged ${avg} minutes across ${agg.focusDurations.length} completed focus sessions.`,
    });
  }

  // 4. Preferred break duration
  if (agg.breakDurations.length >= config.minEvidenceDuration) {
    const avgBreak = Math.round(
      agg.breakDurations.reduce((s, v) => s + v, 0) / agg.breakDurations.length
    );
    upsert({
      id: 'pat_break_duration',
      key: 'preferred_break_duration',
      kind: 'preferred_break_duration',
      label: 'Preferred break duration',
      value: `${avgBreak} min`,
      numericValue: avgBreak,
      confidence: roundConfidence(Math.min(0.9, 0.35 + agg.breakDurations.length * 0.07)),
      evidenceCount: agg.breakDurations.length,
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `You usually take ${avgBreak}-minute breaks.`,
    });
  }

  // 5. Productive weekday
  const weekdayEntries = Object.entries(agg.weekdayCounts)
    .map(([day, c]) => ({ day: Number(day), count: c }))
    .sort((a, b) => b.count - a.count);
  if (weekdayEntries[0] && weekdayEntries[0].count >= config.minEvidenceHour) {
    upsert({
      id: `pat_weekday_${weekdayEntries[0].day}`,
      key: 'productive_weekday',
      kind: 'productive_weekday',
      label: 'Most productive weekday',
      value: WEEKDAY_NAMES[weekdayEntries[0].day] || 'Weekday',
      numericValue: weekdayEntries[0].day,
      confidence: roundConfidence(Math.min(0.88, 0.38 + weekdayEntries[0].count * 0.05)),
      evidenceCount: weekdayEntries[0].count,
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `${weekdayEntries[0].count} focus events happened on ${WEEKDAY_NAMES[weekdayEntries[0].day]}.`,
    });
  }

  // 6. Timer shortening / adjustment pattern
  if (agg.timerAdjustments.length >= config.minEvidenceAdjustment) {
    const latest = agg.timerAdjustments[agg.timerAdjustments.length - 1];
    const shorter = agg.timerAdjustments.filter((a) => a.to < a.from);
    if (shorter.length >= config.minEvidenceAdjustment) {
      const avgTarget = Math.round(shorter.reduce((s, a) => s + a.to, 0) / shorter.length);
      const decay = computeRecencyDecay(latest.timestamp, nowMs, config.halfLifeDays);
      upsert({
        id: 'pat_timer_adjust',
        key: 'timer_adjustment',
        kind: 'timer_adjustment',
        label: 'Shorter timer preference',
        value: `${avgTarget} min default`,
        numericValue: avgTarget,
        confidence: roundConfidence(Math.min(0.92, (0.45 + shorter.length * 0.09) * decay)),
        evidenceCount: shorter.length,
        lastEvidenceAt: latest.timestamp,
        source: 'inferred',
        explanation: `You adjusted timers down to around ${avgTarget} min ${shorter.length} times.`,
      });
    }
  }

  // 7. Motivational message dismissal pattern
  if (agg.motivationDismissals >= 2) {
    upsert({
      id: 'pat_motivation_quiet',
      key: 'motivation_frequency',
      kind: 'motivation_dismissal',
      label: 'Fewer motivational notes',
      value: 'Reduced frequency',
      confidence: roundConfidence(Math.min(0.95, 0.45 + agg.motivationDismissals * 0.12)),
      evidenceCount: agg.motivationDismissals,
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `Dismissed motivational nudges ${agg.motivationDismissals} times, so I'll stay quieter.`,
    });
  }

  // 8. Frequently postponed subject
  const postponedEntries = Object.entries(agg.postponedSubjects).sort((a, b) => b[1] - a[1]);
  if (postponedEntries[0] && postponedEntries[0][1] >= 2) {
    upsert({
      id: `pat_postponed_${postponedEntries[0][0].toLowerCase().replace(/\s+/g, '_')}`,
      key: 'postponed_task_pattern',
      kind: 'postponed_task_pattern',
      label: 'Often postponed',
      value: postponedEntries[0][0],
      confidence: roundConfidence(Math.min(0.85, 0.35 + postponedEntries[0][1] * 0.1)),
      evidenceCount: postponedEntries[0][1],
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `Tasks tagged ${postponedEntries[0][0]} were postponed ${postponedEntries[0][1]} times.`,
    });
  }

  // 9. Study session sequences
  const seqEntries = Object.entries(agg.sequenceCounts).sort((a, b) => b[1] - a[1]);
  if (seqEntries[0] && seqEntries[0][1] >= 2) {
    upsert({
      id: `pat_seq_${seqEntries[0][0].toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      key: 'session_sequence',
      kind: 'session_sequence',
      label: 'Common study sequence',
      value: seqEntries[0][0],
      confidence: roundConfidence(Math.min(0.85, 0.4 + seqEntries[0][1] * 0.1)),
      evidenceCount: seqEntries[0][1],
      lastEvidenceAt: nowIso,
      source: 'inferred',
      explanation: `You followed the sequence "${seqEntries[0][0]}" ${seqEntries[0][1]} times.`,
    });
  }

  return patterns.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Layer 3 feedback handler: updates suppression, explicit preferences, or confidence.
 */
export function applyFeedbackToSnapshot(
  snapshot: TasklingStateSnapshot,
  suggestionKey: string,
  action: FeedbackAction,
  note?: string,
  nowIso = new Date().toISOString()
): TasklingStateSnapshot {
  const feedbackEntry = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    suggestionKey,
    action,
    note,
    timestamp: nowIso,
  };

  let patterns = [...snapshot.patterns];
  let preferences = [...snapshot.preferences];

  if (action === 'dont_suggest' || action === 'forget') {
    patterns = patterns.map((p) =>
      p.key === suggestionKey || p.id === suggestionKey ? { ...p, suppressed: true } : p
    );
    if (action === 'forget') {
      preferences = preferences.filter((p) => p.key !== suggestionKey && p.id !== suggestionKey);
    }
  } else if (action === 'remember') {
    const matched = patterns.find((p) => p.key === suggestionKey || p.id === suggestionKey);
    if (matched) {
      const exists = preferences.some((p) => p.key === matched.key && p.active);
      if (!exists) {
        preferences = [
          {
            id: `pref_${matched.key}_${Date.now()}`,
            category: matched.kind === 'frequent_subject' ? 'study_subject' : 'productivity_rule',
            key: matched.key,
            value: matched.value,
            source: 'explicit',
            active: true,
            confidence: 1,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...preferences,
        ];
      }
    }
  } else if (action === 'helpful') {
    patterns = patterns.map((p) =>
      p.key === suggestionKey || p.id === suggestionKey
        ? { ...p, confidence: roundConfidence(p.confidence + 0.08) }
        : p
    );
  } else if (action === 'not_helpful') {
    patterns = patterns.map((p) =>
      p.key === suggestionKey || p.id === suggestionKey
        ? { ...p, confidence: roundConfidence(p.confidence - 0.15) }
        : p
    );
  }

  return {
    ...snapshot,
    patterns,
    preferences,
    feedback: [feedbackEntry, ...snapshot.feedback].slice(0, 200),
    updatedAt: nowIso,
  };
}

/**
 * Generates contextual suggestions strictly honoring explicit preferences over inferred patterns,
 * feedback suppression, and the learning mode.
 */
export function buildTasklingSuggestions(
  snapshot: TasklingStateSnapshot,
  nowMs = Date.now(),
  config: LearningConfig = DEFAULT_LEARNING_CONFIG
): TasklingSuggestion[] {
  if (!snapshot.identity || !snapshot.identity.hasHatched) return [];
  const currentHour = new Date(nowMs).getHours();
  const suppressedKeys = new Set(
    snapshot.feedback
      .filter((f) => f.action === 'dont_suggest' || f.action === 'forget')
      .map((f) => f.suggestionKey)
  );
  const suggestions: TasklingSuggestion[] = [];

  // Saved routines first (explicitly taught by owner)
  for (const routine of snapshot.routines.slice(0, 2)) {
    if (suppressedKeys.has(`routine_${routine.id}`)) continue;
    suggestions.push({
      key: `routine_${routine.id}`,
      title: `Run "${routine.name}"`,
      body: `Say "${routine.triggerPhrase}" or tap to launch your ${routine.steps.length}-step saved routine.`,
      reason: 'Taught by you in Teach My Taskling',
      confidence: 1,
      source: 'routine',
      actionLabel: 'Start routine',
      routineId: routine.id,
    });
  }

  // Explicit user preferences override inferred ones
  const explicitByKey = new Map<string, TasklingPreference>();
  for (const pref of snapshot.preferences) {
    if (pref.active && pref.source === 'explicit') {
      explicitByKey.set(pref.key, pref);
    }
  }

  const timerPref = explicitByKey.get('timer_adjustment') || explicitByKey.get('avg_focus_duration');
  if (timerPref && !suppressedKeys.has(timerPref.key)) {
    suggestions.push({
      key: timerPref.key,
      title: `Default timer: ${timerPref.value}`,
      body: `Following your saved instruction for focus blocks.`,
      reason: 'Explicit preference overrides inferred patterns',
      confidence: 1,
      source: 'explicit',
    });
  }

  // Inferred patterns (only in self_learning or hybrid mode)
  if (snapshot.identity.learningMode !== 'parent_training') {
    const hourPattern = snapshot.patterns.find((p) => p.key === 'preferred_study_hour' && !p.suppressed);
    const subjectPattern = snapshot.patterns.find((p) => p.key === 'frequent_subject' && !p.suppressed);
    if (
      hourPattern &&
      !suppressedKeys.has(hourPattern.key) &&
      !explicitByKey.has(hourPattern.key) &&
      hourPattern.confidence >= config.minConfidenceToSuggest &&
      typeof hourPattern.numericValue === 'number' &&
      Math.abs(hourPattern.numericValue - currentHour) <= 1
    ) {
      const subjectName = subjectPattern?.value || 'study';
      suggestions.push({
        key: hourPattern.key,
        title: `Start a ${subjectName} session?`,
        body: `You often focus around ${hourPattern.value}. Want to begin a gentle block?`,
        reason: hourPattern.explanation,
        confidence: hourPattern.confidence,
        source: 'inferred',
        actionLabel: 'Start focus',
        recommendedSubject: subjectPattern?.value,
      });
    }

    const timerAdjust = snapshot.patterns.find((p) => p.key === 'timer_adjustment' && !p.suppressed);
    if (
      timerAdjust &&
      !suppressedKeys.has(timerAdjust.key) &&
      !timerPref &&
      timerAdjust.confidence >= config.minConfidenceToSuggest
    ) {
      suggestions.push({
        key: timerAdjust.key,
        title: `Try a ${timerAdjust.numericValue ?? 25}-minute default?`,
        body: `You frequently adjust longer timers down. Should we use ${timerAdjust.value}?`,
        reason: timerAdjust.explanation,
        confidence: timerAdjust.confidence,
        source: 'inferred',
        recommendedMinutes: timerAdjust.numericValue,
      });
    }

    const postponed = snapshot.patterns.find((p) => p.key === 'postponed_task_pattern' && !p.suppressed);
    if (postponed && !suppressedKeys.has(postponed.key) && postponed.confidence >= config.minConfidenceToSuggest) {
      suggestions.push({
        key: postponed.key,
        title: `Break down ${postponed.value}?`,
        body: `A tiny 10-minute starter block can make ${postponed.value} feel lighter.`,
        reason: postponed.explanation,
        confidence: postponed.confidence,
        source: 'inferred',
      });
    }
  }

  return suggestions;
}

/**
 * Lightweight natural-language parser for Parent Training mode (zero AI API dependency).
 * Example: "When I say deep work, start a 50-minute timer."
 */
export function parseParentInstruction(input: string): {
  category: TasklingPreference['category'];
  key: string;
  value: string;
  confirmation: string;
} {
  const clean = input.trim();
  const lower = clean.toLowerCase();

  const cmdMatch = lower.match(/when i say (.+?)[,:]\s*(.+)/i);
  if (cmdMatch) {
    return {
      category: 'custom_command',
      key: `cmd_${cmdMatch[1].trim().replace(/\s+/g, '_')}`,
      value: `${cmdMatch[1].trim()} -> ${cmdMatch[2].trim()}`,
      confirmation: `Got it! When you say "${cmdMatch[1].trim()}", should I remember to ${cmdMatch[2].trim()}?`,
    };
  }
  if (lower.includes("don't disturb") || lower.includes('do not disturb') || lower.includes('stay quiet')) {
    return {
      category: 'productivity_rule',
      key: 'focus_silence',
      value: 'Stay quiet during focus sessions',
      confirmation: "Okay, I'll stay quiet while you study. Should I save that rule?",
    };
  }
  if (lower.includes('my name is')) {
    const name = clean.replace(/.*my name is\s+/i, '').replace(/[.!]+$/, '').trim();
    return {
      category: 'owner_name',
      key: 'owner_name',
      value: name || clean,
      confirmation: `Nice to meet you, ${name || 'friend'}! Should I remember your name?`,
    };
  }
  if (lower.includes('study') && (lower.includes('morning') || lower.includes('evening') || lower.includes('night') || lower.includes('afternoon'))) {
    return {
      category: 'study_subject',
      key: `study_${clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
      value: clean,
      confirmation: `Should I remind you gently around that time?`,
    };
  }
  if (lower.includes('deadline') || lower.includes('exam')) {
    return {
      category: 'deadline',
      key: `deadline_${Date.now()}`,
      value: clean,
      confirmation: `Noted! Should I keep that date on my lookout list?`,
    };
  }
  return {
    category: 'productivity_rule',
    key: `rule_${Date.now()}`,
    value: clean,
    confirmation: `Got it! Should I remember "${clean}"?`,
  };
}
