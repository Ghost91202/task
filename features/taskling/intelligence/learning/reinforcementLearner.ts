/**
 * Lightweight bounded contextual multi-armed bandit (epsilon-greedy).
 * Learns which safe companion action works best in each context bucket based on
 * explicit user feedback & accepted/completed actions.
 *
 * Anti-dependency guardrail: never rewards screen time, compulsive usage, or
 * interrupting active focus/quiet hours.
 */

export type BanditArm =
  | 'suggest_study'
  | 'stay_silent'
  | 'recommend_break'
  | 'celebrate_progress'
  | 'suggest_task'
  | 'recommend_subject'
  | 'ask_question'
  | 'offer_routine';

export const ALL_BANDIT_ARMS: BanditArm[] = [
  'suggest_study',
  'stay_silent',
  'recommend_break',
  'celebrate_progress',
  'suggest_task',
  'recommend_subject',
  'ask_question',
  'offer_routine',
];

export interface ArmStats {
  pulls: number;
  rewardSum: number;
  meanReward: number;
  lastUpdatedAt: string;
}

export interface DecisionLogEntry {
  id: string;
  suggestionKey?: string;
  contextBucket: string;
  arm: BanditArm;
  reason: string;
  explored: boolean;
  rewarded?: boolean;
  rewardValue?: number;
  timestamp: string;
}

export interface BanditState {
  contexts: Record<string, Partial<Record<BanditArm, ArmStats>>>;
  rewardedDecisionIds: string[];
  epsilon: number;
  totalUpdates: number;
}

export function createEmptyBanditState(): BanditState {
  return {
    contexts: {},
    rewardedDecisionIds: [],
    epsilon: 0.18,
    totalUpdates: 0,
  };
}

export function selectBanditArm(
  state: BanditState,
  contextBucket: string,
  allowedArms: BanditArm[] = ALL_BANDIT_ARMS,
  deterministicSeed?: number
): { arm: BanditArm; explored: boolean; reason: string } {
  const candidates = allowedArms.length > 0 ? allowedArms : ['stay_silent' as BanditArm];

  // Hard safety/wellbeing guardrails
  if (contextBucket === 'focus_active' || contextBucket === 'quiet_hours') {
    return {
      arm: 'stay_silent',
      explored: false,
      reason: 'Protected quiet window keeps Taskling silent.',
    };
  }

  const bucket = state.contexts[contextBucket] ?? {};
  const roll =
    typeof deterministicSeed === 'number'
      ? Math.abs(Math.sin(deterministicSeed)) % 1
      : Math.random();

  if (roll < state.epsilon) {
    const idx = Math.floor(
      ((typeof deterministicSeed === 'number' ? Math.abs(Math.cos(deterministicSeed)) : Math.random()) % 1) *
        candidates.length
    );
    const arm = candidates[Math.min(candidates.length - 1, idx)];
    return { arm, explored: true, reason: `Controlled exploration in "${contextBucket}".` };
  }

  let bestArm = candidates[0];
  let bestScore = -Infinity;
  for (const arm of candidates) {
    const stat = bucket[arm];
    // Optimistic tiny prior for untried arms without overwhelming proven winners
    const score = stat && stat.pulls > 0 ? stat.meanReward : 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestArm = arm;
    }
  }
  const stat = bucket[bestArm];
  return {
    arm: bestArm,
    explored: false,
    reason:
      stat && stat.pulls > 0
        ? `Best observed reward (${stat.meanReward.toFixed(2)} over ${stat.pulls} trials) in "${contextBucket}".`
        : `Initial balanced default in "${contextBucket}".`,
  };
}

export function updateBanditReward(
  state: BanditState,
  contextBucket: string,
  arm: BanditArm,
  reward: number, // clamped to [-1, 1]
  nowIso = new Date().toISOString(),
  decisionId?: string
): BanditState {
  // Duplicate reward prevention: never double-reward the same decision ID
  if (decisionId && (state.rewardedDecisionIds ?? []).includes(decisionId)) {
    return state;
  }
  const clamped = Math.max(-1, Math.min(1, reward));
  const prevBucket = state.contexts[contextBucket] ?? {};
  const prev = prevBucket[arm] ?? { pulls: 0, rewardSum: 0, meanReward: 0, lastUpdatedAt: nowIso };
  const pulls = prev.pulls + 1;
  const rewardSum = Math.round((prev.rewardSum + clamped) * 1000) / 1000;
  const meanReward = Math.round((rewardSum / pulls) * 1000) / 1000;

  const totalUpdates = state.totalUpdates + 1;
  // Gentle exploration decay bounded above 0.05 so Taskling stays adaptable
  const epsilon = Math.max(0.05, Math.round((0.18 * Math.pow(0.992, totalUpdates)) * 1000) / 1000);
  const rewardedDecisionIds = decisionId
    ? [...(state.rewardedDecisionIds ?? []), decisionId].slice(-300)
    : (state.rewardedDecisionIds ?? []);

  return {
    contexts: {
      ...state.contexts,
      [contextBucket]: {
        ...prevBucket,
        [arm]: { pulls, rewardSum, meanReward, lastUpdatedAt: nowIso },
      },
    },
    rewardedDecisionIds,
    epsilon,
    totalUpdates,
  };
}

export function mapFeedbackToReward(
  action: 'helpful' | 'not_helpful' | 'accepted' | 'dismissed' | 'completed' | 'dont_suggest'
): number {
  switch (action) {
    case 'completed':
      return 1;
    case 'helpful':
    case 'accepted':
      return 0.7;
    case 'dismissed':
      return -0.25;
    case 'not_helpful':
      return -0.6;
    case 'dont_suggest':
      return -1;
  }
}
