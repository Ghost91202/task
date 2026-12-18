// Centralized Motion & Haptics System
// Canonical durations: 120 / 200 / 320 / 480ms, 40ms list stagger, GPU-only (transform + opacity).
// Always respects OS Reduce Motion and in-app Comfort mode.

export type MotionProfile = 'minimal' | 'balanced' | 'expressive';

export interface MotionDurations {
  micro: number;
  standard: number;
  sheet: number;
  celebration: number;
}

export const LIST_STAGGER_MS = 40;

export const HAPTIC_MAP = {
  tap: 'selection',
  success: 'notification_success',
  warning: 'notification_warning',
  sessionEnd: 'impact_medium',
} as const;

export const MOTION_PROFILES: Record<
  MotionProfile,
  {
    name: string;
    description: string;
    durations: MotionDurations;
    springDamping: number;
    springStiffness: number;
    staggerMs: number;
    enableEntrance: boolean;
    enableCelebrations: boolean;
  }
> = {
  minimal: {
    name: 'Minimal',
    description: 'Immediate transitions, no decorative motion',
    durations: {
      micro: 60,
      standard: 120,
      sheet: 160,
      celebration: 180,
    },
    springDamping: 26,
    springStiffness: 320,
    staggerMs: 0,
    enableEntrance: false,
    enableCelebrations: false,
  },
  balanced: {
    name: 'Balanced',
    description: 'Calm micro-interactions and smooth progress (120/200/320/480ms)',
    durations: {
      micro: 120,
      standard: 200,
      sheet: 320,
      celebration: 480,
    },
    springDamping: 18,
    springStiffness: 220,
    staggerMs: LIST_STAGGER_MS,
    enableEntrance: true,
    enableCelebrations: true,
  },
  expressive: {
    name: 'Expressive',
    description: 'Livelier transitions and rich feedback',
    durations: {
      micro: 160,
      standard: 240,
      sheet: 360,
      celebration: 560,
    },
    springDamping: 14,
    springStiffness: 180,
    staggerMs: LIST_STAGGER_MS,
    enableEntrance: true,
    enableCelebrations: true,
  },
};

export function getMotionConfig(profile: MotionProfile, reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      ...MOTION_PROFILES.minimal,
      durations: { micro: 0, standard: 0, sheet: 0, celebration: 0 },
      staggerMs: 0,
      enableEntrance: false,
      enableCelebrations: false,
    };
  }
  return MOTION_PROFILES[profile] ?? MOTION_PROFILES.balanced;
}
