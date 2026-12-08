import {AppText as Text} from '../ui/AppText';
import React from 'react';
import { View, StyleSheet } from 'react-native';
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

const MAX_BAR_HEIGHT = 130;

export const WeeklyBarChart: React.FC<WeeklyBarChartProps> = ( {
  data,
  targetMinutesPerDay = 120,
  showTargetLine = true,
} ) => {
  const { colors } = useSettingsStore();
  const todayKey = getCurrentLocalDate();

  const maxMinutes = Math.max( ...data.map( ( d ) => d.minutes ), showTargetLine ? targetMinutesPerDay : 0, 60 );

  return (
    <View style={styles.container}>
      {/* Target reference line */}
      <View style={styles.chartArea}>
        {showTargetLine && (
          <View
            style={[
              styles.targetLine,
              {
                bottom: ( targetMinutesPerDay / maxMinutes ) * MAX_BAR_HEIGHT,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[ styles.targetLabel, { color: colors.textTertiary } ]}>
              Goal {formatMinutes( targetMinutesPerDay )}
            </Text>
          </View>
        )}

        {/* Bars */}
        <View style={styles.barsContainer}>
          {data.map( ( item ) => {
            const barHeight = item.minutes > 0 ? Math.max( 4, ( item.minutes / maxMinutes ) * MAX_BAR_HEIGHT ) : 0;
            const isGoalMet = showTargetLine && item.minutes >= targetMinutesPerDay;
            const isToday = item.date === todayKey;

            return (
              <View key={item.date} style={styles.barColumn}>
                <Text
                  style={[
                    styles.minutesValue,
                    {
                      color: item.minutes > 0 ? colors.textSecondary : 'transparent',
                    },
                  ]}
                >
                  {item.minutes > 0 ? formatMinutes( item.minutes ) : ''}
                </Text>

                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: barHeight,
                        backgroundColor: isGoalMet
                          ? colors.accent
                          : item.minutes > 0
                            ? colors.accentMuted
                            : colors.surfaceSecondary,
                      },
                    ]}
                  />
                </View>

                <Text
                  style={[
                    styles.dayLabel,
                    {
                      color: isToday ? colors.accent : colors.textSecondary,
                      fontWeight: isToday ? '700' : '500',
                    },
                  ]}
                >
                  {item.day}
                </Text>
              </View>
            );
          } )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    width: '100%',
    paddingVertical: Spacing.sm,
  },
  chartArea: {
    height: MAX_BAR_HEIGHT + 50,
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
    fontSize: Typography.fontSize.xs - 1,
    position: 'absolute',
    right: 0,
    top: -14,
  },
  barsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: MAX_BAR_HEIGHT + 30,
    zIndex: 2,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  minutesValue: {
    fontSize: 9,
    fontWeight: '500',
    marginBottom: 4,
    height: 12,
  },
  barTrack: {
    width: 22,
    height: MAX_BAR_HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    borderRadius: BorderRadius.sm,
  },
  dayLabel: {
    fontSize: Typography.fontSize.xs,
    marginTop: Spacing.xs,
  },
} );
