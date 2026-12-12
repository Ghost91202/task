import React from 'react';
import { TouchableOpacity, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ChipProps {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  variant?: 'default' | 'success' | 'error';
  onPress: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export const Chip: React.FC<ChipProps> = ( {
  label,
  selected = false,
  disabled = false,
  variant = 'default',
  onPress,
  icon,
  style,
  accessibilityLabel,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handlePress = () => {
    if ( disabled ) return;
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    onPress();
  };

  const bg = selected
    ? variant === 'error'
      ? colors.danger
      : variant === 'success'
        ? colors.success
        : colors.accent
    : variant === 'error'
      ? colors.dangerLight
      : variant === 'success'
        ? colors.successLight
        : colors.surfaceSecondary;

  const border = selected
    ? bg
    : variant === 'error'
      ? colors.danger
      : variant === 'success'
        ? colors.success
        : colors.borderSubtle;

  const fg = selected
    ? colors.onAccent
    : variant === 'error'
      ? colors.danger
      : variant === 'success'
        ? colors.success
        : colors.text;

  return (
    <TouchableOpacity
      onPress={handlePress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.chip,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: disabled ? 0.48 : 1,
        },
        style,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.label,
          { color: fg },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create( {
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
} );
