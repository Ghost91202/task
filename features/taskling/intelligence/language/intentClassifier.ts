/**
 * Incrementally trained Multinomial Naive Bayes intent classifier.
 * Runs 100% locally in <1ms with English + Hindi/Hinglish seed examples
 * and learns continuously from user-provided training examples.
 */

import { fuzzyIncludesToken, tokenize } from './tokenizer';

export type TasklingIntent =
  | 'study_suggestion'
  | 'start_focus'
  | 'what_learned'
  | 'teach_rule'
  | 'teach_word'
  | 'run_routine'
  | 'break_recommendation'
  | 'preference_update'
  | 'task_help'
  | 'greeting'
  | 'unknown';

export interface IntentTrainingExample {
  text: string;
  intent: TasklingIntent;
}

export interface NaiveBayesModel {
  classDocCounts: Partial<Record<TasklingIntent, number>>;
  tokenCounts: Partial<Record<TasklingIntent, Record<string, number>>>;
  classTokenTotals: Partial<Record<TasklingIntent, number>>;
  vocab: string[];
  totalDocs: number;
  examples: IntentTrainingExample[];
}

export const SEED_INTENT_EXAMPLES: IntentTrainingExample[] = [
  // study_suggestion
  { text: 'what should i study today', intent: 'study_suggestion' },
  { text: 'what to study next', intent: 'study_suggestion' },
  { text: 'suggest a study session', intent: 'study_suggestion' },
  { text: 'kya padhu aaj', intent: 'study_suggestion' },
  { text: 'aaj kya padhna chahiye', intent: 'study_suggestion' },
  // start_focus
  { text: 'start focus session', intent: 'start_focus' },
  { text: 'i want to study mathematics', intent: 'start_focus' },
  { text: 'i want to study physics', intent: 'start_focus' },
  { text: 'start a 25 minute timer', intent: 'start_focus' },
  { text: 'let us study math', intent: 'start_focus' },
  { text: 'aaj maths padhna hai', intent: 'start_focus' },
  { text: 'mujhe dsa padhna hai', intent: 'start_focus' },
  { text: 'deep work timer start', intent: 'start_focus' },
  // what_learned
  { text: 'what did you learn about me', intent: 'what_learned' },
  { text: 'what do you know about me', intent: 'what_learned' },
  { text: 'show my learned patterns', intent: 'what_learned' },
  { text: 'kya seekha tumne', intent: 'what_learned' },
  // teach_rule
  { text: 'when i say deep work start a 50 minute timer', intent: 'teach_rule' },
  { text: 'remember to stay quiet during focus', intent: 'teach_rule' },
  { text: 'always remind me in the morning', intent: 'teach_rule' },
  // teach_word
  { text: 'remember this word', intent: 'teach_word' },
  { text: 'pomodoro means 25 minutes focus', intent: 'teach_word' },
  { text: 'teach you a new word', intent: 'teach_word' },
  // run_routine
  { text: 'run my routine', intent: 'run_routine' },
  { text: 'do math practice routine', intent: 'run_routine' },
  { text: 'launch saved workflow', intent: 'run_routine' },
  // break_recommendation
  { text: 'i feel tired need a break', intent: 'break_recommendation' },
  { text: 'should i take a break', intent: 'break_recommendation' },
  { text: 'thak gaya break lena hai', intent: 'break_recommendation' },
  // preference_update
  { text: 'dont motivate me during study', intent: 'preference_update' },
  { text: 'do not disturb me while focusing', intent: 'preference_update' },
  { text: 'stay quiet during focus sessions', intent: 'preference_update' },
  // task_help
  { text: 'show my pending tasks', intent: 'task_help' },
  { text: 'what tasks are left', intent: 'task_help' },
  { text: 'help me organize tasks', intent: 'task_help' },
  // greeting
  { text: 'hello hi hey', intent: 'greeting' },
  { text: 'good morning good evening', intent: 'greeting' },
  { text: 'namaste kaise ho', intent: 'greeting' },
  // Hindi Devanagari
  { text: 'आज गणित पढ़ना है', intent: 'start_focus' },
  { text: 'मुझे विज्ञान पढ़ना है', intent: 'start_focus' },
  { text: 'आज क्या पढ़ना चाहिए', intent: 'study_suggestion' },
  { text: 'क्या सीखा तुमने', intent: 'what_learned' },
  { text: 'ब्रेक लेना है', intent: 'break_recommendation' },
  { text: 'नमस्ते कैसे हो', intent: 'greeting' },
  { text: 'चुप रहो पढ़ाई के समय', intent: 'preference_update' },
];

export function createEmptyNaiveBayes(): NaiveBayesModel {
  return {
    classDocCounts: {},
    tokenCounts: {},
    classTokenTotals: {},
    vocab: [],
    totalDocs: 0,
    examples: [],
  };
}

export function trainNaiveBayesExample(
  model: NaiveBayesModel,
  example: IntentTrainingExample
): NaiveBayesModel {
  const tokens = tokenize(example.text);
  if (tokens.length === 0) return model;

  const classDocCounts = { ...model.classDocCounts };
  const tokenCounts = { ...model.tokenCounts };
  const classTokenTotals = { ...model.classTokenTotals };
  const vocabSet = new Set(model.vocab);

  classDocCounts[example.intent] = (classDocCounts[example.intent] ?? 0) + 1;
  const perClass = { ...(tokenCounts[example.intent] ?? {}) };
  let totalForClass = classTokenTotals[example.intent] ?? 0;

  for (const tok of tokens) {
    perClass[tok] = (perClass[tok] ?? 0) + 1;
    totalForClass += 1;
    vocabSet.add(tok);
  }

  tokenCounts[example.intent] = perClass;
  classTokenTotals[example.intent] = totalForClass;

  return {
    classDocCounts,
    tokenCounts,
    classTokenTotals,
    vocab: Array.from(vocabSet).slice(-1200),
    totalDocs: model.totalDocs + 1,
    examples: [...model.examples, example].slice(-300),
  };
}

export function buildSeededNaiveBayes(extraExamples: IntentTrainingExample[] = []): NaiveBayesModel {
  let model = createEmptyNaiveBayes();
  for (const ex of SEED_INTENT_EXAMPLES) {
    model = trainNaiveBayesExample(model, ex);
  }
  for (const ex of extraExamples) {
    model = trainNaiveBayesExample(model, ex);
  }
  return model;
}

export function classifyIntent(
  model: NaiveBayesModel,
  text: string
): { intent: TasklingIntent; confidence: number; tokens: string[] } {
  const tokens = tokenize(text);
  if (tokens.length === 0) return { intent: 'unknown', confidence: 0, tokens };

  // Fast deterministic Hindi (Devanagari & Roman) / English fuzzy overrides
  const rawLower = text.toLowerCase();
  if (
    fuzzyIncludesToken(tokens, 'padhna') ||
    fuzzyIncludesToken(tokens, 'padhai') ||
    rawLower.includes('पढ़ना') ||
    rawLower.includes('पढ़ाई')
  ) {
    if (tokens.includes('kya') || rawLower.includes('क्या')) {
      return { intent: 'study_suggestion', confidence: 0.91, tokens };
    }
    return { intent: 'start_focus', confidence: 0.9, tokens };
  }
  if (/\b(want to study|study now|start studying|focus on)\b/.test(rawLower)) {
    return { intent: 'start_focus', confidence: 0.9, tokens };
  }
  if (rawLower.includes('ब्रेक') || rawLower.includes('आराम')) {
    return { intent: 'break_recommendation', confidence: 0.9, tokens };
  }
  if (rawLower.includes('नमस्ते') || rawLower.includes('हैलो')) {
    return { intent: 'greeting', confidence: 0.92, tokens };
  }
  if (rawLower.includes('क्या सीखा') || rawLower.includes('याद है')) {
    return { intent: 'what_learned', confidence: 0.9, tokens };
  }
  if (
    fuzzyIncludesToken(tokens, 'namaste') ||
    fuzzyIncludesToken(tokens, 'hello') ||
    fuzzyIncludesToken(tokens, 'hey') ||
    tokens.includes('hi')
  ) {
    if (tokens.length <= 3) return { intent: 'greeting', confidence: 0.92, tokens };
  }
  if (tokens.includes('when') && tokens.includes('say')) {
    return { intent: 'teach_rule', confidence: 0.92, tokens };
  }
  if (text.toLowerCase().includes('don\'t motivate') || text.toLowerCase().includes('dont motivate') || text.toLowerCase().includes('stay quiet')) {
    return { intent: 'preference_update', confidence: 0.92, tokens };
  }

  const classes = Object.keys(model.classDocCounts) as TasklingIntent[];
  if (classes.length === 0 || model.totalDocs === 0) {
    return { intent: 'unknown', confidence: 0, tokens };
  }

  const vocabSize = Math.max(1, model.vocab.length);
  const scores: { intent: TasklingIntent; logProb: number }[] = [];

  for (const cls of classes) {
    const docCount = model.classDocCounts[cls] ?? 0;
    let logProb = Math.log((docCount + 1) / (model.totalDocs + classes.length));
    const perClass = model.tokenCounts[cls] ?? {};
    const tokenTotal = model.classTokenTotals[cls] ?? 0;

    for (const tok of tokens) {
      let count = perClass[tok] ?? 0;
      if (count === 0) {
        // Lightweight fuzzy boost for typos (e.g. "studdy", "focs", "rooutine")
        for (const knownTok of Object.keys(perClass)) {
          if (knownTok.length >= 4 && tok.length >= 4 && fuzzyIncludesToken([tok], knownTok, 0.8)) {
            count = perClass[knownTok];
            break;
          }
        }
      }
      logProb += Math.log((count + 1) / (tokenTotal + vocabSize));
    }
    scores.push({ intent: cls, logProb });
  }

  scores.sort((a, b) => b.logProb - a.logProb);
  const maxLog = scores[0].logProb;
  const exps = scores.map((s) => Math.exp(s.logProb - maxLog));
  const expSum = exps.reduce((a, b) => a + b, 0);
  const topProb = Math.round((exps[0] / Math.max(1e-9, expSum)) * 1000) / 1000;

  if (topProb < 0.24) {
    return { intent: 'unknown', confidence: topProb, tokens };
  }
  return { intent: scores[0].intent, confidence: topProb, tokens };
}

/**
 * Evaluates actual held-out accuracy plus macro Precision, Recall, F1 (never fabricated).
 */
export function evaluateClassifier(
  model: NaiveBayesModel,
  heldOutExamples: IntentTrainingExample[]
): {
  correct: number;
  total: number;
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  unknownRejectionRate: number;
} {
  if (heldOutExamples.length === 0) {
    return {
      correct: 0,
      total: 0,
      accuracy: 0,
      macroPrecision: 0,
      macroRecall: 0,
      macroF1: 0,
      unknownRejectionRate: 0,
    };
  }
  let correct = 0;
  let unknownTotal = 0;
  let unknownRejected = 0;
  const labels = Array.from(new Set(heldOutExamples.map((e) => e.intent)));
  const tp: Record<string, number> = {};
  const fp: Record<string, number> = {};
  const fn: Record<string, number> = {};

  for (const ex of heldOutExamples) {
    const pred = classifyIntent(model, ex.text).intent;
    if (ex.intent === 'unknown') {
      unknownTotal += 1;
      if (pred === 'unknown') unknownRejected += 1;
    }
    if (pred === ex.intent) {
      correct += 1;
      tp[ex.intent] = (tp[ex.intent] ?? 0) + 1;
    } else {
      fp[pred] = (fp[pred] ?? 0) + 1;
      fn[ex.intent] = (fn[ex.intent] ?? 0) + 1;
    }
  }

  let precSum = 0;
  let recSum = 0;
  let f1Sum = 0;
  for (const lbl of labels) {
    const t = tp[lbl] ?? 0;
    const p = t + (fp[lbl] ?? 0) > 0 ? t / (t + (fp[lbl] ?? 0)) : 0;
    const r = t + (fn[lbl] ?? 0) > 0 ? t / (t + (fn[lbl] ?? 0)) : 0;
    const f1 = p + r > 0 ? (2 * p * r) / (p + r) : 0;
    precSum += p;
    recSum += r;
    f1Sum += f1;
  }
  const n = Math.max(1, labels.length);
  return {
    correct,
    total: heldOutExamples.length,
    accuracy: Math.round((correct / heldOutExamples.length) * 1000) / 1000,
    macroPrecision: Math.round((precSum / n) * 1000) / 1000,
    macroRecall: Math.round((recSum / n) * 1000) / 1000,
    macroF1: Math.round((f1Sum / n) * 1000) / 1000,
    unknownRejectionRate:
      unknownTotal > 0 ? Math.round((unknownRejected / unknownTotal) * 1000) / 1000 : 1,
  };
}
