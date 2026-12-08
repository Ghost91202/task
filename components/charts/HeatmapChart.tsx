import {AppText as Text} from '../ui/AppText';
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import { getLast30Days, toISODateString } from '../../utils/timeUtils';
import type { DailyStatistic } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface HeatmapChartProps {
  stats: DailyStatistic[];
}

export const HeatmapChart: React.FC<HeatmapChartProps> = ({ stats }) => {
  const { colors } = useSettingsStore();

  const days30 = getLast30Days();
  const statMap = new Map<string, number>();
  stats.forEach((s) => {
    statMap.set(s.stat_date, s.total_seconds);
  });

  const getIntensityColor = (seconds: number): string => {
    if (seconds === 0) return colors.surfaceSecondary;
    const mins = seconds / 60;
    if (mins < 30) return `${colors.accent}40`; // 25% opacity
    if (mins < 60) return `${colors.accent}70`; // 45% opacity
    if (mins < 120) return `${colors.accent}AA`; // 66% opacity
    return colors.accent; // Full opacity
  };

  return (
    <View style={styles.container}>
      <View style={styles.grid}>
        {days30.map((dateObj) => {
          const dateStr = toISODateString(dateObj);
          const seconds = statMap.get(dateStr) || 0;
          const dayNum = dateObj.getDate();

          return (
            <View
              key={dateStr}
              style={[
                styles.cell,
                {
                  backgroundColor: getIntensityColor(seconds),
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.cellDayText,
                  {
                    color: seconds >= 7200 ? colors.onAccent : seconds >= 1800 ? colors.text : colors.textSecondary,
                  },
                ]}
              >
                {dayNum}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Legend */}
      <View style={styles.legend}>
        <Text style={[styles.legendLabel, { color: colors.textTertiary }]}>Less</Text>
        <View style={[styles.legendBox, { backgroundColor: colors.surfaceSecondary }]} />
        <View style={[styles.legendBox, { backgroundColor: `${colors.accent}40` }]} />
        <View style={[styles.legendBox, { backgroundColor: `${colors.accent}70` }]} />
        <View style={[styles.legendBox, { backgroundColor: `${colors.accent}AA` }]} />
        <View style={[styles.legendBox, { backgroundColor: colors.accent }]} />
        <Text style={[styles.legendLabel, { color: colors.textTertiary }]}>More</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: Spacing.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-start',
  },
  cell: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellDayText: {
    fontSize: 9,
    fontWeight: '500',
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: Spacing.md,
  },
  legendBox: {
    width: 12,
    height: 12,
    borderRadius: 2,
  },
  legendLabel: {
    fontSize: Typography.fontSize.xs - 2,
    marginHorizontal: 2,
  },
});
