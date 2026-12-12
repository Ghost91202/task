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

export interface ToastAction {
  label: string;
  onPress: () => void | Promise<void>;
}

interface ToastState {
  visible: boolean;
  message: string;
  variant: ToastVariant;
  action: ToastAction | null;
  show: ( message: string, variant?: ToastVariant, durationMs?: number, action?: ToastAction ) => void;
  hide: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastState>( ( set ) => ( {
  visible: false,
  message: '',
  variant: 'info',
  action: null,
  show: ( message, variant = 'info', durationMs = 3500, action ) => {
    if ( toastTimer ) clearTimeout( toastTimer );
    const effectiveDuration = action ? Math.max( durationMs, 5000 ) : durationMs;
    set( { visible: true, message, variant, action: action ?? null } );
    toastTimer = setTimeout( () => {
      set( { visible: false, action: null } );
    }, effectiveDuration );
  },
  hide: () => {
    if ( toastTimer ) clearTimeout( toastTimer );
    set( { visible: false, action: null } );
  },
} ) );

export const ToastHost: React.FC = () => {
  const { visible, message, variant, action, hide } = useToastStore();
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
      <View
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
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={hide}
          style={styles.messageBtn}
          accessibilityRole="button"
          accessibilityLabel={message}
        >
          <Ionicons name={iconName} size={20} color={tintColor} />
          <Text style={[ styles.message, { color: colors.text } ]} numberOfLines={3}>
            {message}
          </Text>
        </TouchableOpacity>
        {action ? (
          <TouchableOpacity
            onPress={() => {
              const fn = action.onPress;
              hide();
              void fn();
            }}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={[ styles.actionBtn, { backgroundColor: colors.accentLight } ]}
          >
            <Text style={[ styles.actionLabel, { color: colors.accent } ]}>
              {action.label}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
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
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: 48,
  },
  messageBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 4,
  },
  message: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    lineHeight: 18,
  },
  actionBtn: {
    paddingHorizontal: Spacing.md,
    minHeight: 36,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
} );
