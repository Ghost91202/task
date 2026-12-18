import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  type PermissionStatus,
  type WellbeingPermissionDescriptor,
} from '../../services/permissions/wellbeingPermissions';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface PermissionCardProps {
  permission: WellbeingPermissionDescriptor;
  onOpenSettings: () => void;
  onContinueWithout?: () => void;
  continueLabel?: string;
}

function statusIcon(status: PermissionStatus): keyof typeof Ionicons.glyphMap {
  switch (status) {
    case 'granted':
      return 'checkmark-circle';
    case 'denied':
    case 'revoked':
      return 'alert-circle';
    case 'restricted':
      return 'shield-outline';
    case 'unavailable':
      return 'remove-circle-outline';
    default:
      return 'ellipse-outline';
  }
}

export function PermissionCard({
  permission,
  onOpenSettings,
  onContinueWithout,
  continueLabel = 'Continue without',
}: PermissionCardProps) {
  const { colors } = useSettingsStore();

  const statusColor =
    permission.status === 'granted'
      ? colors.success
      : permission.status === 'denied' ||
          permission.status === 'revoked' ||
          permission.status === 'restricted'
        ? colors.warning
        : colors.textSecondary;

  const isUnavailable = permission.status === 'unavailable';
  const isGranted = permission.status === 'granted';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleCol}>
          <Text style={[styles.levelTag, { color: colors.accent }]}>
            Level {permission.level}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>{permission.title}</Text>
        </View>
        <View
          accessibilityLabel={`Status: ${permission.statusLabel}`}
          style={[
            styles.statusBadge,
            {
              backgroundColor: colors.surfaceSecondary,
              borderColor: statusColor,
            },
          ]}
        >
          <Ionicons name={statusIcon(permission.status)} size={13} color={statusColor} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {permission.statusLabel}
          </Text>
        </View>
      </View>

      <Text style={[styles.body, { color: colors.textSecondary }]}>
        {permission.whyNeeded}
      </Text>

      <View style={styles.featureList}>
        {permission.featuresEnabled.map((feature) => (
          <View key={feature} style={styles.featureRow}>
            <Ionicons
              name={isUnavailable ? 'close-outline' : 'checkmark-outline'}
              size={14}
              color={isUnavailable ? colors.textTertiary : colors.accent}
            />
            <Text style={[styles.featureText, { color: colors.text }]}>{feature}</Text>
          </View>
        ))}
      </View>

      <View
        style={[
          styles.privacyBox,
          { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
        ]}
      >
        <Ionicons name="lock-closed-outline" size={13} color={colors.textSecondary} />
        <Text style={[styles.privacyText, { color: colors.textSecondary }]}>
          {permission.privacySummary}
        </Text>
      </View>

      {!!permission.compatibilityNote && (
        <Text style={[styles.compatNote, { color: colors.warning }]}>
          {permission.compatibilityNote}
        </Text>
      )}

      {!isUnavailable && (
        <View style={styles.actions}>
          <View style={styles.primaryAction}>
            <Button
              size="sm"
              variant={isGranted ? 'outline' : 'primary'}
              title={isGranted ? 'Manage in Settings' : 'Open Settings'}
              onPress={onOpenSettings}
            />
          </View>
          {!isGranted && onContinueWithout && (
            <Button
              size="sm"
              variant="ghost"
              title={continueLabel}
              onPress={onContinueWithout}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  levelTag: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  body: {
    fontSize: Typography.fontSize.sm,
    lineHeight: 20,
  },
  featureList: {
    gap: 4,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  featureText: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    lineHeight: 17,
  },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    borderRadius: BorderRadius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.xs + 2,
  },
  privacyText: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
  compatNote: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 17,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  primaryAction: {
    flex: 1,
  },
});
