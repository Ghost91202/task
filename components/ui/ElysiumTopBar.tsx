import React from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { isDigitalWellbeingModuleAvailable } from '../../modules/digital-wellbeing';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { useResponsiveLayout } from './ResponsiveLayout';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ElysiumTopBarProps {
  /** Optional override label for the shield status pill. */
  shieldLabel?: string;
  /** Optional extra right-side control rendered before the profile button. */
  rightExtra?: React.ReactNode;
}

export const ElysiumTopBar: React.FC<ElysiumTopBarProps> = ({ shieldLabel, rightExtra }) => {
  const router = useRouter();
  const colors = useSettingsStore((s) => s.colors);
  const { isNarrow } = useResponsiveLayout();
  const timerStatus = useTimerStore((s) => s.status);
  const strictFocusEnabled = useTimerStore((s) => s.strictFocusEnabled);
  const nativeShieldAvailable = Platform.OS === 'android' && isDigitalWellbeingModuleAvailable;
  const isActive =
    strictFocusEnabled && (timerStatus === 'running' || timerStatus === 'paused');

  const statusText =
    shieldLabel ??
    (isActive
      ? nativeShieldAvailable
        ? 'Shield active'
        : 'Focus active'
      : nativeShieldAvailable
        ? 'Shield ready'
        : 'Timers ready');

  return (
    <View style={styles.bar}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="7ask Home"
        activeOpacity={0.75}
        onPress={() => router.navigate('/(tabs)' as never)}
        style={styles.brand}
      >
        <View style={[styles.leafBadge, { backgroundColor: colors.accentLight }]}>
          <Ionicons name="leaf" size={14} color={colors.accent} />
        </View>
        <Text style={[styles.brandText, { color: colors.text }]}>7ask</Text>
      </TouchableOpacity>

      <View style={styles.right}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={statusText}
          activeOpacity={0.8}
          onPress={() => router.push('/(tabs)/timer?view=wellbeing' as never)}
          style={[
            styles.shieldPill,
            {
              backgroundColor: isActive ? colors.accentLight : colors.surface,
            },
          ]}
        >
          <Ionicons
            name={isActive ? 'shield-checkmark' : 'shield-outline'}
            size={13}
            color={isActive ? colors.accent : colors.textSecondary}
          />
          {!isNarrow && (
            <Text
              style={[
                styles.shieldText,
                { color: isActive ? colors.accent : colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {statusText}
            </Text>
          )}
        </TouchableOpacity>

        {rightExtra}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          activeOpacity={0.8}
          onPress={() => router.push('/profile' as never)}
          style={[
            styles.profileBtn,
            {
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Ionicons name="person-outline" size={16} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 6,
    gap: Spacing.xs,
    width: '100%',
    minWidth: 0,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    flexShrink: 1,
    minWidth: 0,
  },
  leafBadge: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.full,
  },
  shieldText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  profileBtn: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
