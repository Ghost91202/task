// Centralized Motion System
// Profiles: Minimal, Balanced (Default), Expressive — always respecting OS Reduce Motion.

export type MotionProfile = 'minimal' | 'balanced' | 'expressive';

export interface MotionDurations {
  micro: number;
  standard: number;
  sheet: number;
  celebration: number;
}

export const MOTION_PROFILES: Record<
  MotionProfile,
  {
    name: string;
    description: string;
    durations: MotionDurations;
    springDamping: number;
    springStiffness: number;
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
    enableEntrance: false,
    enableCelebrations: false,
  },
  balanced: {
    name: 'Balanced',
    description: 'Calm micro-interactions and smooth progress',
    durations: {
      micro: 140,
      standard: 220,
      sheet: 300,
      celebration: 420,
    },
    springDamping: 18,
    springStiffness: 220,
    enableEntrance: true,
    enableCelebrations: true,
  },
  expressive: {
    name: 'Expressive',
    description: 'Livelier transitions and rich feedback',
    durations: {
      micro: 180,
      standard: 280,
      sheet: 350,
      celebration: 560,
    },
    springDamping: 14,
    springStiffness: 180,
    enableEntrance: true,
    enableCelebrations: true,
  },
};

export function getMotionConfig( profile: MotionProfile, reducedMotion: boolean ) {
  if ( reducedMotion ) {
    return {
      ...MOTION_PROFILES.minimal,
      durations: { micro: 0, standard: 0, sheet: 0, celebration: 0 },
      enableEntrance: false,
      enableCelebrations: false,
    };
  }
  return MOTION_PROFILES[ profile ] ?? MOTION_PROFILES.balanced;
}
