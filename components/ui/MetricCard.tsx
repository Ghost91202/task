import {AppText as Text} from './AppText';
import React from 'react';
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from './Card';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface MetricCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  trend?: {
    value: string;
    positive?: boolean;
  };
  style?: StyleProp<ViewStyle>;
}

export const MetricCard: React.FC<MetricCardProps> = ( {
  label,
  value,
  subtitle,
  icon,
  iconColor,
  trend,
  style,
} ) => {
  const { colors } = useSettingsStore();

  return (
    <Card style={[ styles.card, style ]} variant="outlined">
      <View style={styles.header}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]} numberOfLines={1}>
          {label}
        </Text>
        {icon && (
          <View
            style={[
              styles.iconWrapper,
              { backgroundColor: colors.surfaceSecondary },
            ]}
          >
            <Ionicons
              name={icon}
              size={16}
              color={iconColor || colors.accent}
            />
          </View>
        )}
      </View>
      <Text style={[ styles.value, { color: colors.text } ]} numberOfLines={1}>
        {value}
      </Text>
      {( subtitle || trend ) && (
        <View style={styles.footer}>
          {trend && (
            <View
              style={[
                styles.trendBadge,
                {
                  backgroundColor: trend.positive
                    ? colors.successLight
                    : colors.surfaceSecondary,
                },
              ]}
            >
              <Ionicons
                name={trend.positive ? 'arrow-up' : 'arrow-down'}
                size={11}
                color={trend.positive ? colors.success : colors.textSecondary}
              />
              <Text
                style={[
                  styles.trendText,
                  {
                    color: trend.positive ? colors.success : colors.textSecondary,
                  },
                ]}
              >
                {trend.value}
              </Text>
            </View>
          )}
          {subtitle && (
            <Text
              style={[ styles.subtitle, { color: colors.textTertiary } ]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          )}
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create( {
  card: {
    flex: 1,
    minWidth: 140,
    padding: Spacing.base,
    borderRadius: BorderRadius.xl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  iconWrapper: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginVertical: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
    gap: 2,
  },
  trendText: {
    fontSize: 10,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    flexShrink: 1,
  },
} );
