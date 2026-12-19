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
  chatWithTaskling,
  createInitialIntelligenceState,
  decideNextAction,
  observeEventInIntelligence,
  recordDecisionOutcome,
} = await import('../features/taskling/intelligence/core/intelligenceEngine.ts');
const {
  buildSeededNaiveBayes,
  classifyIntent,
  evaluateClassifier,
} = await import('../features/taskling/intelligence/language/intentClassifier.ts');
const { extractEntities } = await import('../features/taskling/intelligence/language/entityExtractor.ts');
const { selectBanditArm } = await import('../features/taskling/intelligence/learning/reinforcementLearner.ts');

test('end-to-end contextual bandit prevents duplicate rewards and shifts future decisions', () => {
  let intel = createInitialIntelligenceState();

  const d1 = decideNextAction(intel, { screen: '/taskling', suggestionKey: 'sug_1' });
  intel = d1.intel;
  assert.equal(intel.bandit.totalUpdates, 0);

  // First reward updates bandit
  intel = recordDecisionOutcome(intel, d1.decision.contextBucket, d1.decision.arm, 'helpful', undefined, d1.decision.id);
  assert.equal(intel.bandit.totalUpdates, 1);

  // Duplicate reward on same decision ID must be ignored
  intel = recordDecisionOutcome(intel, d1.decision.contextBucket, d1.decision.arm, 'helpful', undefined, d1.decision.id);
  assert.equal(intel.bandit.totalUpdates, 1);

  // Repeated positive feedback for recommend_break vs negative for suggest_study
  for (let i = 0; i < 10; i++) {
    const db = decideNextAction(intel, { screen: '/taskling', suggestionKey: `brk_${i}` });
    intel = recordDecisionOutcome(db.intel, db.decision.contextBucket, 'recommend_break', 'completed', undefined, db.decision.id);
    const ds = decideNextAction(intel, { screen: '/taskling', suggestionKey: `std_${i}` });
    intel = recordDecisionOutcome(ds.intel, ds.decision.contextBucket, 'suggest_study', 'not_helpful', undefined, ds.decision.id);
  }
  intel.bandit.epsilon = 0;
  const pick = selectBanditArm(intel.bandit, d1.decision.contextBucket, ['recommend_break', 'suggest_study']);
  assert.equal(pick.arm, 'recommend_break');
});

test('multi-turn dialogue fills duration slot, handles correction, confirmation, and cancellation', () => {
  const snap = createTasklingSnapshot({
    id: 'tkl_mt',
    userId: 'u_mt',
    name: 'Milo',
    species: 'zen',
    startedAs: 'baby',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
  });
  let intel = createInitialIntelligenceState();

  // Turn 1: Subject only -> asks for duration
  let turn = chatWithTaskling(intel, snap, 'I want to study Mathematics');
  intel = turn.intel;
  assert.match(turn.reply.text, /How long would you like to study Mathematics/i);

  // Turn 2: Fill slot with 45 minutes
  turn = chatWithTaskling(intel, snap, '45 minutes');
  intel = turn.intel;
  assert.match(turn.reply.text, /45-minute Mathematics/i);
  assert.equal(turn.reply.proposedAction?.params?.minutes, 45);

  // Turn 3: Correct duration to 30
  turn = chatWithTaskling(intel, snap, 'Make it 30 instead');
  intel = turn.intel;
  assert.match(turn.reply.text, /Updated to 30 minutes for Mathematics/i);
  assert.equal(turn.reply.proposedAction?.params?.minutes, 30);

  // Turn 4: Confirm
  turn = chatWithTaskling(intel, snap, 'yes');
  intel = turn.intel;
  assert.equal(turn.reply.proposedAction?.params?.minutes, 30);
  assert.equal(intel.dialogueState.pendingIntent, null);

  // Start another turn and cancel with Hindi
  turn = chatWithTaskling(intel, snap, 'I want to study Physics');
  intel = turn.intel;
  turn = chatWithTaskling(intel, snap, 'rehne do');
  intel = turn.intel;
  assert.match(turn.reply.text, /cancelled/i);
  assert.equal(intel.dialogueState.pendingIntent, null);
});

test('Devanagari Hindi, Roman Hindi, and held-out macro F1 evaluation', () => {
  const model = buildSeededNaiveBayes();

  assert.equal(classifyIntent(model, 'आज गणित पढ़ना है').intent, 'start_focus');
  assert.equal(extractEntities('आज गणित पढ़ना है 45 मिनट').subject, 'Mathematics');
  assert.equal(extractEntities('आज गणित पढ़ना है 45 मिनट').durationMinutes, 45);
  assert.equal(classifyIntent(model, 'ब्रेक लेना है').intent, 'break_recommendation');
  assert.equal(classifyIntent(model, 'नमस्ते').intent, 'greeting');

  const heldOut = [
    { text: 'recommend my next study session', intent: 'study_suggestion' },
    { text: 'begin a 35 minute timer', intent: 'start_focus' },
    { text: 'what patterns have you noticed', intent: 'what_learned' },
    { text: 'hi there friend', intent: 'greeting' },
    { text: 'आज विज्ञान पढ़ना है', intent: 'start_focus' },
    { text: 'thoda break chahiye', intent: 'break_recommendation' },
    { text: 'purple elephant saxophone', intent: 'unknown' },
  ];
  const metrics = evaluateClassifier(model, heldOut);
  assert.ok(metrics.accuracy >= 0.7, `Accuracy was ${metrics.accuracy}`);
  assert.ok(metrics.macroF1 >= 0.6, `Macro F1 was ${metrics.macroF1}`);
  assert.ok(metrics.unknownRejectionRate >= 0.9, `Unknown rejection was ${metrics.unknownRejectionRate}`);
});

test('100,000-event scaling benchmark stays bounded and fast', () => {
  let intel = createInitialIntelligenceState();
  const base = Date.UTC(2026, 0, 1, 9, 0, 0);
  const t0 = performance.now();
  for (let i = 0; i < 100_000; i++) {
    intel = observeEventInIntelligence(
      intel,
      {
        id: `scale_${i}`,
        type: 'FOCUS_COMPLETED',
        userId: 'u_scale',
        subject: i % 2 === 0 ? 'DSA' : 'Mathematics',
        durationMinutes: i % 2 === 0 ? 25 : 45,
        timestamp: new Date(base + (i % 365) * 86_400_000).toISOString(),
      },
      'self_learning'
    );
  }
  const elapsedMs = performance.now() - t0;
  assert.ok(intel.distributions.focusEwma.count === 100_000);
  assert.ok(intel.knowledgeGraph.nodes.length <= 300);
  assert.ok(elapsedMs < 5000, `100k events took ${elapsedMs.toFixed(1)}ms`);
});
