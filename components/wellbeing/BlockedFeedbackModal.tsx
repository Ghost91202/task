import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { AppIcon } from './AppIcon';
import { Badge } from '../ui/Badge';
import { useSettingsStore } from '../../stores/settingsStore';
import type { BlockedFeedbackPayload } from '../../modules/digital-wellbeing';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface BlockedFeedbackModalProps {
  feedback: BlockedFeedbackPayload | null;
  onReturnToFocus: () => void;
  onDismiss: () => void;
  onDetails: () => void;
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
  onDismiss,
  onDetails,
  onAllowTemporaryException,
  onEmergencyExit,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!feedback?.endsAt) return;
    const end = feedback.endsAt;
    const tick = () => {
      const time = Date.now();
      if (time >= end) onDismiss();
      else setNow(time);
    };
    const timer = setTimeout(tick, Math.max(0, Math.min(end - Date.now(), 15000)));
    return () => clearTimeout(timer);
  }, [feedback, onDismiss, now]);
  if (!feedback) return null;
  const style = feedback.style ?? 'Calm';
  const night = style === 'Night';
  const accent = night ? '#C4B5FD' : style === 'Playful' ? '#B9673F' : style === 'Deep Focus' ? '#447AA5' : colors.accent;
  const titleColor = night ? '#F1F5FF' : colors.text;
  const textColor = night ? '#CDDAF2' : colors.textSecondary;
  const remaining = feedback.endsAt ? Math.min(feedback.remainingMillis, feedback.endsAt - now) : feedback.remainingMillis;

  return (
    <Modal
      visible={Boolean( feedback )}
      transparent
      animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
      onRequestClose={onDismiss}
    >
      <ScrollView style={{ backgroundColor: colors.overlay }} contentContainerStyle={styles.overlay}>
        <Card variant="elevated" style={[styles.card, { backgroundColor: night ? '#192239' : colors.surface,
          borderColor: style === 'Deep Focus' ? accent : colors.borderSubtle }]}>
          {style !== 'Minimal' && (
            <View style={[styles.iconCircle, { backgroundColor: night ? '#312D52' : colors.accentLight }]}>
              <AppIcon size={42} packageName={feedback.packageName} />
            </View>
          )}
          {style === 'Playful' && <Ionicons name="leaf" color={accent} size={24} />}
          <Badge label={feedback.ruleLabel} color={accent} backgroundColor={night ? '#312D52' : colors.accentLight} />

          <Text style={[ styles.title, { color: titleColor } ]}>
            {feedback.label} is paused
          </Text>

          <Text style={[ styles.reason, { color: textColor } ]}>
            {feedback.reason}
          </Text>

          {style !== 'Minimal' && (
            <Text style={[styles.reason, { color: textColor }]}>
              {style === 'Night' ? 'Give yourself a little space to rest.' :
                style === 'Playful' ? 'One small step at a time. Your progress counts.' :
                style === 'Deep Focus' ? 'Choose one thing to return to.' : 'Take a breath. You can come back later.'}
            </Text>
          )}
          <View style={[ styles.durationPill, { backgroundColor: colors.surfaceSecondary } ]}>
            <Ionicons name="time-outline" size={16} color={colors.textSecondary} />
            <Text style={[ styles.durationText, { color: colors.text, flexShrink: 1 } ]}>
              {feedback.endsAt ? formatRemainingDuration(remaining) + ' · Ends ' +
                new Date(feedback.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Until switched off'}
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              title="Return to Focus"
              onPress={onReturnToFocus}
              icon={<Ionicons name="arrow-back" size={16} color={colors.onAccent} />}
              variant="primary"
              size="md"
            />
            <Button
              title="Request 5m access"
              onPress={() => onAllowTemporaryException( feedback.packageName )}
              variant="secondary"
              size="sm"
            />
            <Button title="View restriction details" onPress={onDetails} variant="outline" size="sm" />
            <Button
              title="Pause Distraction Shield"
              onPress={onEmergencyExit}
              variant="ghost"
              size="sm"
            />
            <Button title="Return to 7ask" onPress={onDismiss} variant="ghost" size="sm" />
          </View>
        </Card>
      </ScrollView>
    </Modal>
  );
};

const styles = StyleSheet.create( {
  overlay: {
    flexGrow: 1,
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

    borderWidth: 1,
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
