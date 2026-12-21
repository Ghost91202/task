import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../ui/AppText';
import { ProgressBar } from '../ui/ProgressBar';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { loadAdaptiveData, type AdaptiveWorkspaceData } from '../../repositories/adaptiveRepository';
import { computeSyllabusStats, evaluateStudyWellbeing } from '../../utils/adaptiveStudentEngine';
import { FOCUS_PROFILES, getPersonaConfig } from '../../utils/personaEngine';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface StudentTodayViewProps {
  todayMinutes: number;
  dailyGoalMinutes: number;
  dueFlashcardsCount: number;
  onStartStudy: () => void;
}

export function StudentTodayView({
  todayMinutes,
  dailyGoalMinutes,
  dueFlashcardsCount,
  onStartStudy,
}: StudentTodayViewProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const { colors, activeFocusProfile } = useSettingsStore();
  const personaCfg = getPersonaConfig('student');
  const [data, setData] = useState<AdaptiveWorkspaceData | null>(null);

  useEffect(() => {
    let active = true;
    void loadAdaptiveData(userId).then((loaded) => {
      if (active) setData(loaded);
    });
    return () => { active = false; };
  }, [userId]);

  const stats = data ? computeSyllabusStats(data.syllabusNodes) : null;
  const todayKey = getCurrentLocalDate();
  const questionsToday = (data?.questionLogs ?? [])
    .filter((q) => q.date === todayKey)
    .reduce((sum, q) => sum + q.attempted, 0);
  const daysToExam = data?.activeExamDate
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(`${data.activeExamDate}T12:00:00Z`) - Date.parse(`${todayKey}T12:00:00Z`)) /
            86_400_000
        )
      )
    : null;
  const revisionCount = (stats?.revisionNeededLeafNodes ?? 0) + dueFlashcardsCount;
  const wellbeing = evaluateStudyWellbeing(todayMinutes, 0);
  const shieldName = FOCUS_PROFILES[activeFocusProfile]?.name ?? 'Study';

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: colors.accentLight }]}>
          <Ionicons name="school-outline" size={14} color={colors.accent} />
          <Text style={[styles.badgeText, { color: colors.accent }]}>
            {daysToExam !== null
              ? `${data?.activeExamName ?? 'Exam'} · ${daysToExam}d left`
              : 'Student Workspace'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/adaptive/student' as never)}
          accessibilityRole="button"
          style={styles.manageLink}
        >
          <Text style={[styles.manageText, { color: colors.accent }]}>Open Prep</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <Text style={[styles.heroQ, { color: colors.text }]}>{personaCfg.heroQuestion}</Text>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        {revisionCount > 0
          ? `${revisionCount} revision item${revisionCount === 1 ? '' : 's'} due — clearing recall first keeps progress sticky.`
          : stats && stats.totalLeafNodes > 0
            ? `Syllabus at ${stats.completionPercent}%. Pick one unfinished chapter for your next block.`
            : 'Set up an exam template and syllabus to unlock your deterministic study plan.'}
      </Text>

      <View style={styles.metricsRow}>
        <View style={[styles.metricBox, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {stats?.completionPercent ?? 0}%
          </Text>
          <Text style={[styles.metricLabel, { color: colors.textTertiary }]}>Syllabus</Text>
        </View>
        <View style={[styles.metricBox, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.metricValue, { color: colors.text }]}>{revisionCount}</Text>
          <Text style={[styles.metricLabel, { color: colors.textTertiary }]}>Revisions</Text>
        </View>
        <View style={[styles.metricBox, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.metricValue, { color: colors.text }]}>{questionsToday}</Text>
          <Text style={[styles.metricLabel, { color: colors.textTertiary }]}>Questions</Text>
        </View>
      </View>

      <View style={{ marginTop: Spacing.sm }}>
        <ProgressBar
          progress={dailyGoalMinutes > 0 ? Math.min(1, todayMinutes / dailyGoalMinutes) : 0}
          color={colors.accent}
          height={6}
        />
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: colors.textTertiary }]}>
            {Math.round(todayMinutes)} / {dailyGoalMinutes}m daily target
          </Text>
          <Text style={[styles.metaText, { color: colors.textTertiary }]}>Shield: {shieldName}</Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={onStartStudy}
          style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
          accessibilityRole="button"
        >
          <Ionicons name="play" size={16} color={colors.onAccent} />
          <Text style={[styles.primaryBtnText, { color: colors.onAccent }]}>
            {personaCfg.primaryCta}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => router.push('/adaptive/student' as never)}
          style={[styles.secondaryBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary }]}
          accessibilityRole="button"
        >
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Mocks & Mistakes</Text>
        </TouchableOpacity>
      </View>

      {wellbeing.level !== 'balanced' && (
        <Text style={[styles.wellbeingNote, { color: colors.textSecondary }]}>
          {wellbeing.message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.base,
    marginBottom: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 11, fontWeight: '700' },
  manageLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 },
  manageText: { fontSize: 12, fontWeight: '700' },
  heroQ: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  sub: { fontSize: 12, lineHeight: 17, marginBottom: Spacing.sm },
  metricsRow: { flexDirection: 'row', gap: Spacing.xs },
  metricBox: {
    flex: 1,
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  metricValue: { fontSize: 17, fontWeight: '800' },
  metricLabel: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  metaText: { fontSize: 10, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm },
  primaryBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: BorderRadius.lg,
    minHeight: 44,
  },
  primaryBtnText: { fontSize: 13, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: 44,
  },
  secondaryBtnText: { fontSize: 12, fontWeight: '700' },
  wellbeingNote: { fontSize: 11, marginTop: Spacing.xs, lineHeight: 16 },
});
