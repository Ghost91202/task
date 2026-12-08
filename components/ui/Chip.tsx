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
  onPress: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export const Chip: React.FC<ChipProps> = ( {
  label,
  selected = false,
  onPress,
  icon,
  style,
  accessibilityLabel,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handlePress = () => {
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    onPress();
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
          borderColor: selected ? colors.accent : colors.borderSubtle,
        },
        style,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.label,
          { color: selected ? colors.onAccent : colors.text },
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
