import React from 'react';
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export const ErrorState: React.FC<ErrorStateProps> = ( {
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  style,
} ) => {
  const { colors } = useSettingsStore();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.dangerLight,
          borderColor: colors.danger,
        },
        style,
      ]}
    >
      <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
      <Text style={[ styles.title, { color: colors.text } ]}>{title}</Text>
      <Text style={[ styles.message, { color: colors.textSecondary } ]}>{message}</Text>
      {onRetry ? (
        <Button
          title={retryLabel}
          onPress={onRetry}
          variant="outline"
          size="sm"
          style={styles.retryBtn}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryBtn: {
    marginTop: Spacing.sm,
  },
} );
