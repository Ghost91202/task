import React from 'react';
import { Switch, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface CheckboxProps {
  checked: boolean;
  onToggle: () => void;
  label?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ( {
  checked,
  onToggle,
  label,
  disabled = false,
  accessibilityLabel,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handlePress = () => {
    if ( disabled ) return;
    if ( hapticsEnabled ) Haptics.selectionAsync().catch( () => {} );
    onToggle();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityLabel ?? label ?? 'Checkbox'}
      style={[ styles.controlRow, { opacity: disabled ? 0.5 : 1 } ]}
    >
      <View
        style={[
          styles.checkboxBox,
          {
            backgroundColor: checked ? colors.accent : 'transparent',
            borderColor: checked ? colors.accent : colors.border,
          },
        ]}
      >
        {checked ? <Ionicons name="checkmark" size={14} color={colors.onAccent} /> : null}
      </View>
      {label ? (
        <Text style={[ styles.controlLabel, { color: colors.text } ]} numberOfLines={2}>
          {label}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
};

interface RadioOptionProps {
  selected: boolean;
  onSelect: () => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const RadioOption: React.FC<RadioOptionProps> = ( {
  selected,
  onSelect,
  label,
  description,
  disabled = false,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handlePress = () => {
    if ( disabled ) return;
    if ( hapticsEnabled ) Haptics.selectionAsync().catch( () => {} );
    onSelect();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      style={[ styles.radioRow, { opacity: disabled ? 0.5 : 1 } ]}
    >
      <View
        style={[
          styles.radioOuter,
          { borderColor: selected ? colors.accent : colors.border },
        ]}
      >
        {selected ? <View style={[ styles.radioInner, { backgroundColor: colors.accent } ]} /> : null}
      </View>
      <View style={styles.radioCopy}>
        <Text style={[ styles.controlLabel, { color: colors.text } ]}>{label}</Text>
        {description ? (
          <Text style={[ styles.radioDesc, { color: colors.textSecondary } ]}>{description}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

interface ToggleSwitchProps {
  value: boolean;
  onValueChange: ( next: boolean ) => void;
  disabled?: boolean;
  accessibilityLabel: string;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ( {
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handleChange = ( next: boolean ) => {
    if ( disabled ) return;
    if ( hapticsEnabled ) Haptics.selectionAsync().catch( () => {} );
    onValueChange( next );
  };

  return (
    <TouchableOpacity
      onPress={() => handleChange( !value )}
      disabled={disabled}
      activeOpacity={0.85}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={styles.switchTouchWrap}
    >
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={handleChange}
        trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
        thumbColor={value ? colors.onAccent : colors.surface}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create( {
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    gap: Spacing.sm,
    paddingHorizontal: 4,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: BorderRadius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
    flexShrink: 1,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: BorderRadius.full,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: BorderRadius.full,
  },
  radioCopy: {
    flex: 1,
    gap: 2,
  },
  radioDesc: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
  switchTouchWrap: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
} );
