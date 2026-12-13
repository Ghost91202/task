import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { StudyEventCard } from '../../components/social/StudyEventCard';
import { useToastStore } from '../../components/ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyEventRecord } from '../../types/messaging';

export default function StudyEventsScreen() {
  const { conversationId, groupId, roomId } = useLocalSearchParams<{
    conversationId?: string;
    groupId?: string;
    roomId?: string;
  }>();
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { sendMessage } = useMessagingStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? '';

  const [title, setTitle] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('19:00');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [description, setDescription] = useState('');
  const [reminderBefore, setReminderBefore] = useState(15);
  const [events, setEvents] = useState<StudyEventRecord[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isGuest || !userId) return;
    void socialExtensionRepository
      .listStudyEvents(userId, { groupId, conversationId })
      .then(setEvents)
      .catch(() => {});
  }, [conversationId, groupId, isGuest, userId]);

  const handleCreate = async () => {
    if (isGuest || !userId || !title.trim() || saving) {
      useToastStore.getState().show('Enter an event title to schedule.', 'info');
      return;
    }
    setSaving(true);
    try {
      const created = await socialExtensionRepository.createStudyEvent(userId, {
        title: title.trim(),
        subjectName: subjectName.trim() || null,
        eventDate: eventDate.trim(),
        startTime: startTime.trim(),
        durationMinutes,
        description: description.trim() || null,
        conversationId: conversationId || null,
        groupId: groupId || null,
        roomId: roomId || null,
        reminderMinutesBefore: reminderBefore,
      });
      await socialExtensionRepository.addStudyEventToPlanner(userId, created).catch(() => {});
      if (conversationId) {
        await sendMessage({
          userId,
          senderName: user?.display_name ?? null,
          conversationId,
          content: created.title,
          messageType: 'study_event',
          metadata: {
            event_id: created.id,
            subject_name: created.subject_name,
            event_date: created.event_date,
            start_time: created.start_time,
            duration_minutes: created.duration_minutes,
            room_id: created.room_id,
          },
        }).catch(() => {});
      }
      setEvents((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
      useToastStore.getState().show('Study event scheduled & synced to planner.', 'success');
      if (conversationId) router.back();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to create event.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Study events</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Card variant="outlined" style={styles.card}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Schedule collaborative session</Text>

          <Text style={[styles.label, { color: colors.textSecondary }]}>EVENT TITLE</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g., Physics mock paper review"
            placeholderTextColor={colors.textTertiary}
            maxLength={120}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>SUBJECT (OPTIONAL)</Text>
          <TextInput
            value={subjectName}
            onChangeText={setSubjectName}
            placeholder="Physics, Organic Chemistry, Coding…"
            placeholderTextColor={colors.textTertiary}
            maxLength={60}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>DATE (YYYY-MM-DD)</Text>
              <TextInput
                value={eventDate}
                onChangeText={setEventDate}
                placeholder="2026-12-14"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>START TIME (24H)</Text>
              <TextInput
                value={startTime}
                onChangeText={setStartTime}
                placeholder="19:00"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
              />
            </View>
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>DURATION</Text>
          <View style={styles.chipRow}>
            {[25, 45, 60, 90].map((mins) => (
              <Chip
                key={mins}
                label={`${mins} min`}
                selected={durationMinutes === mins}
                onPress={() => setDurationMinutes(mins)}
              />
            ))}
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>REMINDER</Text>
          <View style={styles.chipRow}>
            {[
              { m: 5, label: '5m before' },
              { m: 15, label: '15m before' },
              { m: 30, label: '30m before' },
              { m: 60, label: '1h before' },
            ].map((r) => (
              <Chip
                key={r.m}
                label={r.label}
                selected={reminderBefore === r.m}
                onPress={() => setReminderBefore(r.m)}
              />
            ))}
          </View>

          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Agenda or preparation notes (optional)"
            placeholderTextColor={colors.textTertiary}
            multiline
            maxLength={300}
            style={[styles.textarea, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
          />

          <Button title="Schedule & Add to Planner" loading={saving} onPress={() => void handleCreate()} />
        </Card>

        {events.length > 0 && (
          <View style={{ gap: Spacing.sm }}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Upcoming study events</Text>
            {events.map((ev) => (
              <StudyEventCard key={ev.id} userId={userId} event={ev} />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xs,
    minHeight: 56,
    borderBottomWidth: 1,
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing['4xl'] },
  card: { padding: Spacing.md, gap: Spacing.sm },
  sectionTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginTop: 2 },
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    fontSize: 14,
  },
  textarea: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14,
  },
});
