import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useTimerStore } from '../../stores/timerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAuthStore } from '../../stores/authStore';
import { learningRepository } from '../../repositories/learningRepository';
import {
  formatBlockTime,
  generateDailyAutopilotPlan,
  type AutopilotBlock,
} from '../../features/taskling/intelligence/autonomy/dailyAutopilot';
import { getTopProbabilityEntry } from '../../features/taskling/intelligence/learning/patternLearner';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const START_HOURS = [
  { hour: 8, label: '8:00 AM' },
  { hour: 14, label: '2:00 PM' },
  { hour: 18, label: '6:00 PM' },
  { hour: 20, label: '8:00 PM' },
];
const FOCUS_LENGTHS = [25, 45, 50];

export default function TasklingPlannerScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const user = useAuthStore((s) => s.user);
  const isGuest = useAuthStore((s) => s.isGuest);
  const userId = user?.id ?? (isGuest ? 'guest_user' : 'guest_user');

  const identity = useTasklingStore((s) => s.snapshot?.identity);
  const intel = useTasklingStore((s) => s.intelligence);

  const [availableTasks, setAvailableTasks] = useState<{ id: string; title: string; selected: boolean }[]>([]);
  const [startHour, setStartHour] = useState<number>(
    getTopProbabilityEntry(intel.distributions.hourWeights)?.key ?? 9
  );
  const [focusLength, setFocusLength] = useState<number>(
    Math.round(intel.distributions.focusEwma?.value ?? 25)
  );
  const [blocks, setBlocks] = useState<AutopilotBlock[]>(() =>
    generateDailyAutopilotPlan({
      tasks: [],
      preferredFocusMinutes: intel.distributions.focusEwma?.value ?? 25,
      preferredBreakMinutes: intel.distributions.breakEwma?.value ?? 10,
      startHour,
      availableMinutes: 150,
    })
  );
  const [approved, setApproved] = useState(false);

  useEffect(() => {
    void learningRepository.getTasks(userId).then((list) => {
      const open = list.filter((t) => !t.completed_at).slice(0, 6);
      setAvailableTasks(open.map((t, idx) => ({ id: t.id, title: t.title, selected: idx < 2 })));
    });
  }, [userId]);

  const rebuild = (tasks = availableTasks, hr = startHour, mins = focusLength) => {
    setApproved(false);
    const chosen = tasks.filter((t) => t.selected).map((t) => ({ title: t.title }));
    setBlocks(
      generateDailyAutopilotPlan({
        tasks: chosen,
        preferredFocusMinutes: mins,
        preferredBreakMinutes: intel.distributions.breakEwma?.value ?? 10,
        startHour: hr,
        availableMinutes: 180,
      })
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Personal Autopilot</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Avatar Planning Guide */}
        <View style={[styles.guideBanner, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          {identity && (
            <AvatarRig
              appearance={identity.appearance}
              animation={approved ? 'celebrating' : 'thinking'}
              size={84}
            />
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>
              {approved ? 'Schedule Locked In!' : 'Let’s shape your study blocks'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17 }}>
              Pick tasks below or tap any timeline block to tune durations before starting.
            </Text>
          </View>
        </View>

        {/* Graphical Task Selector */}
        {availableTasks.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.micro, { color: colors.textSecondary }]}>YOUR PENDING TASKS</Text>
            <View style={styles.chipRow}>
              {availableTasks.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => {
                    const next = availableTasks.map((x) =>
                      x.id === t.id ? { ...x, selected: !x.selected } : x
                    );
                    setAvailableTasks(next);
                    rebuild(next);
                  }}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: t.selected ? colors.accent : colors.surface,
                      borderColor: t.selected ? colors.accent : colors.borderSubtle,
                    },
                  ]}
                >
                  <Ionicons
                    name={t.selected ? 'checkbox' : 'square-outline'}
                    size={14}
                    color={t.selected ? '#FFFFFF' : colors.textSecondary}
                  />
                  <Text style={{ color: t.selected ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '600' }}>
                    {t.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Start Hour & Focus Length Pickers */}
        <View style={styles.section}>
          <Text style={[styles.micro, { color: colors.textSecondary }]}>START WINDOW & BLOCK LENGTH</Text>
          <View style={styles.chipRow}>
            {START_HOURS.map((h) => (
              <TouchableOpacity
                key={h.hour}
                onPress={() => {
                  setStartHour(h.hour);
                  rebuild(availableTasks, h.hour, focusLength);
                }}
                style={[
                  styles.pill,
                  {
                    backgroundColor: startHour === h.hour ? colors.accentLight : colors.surface,
                    borderColor: startHour === h.hour ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: startHour === h.hour ? colors.accent : colors.text, fontSize: 12, fontWeight: '700' }}>
                  {h.label}
                </Text>
              </TouchableOpacity>
            ))}
            {FOCUS_LENGTHS.map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => {
                  setFocusLength(m);
                  rebuild(availableTasks, startHour, m);
                }}
                style={[
                  styles.pill,
                  {
                    backgroundColor: focusLength === m ? colors.accent : colors.surface,
                    borderColor: focusLength === m ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: focusLength === m ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                  {m}m
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Visual Timeline */}
        <View style={styles.timeline}>
          {blocks.map((block) => {
            const barColor =
              block.kind === 'focus'
                ? colors.accent
                : block.kind === 'break'
                ? '#38BDF8'
                : '#A78BFA';
            return (
              <View
                key={block.id}
                style={[
                  styles.timelineRow,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderSubtle,
                    opacity: block.skipped ? 0.45 : 1,
                  },
                ]}
              >
                <View style={[styles.accentRail, { backgroundColor: barColor }]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: barColor }}>
                    {formatBlockTime(block.startHour, block.startMinute)} · {block.durationMinutes} MIN
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{block.title}</Text>
                </View>
                {block.kind === 'focus' && !block.skipped && (
                  <TouchableOpacity
                    onPress={() => {
                      const timer = useTimerStore.getState();
                      timer.selectMode('custom', block.durationMinutes);
                      timer.setNotes(block.title);
                      router.push('/(tabs)/timer' as never);
                    }}
                    style={{ padding: 6 }}
                    accessibilityLabel={`Start ${block.title}`}
                  >
                    <Ionicons name="play-circle" size={26} color={colors.accent} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() =>
                    setBlocks((prev) =>
                      prev.map((b) => (b.id === block.id ? { ...b, skipped: !b.skipped } : b))
                    )
                  }
                  style={{ padding: 4 }}
                >
                  <Ionicons
                    name={block.skipped ? 'refresh-outline' : 'close-circle-outline'}
                    size={20}
                    color={colors.textTertiary}
                  />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        <Button
          variant={approved ? 'secondary' : 'primary'}
          title={approved ? 'Plan Approved Locally' : 'Approve Today’s Plan'}
          onPress={() => setApproved(true)}
          style={{ width: '100%' }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '800' },
  scroll: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 48 },
  guideBanner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md },
  section: { gap: 8 },
  micro: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1 },
  timeline: { gap: 8 },
  timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, overflow: 'hidden' },
  accentRail: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
});
