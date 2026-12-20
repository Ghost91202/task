import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AppText as Text } from '../ui/AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import type { WeeklyData } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { formatMinutes } from '../../utils/timeUtils';
import { getCurrentLocalDate } from '../../utils/dateUtils';

interface WeeklyBarChartProps {
  data: WeeklyData[];
  targetMinutesPerDay?: number;
  showTargetLine?: boolean;
}

const MAX_BAR_HEIGHT = 82;

function AnimatedBar({
  targetHeight,
  color,
  isSelected,
  accentColor,
}: {
  targetHeight: number;
  color: string;
  isSelected: boolean;
  accentColor: string;
}) {
  const reduceMotion = useReducedMotion();
  const height = useSharedValue(reduceMotion ? targetHeight : 0);

  useEffect(() => {
    height.set(
      reduceMotion ? targetHeight : withTiming(targetHeight, { duration: 360 })
    );
  }, [height, reduceMotion, targetHeight]);

  const barStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <Animated.View
      style={[
        styles.bar,
        {
          backgroundColor: isSelected ? accentColor : color,
          opacity: isSelected ? 1 : 0.92,
        },
        barStyle,
      ]}
    />
  );
}

export const WeeklyBarChart: React.FC<WeeklyBarChartProps> = ({
  data,
  targetMinutesPerDay = 120,
  showTargetLine = true,
}) => {
  const { colors } = useSettingsStore();
  const reduceMotion = useReducedMotion();
  const todayKey = getCurrentLocalDate();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const maxMinutes = Math.max(
    ...data.map((d) => d.minutes),
    showTargetLine ? targetMinutesPerDay : 0,
    60
  );

  const activeItem = data.find((d) => d.date === selectedDate) ?? null;

  return (
    <View style={styles.container}>
      {/* Interactive tap tooltip */}
      <View style={styles.tooltipSlot}>
        {activeItem ? (
          <Animated.View
            key={activeItem.date}
            entering={reduceMotion ? undefined : FadeIn.duration(140)}
            style={[
              styles.tooltipPill,
              { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.tooltipDay, { color: colors.text }]}>
              {activeItem.day}
            </Text>
            <Text tabularNums style={[styles.tooltipVal, { color: colors.accent }]}>
              {activeItem.minutes > 0 ? formatMinutes(activeItem.minutes) : '0m'}
            </Text>
            {showTargetLine && (
              <Text style={[styles.tooltipMeta, { color: colors.textSecondary }]}>
                {activeItem.minutes >= targetMinutesPerDay ? '· Goal hit' : `· Goal ${formatMinutes(targetMinutesPerDay)}`}
              </Text>
            )}
          </Animated.View>
        ) : (
          <Text style={[styles.hintText, { color: colors.textTertiary }]}>
            Tap a bar to inspect
          </Text>
        )}
      </View>

      <View style={styles.chartArea}>
        {showTargetLine && (
          <View
            pointerEvents="none"
            style={[
              styles.targetLine,
              {
                bottom: 24 + (targetMinutesPerDay / maxMinutes) * MAX_BAR_HEIGHT,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.targetLabel, { color: colors.textTertiary }]}>
              Goal {formatMinutes(targetMinutesPerDay)}
            </Text>
          </View>
        )}

        <View style={styles.barsContainer}>
          {data.map((item) => {
            const barHeight =
              item.minutes > 0
                ? Math.max(6, (item.minutes / maxMinutes) * MAX_BAR_HEIGHT)
                : 3;
            const isGoalMet = showTargetLine && item.minutes >= targetMinutesPerDay;
            const isToday = item.date === todayKey;
            const isSelected = selectedDate === item.date;

            const fillColor = isToday && item.minutes > 0
              ? colors.highlight
              : isGoalMet
                ? colors.accent
                : item.minutes > 0
                  ? colors.accentMuted
                  : colors.surfaceSecondary;

            return (
              <TouchableOpacity
                key={item.date}
                activeOpacity={0.75}
                onPress={() =>
                  setSelectedDate((prev) => (prev === item.date ? null : item.date))
                }
                accessibilityRole="button"
                accessibilityLabel={`${item.day}: ${formatMinutes(item.minutes)}`}
                accessibilityState={{ selected: isSelected }}
                style={styles.barColumn}
              >
                <View style={styles.barTrack}>
                  <AnimatedBar
                    targetHeight={barHeight}
                    color={fillColor}
                    isSelected={isSelected}
                    accentColor={colors.accent}
                  />
                </View>

                <Text
                  numberOfLines={1}
                  style={[
                    styles.dayLabel,
                    {
                      color: isSelected || isToday ? colors.accent : colors.textSecondary,
                      fontWeight: isSelected || isToday ? '700' : '500',
                    },
                  ]}
                >
                  {item.day}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 6,
  },
  tooltipSlot: {
    minHeight: 26,
    justifyContent: 'center',
  },
  tooltipPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
  },
  tooltipDay: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  tooltipVal: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '800',
  },
  tooltipMeta: {
    fontSize: Typography.fontSize.xs,
  },
  hintText: {
    fontSize: 11,
    fontWeight: '500',
  },
  chartArea: {
    height: MAX_BAR_HEIGHT + 34,
    justifyContent: 'flex-end',
    position: 'relative',
  },
  targetLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    zIndex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  targetLabel: {
    fontSize: 10,
    position: 'absolute',
    right: 0,
    top: -14,
  },
  barsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: MAX_BAR_HEIGHT + 24,
    zIndex: 2,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  barTrack: {
    width: 24,
    height: MAX_BAR_HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    borderRadius: BorderRadius.full,
  },
  dayLabel: {
    fontSize: 11,
    marginTop: 6,
    height: 16,
  },
});
