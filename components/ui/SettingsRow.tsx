import React from 'react';
import { Switch, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface SettingsRowProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  value?: boolean;
  onValueChange?: ( next: boolean ) => void;
  onPress?: () => void;
  disabled?: boolean;
  trailingText?: string;
  danger?: boolean;
}

export const SettingsRow: React.FC<SettingsRowProps> = ( {
  title,
  subtitle,
  icon,
  value,
  onValueChange,
  onPress,
  disabled = false,
  trailingText,
  danger = false,
} ) => {
  const { colors } = useSettingsStore();

  const inner = (
    <View style={[ styles.row, { opacity: disabled ? 0.55 : 1 } ]}>
      {icon ? (
        <View style={[ styles.iconBox, { backgroundColor: danger ? colors.dangerLight : colors.accentLight } ]}>
          <Ionicons name={icon} size={18} color={danger ? colors.danger : colors.accent} />
        </View>
      ) : null}
      <View style={styles.copy}>
        <Text style={[ styles.title, { color: danger ? colors.danger : colors.text } ]}>{title}</Text>
        {subtitle ? (
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>{subtitle}</Text>
        ) : null}
      </View>
      {typeof value === 'boolean' && onValueChange ? (
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
          trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
          accessibilityLabel={title}
        />
      ) : (
        <View style={styles.trailing}>
          {trailingText ? (
            <Text style={[ styles.trailingText, { color: colors.textSecondary } ]}>{trailingText}</Text>
          ) : null}
          {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} /> : null}
        </View>
      )}
    </View>
  );

  if ( onPress ) {
    return (
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={title}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return inner;
};

const styles = StyleSheet.create( {
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
    lineHeight: 16,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trailingText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
} );
