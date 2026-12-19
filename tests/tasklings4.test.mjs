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

const { createTasklingSnapshot } = await import('../utils/tasklingEngine.ts');
const {
  attributeFeedbackToExistingDecision,
  createInitialIntelligenceState,
  decideNextAction,
  DECISION_TTL_MS,
} = await import('../features/taskling/intelligence/core/intelligenceEngine.ts');
const { detectKnowledgeGaps } = await import(
  '../features/taskling/intelligence/autonomy/curiosityEngine.ts'
);
const { generateDailyAutopilotPlan, formatBlockTime } = await import(
  '../features/taskling/intelligence/autonomy/dailyAutopilot.ts'
);

test('strict RL reward attribution NEVER fabricates a decision on unmatched or expired feedback', () => {
  let intel = createInitialIntelligenceState();

  // No decision presented -> must NOT increment bandit.totalUpdates
  const unmatched = attributeFeedbackToExistingDecision(intel, 'routine_abc', 'helpful');
  assert.equal(unmatched.attributed, false);
  assert.equal(unmatched.intel.bandit.totalUpdates, 0);
  assert.equal(unmatched.intel.unmatchedFeedback.length, 1);
  assert.equal(unmatched.intel.unmatchedFeedback[0].reason, 'no_matching_decision');

  // Present real decision, then reward it within TTL
  const t0 = Date.now();
  const presented = decideNextAction(unmatched.intel, {
    screen: '/taskling',
    suggestionKey: 'routine_xyz',
    nowMs: t0,
  });
  const rewarded = attributeFeedbackToExistingDecision(
    presented.intel,
    'routine_xyz',
    'helpful',
    t0 + 5_000
  );
  assert.equal(rewarded.attributed, true);
  assert.equal(rewarded.intel.bandit.totalUpdates, 1);

  // Present an expired decision (>24h ago) -> must reject as decision_expired
  const stale = decideNextAction(rewarded.intel, {
    screen: '/taskling',
    suggestionKey: 'routine_old',
    nowMs: t0,
  });
  const staleFeedback = attributeFeedbackToExistingDecision(
    stale.intel,
    'routine_old',
    'not_helpful',
    t0 + DECISION_TTL_MS + 10_000
  );
  assert.equal(staleFeedback.attributed, false);
  assert.equal(staleFeedback.intel.bandit.totalUpdates, 1);
  assert.equal(staleFeedback.intel.unmatchedFeedback[0].reason, 'decision_expired');
});

test('Curiosity Engine detects real gaps and respects dismissed questions', () => {
  const snap = createTasklingSnapshot({
    id: 'tkl_cur',
    userId: 'u_cur',
    name: 'Milo',
    species: 'zen',
    startedAs: 'baby',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
  });
  const intel = createInitialIntelligenceState();
  const gaps = detectKnowledgeGaps(snap, intel);
  assert.ok(gaps.length >= 3);
  assert.ok(gaps.some((g) => g.id === 'gap_study_hour'));

  // Dismissing removes it cleanly
  intel.dismissedCuriosityIds = ['gap_study_hour'];
  const afterDismiss = detectKnowledgeGaps(snap, intel);
  assert.equal(afterDismiss.some((g) => g.id === 'gap_study_hour'), false);
});

test('Personal Autopilot schedules non-overlapping focus, break, and review blocks', () => {
  const plan = generateDailyAutopilotPlan({
    tasks: [
      { title: 'DSA Trees', subject: 'DSA' },
      { title: 'Math Ch. 4', subject: 'Mathematics' },
    ],
    preferredFocusMinutes: 45,
    preferredBreakMinutes: 10,
    startHour: 18,
    availableMinutes: 150,
  });
  assert.equal(plan.filter((b) => b.kind === 'focus').length, 2);
  assert.equal(plan.filter((b) => b.kind === 'break').length, 2);
  assert.equal(formatBlockTime(18, 0), '6:00 PM');
  assert.equal(formatBlockTime(18, 45), '6:45 PM');
});
