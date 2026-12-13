import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BottomSheet } from '../ui/BottomSheet';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface RestrictedSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenAppInfo: () => void;
  onOpenAccessibilitySettings: () => void;
  onCheckPermissionAgain: () => void;
  onContinueWithoutBlocking: () => void;
}

const RECOVERY_STEPS = [
  'Open Android Settings.',
  'Select Apps.',
  'Select 7ask.',
  'Open the top-right menu.',
  'Select Allow restricted settings if available.',
  "Complete Android's confirmation.",
  'Return to Accessibility settings.',
  'Select 7ask App Restrictions.',
  'Enable the service.',
];

export const RestrictedSettingsSheet: React.FC<RestrictedSettingsSheetProps> = ( {
  visible,
  onClose,
  onOpenAppInfo,
  onOpenAccessibilitySettings,
  onCheckPermissionAgain,
  onContinueWithoutBlocking,
} ) => {
  const { colors } = useSettingsStore();
  const [ showInstructions, setShowInstructions ] = useState( true );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Allow 7ask App Restrictions"
      subtitle="Android restricted settings recovery"
    >
      <View style={styles.container}>
        <Card variant="outlined" style={[ styles.noticeCard, { borderColor: colors.warning, backgroundColor: colors.warningLight } ]}>
          <View style={styles.noticeHeader}>
            <Ionicons name="shield-half-outline" size={20} color={colors.warning} />
            <Text style={[ styles.noticeTitle, { color: colors.text } ]}>
              Why Android may block this toggle
            </Text>
          </View>
          <Text style={[ styles.noticeBody, { color: colors.textSecondary } ]}>
            Apps installed outside Google Play may be marked as restricted by Android. If you see
            &ldquo;Controlled by restricted setting&rdquo; or &ldquo;App was denied access&rdquo;,
            Android requires you to allow restricted settings manually in App Info first.
          </Text>
        </Card>

        {showInstructions && (
          <Card variant="outlined" style={styles.stepsCard}>
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
              Setup instructions
            </Text>
            <View style={styles.stepList}>
              {RECOVERY_STEPS.map( ( step, index ) => (
                <View key={step} style={styles.stepRow}>
                  <View style={[ styles.stepBadge, { backgroundColor: colors.accentLight } ]}>
                    <Text style={[ styles.stepNumber, { color: colors.accent } ]}>{index + 1}</Text>
                  </View>
                  <Text style={[ styles.stepText, { color: colors.text } ]}>{step}</Text>
                </View>
              ) )}
            </View>
            <Text style={[ styles.unavailableNote, { color: colors.textSecondary } ]}>
              If &ldquo;Allow restricted settings&rdquo; is not shown or cannot be enabled, Android is
              preventing activation on this device. 7ask remains fully usable for focus timers,
              planning, and study tools without app blocking.
            </Text>
          </Card>
        )}

        <View style={styles.actions}>
          <Button
            title="Open App Info"
            onPress={onOpenAppInfo}
            variant="primary"
            size="md"
          />
          <Button
            title="Open Accessibility Settings"
            onPress={onOpenAccessibilitySettings}
            variant="outline"
            size="md"
          />
          <Button
            title="Check Permission Again"
            onPress={onCheckPermissionAgain}
            variant="outline"
            size="md"
          />
          <Button
            title={showInstructions ? 'Hide Setup Instructions' : 'View Setup Instructions'}
            onPress={() => setShowInstructions( ( prev ) => !prev )}
            variant="ghost"
            size="sm"
          />
          <Button
            title="Continue Without App Blocking"
            onPress={onContinueWithoutBlocking}
            variant="ghost"
            size="sm"
          />
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  container: {
    gap: Spacing.md,
    paddingBottom: Spacing.md,
  },
  noticeCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    gap: Spacing.xs,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  noticeTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  noticeBody: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
  },
  stepsCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
  },
  stepList: {
    gap: Spacing.sm,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  stepText: {
    fontSize: Typography.fontSize.sm,
    flex: 1,
    lineHeight: 20,
  },
  unavailableNote: {
    fontSize: Typography.fontSize.xs,
    marginTop: Spacing.xs,
    lineHeight: 18,
  },
  actions: {
    gap: Spacing.sm,
  },
} );
