import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  Platform,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { statsRepository, type EngagementRewards } from '../../repositories/statsRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { achievementRepository } from '../../repositories/achievementRepository';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { WeeklyBarChart } from '../../components/charts/WeeklyBarChart';
import { HeatmapChart } from '../../components/charts/HeatmapChart';
import { SubjectPieChart } from '../../components/charts/SubjectPieChart';
import { ACHIEVEMENTS } from '../../constants/achievements';
import { getFocusInsights } from '../../utils/focusInsights';
import { formatDuration, formatMinutes, formatShortDate, formatTime } from '../../utils/timeUtils';
import type { AnalyticsSummary, FocusSession, DailyStatistic, FocusInterruption } from '../../types';
import { buildProductivityReport, getLevelProgress, type ReportRange } from '../../utils/productivityReports';
import { Typography } from '../../theme/typography';
import { SyncStatusPill } from '../../components/ui/SyncStatusPill';
import { BorderRadius, Spacing } from '../../theme/spacing';

export default function StatisticsScreen() {
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects } = useSubjectStore();

  const [ refreshing, setRefreshing ] = useState( false );
  const [ analytics, setAnalytics ] = useState<AnalyticsSummary | null>( null );
  const [ sessions, setSessions ] = useState<FocusSession[]>( [] );
  const [ dailyStats, setDailyStats ] = useState<DailyStatistic[]>( [] );
  const [ interruptions, setInterruptions ] = useState<FocusInterruption[]>( [] );
  const [ achievementCatalog, setAchievementCatalog ] = useState( ACHIEVEMENTS );
  const [ earnedAchievementIds, setEarnedAchievementIds ] = useState<Set<string>>( new Set() );
  const [ loadError, setLoadError ] = useState<string | null>( null );
  const [engagementRewards, setEngagementRewards] = useState<EngagementRewards | null>( null );
  const [engagementError, setEngagementError] = useState<string | null>( null );
  const [ filterSubjectId, setFilterSubjectId ] = useState<string | null>( null );
  const [ activeTab, setActiveTab ] = useState<'analytics' | 'history' | 'achievements'>( 'analytics' );
  const [reportRange, setReportRange] = useState<ReportRange>(7);
  const [exportingReport, setExportingReport] = useState(false);
  const [currentTime, setCurrentTime] = useState<number | null>(null);

  // Edit notes state
  const [ editingSession, setEditingSession ] = useState<FocusSession | null>( null );
  const [ editNotes, setEditNotes ] = useState( '' );

  const userId = user?.id || 'guest_user';

  const loadData = useCallback( async () => {
    let achievementError: string | null = null;
    const rewardsPromise = statsRepository.getEngagementRewards( userId ).then( ( rewards ) => {
      setEngagementRewards( rewards );
      setEngagementError( null );
    } ).catch( ( error: unknown ) => {
      console.error( '[Engagement] Could not load XP and challenges:', error );
      setEngagementRewards( null );
      setEngagementError( error instanceof Error ? error.message : 'Unable to load XP and challenges.' );
    } );
    try {
      const [ analyticsData, allSessions, rawDailyStats, catalog, earned, rawInterruptions ] = await Promise.all( [
        statsRepository.getAnalytics( userId ),
        sessionRepository.getAll( userId ),
        statsRepository.getDailyStatistics( userId ),
        achievementRepository.getCatalog(),
        achievementRepository.getEarned( userId ).catch( ( error ) => {
          console.error( '[Achievements] Could not load earned achievements:', error );
          achievementError = error instanceof Error
            ? error.message
            : 'Unable to load earned achievements.';
          return [];
        } ),
        statsRepository.getFocusInterruptions(userId),
      ] );
      setCurrentTime(Date.now());
      setLoadError( achievementError );
      setAnalytics( analyticsData );
      setSessions( allSessions );
      setDailyStats( rawDailyStats );
      setInterruptions(rawInterruptions);
      setAchievementCatalog( catalog );
      setEarnedAchievementIds( new Set( earned.map( ( item ) => item.achievement_id ) ) );
      await rewardsPromise;
    } catch ( error ) {
      console.error( '[Statistics] Could not load statistics:', error );
      setLoadError( error instanceof Error ? error.message : 'Unable to load statistics.' );
    }
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      loadData();
    }, [ loadData ] )
  );

  const onRefresh = async () => {
    setRefreshing( true );
    try {
      await loadData();
    } finally {
      setRefreshing( false );
    }
  };

  const filteredSessions = sessions.filter((session) =>
    session.status === 'completed' && (!filterSubjectId || session.subject_id === filterSubjectId)
  );
  const completedFocusSessions = sessions.filter(
    (session) => session.status === 'completed' && session.session_type !== 'break'
  );
  const focusInsights = useMemo( () => getFocusInsights( sessions ), [ sessions ] );
  const levelProgress = engagementRewards ? getLevelProgress(engagementRewards.totalXp) : null;
  const reportRangeDays = typeof reportRange === 'number' ? reportRange : null;
  const reportNow = useMemo(
    () => currentTime === null ? new Date(0) : new Date(currentTime),
    [currentTime]
  );
  const reportStartTime = reportRange === 'all'
    ? Number.NEGATIVE_INFINITY
    : (() => {
      const start = new Date(reportNow);
      start.setUTCHours(0, 0, 0, 0);
      start.setUTCDate(start.getUTCDate() - (reportRangeDays ?? 0) + 1);
      return start.getTime();
    })();
  const reportInterruptions = interruptions.filter((interruption) => {
    const timestamp = new Date(interruption.interrupted_at).getTime();
    return timestamp >= reportStartTime && timestamp <= reportNow.getTime();
  });
  const report = useMemo(
    () => buildProductivityReport(sessions, dailyStats, subjects, reportInterruptions.length, reportRange, reportNow),
    [dailyStats, reportInterruptions.length, reportNow, reportRange, sessions, subjects]
  );
  const exportSessions = useMemo(() => {
    const reportStart = reportRange === 'all' ? null : new Date(reportNow);
    if (reportStart) {
      reportStart.setUTCHours(0, 0, 0, 0);
      reportStart.setUTCDate(reportStart.getUTCDate() - (reportRangeDays ?? 0) + 1);
    }
    return sessions.filter((session) => {
      const timestamp = new Date(session.start_time).getTime();
      return Number.isFinite(timestamp) &&
        (!reportStart || timestamp >= reportStart.getTime()) &&
        timestamp <= reportNow.getTime();
    });
  }, [reportNow, reportRange, reportRangeDays, sessions]);
  const previousPeriodFocusSeconds = useMemo(() => {
    if (reportRange === 'all') return null;
    const currentStart = new Date(reportNow);
    currentStart.setUTCHours(0, 0, 0, 0);
    currentStart.setUTCDate(currentStart.getUTCDate() - reportRange + 1);
    const previousStart = new Date(currentStart);
    previousStart.setUTCDate(previousStart.getUTCDate() - reportRange);
    const previousSessions = completedFocusSessions.filter((session) => {
      const timestamp = new Date(session.start_time).getTime();
      return timestamp >= previousStart.getTime() && timestamp < currentStart.getTime();
    });
    return previousSessions.length
      ? previousSessions.reduce((total, session) => total + Math.max(0, session.duration_seconds ?? 0), 0)
      : null;
  }, [completedFocusSessions, reportNow, reportRange]);

  const reportChartData = useMemo(() => {
    const dateMap = new Map(report.dailyFocusSeconds.map((item) => [item.date, item.seconds]));
    if (reportRange === 7) {
      return Array.from({length: 7}, (_, index) => {
        const date = new Date(reportNow);
        date.setUTCHours(0, 0, 0, 0);
        date.setUTCDate(date.getUTCDate() - 6 + index);
        const key = date.toISOString().slice(0, 10);
        return {day: date.toLocaleDateString(undefined, {weekday: 'short', timeZone: 'UTC'}), date: key,
          minutes: Math.round((dateMap.get(key) ?? 0) / 60), sessions: 0};
      });
    }
    const months = reportRange === 'all' ? 12 : Math.ceil(reportRange / 7);
    const groups = new Map<string, {date: string; label: string; seconds: number}>();
    for (const [dateKey, seconds] of dateMap) {
      const date = new Date(`${dateKey}T12:00:00Z`);
      let groupKey: string;
      let label: string;
      if (reportRange === 'all') {
        groupKey = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
        label = date.toLocaleDateString(undefined, {month: 'short', timeZone: 'UTC'});
      } else {
        const monday = new Date(date);
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        groupKey = monday.toISOString().slice(0, 10);
        label = monday.toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
      }
      const current = groups.get(groupKey) ?? {date: dateKey, label, seconds: 0};
      current.seconds += seconds;
      groups.set(groupKey, current);
    }
    return Array.from(groups.entries()).slice(-months).map(([key, value]) => ({
      day: value.label,
      date: key,
      minutes: Math.round(value.seconds / 60),
      sessions: 0,
    }));
  }, [report.dailyFocusSeconds, reportNow, reportRange]);

  const handleExportReport = async (format: 'json' | 'pdf') => {
    setExportingReport(true);
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        user: user?.display_name ?? 'Study report',
        range: reportRange === 'all' ? 'all time' : `last ${reportRange} days`,
        report,
        sessions: exportSessions.map((session) => ({
          id: session.id,
          subject_id: session.subject_id,
          task_id: session.task_id ?? null,
          start_time: session.start_time,
          end_time: session.end_time,
          duration_seconds: session.duration_seconds,
          status: session.status,
          session_type: session.session_type,
          focus_mode: session.focus_mode,
        })),
        interruptions: reportInterruptions.map((interruption) => ({
          interrupted_at: interruption.interrupted_at,
          reason: interruption.reason,
        })),
      };
      if (format === 'json') {
        await Share.share({
          title: 'Focus study report',
          message: JSON.stringify(payload, null, 2),
        });
        return;
      }
      const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
      })[character] ?? character);
      const subjectRows = report.subjectSeconds.map((item) =>
        `<tr><td>${escapeHtml(item.name)}</td><td>${item.sessions}</td><td>${formatDuration(item.seconds)}</td></tr>`
      ).join('');
      const html = `<html><head><meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>body{font-family:Arial,sans-serif;color:#17221d;padding:32px}h1{color:#16845b}
        .grid{display:flex;gap:12px;flex-wrap:wrap}.metric{padding:14px;background:#f1f6f3;border-radius:12px}
        table{width:100%;border-collapse:collapse;margin-top:20px}td,th{text-align:left;padding:9px;border-bottom:1px solid #dfe8e2}</style>
        </head><body><h1>Focus Study Report</h1><p>${escapeHtml(payload.range)} · Generated ${escapeHtml(new Date().toLocaleDateString())}</p>
        <div class="grid"><div class="metric"><b>Focus time</b><br/>${formatDuration(report.focusSeconds)}</div>
        <div class="metric"><b>Sessions</b><br/>${report.completedSessions}</div>
        <div class="metric"><b>Study consistency</b><br/>${report.consistencyPercent}%</div>
        <div class="metric"><b>Interruptions</b><br/>${report.interruptionCount}</div></div>
        <h2>Subject report</h2><table><thead><tr><th>Subject</th><th>Sessions</th><th>Focus time</th></tr></thead><tbody>${subjectRows}</tbody></table>
        <h2>Session duration distribution</h2><p>${report.durationBuckets.map((bucket) => `${escapeHtml(bucket.label)}: ${bucket.count}`).join(' · ')}</p>
        </body></html>`;
      if (Platform.OS === 'web') {
        await Print.printAsync({html});
      } else {
        const {uri} = await Print.printToFileAsync({html});
        await Sharing.shareAsync(uri, {mimeType: 'application/pdf', UTI: '.pdf'});
      }
    } catch (error) {
      console.error('[Statistics] Report export failed:', error);
      Alert.alert('Export failed', error instanceof Error ? error.message : 'Unable to export this report.');
    } finally {
      setExportingReport(false);
    }
  };

  const handleDeleteSession = ( sessionId: string ) => {
    Alert.alert( 'Delete Session', 'Are you sure you want to delete this recorded session?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await sessionRepository.delete( userId, sessionId, user?.daily_goal_minutes ?? 120 );
          await loadData();
        },
      },
    ] );
  };

  const handleSaveNotes = async () => {
    if ( editingSession ) {
      await sessionRepository.updateNotes( editingSession.user_id, editingSession.id, editNotes );
      setEditingSession( null );
      await loadData();
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
          />
        }
      >
        {loadError && (
          <Card variant="flat" style={styles.emptyCard}>
            <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
              Some productivity data could not be loaded. Pull to refresh and try again.
            </Text>
          </Card>
        )}
        {/* Header */}
        <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.title, { color: colors.text } ]}>Productivity Analytics</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Clear insights into your study habits and momentum
            </Text>
          </View>
          <SyncStatusPill />
        </View>

        {/* Tab Navigation */}
        <View style={[ styles.navTabs, { backgroundColor: colors.surfaceSecondary } ]}>
          <TouchableOpacity
            onPress={() => setActiveTab( 'analytics' )}
            style={[
              styles.navTabBtn,
              activeTab === 'analytics' && [ styles.activeTabBtn, { backgroundColor: colors.surface } ],
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                { color: activeTab === 'analytics' ? colors.text : colors.textSecondary },
              ]}
            >
              Analytics
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab( 'history' )}
            style={[
              styles.navTabBtn,
              activeTab === 'history' && [ styles.activeTabBtn, { backgroundColor: colors.surface } ],
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                { color: activeTab === 'history' ? colors.text : colors.textSecondary },
              ]}
            >
              History ({completedFocusSessions.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab( 'achievements' )}
            style={[
              styles.navTabBtn,
              activeTab === 'achievements' && [ styles.activeTabBtn, { backgroundColor: colors.surface } ],
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                { color: activeTab === 'achievements' ? colors.text : colors.textSecondary },
              ]}
            >
              Milestones
            </Text>
          </TouchableOpacity>
        </View>

        {/* TAB 1: ANALYTICS */}
        {activeTab === 'analytics' && (
          <View style={styles.tabContent}>
            <View style={[styles.rangeSelector, { backgroundColor: colors.surfaceSecondary }]}>
              {([7, 30, 90, 'all'] as ReportRange[]).map((range) => {
                const active = reportRange === range;
                return (
                  <TouchableOpacity
                    key={range}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setReportRange(range)}
                    style={[styles.rangeChip, { backgroundColor: active ? colors.surface : 'transparent' }]}
                  >
                    <Text style={{ color: active ? colors.text : colors.textSecondary, fontWeight: '600' }}>
                      {range === 'all' ? 'All' : `${range}d`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.reportHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.chartTitle, { color: colors.text }]}>
                  {reportRange === 7 ? 'Weekly productivity' : reportRange === 30 ? 'Monthly productivity' : `${reportRange === 'all' ? 'All-time' : '90-day'} report`}
                </Text>
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  {reportRange === 'all' ? 'Based on all recorded activity' : `Based on the last ${reportRange} days`}
                </Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Share JSON study report"
                onPress={() => void handleExportReport('json')}
                disabled={exportingReport}
                style={styles.exportAction}
              >
                <Ionicons name="share-outline" size={20} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Export PDF study report"
                onPress={() => void handleExportReport('pdf')}
                disabled={exportingReport}
                style={styles.exportAction}
              >
                <Ionicons name="document-text-outline" size={20} color={colors.accent} />
              </TouchableOpacity>
            </View>
            {/* Top Stat Summary Grid */}
            <View style={styles.statGrid}>
              <Card variant="outlined" style={styles.statBox}>
                <Text style={[ styles.statLabel, { color: colors.textSecondary } ]}>
                  TOTAL FOCUS
                </Text>
                <Text style={[ styles.statValue, { color: colors.text } ]}>
                  {formatDuration( report.focusSeconds )}
                </Text>
                <Text style={[ styles.statSub, { color: colors.textTertiary } ]}>Selected range</Text>
              </Card>

              <Card variant="outlined" style={styles.statBox}>
                <Text style={[ styles.statLabel, { color: colors.textSecondary } ]}>
                  SESSIONS
                </Text>
                <Text style={[ styles.statValue, { color: colors.text } ]}>
                  {report.completedSessions}
                </Text>
                <Text style={[ styles.statSub, { color: colors.textTertiary } ]}>
                  Avg {formatMinutes( report.completedSessions
                    ? Math.round(report.focusSeconds / report.completedSessions / 60)
                    : 0 )}
                </Text>
              </Card>

              <Card variant="outlined" style={styles.statBox}>
                <Text style={[ styles.statLabel, { color: colors.textSecondary } ]}>
                  STREAK
                </Text>
                <Text style={[ styles.statValue, { color: colors.text } ]}>
                  {analytics?.currentStreakDays || 0} 🔥
                </Text>
                <Text style={[ styles.statSub, { color: colors.textTertiary } ]}>
                  Best: {analytics?.longestStreakDays || 0}d
                </Text>
              </Card>

              <Card variant="outlined" style={styles.statBox}>
                <Text style={[ styles.statLabel, { color: colors.textSecondary } ]}>
                  GOAL RATE
                </Text>
                <Text style={[ styles.statValue, { color: colors.text } ]}>
                  {report.goalCompletionRate === null ? '—' : `${report.goalCompletionRate}%`}
                </Text>
                <Text style={[ styles.statSub, { color: colors.textTertiary } ]}>
                  {report.goalDays ? `${report.achievedGoalDays}/${report.goalDays} recorded days` : 'No goal data'}
                </Text>
              </Card>
            </View>

            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[styles.chartTitle, { color: colors.text }]}>Performance overview</Text>
              <View style={styles.reportMetricGrid}>
                <View style={styles.reportMetric}>
                  <Text style={[styles.reportValue, { color: colors.text }]}>{report.completionRate === null ? '—' : `${report.completionRate}%`}</Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>Session completion</Text>
                </View>
                <View style={styles.reportMetric}>
                  <Text style={[styles.reportValue, { color: colors.text }]}>{report.consistencyPercent}%</Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>Study consistency</Text>
                </View>
                <View style={styles.reportMetric}>
                  <Text style={[styles.reportValue, { color: colors.text }]}>{report.interruptionCount}</Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>Recorded interruptions</Text>
                </View>
              </View>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {report.terminalSessions} ended session(s) · {report.activeDays} active study day(s)
              </Text>
            </Card>

            {/* Most Productive Info Card */}
            <Card variant="flat" style={styles.infoHighlightCard}>
              <View style={styles.infoHighlightRow}>
                <View style={styles.infoHighlightCol}>
                  <Text style={[ styles.infoHighlightLabel, { color: colors.textSecondary } ]}>
                    Peak Day
                  </Text>
                  <Text style={[ styles.infoHighlightVal, { color: colors.text } ]}>
                    {analytics?.mostProductiveDay || 'Not enough data'}
                  </Text>
                </View>

                <View style={styles.infoDivider} />

                <View style={styles.infoHighlightCol}>
                  <Text style={[ styles.infoHighlightLabel, { color: colors.textSecondary } ]}>
                    Peak Hour
                  </Text>
                  <Text style={[ styles.infoHighlightVal, { color: colors.text } ]}>
                    {analytics?.mostProductiveHour !== null && analytics?.mostProductiveHour !== undefined
                      ? `${ analytics.mostProductiveHour }:00 - ${ analytics.mostProductiveHour + 1 }:00`
                      : 'Not enough data'}
                  </Text>
                </View>
              </View>
            </Card>

            <Card variant="outlined" style={styles.focusDnaCard}>
              <View style={styles.focusDnaHeading}>
                <View style={styles.focusDnaIcon}>
                  <Ionicons name="finger-print-outline" size={20} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chartTitle, { color: colors.text }]}>Focus DNA</Text>
                  <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                    Based on your last 30 days of completed focus sessions
                  </Text>
                </View>
              </View>
              <View style={styles.focusDnaMetrics}>
                <View style={styles.focusDnaMetric}>
                  <Text style={[styles.focusDnaValue, { color: colors.text }]}>
                    {focusInsights.focusedMinutes}
                  </Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>minutes focused</Text>
                </View>
                <View style={styles.focusDnaMetric}>
                  <Text style={[styles.focusDnaValue, { color: colors.text }]}>
                    {focusInsights.activeDays}/30
                  </Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>active days</Text>
                </View>
                <View style={styles.focusDnaMetric}>
                  <Text style={[styles.focusDnaValue, { color: colors.text }]}>
                    {focusInsights.averageSessionMinutes}m
                  </Text>
                  <Text style={[styles.statSub, { color: colors.textSecondary }]}>average session</Text>
                </View>
              </View>
              {focusInsights.hasEnoughEvidence ? (
                <View style={styles.focusDnaFindings}>
                  <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                    {focusInsights.bestStartWindow
                      ? `Most recorded sessions started ${focusInsights.bestStartWindow}.`
                      : 'Your session start times are spread across the day.'}
                  </Text>
                  {focusInsights.averageRating !== null ? (
                    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                      Average self-rating: {focusInsights.averageRating}/5 from rated sessions.
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  Not enough data for a reliable pattern yet. Log {focusInsights.sessionsNeeded} more session(s)
                  {focusInsights.minutesNeeded > 0 ? ` and ${focusInsights.minutesNeeded} more focus minute(s)` : ''}.
                </Text>
              )}
              <View style={[styles.historicalComparison, { borderTopColor: colors.border }]}>
                <Text style={[styles.rewardSectionLabel, { color: colors.textSecondary }]}>
                  PERIOD COMPARISON
                </Text>
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  {previousPeriodFocusSeconds === null
                    ? 'There is not enough prior-period focus data to compare.'
                    : `This period: ${formatDuration(report.focusSeconds)} · previous period: ${formatDuration(previousPeriodFocusSeconds)}.`}
                </Text>
              </View>
            </Card>

            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[styles.chartTitle, { color: colors.text }]}>Session duration distribution</Text>
              {report.completedSessions ? report.durationBuckets.map((bucket) => {
                const share = bucket.count / report.completedSessions;
                return (
                  <View key={bucket.label} style={styles.distributionRow}>
                    <Text style={[styles.distributionLabel, { color: colors.textSecondary }]}>{bucket.label}</Text>
                    <View style={[styles.distributionTrack, { backgroundColor: colors.surfaceSecondary }]}>
                      <View style={[styles.distributionFill, { width: `${share * 100}%`, backgroundColor: colors.accent }]} />
                    </View>
                    <Text style={[styles.distributionCount, { color: colors.text }]}>{bucket.count}</Text>
                  </View>
                );
              }) : (
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  Complete a focus session to see duration patterns.
                </Text>
              )}
            </Card>

            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[styles.chartTitle, { color: colors.text }]}>Subject-wise study time</Text>
              {report.subjectSeconds.length ? report.subjectSeconds.map((subject) => (
                <View key={subject.id ?? 'unassigned'} style={styles.subjectReportRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.challengeTitle, { color: colors.text }]}>{subject.name}</Text>
                    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>{subject.sessions} completed session(s)</Text>
                  </View>
                  <Text style={[styles.challengePercent, { color: colors.accent }]}>{formatDuration(subject.seconds)}</Text>
                </View>
              )) : (
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>No completed subject sessions in this range.</Text>
              )}
            </Card>

            <Card variant="outlined" style={styles.rewardsCard}>
              <View style={styles.focusDnaHeading}>
                <View style={[styles.focusDnaIcon, { backgroundColor: colors.surfaceSecondary }]}>
                  <Ionicons name="trophy-outline" size={20} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chartTitle, { color: colors.text }]}>Rewards & challenges</Text>
                  <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                    XP is earned from completed focus minutes; each 500 XP advances one level.
                  </Text>
                </View>
              </View>
              {engagementRewards ? (
                <>
                  <View style={styles.rewardSummary}>
                    <View>
                      <Text style={[styles.rewardValue, { color: colors.text }]}>Level {levelProgress?.level ?? 1}</Text>
                      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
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
                        { width: `${(levelProgress?.progress ?? 0) * 100}%`, backgroundColor: colors.accent },
                      ]}
                    />
                  </View>
                  <Text style={[styles.rewardSectionLabel, { color: colors.textSecondary }]}>ACTIVE CHALLENGES</Text>
                  {engagementRewards.challenges.length ? engagementRewards.challenges.map((challenge) => {
                    const progress = Math.min(1, challenge.progressSeconds / challenge.targetSeconds);
                    return (
                      <View key={challenge.id} style={styles.challengeRow}>
                        <View style={styles.challengeCopy}>
                          <Text style={[styles.challengeTitle, { color: colors.text }]}>{challenge.title}</Text>
                          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                            {formatDuration(challenge.progressSeconds)} / {formatDuration(challenge.targetSeconds)}
                          </Text>
                        </View>
                        <Text style={[styles.challengePercent, { color: challenge.completed ? colors.accent : colors.textSecondary }]}>
                          {challenge.completed ? 'Done' : `${Math.round(progress * 100)}%`}
                        </Text>
                      </View>
                    );
                  }) : (
                    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                      No active challenges are configured right now.
                    </Text>
                  )}
                  <Text style={[styles.rewardSectionLabel, { color: colors.textSecondary, marginTop: Spacing.sm }]}>RECENT XP</Text>
                  {engagementRewards.history.length ? engagementRewards.history.slice(0, 5).map((event) => (
                    <View key={event.id} style={styles.xpHistoryRow}>
                      <Text style={[styles.body, { color: colors.text }]}>{event.reason.replace(/_/g, ' ')}</Text>
                      <Text style={[styles.challengePercent, { color: colors.accent }]}>+{event.amount} XP</Text>
                    </View>
                  )) : (
                    <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>No XP events recorded yet.</Text>
                  )}
                </>
              ) : (
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  {engagementError
                    ? 'Rewards are temporarily unavailable. Pull to refresh and try again.'
                    : 'Sign in and apply the engagement migration to view your cloud rewards.'}
                </Text>
              )}
            </Card>

            {/* Weekly Bar Chart */}
            <Text style={[ styles.chartTitle, { color: colors.text } ]}>
              Weekly Study Pattern
            </Text>
            <Card variant="outlined" style={styles.chartCard}>
              {reportChartData.some( ( day ) => day.minutes > 0 ) ? (
                <WeeklyBarChart data={reportChartData} />
              ) : (
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
                  Complete a focus session to see your weekly pattern.
                </Text>
              )}
            </Card>

            {/* Subject Breakdown */}
            <Text style={[ styles.chartTitle, { color: colors.text } ]}>
              Subject Distribution
            </Text>
            <Card variant="outlined" style={styles.chartCard}>
              {analytics?.subjectData.some( ( subject ) => subject.totalSeconds > 0 ) ? (
                <SubjectPieChart data={analytics.subjectData} />
              ) : (
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
                  Subject breakdown will appear after you complete a session.
                </Text>
              )}
            </Card>

            {/* Monthly Heatmap */}
            <Text style={[ styles.chartTitle, { color: colors.text } ]}>
              30-Day Activity Heatmap
            </Text>
            <Card variant="outlined" style={styles.chartCard}>
              <HeatmapChart stats={dailyStats} />
            </Card>
          </View>
        )}

        {/* TAB 2: SESSION HISTORY */}
        {activeTab === 'history' && (
          <View style={styles.tabContent}>
            {/* Filter by Subject */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              <TouchableOpacity
                onPress={() => setFilterSubjectId( null )}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: !filterSubjectId ? colors.accent : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: !filterSubjectId ? '#FFFFFF' : colors.text },
                  ]}
                >
                  All Subjects
                </Text>
              </TouchableOpacity>

              {subjects.map( ( s ) => {
                const isSelected = filterSubjectId === s.id;
                return (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => setFilterSubjectId( s.id )}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {s.icon} {s.name}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </ScrollView>

            {/* Sessions List */}
            {filteredSessions.length === 0 ? (
              <Card variant="flat" style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>📜</Text>
                <Text style={[ styles.emptyTitle, { color: colors.text } ]}>
                  No session logs found
                </Text>
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
                  Your completed study sessions will appear here with timestamps, durations, and notes.
                </Text>
              </Card>
            ) : (
              <View style={styles.historyList}>
                {filteredSessions.map( ( ses ) => {
                  const sub = subjects.find( ( s ) => s.id === ses.subject_id );
                  const mins = Math.round( ( ses.duration_seconds || 0 ) / 60 );

                  return (
                    <Card key={ses.id} variant="outlined" style={styles.historyCard}>
                      <View style={styles.historyCardHeader}>
                        <View style={styles.historyLeft}>
                          <View
                            style={[
                              styles.historyDot,
                              { backgroundColor: sub?.color || colors.accent },
                            ]}
                          />
                          <View>
                            <Text style={[ styles.historySubject, { color: colors.text } ]}>
                              {sub?.name || 'General Study'}
                            </Text>
                            <Text style={[ styles.historyDate, { color: colors.textSecondary } ]}>
                              {formatShortDate( ses.start_time )} · {formatTime( ses.start_time )}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.historyRight}>
                          <Text style={[ styles.historyDuration, { color: colors.text } ]}>
                            {mins} min
                          </Text>
                          <View style={styles.historyActions}>
                            <TouchableOpacity
                              onPress={() => {
                                setEditingSession( ses );
                                setEditNotes( ses.notes || '' );
                              }}
                              hitSlop={8}
                            >
                              <Ionicons name="create-outline" size={16} color={colors.textSecondary} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => handleDeleteSession( ses.id )}
                              hitSlop={8}
                            >
                              <Ionicons name="trash-outline" size={16} color={colors.danger} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>

                      {ses.notes ? (
                        <View style={[ styles.notesBox, { backgroundColor: colors.surfaceSecondary } ]}>
                          <Text style={[ styles.notesText, { color: colors.textSecondary } ]}>
                            {ses.notes}
                          </Text>
                        </View>
                      ) : null}
                    </Card>
                  );
                } )}
              </View>
            )}
          </View>
        )}

        {/* TAB 3: MILESTONES / ACHIEVEMENTS */}
        {activeTab === 'achievements' && (
          <View style={styles.tabContent}>
            <View style={styles.achievementsList}>
              {achievementCatalog.map( ( ach ) => {
                const totalHours = ( analytics?.totalFocusSeconds || 0 ) / 3600;
                const totalSessions = analytics?.totalSessions || 0;
                const streak = analytics?.currentStreakDays || 0;
                const studiedDays = dailyStats.filter( ( stat ) => stat.total_seconds > 0 ).length;

                let progress = 0;
                let isEarned = earnedAchievementIds.has( ach.id );

                if ( ach.achievement_type === 'hours' ) {
                  progress = Math.min( 1, totalHours / ach.threshold );
                  isEarned = isEarned || totalHours >= ach.threshold;
                } else if ( ach.achievement_type === 'sessions' ) {
                  progress = Math.min( 1, totalSessions / ach.threshold );
                  isEarned = isEarned || totalSessions >= ach.threshold;
                } else if ( ach.achievement_type === 'streak' ) {
                  progress = Math.min( 1, streak / ach.threshold );
                  isEarned = isEarned || streak >= ach.threshold;
                } else {
                  progress = Math.min( 1, studiedDays / ach.threshold );
                  isEarned = isEarned || studiedDays >= ach.threshold;
                }

                return (
                  <Card
                    key={ach.id}
                    variant="outlined"
                    style={[
                      styles.achievementCard,
                      { opacity: isEarned ? 1 : 0.65 },
                    ]}
                  >
                    <View style={styles.achievementLeft}>
                      <Text style={styles.achievementIcon}>{ach.icon}</Text>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={[ styles.achievementTitle, { color: colors.text } ]}>
                            {ach.title}
                          </Text>
                          {isEarned && (
                            <Ionicons name="checkmark-circle" size={16} color={colors.accent} />
                          )}
                        </View>
                        <Text
                          style={[ styles.achievementDesc, { color: colors.textSecondary } ]}
                        >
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
                      {Math.round( progress * 100 )}%
                    </Text>
                  </Card>
                );
              } )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Edit Session Notes Modal */}
      <Modal
        visible={Boolean( editingSession )}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingSession( null )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Edit Session Notes
            </Text>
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
                onPress={() => setEditingSession( null )}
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

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing[ '3xl' ],
  },
  header: {
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    marginTop: 2,
  },
  navTabs: {
    flexDirection: 'row',
    borderRadius: BorderRadius.lg,
    padding: 3,
    marginBottom: Spacing.xl,
  },
  rangeSelector: {
    flexDirection: 'row',
    borderRadius: BorderRadius.lg,
    padding: 3,
    gap: 2,
  },
  rangeChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  reportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  exportAction: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  reportCard: {
    padding: Spacing.base,
    gap: Spacing.md,
  },
  reportMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  reportMetric: {
    flex: 1,
    minWidth: '40%',
  },
  reportValue: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  historicalComparison: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
  },
  distributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  distributionLabel: {
    width: 70,
    fontSize: Typography.fontSize.xs,
  },
  distributionTrack: {
    flex: 1,
    height: 8,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  distributionFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  distributionCount: {
    width: 28,
    textAlign: 'right',
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  subjectReportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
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
  navTabBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    borderRadius: BorderRadius.md,
  },
  activeTabBtn: {
    elevation: 1,
  },
  navTabText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  tabContent: {
    gap: Spacing.lg,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  statBox: {
    width: '47.5%',
    padding: Spacing.base,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  statValue: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
    marginBottom: 2,
  },
  statSub: {
    fontSize: Typography.fontSize.xs,
  },
  infoHighlightCard: {
    padding: Spacing.base,
  },
  focusDnaCard: {
    padding: Spacing.base,
    gap: Spacing.md,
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
    backgroundColor: '#E8EAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusDnaMetrics: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  focusDnaMetric: {
    flex: 1,
  },
  focusDnaValue: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  focusDnaFindings: {
    gap: Spacing.xs,
  },
  infoHighlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoHighlightCol: {
    flex: 1,
    alignItems: 'center',
  },
  infoDivider: {
    width: 1,
    height: 36,
    backgroundColor: '#E5E5E0',
  },
  infoHighlightLabel: {
    fontSize: Typography.fontSize.xs,
    marginBottom: 2,
  },
  infoHighlightVal: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  chartTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '600',
    marginTop: Spacing.sm,
  },
  chartCard: {
    padding: Spacing.base,
  },
  filterRow: {
    gap: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  filterChipText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  emptyCard: {
    padding: Spacing.xl,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: Spacing.sm,
  },
  emptyTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
  },
  historyList: {
    gap: Spacing.sm,
  },
  historyCard: {
    padding: Spacing.base,
  },
  historyCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  historyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  historySubject: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  historyDate: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  historyRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  historyDuration: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  historyActions: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  notesBox: {
    marginTop: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  notesText: {
    fontSize: Typography.fontSize.xs,
    fontStyle: 'italic',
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
    borderRadius: BorderRadius[ '2xl' ],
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
} );
