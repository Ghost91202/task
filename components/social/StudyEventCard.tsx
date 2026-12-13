import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useToastStore } from '../ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';
import type { StudyEventRecord } from '../../types/messaging';

interface StudyEventCardProps {
  userId: string;
  event: StudyEventRecord;
}

export function StudyEventCard({ userId, event }: StudyEventCardProps) {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const [rsvp, setRsvp] = useState<'invited' | 'accepted' | 'declined' | 'maybe'>(event.my_rsvp ?? 'invited');
  const [addedToPlanner, setAddedToPlanner] = useState(Boolean(event.my_added_to_planner));

  const updateRsvp = async (next: 'accepted' | 'maybe' | 'declined') => {
    const prev = rsvp;
    setRsvp(next);
    try {
      await socialExtensionRepository.rsvpStudyEvent(event.id, userId, next);
    } catch (err) {
      setRsvp(prev);
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to update RSVP.', 'error');
    }
  };

  const handleAddPlanner = async () => {
    try {
      await socialExtensionRepository.addStudyEventToPlanner(userId, event);
      setAddedToPlanner(true);
      setRsvp('accepted');
      useToastStore.getState().show('Added to your planner with reminder.', 'success');
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to add to planner.', 'error');
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
      <View style={styles.headRow}>
        <Ionicons name="calendar-outline" size={15} color={colors.accent} />
        <Text style={[styles.eyebrow, { color: colors.accent }]}>STUDY SESSION EVENT</Text>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{event.title}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {event.event_date} · {event.start_time} · {event.duration_minutes}m
        {event.subject_name ? ` · ${event.subject_name}` : ''}
      </Text>

      <View style={styles.rsvpRow}>
        {(
          [
            { id: 'accepted', label: 'Accept' },
            { id: 'maybe', label: 'Maybe' },
            { id: 'declined', label: 'Decline' },
          ] as const
        ).map((btn) => {
          const active = rsvp === btn.id;
          return (
            <TouchableOpacity
              key={btn.id}
              onPress={() => void updateRsvp(btn.id)}
              style={[
                styles.rsvpBtn,
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={[styles.rsvpText, { color: active ? colors.onAccent : colors.text }]}>{btn.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity onPress={() => void handleAddPlanner()} style={styles.linkBtn}>
          <Ionicons name={addedToPlanner ? 'checkmark-circle' : 'add-circle-outline'} size={14} color={colors.accent} />
          <Text style={[styles.linkText, { color: colors.accent }]}>
            {addedToPlanner ? 'In Planner' : 'Add to Planner'}
          </Text>
        </TouchableOpacity>
        {event.room_id && (
          <TouchableOpacity onPress={() => router.push(`/rooms/${event.room_id}` as never)} style={styles.linkBtn}>
            <Ionicons name="radio-outline" size={14} color={colors.accent} />
            <Text style={[styles.linkText, { color: colors.accent }]}>Join Room</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 10,
    gap: 6,
    minWidth: 225,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  title: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12 },
  rsvpRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  rsvpBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  rsvpText: { fontSize: 11, fontWeight: '700' },
  actionsRow: { flexDirection: 'row', gap: 12, marginTop: 2 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkText: { fontSize: 11, fontWeight: '700' },
});
