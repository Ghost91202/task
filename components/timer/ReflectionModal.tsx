import { AppText as Text } from '../ui/AppText';
import { CompanionAvatar } from '../avatar/CompanionAvatar';
import React, { useState } from 'react';
import {
  Modal,
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface ReflectionModalProps {
  visible: boolean;
  onDismiss: () => void;
  onSubmit: ( rating: number, accomplishment: string, distractions: string ) => void;
  sessionDurationSeconds: number;
  subjectName?: string | null;
  taskTitle?: string | null;
  hasLinkedTask?: boolean;
  taskCompleted?: boolean;
  onCompleteLinkedTask?: () => void;
  onTakeBreak?: () => void;
  onStartAnother?: () => void;
  onOpenPlanner?: () => void;
  recommendedBreakMinutes?: number;
}

export const ReflectionModal: React.FC<ReflectionModalProps> = ( {
  visible,
  onDismiss,
  onSubmit,
  sessionDurationSeconds,
  subjectName,
  taskTitle,
  hasLinkedTask = false,
  taskCompleted = false,
  onCompleteLinkedTask,
  onTakeBreak,
  onStartAnother,
  onOpenPlanner,
  recommendedBreakMinutes = 5,
} ) => {
  const reducedMotion = useSettingsStore( ( state ) => state.reducedMotion || state.systemReducedMotion );
  const { colors, avatarEnabled, avatarId } = useSettingsStore();
  const [ rating, setRating ] = useState<number>( 5 );
  const [ accomplishment, setAccomplishment ] = useState( '' );
  const [ distractions, setDistractions ] = useState( '' );

  const durationMinutes = Math.max( 1, Math.round( sessionDurationSeconds / 60 ) );


  const handleSubmit = () => {
    onSubmit( rating, accomplishment, distractions );
    setAccomplishment( '' );
    setDistractions( '' );
    setRating( 5 );
  };

  const handleDismiss = () => {
    setAccomplishment( '' );
    setDistractions( '' );
    setRating( 5 );
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[ styles.overlay, { backgroundColor: colors.overlay } ]}
      >
        <View style={[ styles.container, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, borderRadius: BorderRadius['2xl'] } ]}>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: colors.accentLight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: Spacing.sm,
                }}
              >
                <Ionicons name="checkmark" size={28} color={colors.accent} />
              </View>
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.4, marginBottom: 4 }}>
                Deep Work Complete
              </Text>
              <Text style={[ styles.title, { color: colors.text, fontSize: 28, fontWeight: '800' } ]} tabularNums>
                {sessionDurationSeconds < 60 ? `${sessionDurationSeconds}s` : `${durationMinutes}m 00s`}
              </Text>
              <Text style={[ styles.subtitle, { color: colors.textSecondary, marginTop: 4 } ]}>
                {taskTitle ? taskTitle : subjectName ? subjectName : 'Focused study session'}
                {taskTitle && subjectName ? ` · ${ subjectName }` : ''}
              </Text>
              {visible && avatarEnabled ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: Spacing.sm,
                    marginTop: Spacing.md,
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.sm,
                    borderRadius: BorderRadius.lg,
                    backgroundColor: colors.surfaceSecondary,
                    width: '100%',
                  }}
                >
                  <CompanionAvatar personaId={avatarId} state="celebrating" size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.highlight }}>
                      Session milestone logged
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>
                      Take a restorative pause before your next block.
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>

            {hasLinkedTask && !taskCompleted && onCompleteLinkedTask ? (
              <Button
                title="Mark linked task complete"
                onPress={onCompleteLinkedTask}
                variant="secondary"
                size="sm"
                style={{ marginBottom: Spacing.md }}
              />
            ) : null}

            <Text style={[ styles.label, { color: colors.text } ]}>
              How productive was this session?
            </Text>
            <View style={styles.ratingRow}>
              {[ 1, 2, 3, 4, 5 ].map( ( val ) => {
                const isSelected = rating === val;
                return (
                  <TouchableOpacity
                    key={val}
                    onPress={() => setRating( val )}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate productivity ${ val } out of 5`}
                    style={[
                      styles.ratingButton,
                      {
                        backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.ratingText,
                        { color: isSelected ? colors.onAccent : colors.text },
                      ]}
                    >
                      {val === 1 ? '😴' : val === 2 ? '😐' : val === 3 ? '🙂' : val === 4 ? '😊' : '🔥'}
                    </Text>
                    <Text
                      style={[
                        styles.ratingNumber,
                        { color: isSelected ? colors.onAccent : colors.textSecondary },
                      ]}
                    >
                      {val}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <Text style={[ styles.label, { color: colors.text, marginTop: Spacing.lg } ]}>
              What did you accomplish?
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              placeholder="e.g. Solved 5 algorithmic problems, read chapter 3..."
              placeholderTextColor={colors.textTertiary}
              value={accomplishment}
              onChangeText={setAccomplishment}
              multiline
              numberOfLines={2}
            />

            <Text style={[ styles.label, { color: colors.text, marginTop: Spacing.md } ]}>
              What distracted you? (Optional)
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              placeholder="e.g. Phone notifications, wandering thoughts..."
              placeholderTextColor={colors.textTertiary}
              value={distractions}
              onChangeText={setDistractions}
            />

            <View style={styles.actions}>
              <Button
                title="Save Reflection"
                onPress={handleSubmit}
                variant="primary"
                size="md"
              />
              <View style={styles.quickFollowRow}>
                {onTakeBreak ? (
                  <Button
                    title={`Break (${ recommendedBreakMinutes }m)`}
                    onPress={onTakeBreak}
                    variant="outline"
                    size="sm"
                    style={{ flex: 1 }}
                  />
                ) : null}
                {onStartAnother ? (
                  <Button
                    title="Start another"
                    onPress={onStartAnother}
                    variant="outline"
                    size="sm"
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
              <View style={styles.bottomLinks}>
                {onOpenPlanner ? (
                  <Button
                    title="Return to Planner"
                    onPress={onOpenPlanner}
                    variant="ghost"
                    size="sm"
                  />
                ) : null}
                <Button
                  title="Skip"
                  onPress={handleDismiss}
                  variant="ghost"
                  size="sm"
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
  container: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    borderRadius: BorderRadius[ '2xl' ],
    padding: Spacing.xl,
    borderWidth: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  icon: {
    fontSize: 36,
    marginBottom: Spacing.xs,
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
  },
  taskTag: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
  label: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: Spacing.xs,
  },
  ratingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: Spacing.xs,
  },
  ratingButton: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 48,
  },
  ratingText: {
    fontSize: 20,
    marginBottom: 2,
  },
  ratingNumber: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  input: {
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    fontSize: Typography.fontSize.sm,
    borderWidth: 1,
    textAlignVertical: 'top',
  },
  actions: {
    marginTop: Spacing.xl,
    gap: Spacing.sm,
  },
  quickFollowRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  bottomLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.md,
  },
} );
