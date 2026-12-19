/**
 * Incremental on-device statistical learning primitives for Tasklings 2.0.
 * Zero external models or APIs. All state is bounded and JSON-serializable.
 */

export interface EwmaState {
  value: number;
  variance: number;
  count: number;
  lastUpdatedAt: string;
}

export interface BetaBelief {
  alpha: number; // positive pseudo-count
  beta: number; // negative pseudo-count
  lastUpdatedAt: string;
}

export interface DriftState {
  baselineMean: number;
  recentMean: number;
  drifted: boolean;
  deltaMinutes: number;
}

export interface DistributionState {
  hourWeights: Record<number, number>; // 0..23
  weekdayWeights: Record<number, number>; // 0..6
  focusEwma: EwmaState | null;
  breakEwma: EwmaState | null;
  durationBaseline: number | null;
  subjectBeliefs: Record<string, BetaBelief>;
  drift: DriftState | null;
}

export function createEmptyDistribution(): DistributionState {
  return {
    hourWeights: {},
    weekdayWeights: {},
    focusEwma: null,
    breakEwma: null,
    durationBaseline: null,
    subjectBeliefs: {},
    drift: null,
  };
}

/**
 * Clamp extreme outliers (e.g., accidental 8-hour idle timer) before updating EWMA.
 */
export function clampOutlier(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function updateEwma(
  prev: EwmaState | null,
  observation: number,
  alpha = 0.22,
  nowIso = new Date().toISOString()
): EwmaState {
  const safe = clampOutlier(observation, 1, 180);
  if (!prev || prev.count === 0) {
    return { value: safe, variance: 0, count: 1, lastUpdatedAt: nowIso };
  }
  const diff = safe - prev.value;
  const nextValue = prev.value + alpha * diff;
  const nextVar = (1 - alpha) * (prev.variance + alpha * diff * diff);
  return {
    value: Math.round(nextValue * 100) / 100,
    variance: Math.round(nextVar * 100) / 100,
    count: prev.count + 1,
    lastUpdatedAt: nowIso,
  };
}

export function updateBetaBelief(
  prev: BetaBelief | undefined,
  positive: boolean,
  weight = 1,
  nowIso = new Date().toISOString()
): BetaBelief {
  const base = prev ?? { alpha: 1, beta: 1, lastUpdatedAt: nowIso };
  return {
    alpha: Math.min(200, base.alpha + (positive ? weight : 0)),
    beta: Math.min(200, base.beta + (positive ? 0 : weight)),
    lastUpdatedAt: nowIso,
  };
}

export function getBetaMean(belief: BetaBelief | undefined): number {
  if (!belief) return 0.5;
  return Math.round((belief.alpha / Math.max(1e-6, belief.alpha + belief.beta)) * 1000) / 1000;
}

export function applyDistributionDecay(
  weights: Record<number, number>,
  factor = 0.96
): Record<number, number> {
  const next: Record<number, number> = {};
  for (const [k, v] of Object.entries(weights)) {
    const decayed = v * factor;
    if (decayed >= 0.05) {
      next[Number(k)] = Math.round(decayed * 1000) / 1000;
    }
  }
  return next;
}

export function recordFocusObservation(
  state: DistributionState,
  input: {
    durationMinutes: number;
    breakMinutes?: number;
    subject?: string;
    timestampIso: string;
  }
): DistributionState {
  const ms = Date.parse(input.timestampIso) || Date.now();
  const d = new Date(ms);
  const hour = d.getHours();
  const weekday = d.getDay();

  const hourWeights = applyDistributionDecay(state.hourWeights, 0.985);
  hourWeights[hour] = Math.round(((hourWeights[hour] ?? 0) + 1) * 1000) / 1000;

  const weekdayWeights = applyDistributionDecay(state.weekdayWeights, 0.99);
  weekdayWeights[weekday] = Math.round(((weekdayWeights[weekday] ?? 0) + 1) * 1000) / 1000;

  const focusEwma = updateEwma(state.focusEwma, input.durationMinutes, 0.22, input.timestampIso);
  const breakEwma =
    typeof input.breakMinutes === 'number' && input.breakMinutes > 0
      ? updateEwma(state.breakEwma, input.breakMinutes, 0.25, input.timestampIso)
      : state.breakEwma;

  const subjectBeliefs = { ...state.subjectBeliefs };
  if (input.subject) {
    subjectBeliefs[input.subject] = updateBetaBelief(
      subjectBeliefs[input.subject],
      true,
      1,
      input.timestampIso
    );
  }

  // Detect preference drift when recent EWMA shifts >= 10 minutes from earlier baseline
  const baseline = state.durationBaseline ?? focusEwma.value;
  const delta = Math.round((focusEwma.value - baseline) * 10) / 10;
  const drifted = focusEwma.count >= 6 && Math.abs(delta) >= 10;

  return {
    hourWeights,
    weekdayWeights,
    focusEwma,
    breakEwma,
    durationBaseline:
      state.durationBaseline === null && focusEwma.count >= 4 ? focusEwma.value : state.durationBaseline,
    subjectBeliefs,
    drift: {
      baselineMean: Math.round(baseline * 10) / 10,
      recentMean: Math.round(focusEwma.value * 10) / 10,
      drifted,
      deltaMinutes: delta,
    },
  };
}

export function getTopProbabilityEntry(
  weights: Record<number, number>
): { key: number; probability: number; weight: number } | null {
  const entries = Object.entries(weights).map(([k, v]) => ({ key: Number(k), weight: v }));
  const total = entries.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return null;
  entries.sort((a, b) => b.weight - a.weight);
  return {
    key: entries[0].key,
    weight: entries[0].weight,
    probability: Math.round((entries[0].weight / total) * 1000) / 1000,
  };
}
