import {AppText as Text} from '../ui/AppText';
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import type { SubjectAnalytics } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { formatDuration } from '../../utils/timeUtils';

interface SubjectPieChartProps {
  data: SubjectAnalytics[];
}

export const SubjectPieChart: React.FC<SubjectPieChartProps> = ({ data }) => {
  const { colors } = useSettingsStore();

  const totalTime = data.reduce((acc, curr) => acc + curr.totalSeconds, 0);

  if (data.length === 0 || totalTime === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          No subject study data recorded yet
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Segmented Bar Visualization */}
      <View style={[styles.segmentedBar, { backgroundColor: colors.surfaceSecondary }]}>
        {data.map((item) => {
          if (item.totalSeconds <= 0) return null;
          return (
            <View
              key={item.subject.id}
              style={[
                styles.segment,
                {
                  flex: item.totalSeconds,
                  backgroundColor: item.subject.color,
                },
              ]}
            />
          );
        })}
      </View>

      {/* Legend & Details */}
      <View style={styles.legendContainer}>
        {data.map((item) => (
          <View key={item.subject.id} style={styles.legendRow}>
            <View style={styles.legendLeft}>
              <View
                style={[styles.colorDot, { backgroundColor: item.subject.color }]}
              />
              <Text style={[styles.subjectName, { color: colors.text }]}>
                {item.subject.icon ? `${item.subject.icon} ` : ''}
                {item.subject.name}
              </Text>
            </View>

            <View style={styles.legendRight}>
              <Text style={[styles.subjectDuration, { color: colors.textSecondary }]}>
                {formatDuration(item.totalSeconds)}
              </Text>
              <Text style={[styles.subjectPercent, { color: colors.textTertiary }]}>
                {item.percentage}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: Spacing.xs,
  },
  emptyContainer: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: Typography.fontSize.sm,
  },
  segmentedBar: {
    height: 14,
    borderRadius: BorderRadius.full,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: Spacing.base,
  },
  segment: {
    height: '100%',
  },
  legendContainer: {
    gap: Spacing.sm,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: Spacing.sm,
  },
  subjectName: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
  },
  legendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  subjectDuration: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  subjectPercent: {
    fontSize: Typography.fontSize.xs,
    width: 32,
    textAlign: 'right',
  },
});
