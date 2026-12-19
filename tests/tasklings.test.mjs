import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  buildReturnWelcome,
  computeGrowthStage,
  createTasklingSnapshot,
  getEffectiveVisualStage,
  getHomeAutonomousActivity,
  isInQuietHours,
  syncSkillsWithStage,
} = await import('../utils/tasklingEngine.ts');

const {
  applyFeedbackToSnapshot,
  buildTasklingSuggestions,
  parseParentInstruction,
  processTasklingEvent,
} = await import('../utils/tasklingLearning.ts');

test('adoption creates permanent Taskling identity, adoption memory, and default skills', () => {
  const snap = createTasklingSnapshot({
    id: 'tkl_1',
    userId: 'user_1',
    name: 'Milo',
    species: 'zen',
    startedAs: 'egg',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
    homeTheme: 'cozy_meadow',
    nowIso: '2026-12-01T08:00:00.000Z',
  });
  assert.equal(snap.identity.name, 'Milo');
  assert.equal(snap.identity.growthStage, 'egg');
  assert.equal(snap.identity.hasHatched, false);
  assert.equal(snap.memories.length, 1);
  assert.equal(snap.memories[0].kind, 'adoption');
  assert.ok(snap.skills.length >= 16);
  assert.equal(snap.identity.environment.theme, 'cozy_meadow');
});

test('multi-week simulated activity learns DSA at 8 PM, shorter timer preference, and motivation quietness', () => {
  let snap = createTasklingSnapshot({
    id: 'tkl_sim',
    userId: 'user_sim',
    name: 'Sprout',
    species: 'bloom',
    startedAs: 'baby',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
    nowIso: '2026-11-01T10:00:00.000Z',
  });

  // Simulate 14 days of evening DSA sessions at 20:00 local time
  const baseDate = new Date(2026, 10, 1, 20, 0, 0);
  for (let day = 0; day < 14; day++) {
    const dt = new Date(baseDate.getTime() + day * 86_400_000);
    snap = processTasklingEvent(snap, {
      id: `evt_start_${day}`,
      type: 'FOCUS_STARTED',
      userId: 'user_sim',
      timestamp: dt.toISOString(),
      subject: 'DSA',
      requestedDurationMinutes: 60,
      durationMinutes: 25,
    });
    snap = processTasklingEvent(snap, {
      id: `evt_done_${day}`,
      type: 'FOCUS_COMPLETED',
      userId: 'user_sim',
      timestamp: new Date(dt.getTime() + 25 * 60_000).toISOString(),
      subject: 'DSA',
      durationMinutes: 25,
    });
  }

  // Repeated event ID is deduplicated
  const beforeCount = snap.eventAggregates.completedFocusSessions;
  snap = processTasklingEvent(snap, {
    id: 'evt_done_0',
    type: 'FOCUS_COMPLETED',
    userId: 'user_sim',
    timestamp: baseDate.toISOString(),
    subject: 'DSA',
    durationMinutes: 25,
  });
  assert.equal(snap.eventAggregates.completedFocusSessions, beforeCount);

  // Dismiss motivation messages 3 times
  for (let i = 0; i < 3; i++) {
    snap = processTasklingEvent(snap, {
      id: `evt_fb_${i}`,
      type: 'USER_FEEDBACK_RECEIVED',
      userId: 'user_sim',
      timestamp: baseDate.toISOString(),
      metadata: { suggestionKind: 'motivation', action: 'not_helpful' },
    });
  }

  const subjectPat = snap.patterns.find((p) => p.key === 'frequent_subject');
  const hourPat = snap.patterns.find((p) => p.key === 'preferred_study_hour');
  const adjustPat = snap.patterns.find((p) => p.key === 'timer_adjustment');
  const quietPat = snap.patterns.find((p) => p.key === 'motivation_frequency');

  assert.equal(subjectPat?.value, 'DSA');
  assert.equal(hourPat?.numericValue, 20);
  assert.equal(adjustPat?.numericValue, 25);
  assert.equal(quietPat?.value, 'Reduced frequency');
  assert.ok(snap.identity.growthPoints > 100);
  assert.notEqual(snap.identity.growthStage, 'baby');

  const eveningMs = new Date(2026, 10, 15, 20, 0, 0).getTime();
  const suggestions = buildTasklingSuggestions(snap, eveningMs);
  assert.ok(suggestions.some((s) => s.title.includes('DSA')));
});

test('parent_training mode does not infer patterns automatically, and explicit rules override inferred ones', () => {
  let snap = createTasklingSnapshot({
    id: 'tkl_pt',
    userId: 'user_pt',
    name: 'Pip',
    species: 'pixel',
    startedAs: 'baby',
    communicationStyle: 'concise',
    learningMode: 'parent_training',
  });

  for (let i = 0; i < 5; i++) {
    snap = processTasklingEvent(snap, {
      id: `pt_evt_${i}`,
      type: 'FOCUS_COMPLETED',
      userId: 'user_pt',
      timestamp: new Date(2026, 10, 10 + i, 9, 0, 0).toISOString(),
      subject: 'Physics',
      durationMinutes: 40,
    });
  }
  assert.equal(snap.patterns.length, 0);

  // Switch to hybrid and add explicit preference overriding timer adjustment
  snap = {
    ...snap,
    identity: { ...snap.identity, learningMode: 'hybrid' },
    preferences: [
      {
        id: 'pref_1',
        category: 'productivity_rule',
        key: 'timer_adjustment',
        value: '50 min default',
        source: 'explicit',
        active: true,
        confidence: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };

  const suggestions = buildTasklingSuggestions(snap);
  const timerSug = suggestions.find((s) => s.key === 'timer_adjustment');
  assert.equal(timerSug?.source, 'explicit');
  assert.match(timerSug?.title ?? '', /50 min/);
});

test('feedback adjusts confidence, remembers explicit preferences, and mutes unwanted suggestions', () => {
  let snap = createTasklingSnapshot({
    id: 'tkl_fb',
    userId: 'user_fb',
    name: 'Nova',
    species: 'nova',
    startedAs: 'baby',
    communicationStyle: 'coach',
    learningMode: 'self_learning',
  });
  snap.patterns = [
    {
      id: 'pat_1',
      key: 'timer_adjustment',
      kind: 'timer_adjustment',
      label: 'Shorter timer',
      value: '25 min default',
      numericValue: 25,
      confidence: 0.6,
      evidenceCount: 3,
      lastEvidenceAt: new Date().toISOString(),
      source: 'inferred',
      explanation: 'Shortened 3 times',
    },
  ];

  snap = applyFeedbackToSnapshot(snap, 'timer_adjustment', 'helpful');
  assert.ok(snap.patterns[0].confidence > 0.6);

  snap = applyFeedbackToSnapshot(snap, 'timer_adjustment', 'not_helpful');
  assert.ok(snap.patterns[0].confidence < 0.6);

  snap = applyFeedbackToSnapshot(snap, 'timer_adjustment', 'remember');
  assert.ok(snap.preferences.some((p) => p.key === 'timer_adjustment' && p.source === 'explicit'));

  snap = applyFeedbackToSnapshot(snap, 'timer_adjustment', 'dont_suggest');
  assert.equal(snap.patterns[0].suppressed, true);
  assert.equal(buildTasklingSuggestions(snap).some((s) => s.key === 'timer_adjustment'), false);
});

test('growth progression, visual stage locking, skill unlocking, and non-guilt welcome work cleanly', () => {
  assert.equal(computeGrowthStage(0), 'egg');
  assert.equal(computeGrowthStage(10), 'baby');
  assert.equal(computeGrowthStage(100), 'toddler');
  assert.equal(computeGrowthStage(300), 'kid');
  assert.equal(computeGrowthStage(700), 'teen');
  assert.equal(computeGrowthStage(1400), 'adult');
  assert.equal(computeGrowthStage(2600), 'guardian');

  const snap = createTasklingSnapshot({
    id: 'tkl_evo',
    userId: 'user_evo',
    name: 'Koda',
    species: 'atlas',
    startedAs: 'baby',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
  });
  snap.identity.growthPoints = 800;
  snap.identity.growthStage = 'teen';
  snap.identity.visualStageLock = 'baby';
  assert.equal(getEffectiveVisualStage(snap.identity), 'baby');

  const unlockedSkills = syncSkillsWithStage(snap.skills, 'teen');
  assert.ok(unlockedSkills.some((s) => s.id === 'focus_shield' && s.unlocked));

  // Warm return after 10 days away without guilt
  const tenDaysLater = Date.parse(snap.identity.lastActiveAt) + 10 * 86_400_000;
  const welcome = buildReturnWelcome(snap.identity, tenDaysLater);
  assert.match(welcome, /welcome back/i);
  assert.doesNotMatch(welcome.toLowerCase(), /abandon|miss me|guilt|die|shame|lost/);
});

test('quiet hours wrap overnight and parent instruction parser handles commands', () => {
  const controls = {
    enabled: true,
    overlayVisible: true,
    overlayMinimized: false,
    intensity: 'balanced',
    quietHoursEnabled: true,
    quietStartHour: 22,
    quietEndHour: 7,
    focusSessionSilence: true,
    soundEnabled: true,
    lowBatteryMode: false,
    size: 'regular',
    hiddenScreens: [],
  };
  assert.equal(isInQuietHours(controls, 23), true);
  assert.equal(isInQuietHours(controls, 3), true);
  assert.equal(isInQuietHours(controls, 12), false);

  assert.equal(getHomeAutonomousActivity(23).period, 'night');
  assert.equal(getHomeAutonomousActivity(9).period, 'morning');
  assert.equal(getHomeAutonomousActivity(14).period, 'afternoon');
  assert.equal(getHomeAutonomousActivity(18).period, 'evening');

  const parsedCmd = parseParentInstruction('When I say deep work, start a 50-minute timer.');
  assert.equal(parsedCmd.category, 'custom_command');
  assert.match(parsedCmd.confirmation, /deep work/i);

  const parsedQuiet = parseParentInstruction("Don't disturb me during focus sessions.");
  assert.equal(parsedQuiet.key, 'focus_silence');
});
