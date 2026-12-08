import React, { useEffect } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { create } from 'zustand';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import { Shadows } from '../../theme/shadows';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

interface ToastState {
  visible: boolean;
  message: string;
  variant: ToastVariant;
  show: ( message: string, variant?: ToastVariant, durationMs?: number ) => void;
  hide: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastState>( ( set ) => ( {
  visible: false,
  message: '',
  variant: 'info',
  show: ( message, variant = 'info', durationMs = 3000 ) => {
    if ( toastTimer ) clearTimeout( toastTimer );
    set( { visible: true, message, variant } );
    toastTimer = setTimeout( () => {
      set( { visible: false } );
    }, durationMs );
  },
  hide: () => {
    if ( toastTimer ) clearTimeout( toastTimer );
    set( { visible: false } );
  },
} ) );

export const ToastHost: React.FC = () => {
  const { visible, message, variant, hide } = useToastStore();
  const { colors } = useSettingsStore();

  useEffect( () => () => {
    if ( toastTimer ) clearTimeout( toastTimer );
  }, [] );

  if ( !visible ) return null;

  const iconName = variant === 'success'
    ? 'checkmark-circle'
    : variant === 'error'
      ? 'alert-circle'
      : variant === 'warning'
        ? 'warning'
        : 'information-circle';

  const tintColor = variant === 'success'
    ? colors.success
    : variant === 'error'
      ? colors.danger
      : variant === 'warning'
        ? colors.warning
        : colors.accent;

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={hide}
        accessibilityRole="alert"
        style={[
          styles.toast,
          {
            backgroundColor: colors.elevatedSurface,
            borderColor: tintColor,
            shadowColor: colors.shadow,
          },
          Shadows.lg,
        ]}
      >
        <Ionicons name={iconName} size={20} color={tintColor} />
        <Text style={[ styles.message, { color: colors.text } ]} numberOfLines={3}>
          {message}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create( {
  wrapper: {
    position: 'absolute',
    top: 56,
    left: Spacing.base,
    right: Spacing.base,
    zIndex: 9999,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  message: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    lineHeight: 18,
  },
} );
