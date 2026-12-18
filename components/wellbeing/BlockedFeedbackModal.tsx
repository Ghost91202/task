import React from 'react';
import { Modal, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { useSettingsStore } from '../../stores/settingsStore';
import type { BlockedFeedbackPayload } from '../../modules/digital-wellbeing';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface BlockedFeedbackModalProps {
  feedback: BlockedFeedbackPayload | null;
  onReturnToFocus: () => void;
  onAllowTemporaryException: ( packageName: string ) => void;
  onEmergencyExit: () => void;
}

function formatRemainingDuration( remainingMillis: number ): string {
  if ( remainingMillis <= 0 ) return 'Active rule';
  const totalMinutes = Math.ceil( remainingMillis / 60_000 );
  if ( totalMinutes < 60 ) return `${ totalMinutes }m remaining`;
  const hours = Math.floor( totalMinutes / 60 );
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${ hours }h ${ minutes }m remaining` : `${ hours }h remaining`;
}

export const BlockedFeedbackModal: React.FC<BlockedFeedbackModalProps> = ( {
  feedback,
  onReturnToFocus,
  onAllowTemporaryException,
  onEmergencyExit,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  if ( !feedback ) return null;

  return (
    <Modal
      visible={Boolean( feedback )}
      transparent
      animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
      onRequestClose={onReturnToFocus}
    >
      <View style={[ styles.overlay, { backgroundColor: colors.overlay } ]}>
        <Card variant="elevated" style={[ styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
          <View style={[ styles.sageCurve, { backgroundColor: colors.accentLight } ]} />

          <View style={[ styles.iconCircle, { backgroundColor: colors.accentLight } ]}>
            <Ionicons name="shield-checkmark" size={28} color={colors.accent} />
          </View>

          <Badge
            label={feedback.ruleLabel}
            color={colors.accent}
            backgroundColor={colors.accentLight}
          />

          <Text style={[ styles.title, { color: colors.text } ]}>
            {feedback.label} is paused
          </Text>

          <Text style={[ styles.reason, { color: colors.textSecondary } ]}>
            {feedback.reason}
          </Text>

          <View style={[ styles.durationPill, { backgroundColor: colors.surfaceSecondary } ]}>
            <Ionicons name="time-outline" size={16} color={colors.textSecondary} />
            <Text style={[ styles.durationText, { color: colors.text } ]}>
              {formatRemainingDuration( feedback.remainingMillis )}
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              title="Return to Focus"
              onPress={onReturnToFocus}
              variant="primary"
              size="md"
            />
            <Button
              title="Allow 5 min exception"
              onPress={() => onAllowTemporaryException( feedback.packageName )}
              variant="outline"
              size="sm"
            />
            <Button
              title="Pause Distraction Shield"
              onPress={onEmergencyExit}
              variant="ghost"
              size="sm"
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create( {
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: BorderRadius[ '2xl' ],
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
    overflow: 'hidden',
    borderWidth: 1,
  },
  sageCurve: {
    position: 'absolute',
    top: -64,
    right: -48,
    width: 180,
    height: 180,
    borderRadius: 90,
    opacity: 0.45,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
    textAlign: 'center',
  },
  reason: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
  },
  durationText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
} );
