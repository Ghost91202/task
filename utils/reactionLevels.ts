export type ReactionLevel = 2 | 3 | 4 | 5;

export interface ReactionLevelMeta {
  level: ReactionLevel;
  key: 'like' | 'excited' | 'super_support' | 'mind_blown';
  label: string;
  emoji: string;
  colorToken: 'danger' | 'warning' | 'accent' | 'success';
}

export const REACTION_LEVELS: Record<ReactionLevel, ReactionLevelMeta> = {
  2: { level: 2, key: 'like', label: 'Like', emoji: '❤️', colorToken: 'danger' },
  3: { level: 3, key: 'excited', label: 'Excited', emoji: '🔥', colorToken: 'warning' },
  4: { level: 4, key: 'super_support', label: 'Super Support', emoji: '⚡', colorToken: 'accent' },
  5: { level: 5, key: 'mind_blown', label: 'Mind Blown', emoji: '✨', colorToken: 'success' },
};

export const REACTION_LEVEL_LIST: ReactionLevelMeta[] = [
  REACTION_LEVELS[2],
  REACTION_LEVELS[3],
  REACTION_LEVELS[4],
  REACTION_LEVELS[5],
];

export const DEFAULT_MULTI_TAP_WINDOW_MS = 320;

export function mapTapCountToReactionLevel(tapCount: number): ReactionLevel | null {
  if (tapCount <= 1) return null;
  if (tapCount === 2) return 2;
  if (tapCount === 3) return 3;
  if (tapCount === 4) return 4;
  return 5;
}

export interface MultiTapRecognizer {
  registerTap(nowMs?: number): void;
  cancel(): void;
  getPendingCount(): number;
}

/**
 * Debounced multi-tap recognizer that accurately distinguishes 2, 3, 4, and 5+
 * taps without prematurely firing a double-tap during triple/quadruple taps.
 */
export function createMultiTapRecognizer(params: {
  windowMs?: number;
  onResolve: (level: ReactionLevel, tapCount: number) => void;
  onSingleTap?: () => void;
}): MultiTapRecognizer {
  const windowMs = Math.max(150, params.windowMs ?? DEFAULT_MULTI_TAP_WINDOW_MS);
  let count = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    registerTap() {
      count += 1;
      clear();
      timer = setTimeout(() => {
        const finalCount = count;
        count = 0;
        timer = null;
        const level = mapTapCountToReactionLevel(finalCount);
        if (level !== null) {
          params.onResolve(level, finalCount);
        } else {
          params.onSingleTap?.();
        }
      }, windowMs);
    },
    cancel() {
      count = 0;
      clear();
    },
    getPendingCount() {
      return count;
    },
  };
}
