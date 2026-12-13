import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { getDb } from '../../database/localDb';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { computeWeeklyRecap } from '../../utils/weeklyRecap';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { FocusSession, Subject } from '../../types';
import type { WeeklyRecapData } from '../../types/messaging';

export default function WeeklyRecapScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? 'guest_user';
  const weeklyGoalMinutes = user?.weekly_goal_minutes ?? 300;

  const [recap, setRecap] = useState<WeeklyRecapData | null>(null);

  const loadRecap = useCallback(async () => {
    try {
      const db = await getDb();
      const [sessions, subjects, tasks, flashcards] = await Promise.all([
        db.getAllAsync<FocusSession>(
          'SELECT id, user_id, subject_id, start_time, end_time, duration_seconds, status, session_type, focus_mode, created_at FROM local_sessions WHERE user_id = ? ORDER BY start_time DESC LIMIT 300',
          [userId]
        ),
        db.getAllAsync<Subject>('SELECT id, name FROM local_subjects WHERE user_id = ?', [userId]),
        learningRepository.getTasks(userId),
        learningRepository.getFlashcards(userId),
      ]);
      const data = computeWeeklyRecap({
        sessions,
        subjects,
        tasks,
        flashcards,
        weeklyGoalMinutes,
      });
      setRecap(data);
    } catch {
      setRecap(null);
    }
  }, [userId, weeklyGoalMinutes]);

  useFocusEffect(
    useCallback(() => {
      void loadRecap();
    }, [loadRecap])
  );

  const handleShareRecap = () => {
    if (!recap) return;
    if (isGuest) {
      router.push('/(auth)/login');
      return;
    }
    const hoursStr = `${(recap.totalFocusMinutes / 60).toFixed(1)}h`;
    const bars = recap.topSubjects.map((s) => Math.max(20, Math.min(100, s.minutes))).join(',');
    router.push(
      `/share?template=weekly_report&entityType=report&title=${encodeURIComponent('Weekly Study Recap')}&metricValue=${encodeURIComponent(hoursStr)}&subtitle=${encodeURIComponent(`${recap.completedSessions} sessions · ${recap.tasksCompleted} tasks done · ${recap.goalCompletionPercent}% goal`)}&chartBars=${encodeURIComponent(bars)}` as never
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Weekly Study Recap</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {recap ? (
          <>
            <Card variant="elevated" style={styles.heroCard}>
              <Text style={[styles.eyebrow, { color: colors.accent }]}>LAST 7 DAYS</Text>
              <Text style={[styles.heroValue, { color: colors.text }]}>
                {Math.floor(recap.totalFocusMinutes / 60)}h {recap.totalFocusMinutes % 60}m
              </Text>
              <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
                {recap.completedSessions} completed focus sessions · {recap.goalCompletionPercent}% of weekly goal
              </Text>
              <ProgressBar progress={recap.goalCompletionPercent / 100} height={8} />
              {recap.weekOverWeekDeltaPercent !== null && (
                <Text style={[styles.deltaText, { color: recap.weekOverWeekDeltaPercent >= 0 ? colors.accent : colors.textSecondary }]}>
                  {recap.weekOverWeekDeltaPercent >= 0 ? '▲' : '▼'} {Math.abs(recap.weekOverWeekDeltaPercent)}% vs previous week (
                  {recap.previousWeekMinutes}m)
                </Text>
              )}
            </Card>

            <View style={styles.statsGrid}>
              <Card variant="outlined" style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.text }]}>{recap.tasksCompleted}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Tasks completed</Text>
              </Card>
              <Card variant="outlined" style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.text }]}>{recap.flashcardsReviewed}</Text>
                <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Flashcards reviewed</Text>
              </Card>
            </View>

            <Card variant="outlined" style={styles.card}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Top studied subjects</Text>
              {recap.topSubjects.length === 0 ? (
                <Text style={[styles.muted, { color: colors.textSecondary }]}>
                  Complete a tagged focus session to see subject breakdown.
                </Text>
              ) : (
                recap.topSubjects.map((s) => (
                  <View key={s.subjectName} style={styles.subjectRow}>
                    <Text style={[styles.subjectName, { color: colors.text }]}>{s.subjectName}</Text>
                    <Text style={[styles.subjectMins, { color: colors.accent }]}>{s.minutes} min</Text>
                  </View>
                ))
              )}
            </Card>

            {recap.milestonesUnlocked.length > 0 && (
              <Card variant="outlined" style={styles.card}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Weekly milestones</Text>
                {recap.milestonesUnlocked.map((m) => (
                  <View key={m} style={styles.milestoneRow}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
                    <Text style={[styles.milestoneText, { color: colors.text }]}>{m}</Text>
                  </View>
                ))}
              </Card>
            )}

            <Button title="Create Shareable Recap Card" onPress={handleShareRecap} />
          </>
        ) : (
          <Card variant="outlined" style={styles.card}>
            <Text style={[styles.muted, { color: colors.textSecondary }]}>Loading weekly study stats…</Text>
          </Card>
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
  heroCard: { padding: Spacing.lg, gap: Spacing.xs },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  heroValue: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  heroSub: { fontSize: 13 },
  deltaText: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  statsGrid: { flexDirection: 'row', gap: Spacing.sm },
  statBox: { flex: 1, padding: Spacing.md, gap: 4 },
  statVal: { fontSize: 24, fontWeight: '800' },
  statLbl: { fontSize: 12 },
  card: { padding: Spacing.md, gap: Spacing.xs },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  muted: { fontSize: 13 },
  subjectRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  subjectName: { fontSize: 14, fontWeight: '600' },
  subjectMins: { fontSize: 14, fontWeight: '700' },
  milestoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  milestoneText: { fontSize: 13 },
});
