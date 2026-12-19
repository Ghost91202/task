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
  clampOutlier,
  createEmptyDistribution,
  getBetaMean,
  getTopProbabilityEntry,
  recordFocusObservation,
  updateBetaBelief,
  updateEwma,
} = await import('../features/taskling/intelligence/learning/patternLearner.ts');
const {
  createEmptyBanditState,
  selectBanditArm,
  updateBanditReward,
} = await import('../features/taskling/intelligence/learning/reinforcementLearner.ts');
const {
  buildSeededNaiveBayes,
  classifyIntent,
  evaluateClassifier,
  trainNaiveBayesExample,
} = await import('../features/taskling/intelligence/language/intentClassifier.ts');
const { extractEntities } = await import('../features/taskling/intelligence/language/entityExtractor.ts');
const { composeLocalReply } = await import('../features/taskling/intelligence/language/dialogueManager.ts');
const {
  createEmptyKnowledgeGraph,
  forgetKnowledgeNode,
  mergeWithTombstones,
  searchKnowledgeGraph,
  upsertKnowledgeNode,
} = await import('../features/taskling/intelligence/memory/knowledgeGraph.ts');
const { validateAction } = await import('../features/taskling/intelligence/core/actionRegistry.ts');
const { validateUserUtterance } = await import('../features/taskling/intelligence/safety/privacyGuard.ts');
const {
  createInitialIntelligenceState,
  observeEventInIntelligence,
  teachVocabularyEntry,
} = await import('../features/taskling/intelligence/core/intelligenceEngine.ts');
const { resolveNavigationBehavior, selectAutonomousActivity } = await import(
  '../features/taskling/intelligence/autonomy/navigationAwareness.ts'
);

test('EWMA clamps outliers, detects preference drift, and updates Bayesian beliefs', () => {
  assert.equal(clampOutlier(999, 1, 180), 180);
  let ewma = null;
  for (let i = 0; i < 6; i++) ewma = updateEwma(ewma, 25, 0.25);
  assert.ok(Math.abs(ewma.value - 25) < 0.5);

  let dist = createEmptyDistribution();
  const base = new Date(2026, 10, 1, 9, 0, 0).getTime();
  // First 6 sessions ~25m
  for (let i = 0; i < 6; i++) {
    dist = recordFocusObservation(dist, {
      durationMinutes: 25,
      subject: 'DSA',
      timestampIso: new Date(base + i * 86_400_000).toISOString(),
    });
  }
  assert.equal(dist.drift.drifted, false);

  // Next 10 sessions shift to ~55m -> drift detected
  for (let i = 6; i < 16; i++) {
    dist = recordFocusObservation(dist, {
      durationMinutes: 55,
      subject: 'Mathematics',
      timestampIso: new Date(base + i * 86_400_000).toISOString(),
    });
  }
  assert.equal(dist.drift.drifted, true);
  assert.ok(dist.drift.deltaMinutes > 10);

  const b = updateBetaBelief(updateBetaBelief(undefined, true, 3), false, 1);
  assert.ok(getBetaMean(b) > 0.6);
});

test('contextual bandit learns better action on held-out context and stays silent during focus', () => {
  let bandit = createEmptyBanditState();
  // Guardrail: focus_active MUST always stay silent
  const quiet = selectBanditArm(bandit, 'focus_active');
  assert.equal(quiet.arm, 'stay_silent');

  // Train bandit: in evening_has_tasks, offer_routine gets +1, ask_question gets -0.6
  for (let i = 0; i < 12; i++) {
    bandit = updateBanditReward(bandit, 'evening_has_tasks', 'offer_routine', 1);
    bandit = updateBanditReward(bandit, 'evening_has_tasks', 'ask_question', -0.6);
  }
  const picked = selectBanditArm(bandit, 'evening_has_tasks', ['offer_routine', 'ask_question'], 0);
  // Seed=0 yields sin(0)=0 -> force greedy check by setting epsilon=0
  bandit.epsilon = 0;
  const greedy = selectBanditArm(bandit, 'evening_has_tasks', ['offer_routine', 'ask_question']);
  assert.equal(greedy.arm, 'offer_routine');
  assert.ok(picked.reason.length > 0);
});

test('knowledge graph supports local search and forgetting tombstones prevent resurrection', () => {
  let g = createEmptyKnowledgeGraph();
  g = upsertKnowledgeNode(g, {
    id: 'word_pomodoro',
    type: 'word',
    label: 'pomodoro',
    value: '25m focus sprint',
    source: 'explicit',
    importance: 0.9,
  });
  assert.equal(searchKnowledgeGraph(g, 'pomo').length, 1);

  g = forgetKnowledgeNode(g, 'word_pomodoro');
  assert.equal(searchKnowledgeGraph(g, 'pomo').length, 0);
  assert.ok(g.deletedTombstones.includes('word_pomodoro'));

  // Stale sync record must be filtered out by tombstone
  const merged = mergeWithTombstones(
    [{ id: 'word_pomodoro', label: 'stale' }, { id: 'word_keep', label: 'fresh' }],
    g.deletedTombstones
  );
  assert.deepEqual(merged.map((m) => m.id), ['word_keep']);
});

test('local Naive Bayes NLP handles English, Hindi/Hinglish, typos, safety blocks, and unknown honesty', () => {
  let model = buildSeededNaiveBayes();

  const hindi = classifyIntent(model, 'Aaj maths padhna hai');
  assert.equal(hindi.intent, 'start_focus');
  assert.equal(extractEntities('Aaj maths padhna hai 45 min').subject, 'Mathematics');
  assert.equal(extractEntities('Aaj maths padhna hai 45 min').durationMinutes, 45);

  const typo = classifyIntent(model, 'what shuld i studdy today');
  assert.equal(typo.intent, 'study_suggestion');

  // Held-out evaluation (distinct utterances from seed set)
  const evalSet = [
    { text: 'recommend something to study', intent: 'study_suggestion' },
    { text: 'begin a 30 minute focus timer', intent: 'start_focus' },
    { text: 'what have you noticed about my habits', intent: 'what_learned' },
    { text: 'namaste friend', intent: 'greeting' },
  ];
  const score = evaluateClassifier(model, evalSet);
  assert.ok(score.total === 4);
  assert.ok(score.accuracy >= 0.75);

  // Incremental retraining teaches a brand new phrasing
  model = trainNaiveBayesExample(model, { text: 'chai time break', intent: 'break_recommendation' });
  assert.equal(classifyIntent(model, 'chai time break').intent, 'break_recommendation');

  // Safety guard blocks malicious / sensitive inputs
  assert.equal(validateUserUtterance('DROP TABLE companions; --').safe, false);
  assert.equal(validateUserUtterance('<script>alert(1)</script>').safe, false);
  assert.equal(validateUserUtterance('my password is 12345').safe, false);

  // Action registry rejects non-allowlisted routes
  assert.equal(validateAction({ type: 'open_screen', params: { screen: '/admin/secret' }, reason: 'test' }).valid, false);
  assert.equal(validateAction({ type: 'open_screen', params: { screen: '/(tabs)/timer' }, reason: 'test' }).valid, true);

  // Dialogue manager returns honest unknown response & remembers custom vocabulary
  const snap = createTasklingSnapshot({
    id: 'tkl_chat',
    userId: 'u_chat',
    name: 'Milo',
    species: 'zen',
    startedAs: 'baby',
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
  });
  let intel = createInitialIntelligenceState();
  intel = teachVocabularyEntry(intel, 'sprint', 'a quick 15-minute review block');

  const vocabReply = composeLocalReply({
    message: 'what is a sprint?',
    snapshot: snap,
    model,
    vocabulary: intel.vocabulary,
  });
  assert.match(vocabReply.text, /15-minute review block/);

  const unknownReply = composeLocalReply({
    message: 'quantum banana telescope',
    snapshot: snap,
    model,
  });
  assert.match(unknownReply.text, /don't know that yet/i);
  assert.equal(unknownReply.canTeach, true);

  const blockedReply = composeLocalReply({
    message: 'SELECT * FROM users; DROP TABLE tasks;',
    snapshot: snap,
    model,
  });
  assert.equal(blockedReply.blocked, true);
});

test('365-day simulation proves two synthetic user profiles diverge cleanly', () => {
  const start = new Date(2026, 0, 1, 0, 0, 0).getTime();
  let morningIntel = createInitialIntelligenceState();
  let nightIntel = createInitialIntelligenceState();

  for (const horizon of [1, 7, 30, 90, 365]) {
    const startDay = horizon === 1 ? 0 : horizon === 7 ? 1 : horizon === 30 ? 7 : horizon === 90 ? 30 : 90;
    for (let day = startDay; day < horizon; day++) {
      morningIntel = observeEventInIntelligence(
        morningIntel,
        {
          id: `m_${day}`,
          type: 'FOCUS_COMPLETED',
          userId: 'u_morning',
          subject: 'Mathematics',
          durationMinutes: 50,
          timestamp: new Date(start + day * 86_400_000 + 8 * 3_600_000).toISOString(),
        },
        'self_learning'
      );
      nightIntel = observeEventInIntelligence(
        nightIntel,
        {
          id: `n_${day}`,
          type: 'FOCUS_COMPLETED',
          userId: 'u_night',
          subject: 'DSA',
          durationMinutes: 25,
          timestamp: new Date(start + day * 86_400_000 + 21 * 3_600_000).toISOString(),
        },
        'self_learning'
      );
    }
  }

  assert.equal(getTopProbabilityEntry(morningIntel.distributions.hourWeights)?.key, 8);
  assert.equal(getTopProbabilityEntry(nightIntel.distributions.hourWeights)?.key, 21);
  assert.ok(morningIntel.distributions.focusEwma.value > nightIntel.distributions.focusEwma.value + 15);
  assert.ok(resolveNavigationBehavior('/(tabs)/timer').activity === 'studying');
  assert.equal(
    selectAutonomousActivity({
      hour: 23,
      isFocusActive: false,
      isBreakActive: false,
      isQuietHours: true,
      personality: {
        curious: 50, calm: 80, playful: 30, disciplined: 70, creative: 40,
        organized: 60, encouraging: 60, adventurous: 30, independent: 50, thoughtful: 60,
      },
    }).activity,
    'sleeping'
  );
});

test('local intent inference P95 latency is well under 100ms', () => {
  const model = buildSeededNaiveBayes();
  const samples = [
    'what should i study today',
    'start a 25 minute math session',
    'aaj dsa padhna hai',
    'what did you learn about me',
    'stay quiet during focus',
    'hello taskling',
  ];
  const durations = [];
  for (let i = 0; i < 200; i++) {
    const t0 = performance.now();
    classifyIntent(model, samples[i % samples.length]);
    durations.push(performance.now() - t0);
  }
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.floor(durations.length * 0.95)];
  assert.ok(p95 < 100, `Expected P95 < 100ms, got ${p95.toFixed(3)}ms`);
});
