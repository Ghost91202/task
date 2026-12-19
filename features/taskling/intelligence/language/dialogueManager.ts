import type { TasklingStateSnapshot } from '../../../../types/taskling';
import type { ProposedAction } from '../core/actionRegistry';
import { validateAction } from '../core/actionRegistry';
import { validateUserUtterance } from '../safety/privacyGuard';
import { classifyIntent, type NaiveBayesModel, type TasklingIntent } from './intentClassifier';
import { extractEntities } from './entityExtractor';

export interface DialogueReply {
  text: string;
  intent: TasklingIntent;
  confidence: number;
  proposedAction?: ProposedAction;
  canTeach: boolean;
  blocked?: boolean;
}

export function composeLocalReply(input: {
  message: string;
  snapshot: TasklingStateSnapshot;
  model: NaiveBayesModel;
  vocabulary?: Record<string, string>;
  pendingTaskTitles?: string[];
  nowMs?: number;
}): DialogueReply {
  const safety = validateUserUtterance(input.message);
  if (!safety.safe) {
    return {
      text: "I can't run unsafe commands or store sensitive information like passwords or scripts. Ask me about your study schedule, tasks, routines, or what I've learned instead.",
      intent: 'unknown',
      confidence: 1,
      canTeach: false,
      blocked: true,
    };
  }

  const lower = safety.sanitized.toLowerCase();
  const identity = input.snapshot.identity;
  const companionName = identity?.name || 'Taskling';

  // Check user-taught custom vocabulary first
  if (input.vocabulary) {
    for (const [term, meaning] of Object.entries(input.vocabulary)) {
      if (lower.includes(term.toLowerCase())) {
        return {
          text: `You taught me that "${term}" means: ${meaning}`,
          intent: 'teach_word',
          confidence: 0.95,
          canTeach: false,
        };
      }
    }
  }

  const classification = classifyIntent(input.model, safety.sanitized);
  const entities = extractEntities(safety.sanitized);
  const pending = input.pendingTaskTitles ?? [];
  const patterns = input.snapshot.patterns.filter((p) => !p.suppressed);
  const routines = input.snapshot.routines;
  const explicitPrefs = input.snapshot.preferences.filter((p) => p.active);

  const finalize = (
    text: string,
    proposedAction?: ProposedAction,
    canTeach = false
  ): DialogueReply => {
    const valid = proposedAction ? validateAction(proposedAction).valid : true;
    return {
      text,
      intent: classification.intent,
      confidence: classification.confidence,
      proposedAction: valid ? proposedAction : undefined,
      canTeach,
    };
  };

  switch (classification.intent) {
    case 'greeting':
      return finalize(
        `Hi! I'm ${companionName}. I've logged ${input.snapshot.eventAggregates.completedFocusSessions} focus sessions with you and know ${explicitPrefs.length} explicit rules.`
      );

    case 'what_learned': {
      if (patterns.length === 0 && explicitPrefs.length === 0) {
        return finalize(
          "I'm still learning about your rhythm. Complete a few focus sessions or teach me a rule in Training Lab!",
          undefined,
          true
        );
      }
      const lines: string[] = [];
      for (const pref of explicitPrefs.slice(0, 3)) {
        lines.push(`• Taught: ${pref.value}`);
      }
      for (const pat of patterns.slice(0, 3)) {
        lines.push(`• Noticed (${Math.round(pat.confidence * 100)}%): ${pat.label} — ${pat.value}`);
      }
      return finalize(`Here is what I know locally:\n${lines.join('\n')}`, {
        type: 'retrieve_preferences',
        reason: 'User asked what Taskling learned',
      });
    }

    case 'study_suggestion': {
      const topSubj = patterns.find((p) => p.key === 'frequent_subject')?.value;
      const prefHour = patterns.find((p) => p.key === 'preferred_study_hour')?.value;
      const pendingNote =
        pending.length > 0
          ? `You have ${pending.length} pending task${pending.length === 1 ? '' : 's'} (e.g. "${pending[0]}").`
          : '';
      const patternNote = topSubj
        ? `You often focus on ${topSubj}${prefHour ? ` around ${prefHour}` : ''}.`
        : 'Pick one small 25-minute block to build momentum.';
      return finalize(
        `${pendingNote} ${patternNote} Want me to prepare a focus session?`.trim(),
        {
          type: 'prepare_focus_session',
          params: { minutes: 25, subject: topSubj ?? 'Study' },
          reason: 'Suggested based on local tasks and learned patterns',
        }
      );
    }

    case 'start_focus': {
      const avgDur = patterns.find((p) => p.key === 'avg_focus_duration')?.numericValue;
      const mins = entities.durationMinutes ?? avgDur ?? 25;
      const subj = entities.subject ?? 'Study';
      return finalize(
        `Got it! Shall I prepare a ${mins}-minute ${subj} focus session for you?`,
        {
          type: 'prepare_focus_session',
          params: { minutes: mins, subject: subj },
          reason: `Recognized study intent for ${subj}`,
        }
      );
    }

    case 'run_routine': {
      const matched = routines.find(
        (r) =>
          lower.includes(r.name.toLowerCase()) ||
          lower.includes(r.triggerPhrase.toLowerCase())
      ) ?? routines[0];
      if (!matched) {
        return finalize("You haven't saved any routines yet. Open Teach My Taskling to demonstrate one!", {
          type: 'open_screen',
          params: { screen: '/taskling/train' },
          reason: 'No saved routines found',
        });
      }
      return finalize(`Ready to prepare your "${matched.name}" routine (${matched.steps.length} steps)?`, {
        type: 'prepare_routine',
        params: { routineId: matched.id, name: matched.name },
        reason: 'Matched saved routine',
      });
    }

    case 'break_recommendation':
      return finalize('A calm 5–10 minute stretch and a sip of water can help reset your focus. Take a breather whenever you need.', {
        type: 'recommend_break',
        params: { minutes: 10 },
        reason: 'User asked for a break',
      });

    case 'preference_update':
      return finalize("I'll stay quiet during active focus sessions. You can also toggle Focus Session Silence in the hub anytime.", {
        type: 'stay_silent',
        reason: 'Honored explicit quiet preference',
      });

    case 'task_help':
      if (pending.length > 0) {
        return finalize(`Your next pending task is "${pending[0]}". Open Tasks to review all ${pending.length}?`, {
          type: 'open_screen',
          params: { screen: '/(tabs)/tasks' },
          reason: 'User asked for pending tasks',
        });
      }
      return finalize('No pending tasks passed into context right now. Open Tasks to check or add one.', {
        type: 'open_screen',
        params: { screen: '/(tabs)/tasks' },
        reason: 'Open tasks list',
      });

    case 'teach_rule':
    case 'teach_word':
      return finalize(
        `I'm ready to learn that! Open Training Lab to save it permanently as an explicit rule or vocabulary word.`,
        {
          type: 'open_screen',
          params: { screen: '/taskling/train' },
          reason: 'Direct teaching request',
        },
        true
      );

    default:
      return finalize(
        "I don't know that yet — I only use local knowledge inside Task and don't connect to any external AI. You can teach me what that phrase means below!",
        undefined,
        true
      );
  }
}
