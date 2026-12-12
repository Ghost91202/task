import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { recordSanitizedError } from '../../utils/observability';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface AppErrorBoundaryProps {
  scope?: string;
  children: React.ReactNode;
  compact?: boolean;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false, errorMessage: null };

  static getDerivedStateFromError( error: Error ): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch( error: Error ): void {
    recordSanitizedError( this.props.scope ?? 'app_boundary', error );
  }

  handleRetry = () => {
    this.setState( { hasError: false, errorMessage: null } );
  };

  render() {
    if ( !this.state.hasError ) return this.props.children;
    return (
      <BoundaryFallback
        scope={this.props.scope}
        compact={this.props.compact}
        message={this.state.errorMessage ?? 'Please try reloading this section.'}
        onRetry={this.handleRetry}
      />
    );
  }
}

const BoundaryFallback: React.FC<{
  scope?: string;
  compact?: boolean;
  message: string;
  onRetry: () => void;
}> = ( { scope, compact = false, message, onRetry } ) => {
  const { colors } = useSettingsStore();

  return (
    <View
      style={[
        compact ? styles.compactCard : styles.fullContainer,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
      accessibilityRole="alert"
    >
      <View style={[ styles.iconCircle, { backgroundColor: colors.dangerLight } ]}>
        <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
      </View>
      <Text style={[ styles.title, { color: colors.text } ]}>
        {scope ? `${ scope } paused` : 'Something paused unexpectedly'}
      </Text>
      <Text style={[ styles.body, { color: colors.textSecondary } ]} numberOfLines={3}>
        {message}
      </Text>
      <Button title="Try again" onPress={onRetry} variant="outline" size="sm" />
    </View>
  );
};

const styles = StyleSheet.create( {
  fullContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.sm,
  },
  compactCard: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
    marginVertical: Spacing.sm,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    textAlign: 'center',
  },
  body: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 300,
  },
} );
