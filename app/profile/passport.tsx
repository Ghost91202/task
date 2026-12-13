import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { useToastStore } from '../../components/ui/Toast';
import { getDb } from '../../database/localDb';
import { engagementRepository } from '../../repositories/engagementRepository';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { isUuid } from '../../utils/idUtils';
import { STUDY_PASSPORT_MILESTONES, type PassportEvalContext } from '../../utils/weeklyRecap';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { VisibilityLevel } from '../../types/social';

export default function StudyPassportScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? 'guest_user';

  const [ctx, setCtx] = useState<PassportEvalContext>({
    totalFocusMinutes: 0,
    completedSessions: 0,
    streakDays: 0,
    subjectsCount: 0,
    completedExams: 0,
    detoxMinutes: 0,
    collaborativeSessions: 0,
    challengesCompleted: 0,
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibility, setVisibility] = useState<VisibilityLevel>('followers');
  const [saving, setSaving] = useState(false);

  const loadPassport = useCallback(async () => {
    try {
      const db = await getDb();
      const [sessRow, subjRow, examRow, detoxRow] = await Promise.all([
        db.getFirstAsync<{ secs: number; cnt: number }>(
          "SELECT COALESCE(SUM(duration_seconds),0) AS secs, COUNT(*) AS cnt FROM local_sessions WHERE user_id = ? AND status = 'completed' AND session_type <> 'break'",
          [userId]
        ),
        db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM local_subjects WHERE user_id = ?', [userId]),
        db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM local_exam_attempts WHERE user_id = ?', [userId]).catch(() => ({ cnt: 0 })),
        db.getFirstAsync<{ mins: number }>(
          'SELECT COALESCE(SUM(duration_minutes),0) AS mins FROM local_detox_sessions WHERE user_id = ? AND completed = 1',
          [userId]
        ).catch(() => ({ mins: 0 })),
      ]);

      let collabSessions = 0;
      let challengesDone = 0;
      if (!isGuest && isUuid(userId)) {
        const [streaks, challenges, profile] = await Promise.all([
          socialExtensionRepository.listCollaborativeStreaks(userId).catch(() => []),
          engagementRepository.getChallenges(userId).catch(() => []),
          socialProfileRepository.getOwnEditableProfile(userId).catch(() => null),
        ]);
        collabSessions = streaks.reduce((sum, s) => sum + s.total_sessions, 0);
        challengesDone = challenges.filter((c) => (c.my_progress_minutes ?? 0) >= c.target_minutes).length;
        if (profile?.passport_milestone_ids) setSelectedIds(profile.passport_milestone_ids);
        if (profile?.passport_visibility) setVisibility(profile.passport_visibility);
      }

      setCtx({
        totalFocusMinutes: Math.round((sessRow?.secs ?? 0) / 60),
        completedSessions: sessRow?.cnt ?? 0,
        streakDays: Math.min(365, Math.floor((sessRow?.cnt ?? 0) > 0 ? Math.max(1, (sessRow?.cnt ?? 0) / 2) : 0)),
        subjectsCount: subjRow?.cnt ?? 0,
        completedExams: examRow?.cnt ?? 0,
        detoxMinutes: detoxRow?.mins ?? 0,
        collaborativeSessions: collabSessions,
        challengesCompleted: challengesDone,
      });
    } catch {
      // safe local fallback
    }
  }, [isGuest, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadPassport();
    }, [loadPassport])
  );

  const earned = STUDY_PASSPORT_MILESTONES.filter((m) => m.isEarned(ctx));

  const togglePublicPin = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async () => {
    if (isGuest || !user?.id || saving) return;
    setSaving(true);
    try {
      await socialExtensionRepository.savePassportPreferences(user.id, selectedIds, visibility);
      useToastStore.getState().show('Study Passport visibility saved.', 'success');
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to save Passport.', 'error');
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
        <Text style={[styles.headerTitle, { color: colors.text }]}>Study Passport</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Card variant="elevated" style={styles.card}>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>PERSONAL MILESTONES</Text>
          <Text style={[styles.heroTitle, { color: colors.text }]}>
            {earned.length} of {STUDY_PASSPORT_MILESTONES.length} earned
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            All milestones come from verified focus sessions, subjects, exams, detox locks, and study circles. Select which earned badges appear on your public passport.
          </Text>
        </Card>

        {!isGuest && (
          <Card variant="outlined" style={styles.card}>
            <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>PUBLIC PASSPORT VISIBILITY</Text>
            <View style={styles.chipRow}>
              {(
                [
                  { id: 'only_me', label: 'Private' },
                  { id: 'friends', label: 'Friends' },
                  { id: 'followers', label: 'Followers' },
                  { id: 'everyone', label: 'Everyone' },
                ] as { id: VisibilityLevel; label: string }[]
              ).map((v) => (
                <Chip key={v.id} label={v.label} selected={visibility === v.id} onPress={() => setVisibility(v.id)} />
              ))}
            </View>
            <Button title="Save Passport Selection" size="sm" loading={saving} onPress={() => void handleSave()} />
          </Card>
        )}

        {STUDY_PASSPORT_MILESTONES.map((milestone) => {
          const unlocked = milestone.isEarned(ctx);
          const isPublic = selectedIds.includes(milestone.id);
          return (
            <Card key={milestone.id} variant="outlined" style={[styles.milestoneCard, { opacity: unlocked ? 1 : 0.65 }]}>
              <Text style={styles.icon}>{milestone.icon}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.titleRow}>
                  <Text style={[styles.mTitle, { color: colors.text }]}>{milestone.title}</Text>
                  <Badge label={milestone.category} color={colors.accent} backgroundColor={colors.accentLight} />
                </View>
                <Text style={[styles.mDesc, { color: colors.textSecondary }]}>{milestone.description}</Text>
                <Text style={[styles.mMeta, { color: unlocked ? colors.accent : colors.textTertiary }]}>
                  {unlocked ? `Earned · ${milestone.thresholdLabel}` : `Requirement: ${milestone.thresholdLabel}`}
                </Text>
              </View>
              {unlocked && !isGuest && (
                <TouchableOpacity
                  onPress={() => togglePublicPin(milestone.id)}
                  accessibilityRole="button"
                  style={[
                    styles.pinBtn,
                    {
                      backgroundColor: isPublic ? colors.accent : colors.surfaceSecondary,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: isPublic ? colors.onAccent : colors.text }}>
                    {isPublic ? 'Shown' : 'Hide'}
                  </Text>
                </TouchableOpacity>
              )}
            </Card>
          );
        })}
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
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing['4xl'] },
  card: { padding: Spacing.md, gap: Spacing.xs },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  heroTitle: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13, lineHeight: 19 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  milestoneCard: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.sm },
  icon: { fontSize: 26 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  mTitle: { fontSize: 14, fontWeight: '700' },
  mDesc: { fontSize: 12 },
  mMeta: { fontSize: 11, fontWeight: '600' },
  pinBtn: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
});
