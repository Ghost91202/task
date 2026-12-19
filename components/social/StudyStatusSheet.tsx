import React, { useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  { id: 'deep_work', icon: '🎯', label: 'Deep Focus' },
  { id: 'available', icon: '🤝', label: 'Available to Study' },
  { id: 'on_break', icon: '☕', label: 'Taking a Break' },
  { id: 'in_room', icon: '🧑‍💻', label: 'In a Study Room' },
  { id: 'exam_prep', icon: '📝', label: 'Preparing for Exams' },
  { id: 'dnd', icon: '🔕', label: 'Do Not Disturb' },
  { id: 'offline', icon: '🌙', label: 'Offline' },
  { id: 'custom', icon: '✨', label: 'Custom Status' },
];

type DurationKey = '30m' | '1h' | '2h' | 'tonight' | 'manual';

const DURATION_OPTIONS: { id: DurationKey; label: string }[] = [
  { id: '30m', label: '30 min' },
  { id: '1h', label: '1 hour' },
  { id: '2h', label: '2 hours' },
  { id: 'tonight', label: 'Until tonight' },
  { id: 'manual', label: 'Until changed' },
];

export function computeStatusExpiryIso(duration: DurationKey, now = new Date()): string | null {
  if (duration === '30m') return new Date(now.getTime() + 30 * 60_000).toISOString();
  if (duration === '1h') return new Date(now.getTime() + 3600_000).toISOString();
  if (duration === '2h') return new Date(now.getTime() + 2 * 3600_000).toISOString();
  if (duration === 'tonight') {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    if (end.getTime() <= now.getTime()) end.setDate(end.getDate() + 1);
    return end.toISOString();
  }
  return null;
}

export function formatStudyStatusLabel(status?: VisibleStudyStatus | null): string | null {
  if (!status?.preset) return null;
  if (status.expires_at && Date.parse(status.expires_at) <= Date.now()) {
    return null;
  }
  const preset = STUDY_STATUS_PRESETS.find((p) => p.id === status.preset);
  const base = preset ? `${preset.icon} ${preset.label}` : '📖 Studying';
  if (status.text?.trim()) {
    return status.preset === 'custom'
      ? `✨ ${status.text.trim()}`
      : `${base} · ${status.text.trim()}`;
  }
  return base;
}

const localStatusKey = (userId: string) => `local_study_status:${userId}`;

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
  const [duration, setDuration] = useState<DurationKey>('1h');
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'friends' | 'nobody'>('friends');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!userId || saving) return;
    setSaving(true);
    const expiresAtIso = computeStatusExpiryIso(duration);
    const cleanText = customText.trim() || null;
    const optimistic: VisibleStudyStatus = {
      preset,
      text: cleanText,
      expires_at: expiresAtIso,
    };
    onUpdated?.(optimistic);
    try {
      await socialExtensionRepository.updateStudyStatus(userId, {
        preset,
        text: cleanText,
        expiresAtIso,
        visibility,
      });
      await AsyncStorage.setItem(localStatusKey(userId), JSON.stringify(optimistic)).catch(() => {});
      useToastStore.getState().show('Study status updated.', 'success');
      onClose();
    } catch (err) {
      onUpdated?.(initialStatus ?? null);
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to save status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!userId || saving) return;
    setSaving(true);
    onUpdated?.(null);
    try {
      await socialExtensionRepository.updateStudyStatus(userId, { preset: null, text: null });
      await AsyncStorage.removeItem(localStatusKey(userId)).catch(() => {});
      useToastStore.getState().show('Study status cleared.', 'info');
      onClose();
    } catch (err) {
      onUpdated?.(initialStatus ?? null);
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
          style={[
            styles.input,
            { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>CLEAR AUTOMATICALLY AFTER</Text>
        <View style={styles.chipWrap}>
          {DURATION_OPTIONS.map((opt) => (
            <Chip
              key={opt.id}
              label={opt.label}
              selected={duration === opt.id}
              onPress={() => setDuration(opt.id)}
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
            <Chip
              key={v.id}
              label={v.label}
              selected={visibility === v.id}
              onPress={() => setVisibility(v.id)}
            />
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
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    fontSize: 14,
  },
  label: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6, marginTop: 4 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  clearBtn: { paddingVertical: 10, paddingHorizontal: 8 },
  clearText: { fontSize: 13, fontWeight: '600' },
});
