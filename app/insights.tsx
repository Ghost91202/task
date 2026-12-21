import { WorkScreen } from '../components/adaptive/WorkScreen';
import { StudySpaces } from '../components/StudySpaces';
import { AppText as Text } from '../components/ui/AppText';
import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, usePathname, useRouter } from 'expo-router';
import { ProgressRing } from '../components/ui/ProgressRing';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { subjectRepository } from '../repositories/subjectRepository';
import { FocusOverview } from '../components/insights/FocusOverview';
import { Alert } from '../utils/appAlert';
import { BottomSheet } from '../components/ui/BottomSheet';
import { focusDuration, historyMatches } from '../utils/insightTimeline';
import {
  statsRepository,
  MIN_SESSION_SECONDS,
  STREAK_MIN_SECONDS,
  type EngagementRewards,
} from '../repositories/statsRepository';
import { sessionRepository } from '../repositories/sessionRepository';
import { achievementRepository } from '../repositories/achievementRepository';
import { learningRepository } from '../repositories/learningRepository';
import { habitRepository } from '../repositories/habitRepository';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useToastStore } from '../components/ui/Toast';
import { ACHIEVEMENTS } from '../constants/achievements';
import { getFocusInsights } from '../utils/focusInsights';
import { computeProductivityScore } from '../utils/productivityScore';
import { exportProductivityReport, type ReportExportFormat } from '../utils/reportExport';
import { toLocalDateKey } from '../utils/dateUtils';
import { isStudyStorageTabConflictError } from '../utils/persistentDatabase';
import { formatDuration, formatShortDate, formatTime } from '../utils/timeUtils';
import type {
  Subject,
  FocusSession,
  DailyStatistic,
  FocusInterruption,
  StudyTask,
  Habit,
  HabitCompletion,
} from '../types';
import {
  buildProductivityReport,
  getReportStart,
  getLevelProgress,
  type ReportRange,
} from '../utils/productivityReports';
import { Typography } from '../theme/typography';
import { SyncStatusPill } from '../components/ui/SyncStatusPill';
import { BorderRadius, Spacing } from '../theme/spacing';

export default function StatisticsScreen() {
  const owner = useAuthStore((s) => s.user?.id ?? 'guest_user');
  const professional=useSettingsStore(s=>s.userPersona==='professional');
  return professional ? <WorkScreen key={owner} page="Insights"/> : <Insights key={owner} />;
}
function Insights() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const isGrowthTab = pathname === '/growth' || pathname === '/(tabs)/growth';
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(false);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState(false);
  const request = React.useRef(0);
  const { user } = useAuthStore();
  const reducedMotion = useSettingsStore((state) => state.reducedMotion);
  const { colors, hideProductivityScore } = useSettingsStore();
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [refreshing, setRefreshing] = useState(false);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [dailyStats, setDailyStats] = useState<DailyStatistic[]>([]);
  const [interruptions, setInterruptions] = useState<FocusInterruption[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitCompletions, setHabitCompletions] = useState<HabitCompletion[]>([]);
  const [achievementCatalog, setAchievementCatalog] = useState(ACHIEVEMENTS);
  const [earnedAchievementIds, setEarnedAchievementIds] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [engagementRewards, setEngagementRewards] = useState<EngagementRewards | null>(null);
  const [engagementError, setEngagementError] = useState<string | null>(null);
  const [filterSubjectId, setFilterSubjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'analytics' | 'history' | 'achievements'>('analytics');
  const [reportRange, setReportRange] = useState<ReportRange>(7);
  const [exportingReport, setExportingReport] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(() => Date.now());

  // Edit notes state
  const [editingSession, setEditingSession] = useState<FocusSession | null>(null);
  const [editNotes, setEditNotes] = useState('');

  const userId = user?.id || 'guest_user';

  const loadData = useCallback(async () => {
    const version = ++request.current;
    let achievementError: string | null = null;
    void statsRepository
      .getEngagementRewards(userId, (local) => {
        if (version === request.current) setEngagementRewards(local);
      })
      .then((rewards) => {
        if (version !== request.current) return;
        setEngagementRewards(rewards);
        setEngagementError(null);
      })
      .catch((error: unknown) => {
        if (version !== request.current) return;
        if (isStudyStorageTabConflictError(error)) return;
        console.error('[Engagement] Could not load XP and challenges:', error);
        setEngagementRewards(null);
        setEngagementError(error instanceof Error ? error.message : 'Unable to load XP and challenges.');
      });
    try {
      const [
        loadedSubjects,
        allSessions,
        rawDailyStats,
        catalog,
        earned,
        rawInterruptions,
        loadedTasks,
        loadedHabits,
        loadedCompletions,
      ] = await Promise.all([
        subjectRepository.getAll(userId, false, true),
        sessionRepository.getAll(userId),
        statsRepository.getDailyStatistics(userId),
        achievementRepository.getCatalog(),
        achievementRepository.getEarned(userId).catch((error) => {
          if (isStudyStorageTabConflictError(error)) return [];
          console.error('[Achievements] Could not load earned achievements:', error);
          achievementError = error instanceof Error ? error.message : 'Unable to load earned achievements.';
          return [];
        }),
        statsRepository.getFocusInterruptions(userId),
        learningRepository.getTasks(userId).catch(() => []),
        habitRepository.getHabits(userId).catch(() => []),
        habitRepository.getCompletions(userId).catch(() => []),
      ]);
      if (version !== request.current) return;
      setCurrentTime(Date.now());
      setLoadError(achievementError);
      setSubjects(loadedSubjects);
      setSessions(allSessions);
      setDailyStats(rawDailyStats);
      setInterruptions(rawInterruptions);
      setTasks(loadedTasks);
      setHabits(loadedHabits);
      setHabitCompletions(loadedCompletions);
      setAchievementCatalog(catalog);
      setEarnedAchievementIds(new Set(earned.map((item) => item.achievement_id)));
    } catch (error) {
      if (version !== request.current) return;
      if (isStudyStorageTabConflictError(error)) return;
      console.error('[Statistics] Could not load statistics:', error);
      setLoadError(error instanceof Error ? error.message : 'Unable to load statistics.');
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const completedFocusSessions = useMemo(
    () => sessions.filter((session) => session.status === 'completed' && session.session_type !== 'break'),
    [sessions],
  );
  const reportNow = useMemo(() => new Date(currentTime), [currentTime]);
  const reportStartTime = getReportStart(reportRange, reportNow)?.getTime() ?? -Infinity;
  const exportSessions = useMemo(
    () =>
      sessions.filter((session) => {
        const t = new Date(session.start_time).getTime();
        return t >= reportStartTime && t <= currentTime;
      }),
    [sessions, reportStartTime, currentTime],
  );
  const reportInterruptions = useMemo(
    () =>
      interruptions.filter((i) => {
        const t = new Date(i.interrupted_at).getTime();
        return t >= reportStartTime && t <= currentTime;
      }),
    [interruptions, reportStartTime, currentTime],
  );
  const focusInsights = useMemo(
    () =>
      getFocusInsights(exportSessions, reportNow, {
        subjects,
        interruptions: reportInterruptions,
        startTime: reportStartTime,
      }),
    [exportSessions, reportNow, subjects, reportInterruptions, reportStartTime],
  );
  const levelProgress =
    engagementRewards?.level ?? (engagementRewards ? getLevelProgress(engagementRewards.totalXp) : null);
  const report = useMemo(
    () =>
      buildProductivityReport(
        exportSessions,
        dailyStats,
        subjects,
        reportInterruptions.length,
        reportRange,
        reportNow,
      ),
    [exportSessions, dailyStats, subjects, reportInterruptions.length, reportRange, reportNow],
  );
  const names = useMemo(() => new Map(subjects.map((x) => [x.id, x.name])), [subjects]);
  const subjectName = useCallback(
    (x: FocusSession) => (x.subject_id ? (names.get(x.subject_id) ?? 'Other subject') : 'Unassigned'),
    [names],
  );
  const filteredSessions = useMemo(
    () =>
      activeTab === 'history'
        ? exportSessions.filter((x) => historyMatches(x, subjectName(x), query, filterSubjectId))
        : [],
    [activeTab, exportSessions, query, filterSubjectId, subjectName],
  );
  const dailyGoalMinutes = user?.daily_goal_minutes ?? 120;
  const weeklyGoalMinutes = user?.weekly_goal_minutes ?? 600;
  const productivityScore = useMemo(
    () =>
      computeProductivityScore({
        report,
        dailyGoalMinutes,
        tasks,
        habits,
        habitCompletions,
        now: reportNow,
      }),
    [report, dailyGoalMinutes, tasks, habits, habitCompletions, reportNow],
  );
  const maxWeeklyFocusSeconds = useMemo(() => {
    const byWeek = new Map<string, number>();
    for (const ses of completedFocusSessions) {
      const localKey = toLocalDateKey(ses.start_time);
      const d = new Date(`${localKey}T12:00:00Z`);
      const monday = new Date(d);
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      const weekKey = monday.toISOString().slice(0, 10);
      byWeek.set(weekKey, (byWeek.get(weekKey) ?? 0) + Math.max(0, ses.duration_seconds ?? 0));
    }
    let maxVal = 0;
    for (const secs of byWeek.values()) {
      if (secs > maxVal) maxVal = secs;
    }
    return maxVal;
  }, [completedFocusSessions]);
  const previousPeriodFocusSeconds = useMemo(() => {
    if (reportRange === 'all') return null;
    const currentStart = new Date(reportNow);
    currentStart.setHours(0, 0, 0, 0);
    currentStart.setDate(currentStart.getDate() - reportRange + 1);
    const previousStart = new Date(currentStart);
    previousStart.setDate(previousStart.getDate() - reportRange);
    const previousSessions = completedFocusSessions.filter((session) => {
      const timestamp = new Date(session.start_time).getTime();
      return timestamp >= previousStart.getTime() && timestamp < currentStart.getTime();
    });
    return previousSessions.length
      ? previousSessions.reduce((total, session) => total + Math.max(0, session.duration_seconds ?? 0), 0)
      : null;
  }, [completedFocusSessions, reportNow, reportRange]);
  const focusChangePercent = previousPeriodFocusSeconds
    ? Math.round(((report.focusSeconds - previousPeriodFocusSeconds) / previousPeriodFocusSeconds) * 100)
    : null;

  const handleExportReport = async (format: ReportExportFormat) => {
    setExportingReport(true);
    try {
      const result = await exportProductivityReport(format, {
        range: reportRange,
        generatedAt: new Date(),
        report,
        focusInsights,
        productivityScore,
        subjects,
        sessions: exportSessions,
        interruptionCount: reportInterruptions.length,
      });
      useToastStore.getState().show(result.message, 'success');
    } catch (error) {
      console.error('[Statistics] Report export failed:', error);
      Alert.alert('Export failed', error instanceof Error ? error.message : 'Unable to export this report.');
    } finally {
      setExportingReport(false);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    Alert.alert('Delete Session', 'Are you sure you want to delete this recorded session?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await sessionRepository.delete(userId, sessionId, user?.daily_goal_minutes ?? 120);
            await loadData();
          } catch {
            Alert.alert('Unable to delete session', 'Try again.');
          }
        },
      },
    ]);
  };

  const handleSaveNotes = async () => {
    if (editingSession) {
      try {
        await sessionRepository.updateNotes(editingSession.user_id, editingSession.id, editNotes);
        setEditingSession(null);
      } catch {
        Alert.alert('Unable to save notes', 'Try again.');
        return;
      }
      await loadData();
    }
  };

  const { totalHours, totalSessions, deepWorkSessions, dailyGoalsAchieved, streak, studiedDays } =
    useMemo(() => {
      const qualified = completedFocusSessions.filter(
        (x) => (x.duration_seconds ?? 0) >= MIN_SESSION_SECONDS,
      );
      return {
        totalHours: qualified.reduce((n, x) => n + (x.duration_seconds ?? 0), 0) / 3600,
        totalSessions: qualified.length,
        deepWorkSessions: completedFocusSessions.filter((x) => x.focus_mode === 'deep_work').length,
        dailyGoalsAchieved: dailyStats.filter((x) => x.goal_achieved).length,
        streak: statsRepository.calculateStreak(
          dailyStats.filter((x) => x.total_seconds >= STREAK_MIN_SECONDS).map((x) => x.stat_date),
        ).current,
        studiedDays: dailyStats.filter((x) => x.total_seconds > 0).length,
      };
    }, [completedFocusSessions, dailyStats]);
  const history = (id: string | null) => {
    setQuery('');
    setFilterSubjectId(id);
    setActiveTab('history');
  };
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />;
  const action = (icon: React.ComponentProps<typeof Ionicons>['name'], label: string, press: () => void) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={styles.action}
    >
      <Ionicons name={icon} size={22} color={icon === 'trash-outline' ? colors.danger : colors.text} />
    </TouchableOpacity>
  );
  const chip = (label: string, selected: boolean, press: () => void, tab = false, key = label) => (
    <TouchableOpacity
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={press}
      style={[
        styles.chip,
        { flexGrow: 1, backgroundColor: selected ? (tab ? colors.surface : colors.accent) : colors.surfaceSecondary },
      ]}
    >
      <Text
        style={{
          color: selected ? (tab ? colors.accent : colors.onAccent) : colors.textSecondary,
          fontSize: 13,
          fontWeight: '700',
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={isGrowthTab ? [] : ['top']}>
      <View style={styles.line}>
        {!isGrowthTab && action('arrow-back', 'Back', () => (router.canGoBack() ? router.back() : router.replace('/')))}
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontSize: 26, fontWeight: '700', color: colors.text, letterSpacing: -0.4 }}
        >
          Growth
        </Text>
        <SyncStatusPill />
        {exportingReport ? (
          <ActivityIndicator />
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Share or export report"
            onPress={() => setSheet(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
            }}
          >
            <Ionicons name="share-outline" size={14} color={colors.text} />
            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>Share card</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={[styles.tabs, { backgroundColor: colors.surfaceSecondary }]}>
        {chip('Overview', activeTab === 'analytics', () => setActiveTab('analytics'), true)}
        {chip('History', activeTab === 'history', () => history(null), true)}
        {chip('Milestones', activeTab === 'achievements', () => setActiveTab('achievements'), true)}
      </View>
      {activeTab !== 'achievements' && (
        <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:16,gap:6,paddingVertical:8}}>
          {([1, 7, 30, 365, 90, 'all'] as const).map((r) =>
            chip(({1:'Day',7:'Week',30:'Month',365:'Year',90:'90 days',all:'All time'})[r], reportRange === r, () => {
              setReportRange(r);
              setFilterSubjectId(null);
            }),
          )}
        </ScrollView></View>
      )}
      {loadError && (
        <TouchableOpacity onPress={onRefresh}>
          <Text style={{ padding: 14, color: colors.danger }}>Some data could not load. Tap to retry.</Text>
        </TouchableOpacity>
      )}
      {loading ? (
        <ActivityIndicator style={{ margin: 40 }} color={colors.accent} />
      ) : activeTab === 'history' ? (
        <>
          <TextInput
            accessibilityLabel="Search history"
            value={query}
            onChangeText={setQuery}
            placeholder="Search subjects, notes, modes or YYYY-MM-DD"
            placeholderTextColor={colors.textSecondary}
            style={{
              marginHorizontal: 16,
              marginVertical: 8,
              padding: 14,
              borderRadius: 16,
              backgroundColor: colors.surface,
              color: colors.text,
            }}
          />
          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16 }}
            >
              {chip('All subjects', !filterSubjectId, () => setFilterSubjectId(null))}
              {report.subjectSeconds.map((x) => {
                const id = x.id ?? 'unassigned';
                return chip(x.name, id === filterSubjectId, () => setFilterSubjectId(id), false, id);
              })}
            </ScrollView>
          </View>
          <FlatList
            data={filteredSessions}
            keyboardShouldPersistTaps="handled"
            refreshControl={refresh}
            keyExtractor={(x) => x.id}
            contentContainerStyle={styles.content}
            ListEmptyComponent={
              <Text style={{ color: colors.textSecondary }}>
                No completed focus sessions match this range and filters.
              </Text>
            }
            renderItem={({ item: x }) => (
              <Card variant="outlined" style={{ padding: 16, gap: 6 }}>
                <View style={styles.between}>
                  <Text style={{ color: colors.text, flex: 1, fontSize: 17, fontWeight: '700' }}>
                    {subjectName(x)}
                  </Text>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>
                    {focusDuration(x.duration_seconds ?? 0)}
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary }}>
                  {formatShortDate(x.start_time)} · {formatTime(x.start_time)}
                </Text>
                {x.notes ? <Text style={{ color: colors.text }}>{x.notes}</Text> : null}
                <View style={styles.between}>
                  <Text style={{ color: colors.textSecondary, flex: 1 }}>
                    {x.focus_mode?.replace(/_/g, ' ')}
                  </Text>
                  {action('create-outline', 'Edit notes', () => {
                    setEditingSession(x);
                    setEditNotes(x.notes ?? '');
                  })}
                  {action('trash-outline', 'Delete session', () => handleDeleteSession(x.id))}
                </View>
              </Card>
            )}
          />
        </>
      ) : (
        <ScrollView key={activeTab} contentContainerStyle={styles.content} refreshControl={refresh}>
          {activeTab === 'analytics' ? (
            <>
              {!hideProductivityScore && (
                <Card variant="outlined" style={styles.reportCard}>
                  <View style={styles.scoreHeaderRow}>
                    <ProgressRing size={104} strokeWidth={6} progress={(productivityScore.score??0)/100}>
                      <ProgressRing size={86} strokeWidth={5} progress={report.consistencyPercent/100} color={colors.highlight}>
                        <ProgressRing size={70} strokeWidth={5} progress={(report.completionRate??0)/100} color={colors.secondary}>
                          <Text style={{fontSize:20,fontWeight:'700',color:colors.text}}>{productivityScore.score??'—'}</Text>
                          <Text style={{fontSize:11,color:colors.textSecondary}}>Score</Text>
                        </ProgressRing>
                      </ProgressRing>
                    </ProgressRing>
                    <View style={{flex:1,gap:9}}>
                      {[
                        ['Focus time',focusDuration(report.focusSeconds),colors.accent],
                        ['Consistency',report.consistencyPercent+'%',colors.highlight],
                        ['Completion',report.completionRate===null?'—':report.completionRate+'%',colors.secondary],
                      ].map(([label,value,tint])=><View key={label} style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:5}}>
                        <View style={{width:7,height:7,backgroundColor:tint,borderRadius:4}}/>
                        <Text style={{fontSize:12,color:colors.textSecondary,flexGrow:1}}>{label}</Text>
                        <Text style={{fontSize:13,color:colors.text,fontWeight:'600'}}>{value}</Text>
                      </View>)}
                    </View>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{ expanded: details }}
                    onPress={() => setDetails(!details)}
                  >
                    <Text style={{ color: colors.accent, paddingVertical: 10 }}>
                      {details ? 'Hide factors' : 'How your score works'}
                    </Text>
                  </TouchableOpacity>
                  {details && (
                    <View style={styles.scoreFactorsList}>
                      <Text style={{color:colors.textSecondary}}>{productivityScore.tier} · {productivityScore.summary}</Text>
                      {productivityScore.factors.map((factor) => (
                        <View key={factor.key} style={styles.scoreFactorRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.challengeTitle, { color: colors.text }]}>
                              {factor.label} · {factor.weight}%
                            </Text>
                            <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                              {factor.detail}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.challengePercent,
                              { color: factor.score !== null ? colors.accent : colors.textTertiary },
                            ]}
                          >
                            {factor.score !== null ? `${factor.score}%` : '—'}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </Card>
              )}
              {focusInsights.bestStartWindow && (
                <View style={{padding:16,borderRadius:20,backgroundColor:colors.surfaceSecondary,gap:5}}>
                  <Text style={{fontWeight:'700',color:colors.text}}>Peak window · {focusInsights.bestStartWindow}</Text>
                  <Text style={{color:colors.textSecondary}}>Based on {focusInsights.sessionCount} sessions in this period.</Text>
                </View>
              )}
              <FocusOverview
                key={reportRange}
                range={reportRange}
                now={reportNow}
                report={report}
                insights={focusInsights}
                subjects={subjects}
                goal={dailyGoalMinutes}
                change={focusChangePercent}
                history={history}
                start={() => router.push('/(tabs)/timer')}
              />
              <TouchableOpacity
                accessibilityRole="button"
                style={[
                  styles.between,
                  { backgroundColor: colors.accentLight, padding: 16, borderRadius: 16 },
                ]}
                onPress={() => router.push('/insights/weekly-recap' as never)}
              >
                <Text style={{ fontWeight: '700', color: colors.accent }}>Weekly recap</Text>
                <Ionicons name="arrow-forward" color={colors.accent} size={19} />
              </TouchableOpacity>
              <StudySpaces key={userId} owner={userId} mode="report" sessions={exportSessions} events={reportInterruptions} />
            </>
          ) : (
            <>
              {' '}
              <Card variant="outlined" style={styles.rewardsCard}>
                <View style={styles.focusDnaHeading}>
                  <View style={[styles.focusDnaIcon, { backgroundColor: colors.surfaceSecondary }]}>
                    <Ionicons name="trophy-outline" size={20} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.chartTitle, { color: colors.text, marginTop: 0 }]}>
                      Rewards & challenges
                    </Text>
                    <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                      Earn XP from completed focus sessions, tasks, daily goals, and digital detox; 500 XP per
                      level.
                    </Text>
                  </View>
                </View>
                {engagementRewards ? (
                  <>
                    <View style={styles.rewardSummary}>
                      <View>
                        <Text style={[styles.rewardValue, { color: colors.text }]}>
                          Level {levelProgress?.level ?? 1}
                        </Text>
                        <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                          {engagementRewards.totalXp} XP total
                        </Text>
                      </View>
                      <Text style={[styles.rewardNext, { color: colors.accent }]}>
                        {levelProgress?.xpToNextLevel ?? 500} XP to next level
                      </Text>
                    </View>
                    <View style={[styles.rewardProgressTrack, { backgroundColor: colors.surfaceSecondary }]}>
                      <View
                        style={[
                          styles.rewardProgressFill,
                          {
                            width: `${(levelProgress?.progress ?? 0) * 100}%`,
                            backgroundColor: colors.accent,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.rewardSectionLabel, { color: colors.textSecondary }]}>
                      ACTIVE CHALLENGES
                    </Text>
                    {engagementRewards.challenges.length ? (
                      engagementRewards.challenges.map((challenge) => {
                        const progress = Math.min(
                          1,
                          challenge.progressSeconds / Math.max(1, challenge.targetSeconds),
                        );
                        return (
                          <View key={challenge.id} style={styles.challengeRow}>
                            <View style={styles.challengeCopy}>
                              <Text style={[styles.challengeTitle, { color: colors.text }]}>
                                {challenge.title}
                              </Text>
                              <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                                {formatDuration(challenge.progressSeconds)} /{' '}
                                {formatDuration(challenge.targetSeconds)}
                              </Text>
                            </View>
                            <Text
                              style={[
                                styles.challengePercent,
                                { color: challenge.completed ? colors.accent : colors.textSecondary },
                              ]}
                            >
                              {challenge.completed ? 'Done' : `${Math.round(progress * 100)}%`}
                            </Text>
                          </View>
                        );
                      })
                    ) : (
                      <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                        No active challenges are configured right now.
                      </Text>
                    )}
                    <Text
                      style={[
                        styles.rewardSectionLabel,
                        { color: colors.textSecondary, marginTop: Spacing.sm },
                      ]}
                    >
                      RECENT XP
                    </Text>
                    {engagementRewards.history.length ? (
                      engagementRewards.history.slice(0, 5).map((event) => (
                        <View key={event.id} style={styles.xpHistoryRow}>
                          <Text style={[styles.body, { color: colors.text, flex: 1 }]}>
                            {event.reason.replace(/_/g, ' ')}
                          </Text>
                          <Text style={[styles.challengePercent, { color: colors.accent }]}>
                            +{event.amount} XP
                          </Text>
                        </View>
                      ))
                    ) : (
                      <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                        Complete a focus block or task to earn your first XP.
                      </Text>
                    )}
                  </>
                ) : (
                  <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
                    {engagementError
                      ? 'Rewards are temporarily unavailable. Pull to refresh and try again.'
                      : 'Pull to refresh to compute your local XP and active challenges.'}
                  </Text>
                )}
              </Card>
              <View style={styles.achievementsList}>
                {achievementCatalog.map((ach) => {
                  let progress = 0;
                  let isEarned = earnedAchievementIds.has(ach.id);

                  if (ach.achievement_type === 'hours') {
                    progress = Math.min(1, totalHours / Math.max(1, ach.threshold));
                    isEarned = isEarned || totalHours >= ach.threshold;
                  } else if (ach.achievement_type === 'sessions') {
                    progress = Math.min(1, totalSessions / Math.max(1, ach.threshold));
                    isEarned = isEarned || totalSessions >= ach.threshold;
                  } else if (ach.achievement_type === 'streak') {
                    progress = Math.min(1, streak / Math.max(1, ach.threshold));
                    isEarned = isEarned || streak >= ach.threshold;
                  } else if (ach.achievement_type === 'deep_work') {
                    progress = Math.min(1, deepWorkSessions / Math.max(1, ach.threshold));
                    isEarned = isEarned || deepWorkSessions >= ach.threshold;
                  } else if (ach.achievement_type === 'daily_goal') {
                    progress = Math.min(1, dailyGoalsAchieved / Math.max(1, ach.threshold));
                    isEarned = isEarned || dailyGoalsAchieved >= ach.threshold;
                  } else if (ach.achievement_type === 'weekly_goal') {
                    const weeklyTargetSecs = Math.max(60, weeklyGoalMinutes * 60);
                    progress = Math.min(
                      1,
                      maxWeeklyFocusSeconds / (weeklyTargetSecs * Math.max(1, ach.threshold)),
                    );
                    isEarned = isEarned || progress >= 1;
                  } else {
                    progress = Math.min(1, studiedDays / Math.max(1, ach.threshold));
                    isEarned = isEarned || studiedDays >= ach.threshold;
                  }

                  return (
                    <Card
                      key={ach.id}
                      variant="outlined"
                      style={[styles.achievementCard, { opacity: isEarned ? 1 : 1 }]}
                    >
                      <View style={styles.achievementLeft}>
                        <Text style={styles.achievementIcon}>{ach.icon}</Text>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={[styles.achievementTitle, { color: colors.text }]}>{ach.title}</Text>
                            {isEarned && <Ionicons name="checkmark-circle" size={16} color={colors.accent} />}
                          </View>
                          <Text style={[styles.achievementDesc, { color: colors.textSecondary }]}>
                            {ach.description}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.achievementProgressText,
                          { color: isEarned ? colors.accent : colors.textTertiary },
                        ]}
                      >
                        {isEarned ? 100 : Math.round(progress * 100)}%
                      </Text>
                      {isEarned && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Share ${ach.title}`}
                          hitSlop={8}
                          onPress={() =>
                            router.push(
                              `/share?template=focus_achievement&entityType=achievement&entityId=${ach.id}&title=${encodeURIComponent(ach.title)}&subtitle=${encodeURIComponent(ach.description)}&metricValue=${encodeURIComponent(ach.icon)}` as never,
                            )
                          }
                        >
                          <Ionicons name="share-outline" size={22} color={colors.accent} />
                        </TouchableOpacity>
                      )}
                    </Card>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>
      )}
      <BottomSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title="Export report"
        subtitle={reportRange === 1 ? 'Today' : reportRange === 'all' ? 'All time' : 'Last ' + reportRange + ' days'}
      >
        {(['pdf', 'csv', 'json'] as const).map((f) => (
          <TouchableOpacity
            accessibilityRole="button"
            key={f}
            style={[styles.between, { paddingVertical: 16 }]}
            onPress={() => {
              setSheet(false);
              void handleExportReport(f);
            }}
          >
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{f.toUpperCase()}</Text>
            <Ionicons name="download-outline" color={colors.accent} size={20} />
          </TouchableOpacity>
        ))}
      </BottomSheet>
      {/* Edit Session Notes Modal */}
      <Modal
        visible={Boolean(editingSession)}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setEditingSession(null)}
      >
        <SafeAreaView style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Edit Session Notes</Text>
            <TextInput
              style={[
                styles.editNotesInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              multiline
              numberOfLines={4}
              value={editNotes}
              onChangeText={setEditNotes}
              placeholder="What did you work on during this session?"
              placeholderTextColor={colors.textTertiary}
            />
            <View style={styles.modalBtnRow}>
              <Button
                title="Cancel"
                onPress={() => setEditingSession(null)}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
              />
              <Button
                title="Save Notes"
                onPress={handleSaveNotes}
                variant="primary"
                size="md"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 4, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  action: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    marginHorizontal: 16,
    marginVertical: 10,
    borderRadius: 17,
    flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 10,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  container: {
    flex: 1,
  },
  scoreHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  scoreBadge: {
    minWidth: 72,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreBadgeValue: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
  },
  scoreBadgeTier: {
    fontSize: 11,
    fontWeight: '600',
  },
  scoreFactorsList: {
    gap: Spacing.sm,
  },
  scoreFactorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  reportCard: {
    padding: Spacing.base,
    gap: Spacing.md,
  },
  xpHistoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  body: {
    fontSize: Typography.fontSize.sm,
  },
  rewardsCard: {
    padding: Spacing.base,
    gap: Spacing.md,
  },
  rewardSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  rewardValue: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  rewardNext: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  rewardProgressTrack: {
    height: 8,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  rewardProgressFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  rewardSectionLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: Typography.letterSpacing.wide,
  },
  challengeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  challengeCopy: {
    flex: 1,
  },
  challengeTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  challengePercent: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  focusDnaHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  focusDnaIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '600',
    marginTop: Spacing.sm,
  },
  cardSubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'left',
  },
  achievementsList: {
    gap: Spacing.md,
  },
  achievementCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.base,
  },
  achievementLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
  },
  achievementIcon: {
    fontSize: 28,
  },
  achievementTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  achievementDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  achievementProgressText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    marginLeft: Spacing.sm,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: BorderRadius['2xl'],
    padding: Spacing.xl,
  },
  modalTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginBottom: Spacing.base,
    textAlign: 'center',
  },
  editNotesInput: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.base,
    fontSize: Typography.fontSize.sm,
    borderWidth: 1,
    textAlignVertical: 'top',
    height: 100,
    marginBottom: Spacing.lg,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
