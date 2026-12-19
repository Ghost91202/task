/**
 * Confidence calibration, half-life decay, and explicit > confirmed > inferred priority.
 */

export type KnowledgeSource = 'explicit' | 'confirmed' | 'inferred';

export const SOURCE_PRIORITY: Record<KnowledgeSource, number> = {
  explicit: 3,
  confirmed: 2,
  inferred: 1,
};

export function calibrateConfidence(input: {
  evidenceCount: number;
  minEvidence: number;
  lastObservedIso: string;
  nowMs?: number;
  halfLifeDays?: number;
  source: KnowledgeSource;
}): number {
  if (input.source === 'explicit') return 1;
  const nowMs = input.nowMs ?? Date.now();
  const lastMs = Date.parse(input.lastObservedIso);
  const daysAgo = Number.isFinite(lastMs) ? Math.max(0, (nowMs - lastMs) / 86_400_000) : 30;
  const halfLife = Math.max(1, input.halfLifeDays ?? 21);
  const decay = Math.pow(0.5, daysAgo / halfLife);
  const evidenceFactor = Math.min(1, input.evidenceCount / Math.max(1, input.minEvidence * 3));
  const raw = (0.28 + evidenceFactor * 0.65) * decay;
  const bonus = input.source === 'confirmed' ? 0.1 : 0;
  return Math.round(Math.max(0, Math.min(0.98, raw + bonus)) * 100) / 100;
}

export function shouldOverride(existingSource: KnowledgeSource, incomingSource: KnowledgeSource): boolean {
  return SOURCE_PRIORITY[incomingSource] >= SOURCE_PRIORITY[existingSource];
}
