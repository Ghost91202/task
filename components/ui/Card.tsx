import React from 'react';
import { View, StyleSheet, type ViewProps, type ViewStyle, type StyleProp } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Shadows } from '../../theme/shadows';

interface CardProps extends ViewProps {
  style?: StyleProp<ViewStyle>;
  variant?: 'elevated' | 'outlined' | 'flat';
}

export const Card: React.FC<CardProps> = ( {
  children,
  style,
  variant = 'outlined',
  ...props
} ) => {
  const { colors } = useSettingsStore();

  const getStyle = (): ViewStyle => {
    switch ( variant ) {
      case 'outlined':
        return {
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        };
      case 'elevated':
        return {
          backgroundColor: colors.elevatedSurface,
          borderWidth: 1,
          borderColor: colors.borderSubtle,
          ...( Shadows.md ?? {} ),
          shadowColor: colors.shadow,
        };
      case 'flat':
        return {
          backgroundColor: colors.surfaceSecondary,
          borderWidth: 0,
        };
    }
  };

  return (
    <View style={[ styles.card, getStyle(), style ]} {...props}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create( {
  card: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.base,
  },
} );
