import {AppText as Text} from './AppText';
import React from 'react';
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface BadgeProps {
  label: string;
  color?: string;
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
}

export const Badge: React.FC<BadgeProps> = ({ label, color, backgroundColor, style }) => {
  const { colors } = useSettingsStore();

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: backgroundColor || colors.accentLight,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            color: color || colors.accent,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wide,
  },
});
