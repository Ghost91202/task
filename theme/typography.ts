export const Typography = {
  fontFamily: {
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semiBold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
  },
  fontSize: {
    xs: 12,
    sm: 14,
    base: 16,
    md: 18,
    lg: 22,
    xl: 26,
    '2xl': 32,
    '3xl': 40,
    '4xl': 48,
    '5xl': 64,
  },
  lineHeight: {
    tight: 1.2,
    normal: 1.5,
    relaxed: 1.75,
  },
  letterSpacing: {
    tight: 0,
    normal: 0,
    wide: 0.5,
    wider: 1,
    widest: 2,
  },
  /** Apply to timers, counters, and metrics so digits never jitter. */
  tabularNums: {
    fontVariant: ['tabular-nums'] as ['tabular-nums'],
  },
};
