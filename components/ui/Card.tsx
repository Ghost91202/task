import React from 'react';
import { View, StyleSheet, type ViewProps, type ViewStyle, type StyleProp } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';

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
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
          elevation: 2,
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
