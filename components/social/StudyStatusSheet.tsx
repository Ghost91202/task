import React, { useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { useToastStore } from '../ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import type { StudyStatusPreset, VisibleStudyStatus } from '../../types/messaging';

export const STUDY_STATUS_PRESETS: { id: StudyStatusPreset; icon: string; label: string }[] = [
  { id: 'studying', icon: '📖', label: 'Studying' },
  { id: 'available', icon: '🤝', label: 'Available for study' },
  { id: 'deep_work', icon: '🎯', label: 'Deep Work' },
  { id: 'on_break', icon: '☕', label: 'On a break' },
  { id: 'exam_prep', icon: '📝', label: 'Preparing for exams' },
  { id: 'dnd', icon: '🔕', label: 'Do not disturb' },
  { id: 'custom', icon: '✨', label: 'Custom status' },
];

export function formatStudyStatusLabel(status?: VisibleStudyStatus | null): string | null {
  if (!status?.preset) return null;
  const preset = STUDY_STATUS_PRESETS.find((p) => p.id === status.preset);
  const base = preset ? `${preset.icon} ${preset.label}` : '📖 Studying';
  if (status.text?.trim()) {
    return status.preset === 'custom' ? `✨ ${status.text.trim()}` : `${base} · ${status.text.trim()}`;
  }
  return base;
}

interface StudyStatusSheetProps {
  visible: boolean;
  userId: string;
  initialStatus?: VisibleStudyStatus | null;
  onClose: () => void;
  onUpdated?: (status: VisibleStudyStatus | null) => void;
}

export function StudyStatusSheet({
  visible,
  userId,
  initialStatus,
  onClose,
  onUpdated,
}: StudyStatusSheetProps) {
  const { colors } = useSettingsStore();
  const [preset, setPreset] = useState<StudyStatusPreset>(initialStatus?.preset ?? 'studying');
  const [customText, setCustomText] = useState(initialStatus?.text ?? '');
  const [expiresHours, setExpiresHours] = useState<number | null>(4);
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'friends' | 'nobody'>('friends');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!userId || saving) return;
    setSaving(true);
    try {
      await socialExtensionRepository.updateStudyStatus(userId, {
        preset,
        text: customText.trim() || null,
        expiresInHours: expiresHours,
        visibility,
      });
      onUpdated?.({
        preset,
        text: customText.trim() || null,
        expires_at: expiresHours ? new Date(Date.now() + expiresHours * 3600 * 1000).toISOString() : null,
      });
      useToastStore.getState().show('Study status updated.', 'success');
      onClose();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to save status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!userId || saving) return;
    setSaving(true);
    try {
      await socialExtensionRepository.updateStudyStatus(userId, { preset: null, text: null });
      onUpdated?.(null);
      useToastStore.getState().show('Study status cleared.', 'info');
      onClose();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to clear status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Set study status">
      <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
        <View style={styles.chipWrap}>
          {STUDY_STATUS_PRESETS.map((item) => (
            <Chip
              key={item.id}
              label={`${item.icon} ${item.label}`}
              selected={preset === item.id}
              onPress={() => setPreset(item.id)}
            />
          ))}
        </View>

        <TextInput
          value={customText}
          onChangeText={setCustomText}
          placeholder="Optional note (e.g., Revising Calculus ch. 4)"
          placeholderTextColor={colors.textTertiary}
          maxLength={60}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>CLEAR AUTOMATICALLY AFTER</Text>
        <View style={styles.chipWrap}>
          {[
            { hours: 1, label: '1 hour' },
            { hours: 2, label: '2 hours' },
            { hours: 4, label: '4 hours' },
            { hours: null, label: 'Until cleared' },
          ].map((opt) => (
            <Chip
              key={String(opt.hours)}
              label={opt.label}
              selected={expiresHours === opt.hours}
              onPress={() => setExpiresHours(opt.hours)}
            />
          ))}
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>VISIBLE TO</Text>
        <View style={styles.chipWrap}>
          {(
            [
              { id: 'friends', label: 'Friends' },
              { id: 'followers', label: 'Followers' },
              { id: 'everyone', label: 'Everyone' },
              { id: 'nobody', label: 'Only me' },
            ] as const
          ).map((v) => (
            <Chip key={v.id} label={v.label} selected={visibility === v.id} onPress={() => setVisibility(v.id)} />
          ))}
        </View>

        <View style={styles.actions}>
          <TouchableOpacity onPress={() => void handleClear()} style={styles.clearBtn}>
            <Text style={[styles.clearText, { color: colors.textSecondary }]}>Clear status</Text>
          </TouchableOpacity>
          <Button title="Save status" loading={saving} onPress={() => void handleSave()} />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginTop: 4 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs },
  clearBtn: { paddingVertical: 8, paddingHorizontal: 8 },
  clearText: { fontSize: 13, fontWeight: '600' },
});
