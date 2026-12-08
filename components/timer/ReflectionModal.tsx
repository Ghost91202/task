import {AppText as Text} from '../ui/AppText';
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
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface ReflectionModalProps {
  visible: boolean;
  onDismiss: () => void;
  onSubmit: (rating: number, accomplishment: string, distractions: string) => void;
  sessionDurationSeconds: number;
}

export const ReflectionModal: React.FC<ReflectionModalProps> = ({
  visible,
  onDismiss,
  onSubmit,
  sessionDurationSeconds,
}) => {
  const reducedMotion = useSettingsStore(state => state.reducedMotion);
  const { colors } = useSettingsStore();
  const [rating, setRating] = useState<number>(5);
  const [accomplishment, setAccomplishment] = useState('');
  const [distractions, setDistractions] = useState('');

  const durationMinutes = Math.round(sessionDurationSeconds / 60);

  const handleSubmit = () => {
    onSubmit(rating, accomplishment, distractions);
    setAccomplishment('');
    setDistractions('');
    setRating(5);
  };

  const handleDismiss = () => {
    setAccomplishment('');
    setDistractions('');
    setRating(5);
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? "none" : "fade"}
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.overlay, { backgroundColor: colors.overlay }]}
      >
        <View style={[styles.container, { backgroundColor: colors.surface }]}>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.icon}>🎯</Text>
              <Text style={[styles.title, { color: colors.text }]}>
                Session Complete
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                You focused for {durationMinutes} minutes. Take 15 seconds to reflect.
              </Text>
            </View>

            {/* Productivity Rating (1-5) */}
            <Text style={[styles.label, { color: colors.text }]}>
              How productive was this session?
            </Text>
            <View style={styles.ratingRow}>
              {[1, 2, 3, 4, 5].map((val) => {
                const isSelected = rating === val;
                return (
                  <TouchableOpacity
                    key={val}
                    onPress={() => setRating(val)}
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
              })}
            </View>

            {/* Accomplishment */}
            <Text style={[styles.label, { color: colors.text, marginTop: Spacing.lg }]}>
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

            {/* Distractions */}
            <Text style={[styles.label, { color: colors.text, marginTop: Spacing.md }]}>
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

            {/* Actions */}
            <View style={styles.actions}>
              <Button
                title="Save Reflection"
                onPress={handleSubmit}
                variant="primary"
                size="md"
                style={styles.primaryBtn}
              />
              <Button
                title="Skip"
                onPress={handleDismiss}
                variant="ghost"
                size="sm"
                style={styles.skipBtn}
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  container: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: BorderRadius['2xl'],
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: 'transparent',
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
    gap: Spacing.xs,
  },
  primaryBtn: {
    width: '100%',
  },
  skipBtn: {
    width: '100%',
  },
});
