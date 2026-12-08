import React from 'react';
import { View, TouchableOpacity, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  leftIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ( {
  title,
  subtitle,
  actionLabel,
  onAction,
  leftIcon,
  style,
} ) => {
  const { colors } = useSettingsStore();

  return (
    <View style={[ styles.row, style ]}>
      <View style={styles.titleBlock}>
        <View style={styles.titleLine}>
          {leftIcon}
          <Text style={[ styles.title, { color: colors.text } ]}>{title}</Text>
        </View>
        {subtitle ? (
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>{subtitle}</Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity
          onPress={onAction}
          accessibilityRole="button"
          style={styles.actionBtn}
          hitSlop={8}
        >
          <Text style={[ styles.actionText, { color: colors.accent } ]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  titleBlock: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
    textAlign: 'left',
  },
  actionBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
  },
  actionText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
} );
