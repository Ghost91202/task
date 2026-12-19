import type { TasklingAppEvent, TasklingStateSnapshot } from '../../../../types/taskling';
import {
  createEmptyDistribution,
  recordFocusObservation,
  type DistributionState,
} from '../learning/patternLearner';
import {
  createEmptyBanditState,
  mapFeedbackToReward,
  selectBanditArm,
  updateBanditReward,
  type BanditArm,
  type BanditState,
  type DecisionLogEntry,
} from '../learning/reinforcementLearner';
import {
  createEmptyKnowledgeGraph,
  forgetKnowledgeNode,
  upsertKnowledgeEdge,
  upsertKnowledgeNode,
  type KnowledgeGraphState,
} from '../memory/knowledgeGraph';
import {
  buildSeededNaiveBayes,
  trainNaiveBayesExample,
  type NaiveBayesModel,
  type TasklingIntent,
} from '../language/intentClassifier';
import { composeLocalReply, type DialogueReply } from '../language/dialogueManager';
import {
  createEmptyDialogueState,
  tryContinueDialogue,
  type DialogueContextState,
} from '../language/dialogueState';
import { extractEntities } from '../language/entityExtractor';
import { buildIntelligenceContext, getContextBucket } from './contextEngine';
import { sanitizeStoredText } from '../safety/privacyGuard';

export interface ChatMessage {
  id: string;
  role: 'user' | 'taskling';
  text: string;
  intent?: TasklingIntent;
  confidence?: number;
  canTeach?: boolean;
  timestamp: string;
}

export interface LearningControls {
  paused: boolean;
  categories: {
    studyHours: boolean;
    subjects: boolean;
    durations: boolean;
    feedbackRl: boolean;
  };
}

export interface UnmatchedFeedbackEntry {
  id: string;
  suggestionKey: string;
  outcome: 'helpful' | 'not_helpful' | 'accepted' | 'dismissed' | 'completed' | 'dont_suggest';
  reason: 'no_matching_decision' | 'decision_expired';
  timestamp: string;
}

export interface TasklingIntelligenceState {
  version: 2;
  distributions: DistributionState;
  bandit: BanditState;
  knowledgeGraph: KnowledgeGraphState;
  classifier: NaiveBayesModel;
  vocabulary: Record<string, string>;
  decisionLog: DecisionLogEntry[];
  unmatchedFeedback: UnmatchedFeedbackEntry[];
  dismissedCuriosityIds: string[];
  chatHistory: ChatMessage[];
  dialogueState: DialogueContextState;
  learningControls: LearningControls;
  lastCheckpointAt: string;
}

export const DECISION_TTL_MS = 24 * 60 * 60_000;

export function createInitialIntelligenceState(nowIso = new Date().toISOString()): TasklingIntelligenceState {
  return {
    version: 2,
    distributions: createEmptyDistribution(),
    bandit: createEmptyBanditState(),
    knowledgeGraph: createEmptyKnowledgeGraph(),
    classifier: buildSeededNaiveBayes(),
    vocabulary: {},
    decisionLog: [],
    unmatchedFeedback: [],
    dismissedCuriosityIds: [],
    chatHistory: [],
    dialogueState: createEmptyDialogueState(),
    learningControls: {
      paused: false,
      categories: {
        studyHours: true,
        subjects: true,
        durations: true,
        feedbackRl: true,
      },
    },
    lastCheckpointAt: nowIso,
  };
}

export function observeEventInIntelligence(
  intel: TasklingIntelligenceState,
  event: TasklingAppEvent,
  learningMode: 'self_learning' | 'parent_training' | 'hybrid'
): TasklingIntelligenceState {
  if (intel.learningControls.paused || learningMode === 'parent_training') {
    return intel;
  }

  let distributions = intel.distributions;
  let knowledgeGraph = intel.knowledgeGraph;

  if (event.type === 'FOCUS_COMPLETED' && event.durationMinutes && event.durationMinutes > 0) {
    if (intel.learningControls.categories.studyHours || intel.learningControls.categories.durations) {
      distributions = recordFocusObservation(distributions, {
        durationMinutes: event.durationMinutes,
        breakMinutes: event.breakMinutes,
        subject: intel.learningControls.categories.subjects ? event.subject : undefined,
        timestampIso: event.timestamp,
      });
    }
    if (event.subject && intel.learningControls.categories.subjects) {
      const subjId = `subj_${event.subject.toLowerCase().replace(/\s+/g, '_')}`;
      knowledgeGraph = upsertKnowledgeNode(knowledgeGraph, {
        id: subjId,
        type: 'subject',
        label: event.subject,
        value: `${event.durationMinutes ?? 25} min`,
        source: 'inferred',
        importance: 0.65,
        nowIso: event.timestamp,
      });
    }
  }

  return {
    ...intel,
    distributions,
    knowledgeGraph,
    lastCheckpointAt: event.timestamp,
  };
}

export function teachVocabularyEntry(
  intel: TasklingIntelligenceState,
  term: string,
  meaning: string,
  nowIso = new Date().toISOString()
): TasklingIntelligenceState {
  const cleanTerm = sanitizeStoredText(term, 48).toLowerCase();
  const cleanMeaning = sanitizeStoredText(meaning, 160);
  if (!cleanTerm || !cleanMeaning) return intel;

  const nodeId = `word_${cleanTerm.replace(/\s+/g, '_')}`;
  let knowledgeGraph = upsertKnowledgeNode(intel.knowledgeGraph, {
    id: nodeId,
    type: 'word',
    label: cleanTerm,
    value: cleanMeaning,
    source: 'explicit',
    importance: 0.9,
    nowIso,
  });
  knowledgeGraph = upsertKnowledgeEdge(knowledgeGraph, {
    id: `edge_${nodeId}_means`,
    from: nodeId,
    to: 'concept_vocab',
    relation: 'means',
    weight: 1,
  });

  return {
    ...intel,
    vocabulary: { ...intel.vocabulary, [cleanTerm]: cleanMeaning },
    knowledgeGraph,
    lastCheckpointAt: nowIso,
  };
}

export function teachIntentExample(
  intel: TasklingIntelligenceState,
  utterance: string,
  intent: TasklingIntent,
  nowIso = new Date().toISOString()
): TasklingIntelligenceState {
  const clean = sanitizeStoredText(utterance, 160);
  if (!clean) return intel;
  return {
    ...intel,
    classifier: trainNaiveBayesExample(intel.classifier, { text: clean, intent }),
    lastCheckpointAt: nowIso,
  };
}

export function forgetKnowledgeById(
  intel: TasklingIntelligenceState,
  nodeId: string
): TasklingIntelligenceState {
  const knowledgeGraph = forgetKnowledgeNode(intel.knowledgeGraph, nodeId);
  const nextVocab = { ...intel.vocabulary };
  for (const k of Object.keys(nextVocab)) {
    if (`word_${k.replace(/\s+/g, '_')}` === nodeId) {
      delete nextVocab[k];
    }
  }
  return {
    ...intel,
    knowledgeGraph,
    vocabulary: nextVocab,
    lastCheckpointAt: new Date().toISOString(),
  };
}

export function decideNextAction(
  intel: TasklingIntelligenceState,
  input: {
    screen?: string;
    isFocusActive?: boolean;
    isBreakActive?: boolean;
    isQuietHours?: boolean;
    pendingTaskTitles?: string[];
    suggestionKey?: string;
    nowMs?: number;
    deterministicSeed?: number;
  }
): { decision: DecisionLogEntry; intel: TasklingIntelligenceState } {
  const ctx = buildIntelligenceContext(input);
  const bucket = getContextBucket(ctx);
  const pick = selectBanditArm(intel.bandit, bucket, undefined, input.deterministicSeed);
  const decision: DecisionLogEntry = {
    id: `dec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    suggestionKey: input.suggestionKey,
    contextBucket: bucket,
    arm: pick.arm,
    reason: pick.reason,
    explored: pick.explored,
    rewarded: false,
    timestamp: new Date(ctx.nowMs).toISOString(),
  };
  return {
    decision,
    intel: {
      ...intel,
      decisionLog: [decision, ...intel.decisionLog].slice(0, 60),
    },
  };
}

/**
 * Strictly attributes feedback ONLY to an already-presented, unrewarded, non-expired decision.
 * Never fabricates a historical decision after receiving feedback.
 */
export function attributeFeedbackToExistingDecision(
  intel: TasklingIntelligenceState,
  suggestionKey: string,
  outcome: 'helpful' | 'not_helpful' | 'accepted' | 'dismissed' | 'completed' | 'dont_suggest',
  nowMs = Date.now()
): { attributed: boolean; intel: TasklingIntelligenceState } {
  const nowIso = new Date(nowMs).toISOString();
  if (!intel.learningControls.categories.feedbackRl || intel.learningControls.paused) {
    return { attributed: false, intel };
  }

  const matching = intel.decisionLog.find(
    (d) => !d.rewarded && d.suggestionKey === suggestionKey
  );

  if (!matching) {
    const unmatched: UnmatchedFeedbackEntry = {
      id: `ufb_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      suggestionKey,
      outcome,
      reason: 'no_matching_decision',
      timestamp: nowIso,
    };
    return {
      attributed: false,
      intel: {
        ...intel,
        unmatchedFeedback: [unmatched, ...(intel.unmatchedFeedback ?? [])].slice(0, 100),
        lastCheckpointAt: nowIso,
      },
    };
  }

  const ageMs = nowMs - (Date.parse(matching.timestamp) || nowMs);
  if (ageMs > DECISION_TTL_MS) {
    const unmatched: UnmatchedFeedbackEntry = {
      id: `ufb_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      suggestionKey,
      outcome,
      reason: 'decision_expired',
      timestamp: nowIso,
    };
    return {
      attributed: false,
      intel: {
        ...intel,
        unmatchedFeedback: [unmatched, ...(intel.unmatchedFeedback ?? [])].slice(0, 100),
        lastCheckpointAt: nowIso,
      },
    };
  }

  return {
    attributed: true,
    intel: recordDecisionOutcome(
      intel,
      matching.contextBucket,
      matching.arm,
      outcome,
      nowIso,
      matching.id
    ),
  };
}

export function recordDecisionOutcome(
  intel: TasklingIntelligenceState,
  contextBucket: string,
  arm: BanditArm,
  outcome: 'helpful' | 'not_helpful' | 'accepted' | 'dismissed' | 'completed' | 'dont_suggest',
  nowIso = new Date().toISOString(),
  decisionId?: string
): TasklingIntelligenceState {
  if (!intel.learningControls.categories.feedbackRl || intel.learningControls.paused) {
    return intel;
  }
  const reward = mapFeedbackToReward(outcome);
  const nextBandit = updateBanditReward(intel.bandit, contextBucket, arm, reward, nowIso, decisionId);
  if (nextBandit === intel.bandit) return intel;

  const decisionLog = decisionId
    ? intel.decisionLog.map((d) =>
        d.id === decisionId ? { ...d, rewarded: true, rewardValue: reward } : d
      )
    : intel.decisionLog;

  return {
    ...intel,
    bandit: nextBandit,
    decisionLog,
    lastCheckpointAt: nowIso,
  };
}

export function chatWithTaskling(
  intel: TasklingIntelligenceState,
  snapshot: TasklingStateSnapshot,
  message: string,
  pendingTaskTitles: string[] = []
): { reply: DialogueReply; intel: TasklingIntelligenceState } {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const prevDialogue = intel.dialogueState ?? createEmptyDialogueState();

  // First try bounded multi-turn continuation (slot filling / correction / confirm / cancel)
  const mt = tryContinueDialogue(prevDialogue, message, nowMs);
  let reply: DialogueReply;
  let nextDialogue: DialogueContextState = mt.nextState;

  if (mt.handled && mt.text) {
    reply = {
      text: mt.text,
      intent: 'start_focus',
      confidence: mt.confidence ?? 0.92,
      proposedAction: mt.proposedAction,
      canTeach: false,
    };
  } else {
    reply = composeLocalReply({
      message,
      snapshot,
      model: intel.classifier,
      vocabulary: intel.vocabulary,
      pendingTaskTitles,
      nowMs,
    });

    // If user states a subject without duration ("I want to study Mathematics"), open a slot-filling turn
    if (reply.intent === 'start_focus') {
      const ents = extractEntities(message);
      if (ents.subject && ents.durationMinutes === undefined) {
        reply = {
          ...reply,
          text: `How long would you like to study ${ents.subject}?`,
          proposedAction: undefined,
        };
        nextDialogue = {
          pendingIntent: 'prepare_focus',
          slots: { subject: ents.subject },
          awaitingSlot: 'duration',
          updatedAtMs: nowMs,
        };
      } else if (ents.subject && ents.durationMinutes !== undefined) {
        nextDialogue = {
          pendingIntent: 'prepare_focus',
          slots: { subject: ents.subject, durationMinutes: ents.durationMinutes },
          awaitingSlot: 'confirm',
          updatedAtMs: nowMs,
        };
      }
    }
  }

  const userMsg: ChatMessage = {
    id: `msg_u_${nowMs}`,
    role: 'user',
    text: message.trim().slice(0, 400),
    timestamp: nowIso,
  };
  const botMsg: ChatMessage = {
    id: `msg_t_${nowMs + 1}`,
    role: 'taskling',
    text: reply.text,
    intent: reply.intent,
    confidence: reply.confidence,
    canTeach: reply.canTeach,
    timestamp: nowIso,
  };

  return {
    reply,
    intel: {
      ...intel,
      dialogueState: nextDialogue,
      chatHistory: [...intel.chatHistory, userMsg, botMsg].slice(-80),
      lastCheckpointAt: nowIso,
    },
  };
}
