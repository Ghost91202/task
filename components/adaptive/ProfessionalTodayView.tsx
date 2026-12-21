import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../ui/AppText';
import { ProgressBar } from '../ui/ProgressBar';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  loadAdaptiveData,
  toggleBigThreeItem,
  type AdaptiveWorkspaceData,
} from '../../repositories/adaptiveRepository';
import { evaluateBurnoutGuard } from '../../utils/adaptiveProfessionalEngine';
import { FOCUS_PROFILES, getPersonaConfig } from '../../utils/personaEngine';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface ProfessionalTodayViewProps {
  todayMinutes: number;
  dailyGoalMinutes: number;
  onStartDeepWork: () => void;
}

export function ProfessionalTodayView({
  todayMinutes,
  dailyGoalMinutes,
  onStartDeepWork,
}: ProfessionalTodayViewProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const { colors, activeFocusProfile } = useSettingsStore();
  const personaCfg = getPersonaConfig('professional');
  const [data, setData] = useState<AdaptiveWorkspaceData | null>(null);
  const todayKey = getCurrentLocalDate();

  useEffect(() => {
    let active = true;
    void loadAdaptiveData(userId).then((loaded) => {
      if (active) setData(loaded);
    });
    return () => { active = false; };
  }, [userId]);

  const bigThree = (data?.bigThree ?? [])
    .filter((b) => b.date === todayKey)
    .sort((a, b) => a.rank - b.rank);
  const completedCount = bigThree.filter((b) => b.completed).length;
  const activeProject = data?.projects.find((p) => !p.archived) ?? null;
  const shieldName = FOCUS_PROFILES[activeFocusProfile]?.name ?? 'Work';
  const burnout = evaluateBurnoutGuard({
    todayWorkMinutes: todayMinutes,
    dailyLimitMinutes: Math.max(dailyGoalMinutes, 420),
    continuousSessionMinutes: 0,
    unfinishedCarryOvers: (data?.bigThree ?? []).filter((b) => b.date < todayKey && !b.completed).length,
  });

  const handleToggle = async (id: string) => {
    const next = await toggleBigThreeItem(userId, id);
    setData(next);
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: colors.accentLight }]}>
          <Ionicons name="briefcase-outline" size={14} color={colors.accent} />
          <Text style={[styles.badgeText, { color: colors.accent }]}>
            {activeProject ? activeProject.name : 'Professional OS'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/adaptive/professional' as never)}
          accessibilityRole="button"
          style={styles.manageLink}
        >
          <Text style={[styles.manageText, { color: colors.accent }]}>Workspace</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <Text style={[styles.heroQ, { color: colors.text }]}>{personaCfg.heroQuestion}</Text>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        {bigThree.length > 0
          ? `Today’s Big 3: ${completedCount}/${bigThree.length} completed · Shield: ${shieldName}`
          : 'Lock in your 3 highest-value outcomes for today before checking messages.'}
      </Text>

      {bigThree.length > 0 && (
        <View style={styles.bigThreeList}>
          {bigThree.map((item) => (
            <TouchableOpacity
              key={item.id}
              onPress={() => void handleToggle(item.id)}
              style={[
                styles.bigThreeRow,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: item.completed ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Ionicons
                name={item.completed ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={item.completed ? colors.accent : colors.textTertiary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.bigThreeText,
                  {
                    color: item.completed ? colors.textTertiary : colors.text,
                    textDecorationLine: item.completed ? 'line-through' : 'none',
                  },
                ]}
              >
                {item.rank}. {item.title}
              </Text>
              <Text style={[styles.estText, { color: colors.textTertiary }]}>
                {item.estimatedMinutes}m
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={{ marginTop: Spacing.sm }}>
        <ProgressBar
          progress={dailyGoalMinutes > 0 ? Math.min(1, todayMinutes / dailyGoalMinutes) : 0}
          color={colors.accent}
          height={6}
        />
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: colors.textTertiary }]}>
            {Math.round(todayMinutes)} / {dailyGoalMinutes}m deep work target
          </Text>
          <Text style={[styles.metaText, { color: colors.textTertiary }]}>
            {data?.projects.filter((p) => !p.archived).length ?? 0} active projects
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={onStartDeepWork}
          style={[styles.primaryBtn, { backgroundColor: colors.accent }]}
          accessibilityRole="button"
        >
          <Ionicons name="play" size={16} color={colors.onAccent} />
          <Text style={[styles.primaryBtnText, { color: colors.onAccent }]}>
            {personaCfg.primaryCta}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => router.push('/adaptive/shutdown' as never)}
          style={[styles.secondaryBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary }]}
          accessibilityRole="button"
        >
          <Ionicons name="moon-outline" size={14} color={colors.text} />
          <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Shutdown</Text>
        </TouchableOpacity>
      </View>

      {burnout.status !== 'healthy' && (
        <Text style={[styles.wellbeingNote, { color: colors.textSecondary }]}>
          {burnout.message}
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
  bigThreeList: { gap: 6, marginBottom: Spacing.xs },
  bigThreeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  bigThreeText: { flex: 1, fontSize: 13, fontWeight: '600' },
  estText: { fontSize: 11, fontWeight: '600' },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  metaText: { fontSize: 10, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm },
  primaryBtn: {
    flex: 1.5,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: 44,
  },
  secondaryBtnText: { fontSize: 12, fontWeight: '700' },
  wellbeingNote: { fontSize: 11, marginTop: Spacing.xs, lineHeight: 16 },
});
