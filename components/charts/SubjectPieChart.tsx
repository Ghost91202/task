import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { AnimatedProgressFill } from '../motion/MotionPrimitives';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { formatDuration } from '../../utils/timeUtils';

interface SubjectDistributionItem {
  id: string;
  name: string;
  icon?: string;
  color: string;
  totalSeconds: number;
  percentage: number;
}

interface SubjectPieChartProps {
  data: SubjectDistributionItem[];
}

export const SubjectPieChart: React.FC<SubjectPieChartProps> = ( { data } ) => {
  const { colors } = useSettingsStore();

  const totalTime = data.reduce( ( acc, curr ) => acc + curr.totalSeconds, 0 );

  if ( data.length === 0 || totalTime === 0 ) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={[ styles.emptyText, { color: colors.textSecondary } ]}>
          No subject study data recorded yet
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Segmented Share Bar */}
      <View style={[ styles.segmentedBar, { backgroundColor: colors.surfaceSecondary } ]}>
        {data.map( ( item ) => {
          if ( item.totalSeconds <= 0 ) return null;
          return (
            <View
              key={item.id}
              style={[
                styles.segment,
                {
                  flex: item.totalSeconds,
                  backgroundColor: item.color,
                },
              ]}
            />
          );
        } )}
      </View>

      {/* Legend with animated individual mini-bars */}
      <View style={styles.legendContainer}>
        {data.map( ( item ) => (
          <View key={item.id} style={styles.legendBlock}>
            <View style={styles.legendRow}>
              <View style={styles.legendLeft}>
                <View
                  style={[ styles.colorDot, { backgroundColor: item.color } ]}
                />
                <Text
                  numberOfLines={1}
                  style={[ styles.subjectName, { color: colors.text } ]}
                >
                  {item.icon ? `${ item.icon } ` : ''}
                  {item.name}
                </Text>
              </View>

              <View style={styles.legendRight}>
                <Text tabularNums style={[ styles.subjectDuration, { color: colors.text } ]}>
                  {formatDuration( item.totalSeconds )}
                </Text>
                <Text tabularNums style={[ styles.subjectPercent, { color: colors.textTertiary } ]}>
                  {item.percentage}%
                </Text>
              </View>
            </View>
            <AnimatedProgressFill
              progress={totalTime > 0 ? item.totalSeconds / totalTime : 0}
              height={4}
              color={item.color}
              trackColor={colors.surfaceSecondary}
            />
          </View>
        ) )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    width: '100%',
    paddingVertical: Spacing.xs,
    gap: Spacing.md,
  },
  emptyContainer: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: Typography.fontSize.sm,
  },
  segmentedBar: {
    height: 12,
    borderRadius: BorderRadius.full,
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 2,
  },
  segment: {
    height: '100%',
    borderRadius: 2,
  },
  legendContainer: {
    gap: Spacing.sm + 2,
  },
  legendBlock: {
    gap: 5,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  legendLeft: {
    flex: 1,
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
    flex: 1,
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  legendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  subjectDuration: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  subjectPercent: {
    fontSize: Typography.fontSize.xs,
    width: 34,
    textAlign: 'right',
  },
} );
