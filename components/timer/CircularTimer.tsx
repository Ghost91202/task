import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useSettingsStore } from '../../stores/settingsStore';
import { formatSeconds } from '../../utils/timeUtils';
import { Typography } from '../../theme/typography';
import { Spacing } from '../../theme/spacing';

interface CircularTimerProps {
  remainingSeconds: number;
  totalDurationSeconds: number;
  status: 'idle' | 'running' | 'paused' | 'break' | 'completed';
  isBreak?: boolean;
  subjectName?: string;
  subjectColor?: string;
}

const { width } = Dimensions.get('window');
const TIMER_SIZE = Math.min(width - 64, 300);
const STROKE_WIDTH = 12;
const RADIUS = (TIMER_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export const CircularTimer: React.FC<CircularTimerProps> = ({
  remainingSeconds,
  totalDurationSeconds,
  status,
  isBreak = false,
  subjectName,
  subjectColor,
}) => {
  const { colors } = useSettingsStore();

  const progress =
    totalDurationSeconds > 0
      ? (totalDurationSeconds - remainingSeconds) / totalDurationSeconds
      : 0;
  const strokeDashoffset = CIRCUMFERENCE - Math.min(1, Math.max(0, progress)) * CIRCUMFERENCE;

  const ringColor = isBreak ? colors.breakRing : (subjectColor || colors.timerRing);
  const ringBgColor = isBreak ? colors.breakRingBg : colors.timerRingBg;

  const getStatusText = (): string => {
    if (isBreak) return 'REST & RECHARGE';
    switch (status) {
      case 'running':
        return 'DEEP FOCUS';
      case 'paused':
        return 'SESSION PAUSED';
      case 'completed':
        return 'SESSION COMPLETE';
      default:
        return 'READY TO FOCUS';
    }
  };

  return (
    <View style={styles.container}>
      <Svg width={TIMER_SIZE} height={TIMER_SIZE}>
        {/* Background Track */}
        <Circle
          cx={TIMER_SIZE / 2}
          cy={TIMER_SIZE / 2}
          r={RADIUS}
          stroke={ringBgColor}
          strokeWidth={STROKE_WIDTH}
          fill="none"
        />
        {/* Animated Progress Arc */}
        <Circle
          cx={TIMER_SIZE / 2}
          cy={TIMER_SIZE / 2}
          r={RADIUS}
          stroke={ringColor}
          strokeWidth={STROKE_WIDTH}
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${TIMER_SIZE / 2} ${TIMER_SIZE / 2})`}
        />
      </Svg>

      {/* Center content */}
      <View style={styles.centerContainer}>
        {subjectName ? (
          <View
            style={[
              styles.subjectPill,
              { backgroundColor: subjectColor ? `${subjectColor}20` : colors.accentLight },
            ]}
          >
            <View
              style={[
                styles.subjectDot,
                { backgroundColor: subjectColor || colors.accent },
              ]}
            />
            <Text
              style={[
                styles.subjectText,
                { color: subjectColor || colors.accent },
              ]}
              numberOfLines={1}
            >
              {subjectName}
            </Text>
          </View>
        ) : null}

        <Text style={[styles.timerDigits, { color: colors.text }]}>
          {formatSeconds(remainingSeconds)}
        </Text>

        <Text style={[styles.statusText, { color: colors.textSecondary }]}>
          {getStatusText()}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.xl,
  },
  centerContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  timerDigits: {
    fontSize: 54,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    letterSpacing: 2,
    marginVertical: Spacing.xs,
  },
  statusText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.widest,
    textTransform: 'uppercase',
  },
  subjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: 20,
    marginBottom: Spacing.xs,
    maxWidth: 180,
  },
  subjectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  subjectText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
});
