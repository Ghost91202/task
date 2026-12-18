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
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useSubjectStore } from '../stores/subjectStore';
import { statsRepository, type EngagementRewards } from '../repositories/statsRepository';
import { sessionRepository } from '../repositories/sessionRepository';
import { achievementRepository } from '../repositories/achievementRepository';
import { learningRepository } from '../repositories/learningRepository';
import { habitRepository } from '../repositories/habitRepository';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useToastStore } from '../components/ui/Toast';
import { WeeklyBarChart } from '../components/charts/WeeklyBarChart';
import { HeatmapChart } from '../components/charts/HeatmapChart';
import { SubjectPieChart } from '../components/charts/SubjectPieChart';
import { ACHIEVEMENTS } from '../constants/achievements';
import { getFocusInsights } from '../utils/focusInsights';
import { computeProductivityScore } from '../utils/productivityScore';
import { exportProductivityReport, type ReportExportFormat } from '../utils/reportExport';
import { toLocalDateKey } from '../utils/dateUtils';
import { formatDuration, formatShortDate, formatTime } from '../utils/timeUtils';
import type {
  AnalyticsSummary,
  FocusSession,
  DailyStatistic,
  FocusInterruption,
  StudyTask,
  Habit,
  HabitCompletion,
} from '../types';
import { buildProductivityReport, getLevelProgress, type ReportRange } from '../utils/productivityReports';
import { Typography } from '../theme/typography';
import { SyncStatusPill } from '../components/ui/SyncStatusPill';
import { BorderRadius, Spacing } from '../theme/spacing';

export default function StatisticsScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const reducedMotion = useSettingsStore( state => state.reducedMotion );
  const { colors, hideProductivityScore } = useSettingsStore();
  const { subjects } = useSubjectStore();

  const [ refreshing, setRefreshing ] = useState( false );
  const [ analytics, setAnalytics ] = useState<AnalyticsSummary | null>( null );
  const [ sessions, setSessions ] = useState<FocusSession[]>( [] );
  const [ dailyStats, setDailyStats ] = useState<DailyStatistic[]>( [] );
  const [ interruptions, setInterruptions ] = useState<FocusInterruption[]>( [] );
  const [ tasks, setTasks ] = useState<StudyTask[]>( [] );
  const [ habits, setHabits ] = useState<Habit[]>( [] );
  const [ habitCompletions, setHabitCompletions ] = useState<HabitCompletion[]>( [] );
  const [ achievementCatalog, setAchievementCatalog ] = useState( ACHIEVEMENTS );
  const [ earnedAchievementIds, setEarnedAchievementIds ] = useState<Set<string>>( new Set() );
  const [ loadError, setLoadError ] = useState<string | null>( null );
  const [ engagementRewards, setEngagementRewards ] = useState<EngagementRewards | null>( null );
  const [ engagementError, setEngagementError ] = useState<string | null>( null );
  const [ filterSubjectId, setFilterSubjectId ] = useState<string | null>( null );
  const [ activeTab, setActiveTab ] = useState<'analytics' | 'history' | 'achievements'>( 'analytics' );
  const [ reportRange, setReportRange ] = useState<ReportRange>( 7 );
  const [ exportingReport, setExportingReport ] = useState( false );
  const [ currentTime, setCurrentTime ] = useState<number>( () => Date.now() );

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
      const [ analyticsData, allSessions, rawDailyStats, catalog, earned, rawInterruptions, loadedTasks, loadedHabits, loadedCompletions ] = await Promise.all( [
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
        statsRepository.getFocusInterruptions( userId ),
        learningRepository.getTasks( userId ).catch( () => [] ),
        habitRepository.getHabits( userId ).catch( () => [] ),
        habitRepository.getCompletions( userId ).catch( () => [] ),
      ] );
      setCurrentTime( Date.now() );
      setLoadError( achievementError );
      setAnalytics( analyticsData );
      setSessions( allSessions );
      setDailyStats( rawDailyStats );
      setInterruptions( rawInterruptions );
      setTasks( loadedTasks );
      setHabits( loadedHabits );
      setHabitCompletions( loadedCompletions );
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

  const filteredSessions = sessions.filter( ( session ) =>
    session.status === 'completed' && ( !filterSubjectId || session.subject_id === filterSubjectId )
  );
  const completedFocusSessions = sessions.filter(
    ( session ) => session.status === 'completed' && session.session_type !== 'break'
  );
  const reportNow = useMemo(
    () => new Date( currentTime ),
    [ currentTime ]
  );
  const focusInsights = useMemo(
    () => getFocusInsights( sessions, reportNow, { subjects, interruptions } ),
    [ sessions, reportNow, subjects, interruptions ]
  );
  const levelProgress = engagementRewards?.level ?? ( engagementRewards ? getLevelProgress( engagementRewards.totalXp ) : null );
  const reportRangeDays = typeof reportRange === 'number' ? reportRange : null;
  const reportStartTime = reportRange === 'all'
    ? Number.NEGATIVE_INFINITY
    : ( () => {
      const start = new Date( reportNow );
      start.setHours( 0, 0, 0, 0 );
      start.setDate( start.getDate() - ( reportRangeDays ?? 0 ) + 1 );
      return start.getTime();
    } )();
  const reportInterruptions = interruptions.filter( ( interruption ) => {
    const timestamp = new Date( interruption.interrupted_at ).getTime();
    return timestamp >= reportStartTime && timestamp <= reportNow.getTime();
  } );
  const report = useMemo(
    () => buildProductivityReport( sessions, dailyStats, subjects, reportInterruptions.length, reportRange, reportNow ),
    [ dailyStats, reportInterruptions.length, reportNow, reportRange, sessions, subjects ]
  );
  const reportSubjectChartData = useMemo( () => {
    const totalSeconds = report.subjectSeconds.reduce( ( total, item ) => total + item.seconds, 0 );
    return report.subjectSeconds.map( ( item ) => {
      const subject = subjects.find( ( candidate ) => candidate.id === item.id );
      return {
        id: item.id ?? 'unassigned',
        name: item.name,
        icon: subject?.icon,
        color: subject?.color ?? colors.highlight,
        totalSeconds: item.seconds,
        percentage: totalSeconds > 0 ? Math.round( ( item.seconds / totalSeconds ) * 100 ) : 0,
      };
    } );
  }, [ colors.highlight, report.subjectSeconds, subjects ] );
  const dailyGoalMinutes = user?.daily_goal_minutes ?? 120;
  const weeklyGoalMinutes = user?.weekly_goal_minutes ?? 600;
  const productivityScore = useMemo(
    () => computeProductivityScore( {
      report,
      dailyGoalMinutes,
      tasks,
      habits,
      habitCompletions,
      now: reportNow,
    } ),
    [ report, dailyGoalMinutes, tasks, habits, habitCompletions, reportNow ]
  );
  const maxWeeklyFocusSeconds = useMemo( () => {
    const byWeek = new Map<string, number>();
    for ( const ses of completedFocusSessions ) {
      const localKey = toLocalDateKey( ses.start_time );
      const d = new Date( `${ localKey }T12:00:00Z` );
      const monday = new Date( d );
      monday.setUTCDate( monday.getUTCDate() - ( ( monday.getUTCDay() + 6 ) % 7 ) );
      const weekKey = monday.toISOString().slice( 0, 10 );
      byWeek.set( weekKey, ( byWeek.get( weekKey ) ?? 0 ) + Math.max( 0, ses.duration_seconds ?? 0 ) );
    }
    let maxVal = 0;
    for ( const secs of byWeek.values() ) {
      if ( secs > maxVal ) maxVal = secs;
    }
    return maxVal;
  }, [ completedFocusSessions ] );
  const exportSessions = useMemo( () => {
    const reportStart = reportRange === 'all' ? null : new Date( reportNow );
    if ( reportStart ) {
      reportStart.setHours( 0, 0, 0, 0 );
      reportStart.setDate( reportStart.getDate() - ( reportRangeDays ?? 0 ) + 1 );
    }
    return sessions.filter( ( session ) => {
      const timestamp = new Date( session.start_time ).getTime();
      return Number.isFinite( timestamp ) &&
        ( !reportStart || timestamp >= reportStart.getTime() ) &&
        timestamp <= reportNow.getTime();
    } );
  }, [ reportNow, reportRange, reportRangeDays, sessions ] );
  const previousPeriodFocusSeconds = useMemo( () => {
    if ( reportRange === 'all' ) return null;
    const currentStart = new Date( reportNow );
    currentStart.setHours( 0, 0, 0, 0 );
    currentStart.setDate( currentStart.getDate() - reportRange + 1 );
    const previousStart = new Date( currentStart );
    previousStart.setDate( previousStart.getDate() - reportRange );
    const previousSessions = completedFocusSessions.filter( ( session ) => {
      const timestamp = new Date( session.start_time ).getTime();
      return timestamp >= previousStart.getTime() && timestamp < currentStart.getTime();
    } );
    return previousSessions.length
      ? previousSessions.reduce( ( total, session ) => total + Math.max( 0, session.duration_seconds ?? 0 ), 0 )
      : null;
  }, [ completedFocusSessions, reportNow, reportRange ] );
  const focusChangePercent = previousPeriodFocusSeconds
    ? Math.round( ( ( report.focusSeconds - previousPeriodFocusSeconds ) / previousPeriodFocusSeconds ) * 100 )
    : null;

  const reportChartData = useMemo( () => {
    const dateMap = new Map( report.dailyFocusSeconds.map( ( item ) => [ item.date, item.seconds ] ) );
    if ( reportRange === 7 ) {
      return Array.from( { length: 7 }, ( _, index ) => {
        const date = new Date( reportNow );
        date.setHours( 0, 0, 0, 0 );
        date.setDate( date.getDate() - 6 + index );
        const key = toLocalDateKey( date );
        return {
          day: date.toLocaleDateString( undefined, { weekday: 'short' } ), date: key,
          minutes: Math.floor( ( dateMap.get( key ) ?? 0 ) / 60 ), sessions: 0
        };
      } );
    }
    const months = reportRange === 'all' ? 12 : Math.ceil( reportRange / 7 );
    const groups = new Map<string, { date: string; label: string; seconds: number }>();
    for ( const [ dateKey, seconds ] of dateMap ) {
      const date = new Date( `${ dateKey }T12:00:00Z` );
      let groupKey: string;
      let label: string;
      if ( reportRange === 'all' ) {
        groupKey = `${ date.getUTCFullYear() }-${ date.getUTCMonth() }`;
        label = date.toLocaleDateString( undefined, { month: 'short', timeZone: 'UTC' } );
      } else {
        const monday = new Date( date );
        monday.setUTCDate( monday.getUTCDate() - ( ( monday.getUTCDay() + 6 ) % 7 ) );
        groupKey = monday.toISOString().slice( 0, 10 );
        label = monday.toLocaleDateString( undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' } );
      }
      const current = groups.get( groupKey ) ?? { date: dateKey, label, seconds: 0 };
      current.seconds += seconds;
      groups.set( groupKey, current );
    }
    return Array.from( groups.entries() ).slice( -months ).map( ( [ key, value ] ) => ( {
      day: value.label,
      date: key,
      minutes: Math.round( value.seconds / 60 ),
      sessions: 0,
    } ) );
  }, [ report.dailyFocusSeconds, reportNow, reportRange ] );

  const handleExportReport = async ( format: ReportExportFormat ) => {
    setExportingReport( true );
    try {
      const result = await exportProductivityReport( format, {
        range: reportRange,
        generatedAt: new Date(),
        report,
        focusInsights,
        productivityScore,
        subjects,
        sessions: exportSessions,
        interruptionCount: reportInterruptions.length,
      } );
      useToastStore.getState().show( result.message, 'success' );
    } catch ( error ) {
      console.error( '[Statistics] Report export failed:', error );
      Alert.alert( 'Export failed', error instanceof Error ? error.message : 'Unable to export this report.' );
    } finally {
      setExportingReport( false );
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
            <Text style={[ styles.emptySubtitle, { color: colors.textSecondary, marginBottom: Spacing.sm } ]}>
              Some productivity data could not be loaded.
            </Text>
            <Button title="Retry" variant="outline" size="sm" onPress={() => void loadData()} />
          </Card>
        )}
        {/* Header with Back Navigation */}
        <View style={[ styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm } ]}>
          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.title, { color: colors.text } ]}>Insights & Analytics</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Study momentum, Focus DNA, and exports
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
            <View style={[ styles.rangeSelector, { backgroundColor: colors.surfaceSecondary } ]}>
              {( [ 7, 30, 90, 'all' ] as ReportRange[] ).map( ( range ) => {
                const active = reportRange === range;
                return (
                  <TouchableOpacity
                    key={range}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setReportRange( range )}
                    style={[ styles.rangeChip, { backgroundColor: active ? colors.surface : 'transparent' } ]}
                  >
                    <Text style={{ color: active ? colors.text : colors.textSecondary, fontWeight: '600' }}>
                      {range === 'all' ? 'All' : `${ range }d`}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
            <View style={styles.reportHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[ styles.chartTitle, { color: colors.text } ]}>
                  {reportRange === 7 ? 'Weekly productivity' : reportRange === 30 ? 'Monthly productivity' : `${ reportRange === 'all' ? 'All-time' : '90-day' } report`}
                </Text>
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  {reportRange === 'all' ? 'Based on all recorded activity' : `Based on the last ${ reportRange } days`}
                </Text>
              </View>
              <View style={styles.exportRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Open Weekly Study Recap"
                  onPress={() => router.push( '/insights/weekly-recap' as never )}
                  style={[
                    styles.exportPill,
                    { backgroundColor: colors.accentLight, borderColor: colors.accent },
                  ]}
                >
                  <Text style={[ styles.exportPillText, { color: colors.accent } ]}>RECAP</Text>
                </TouchableOpacity>
                {( [ 'csv', 'json', 'pdf' ] as const ).map( ( fmt ) => (
                  <TouchableOpacity
                    key={fmt}
                    accessibilityRole="button"
                    accessibilityLabel={`Export ${ fmt.toUpperCase() } study report`}
                    onPress={() => void handleExportReport( fmt )}
                    disabled={exportingReport}
                    style={[
                      styles.exportPill,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[ styles.exportPillText, { color: colors.accent } ]}>{fmt.toUpperCase()}</Text>
                  </TouchableOpacity>
                ) )}
              </View>
            </View>

            <Card
              variant="outlined"
              style={[ styles.overviewCard, { backgroundColor: colors.accent, borderColor: colors.accent } ]}
            >
              <Text style={[ styles.overviewEyebrow, { color: colors.onAccent } ]}>FOCUS TIME</Text>
              <View style={styles.overviewMainRow}>
                <Text tabularNums style={[ styles.overviewValue, { color: colors.onAccent } ]}>
                  {formatDuration( report.focusSeconds )}
                </Text>
                <Text style={[ styles.overviewComparison, { color: colors.onAccent } ]}>
                  {focusChangePercent === null
                    ? 'Selected period'
                    : `${ focusChangePercent > 0 ? '+' : '' }${ focusChangePercent }% vs previous`}
                </Text>
              </View>
              <View style={[ styles.overviewDivider, { backgroundColor: colors.onAccent } ]} />
              <View style={styles.overviewMetrics}>
                <View style={styles.overviewMetric}>
                  <Text tabularNums style={[ styles.overviewMetricValue, { color: colors.onAccent } ]}>
                    {report.completedSessions}
                  </Text>
                  <Text style={[ styles.overviewMetricLabel, { color: colors.onAccent } ]}>sessions</Text>
                </View>
                <View style={styles.overviewMetric}>
                  <Text tabularNums style={[ styles.overviewMetricValue, { color: colors.onAccent } ]}>
                    {report.activeDays}
                  </Text>
                  <Text style={[ styles.overviewMetricLabel, { color: colors.onAccent } ]}>active days</Text>
                </View>
                <View style={styles.overviewMetric}>
                  <Text tabularNums style={[ styles.overviewMetricValue, { color: colors.onAccent } ]}>
                    {report.goalCompletionRate === null ? '—' : `${ report.goalCompletionRate }%`}
                  </Text>
                  <Text style={[ styles.overviewMetricLabel, { color: colors.onAccent } ]}>goal rate</Text>
                </View>
              </View>
            </Card>

            <View style={styles.trendSection}>
              <View style={styles.sectionHeading}>
                <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>
                  {reportRange === 7 ? 'Daily focus' : reportRange === 'all' ? 'Monthly focus' : 'Weekly focus'}
                </Text>
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  {reportRange === 7 ? 'Last 7 days' : reportRange === 'all' ? 'Last 12 months' : 'By week'}
                </Text>
              </View>
              <Card variant="outlined" style={styles.chartCard}>
                {reportChartData.some( ( day ) => day.minutes > 0 ) ? (
                  <WeeklyBarChart
                    data={reportChartData}
                    targetMinutesPerDay={dailyGoalMinutes}
                    showTargetLine={reportRange === 7}
                  />
                ) : (
                  <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                    Complete a focus session to see your study pattern.
                  </Text>
                )}
              </Card>
            </View>

            {!hideProductivityScore && (
              <Card variant="outlined" style={styles.reportCard}>
                <View style={styles.scoreHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>Productivity Score</Text>
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                      {productivityScore.summary}
                    </Text>
                  </View>
                  <View style={[ styles.scoreBadge, { backgroundColor: colors.accentLight } ]}>
                    <Text style={[ styles.scoreBadgeValue, { color: colors.accent } ]}>
                      {productivityScore.score === null ? '—' : productivityScore.score}
                    </Text>
                    <Text style={[ styles.scoreBadgeTier, { color: colors.accent } ]}>
                      {productivityScore.tier}
                    </Text>
                  </View>
                </View>
                <View style={styles.scoreFactorsList}>
                  {productivityScore.factors.map( ( factor ) => (
                    <View key={factor.key} style={styles.scoreFactorRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[ styles.challengeTitle, { color: colors.text } ]}>
                          {factor.label} · {factor.weight}%
                        </Text>
                        <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                          {factor.detail}
                        </Text>
                      </View>
                      <Text style={[ styles.challengePercent, { color: factor.score !== null ? colors.accent : colors.textTertiary } ]}>
                        {factor.score !== null ? `${ factor.score }%` : '—'}
                      </Text>
                    </View>
                  ) )}
                </View>
              </Card>
            )}
            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[ styles.chartTitle, { color: colors.text } ]}>Performance overview</Text>
              <View style={styles.reportMetricGrid}>
                <View style={styles.reportMetric}>
                  <Text style={[ styles.reportValue, { color: colors.text } ]}>{report.completionRate === null ? '—' : `${ report.completionRate }%`}</Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>Session completion</Text>
                </View>
                <View style={styles.reportMetric}>
                  <Text style={[ styles.reportValue, { color: colors.text } ]}>{report.consistencyPercent}%</Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>Study consistency</Text>
                </View>
                <View style={styles.reportMetric}>
                  <Text style={[ styles.reportValue, { color: colors.text } ]}>{report.interruptionCount}</Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>Recorded interruptions</Text>
                </View>
              </View>
              <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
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

                <View style={[ styles.infoDivider, { backgroundColor: colors.border } ]} />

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
                <View style={[ styles.focusDnaIcon, { backgroundColor: colors.accentLight } ]}>
                  <Ionicons name="finger-print-outline" size={20} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>Focus DNA</Text>
                  <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                    Based on your last 30 days of focus activity
                  </Text>
                </View>
              </View>
              <View style={styles.focusDnaMetrics}>
                <View style={styles.focusDnaMetric}>
                  <Text style={[ styles.focusDnaValue, { color: colors.text } ]}>
                    {focusInsights.focusedMinutes}
                  </Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>minutes focused</Text>
                </View>
                <View style={styles.focusDnaMetric}>
                  <Text style={[ styles.focusDnaValue, { color: colors.text } ]}>
                    {focusInsights.activeDays}/30
                  </Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>active days</Text>
                </View>
                <View style={styles.focusDnaMetric}>
                  <Text style={[ styles.focusDnaValue, { color: colors.text } ]}>
                    {focusInsights.averageSessionMinutes}m
                  </Text>
                  <Text style={[ styles.statSub, { color: colors.textSecondary } ]}>average session</Text>
                </View>
              </View>
              {focusInsights.hasEnoughEvidence ? (
                <View style={styles.focusDnaFindings}>
                  <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                    {focusInsights.bestStartWindow
                      ? `Peak window: ${ focusInsights.bestStartWindow }${ focusInsights.bestWeekday ? ` · strongest day: ${ focusInsights.bestWeekday }` : '' }.`
                      : 'Your session start times are balanced across the day.'}
                  </Text>
                  {focusInsights.topSubjectName ? (
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                      Top subject: {focusInsights.topSubjectName}
                      {focusInsights.completionRatePercent !== null ? ` · ${ focusInsights.completionRatePercent }% completion rate` : ''}.
                    </Text>
                  ) : null}
                  {focusInsights.averageRating !== null ? (
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                      Average self-rating: {focusInsights.averageRating}/5
                      {focusInsights.avgInterruptionsPerSession !== null ? ` · ${ focusInsights.avgInterruptionsPerSession } avg interruptions/session` : ''}.
                    </Text>
                  ) : null}
                  {focusInsights.shortSessionObservation ? (
                    <Text style={[ styles.cardSubtitle, { color: colors.accent } ]}>
                      {focusInsights.shortSessionObservation}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  Not enough data for a reliable pattern yet. Log {focusInsights.sessionsNeeded} more session(s)
                  {focusInsights.minutesNeeded > 0 ? ` and ${ focusInsights.minutesNeeded } more focus minute(s)` : ''} to unlock Focus DNA.
                </Text>
              )}
              <View style={[ styles.historicalComparison, { borderTopColor: colors.border } ]}>
                <Text style={[ styles.rewardSectionLabel, { color: colors.textSecondary } ]}>
                  PERIOD COMPARISON
                </Text>
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  {previousPeriodFocusSeconds === null
                    ? 'There is not enough prior-period focus data to compare yet.'
                    : `This period: ${ formatDuration( report.focusSeconds ) } · previous period: ${ formatDuration( previousPeriodFocusSeconds ) }.`}
                </Text>
              </View>
            </Card>

            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>Session duration distribution</Text>
              {report.completedSessions ? report.durationBuckets.map( ( bucket ) => {
                const share = bucket.count / report.completedSessions;
                return (
                  <View key={bucket.label} style={styles.distributionRow}>
                    <Text style={[ styles.distributionLabel, { color: colors.textSecondary } ]}>{bucket.label}</Text>
                    <View style={[ styles.distributionTrack, { backgroundColor: colors.surfaceSecondary } ]}>
                      <View style={[ styles.distributionFill, { width: `${ share * 100 }%`, backgroundColor: colors.accent } ]} />
                    </View>
                    <Text style={[ styles.distributionCount, { color: colors.text } ]}>{bucket.count}</Text>
                  </View>
                );
              } ) : (
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  Complete a focus session to see duration patterns.
                </Text>
              )}
            </Card>

            <Card variant="outlined" style={styles.reportCard}>
              <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>Subject-wise study time</Text>
              {report.subjectSeconds.length ? report.subjectSeconds.map( ( subject ) => (
                <View key={subject.id ?? 'unassigned'} style={styles.subjectReportRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.challengeTitle, { color: colors.text } ]}>{subject.name}</Text>
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>{subject.sessions} completed session(s)</Text>
                  </View>
                  <Text style={[ styles.challengePercent, { color: colors.accent } ]}>{formatDuration( subject.seconds )}</Text>
                </View>
              ) ) : (
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>No completed subject sessions in this range.</Text>
              )}
            </Card>

            <Card variant="outlined" style={styles.rewardsCard}>
              <View style={styles.focusDnaHeading}>
                <View style={[ styles.focusDnaIcon, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Ionicons name="trophy-outline" size={20} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.chartTitle, { color: colors.text, marginTop: 0 } ]}>Rewards & challenges</Text>
                  <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                    Earn XP from completed focus sessions, tasks, daily goals, and digital detox; 500 XP per level.
                  </Text>
                </View>
              </View>
              {engagementRewards ? (
                <>
                  <View style={styles.rewardSummary}>
                    <View>
                      <Text style={[ styles.rewardValue, { color: colors.text } ]}>Level {levelProgress?.level ?? 1}</Text>
                      <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                        {engagementRewards.totalXp} XP total
                      </Text>
                    </View>
                    <Text style={[ styles.rewardNext, { color: colors.accent } ]}>
                      {levelProgress?.xpToNextLevel ?? 500} XP to next level
                    </Text>
                  </View>
                  <View style={[ styles.rewardProgressTrack, { backgroundColor: colors.surfaceSecondary } ]}>
                    <View
                      style={[
                        styles.rewardProgressFill,
                        { width: `${ ( levelProgress?.progress ?? 0 ) * 100 }%`, backgroundColor: colors.accent },
                      ]}
                    />
                  </View>
                  <Text style={[ styles.rewardSectionLabel, { color: colors.textSecondary } ]}>ACTIVE CHALLENGES</Text>
                  {engagementRewards.challenges.length ? engagementRewards.challenges.map( ( challenge ) => {
                    const progress = Math.min( 1, challenge.progressSeconds / Math.max( 1, challenge.targetSeconds ) );
                    return (
                      <View key={challenge.id} style={styles.challengeRow}>
                        <View style={styles.challengeCopy}>
                          <Text style={[ styles.challengeTitle, { color: colors.text } ]}>{challenge.title}</Text>
                          <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                            {formatDuration( challenge.progressSeconds )} / {formatDuration( challenge.targetSeconds )}
                          </Text>
                        </View>
                        <Text style={[ styles.challengePercent, { color: challenge.completed ? colors.accent : colors.textSecondary } ]}>
                          {challenge.completed ? 'Done' : `${ Math.round( progress * 100 ) }%`}
                        </Text>
                      </View>
                    );
                  } ) : (
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                      No active challenges are configured right now.
                    </Text>
                  )}
                  <Text style={[ styles.rewardSectionLabel, { color: colors.textSecondary, marginTop: Spacing.sm } ]}>RECENT XP</Text>
                  {engagementRewards.history.length ? engagementRewards.history.slice( 0, 5 ).map( ( event ) => (
                    <View key={event.id} style={styles.xpHistoryRow}>
                      <Text style={[ styles.body, { color: colors.text, flex: 1 } ]}>{event.reason.replace( /_/g, ' ' )}</Text>
                      <Text style={[ styles.challengePercent, { color: colors.accent } ]}>+{event.amount} XP</Text>
                    </View>
                  ) ) : (
                    <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>Complete a focus block or task to earn your first XP.</Text>
                  )}
                </>
              ) : (
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
                  {engagementError
                    ? 'Rewards are temporarily unavailable. Pull to refresh and try again.'
                    : 'Pull to refresh to compute your local XP and active challenges.'}
                </Text>
              )}
            </Card>

            {/* Subject Breakdown */}
            <Text style={[ styles.chartTitle, { color: colors.text } ]}>
              Subject mix · selected period
            </Text>
            <Card variant="outlined" style={styles.chartCard}>
              {reportSubjectChartData.length ? (
                <SubjectPieChart data={reportSubjectChartData} />
              ) : (
                <Text style={[ styles.cardSubtitle, { color: colors.textSecondary } ]}>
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
                    { color: !filterSubjectId ? colors.onAccent : colors.text },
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
                        { color: isSelected ? colors.onAccent : colors.text },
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
                const deepWorkSessions = completedFocusSessions.filter( ( s ) => s.focus_mode === 'deep_work' ).length;
                const dailyGoalsAchieved = dailyStats.filter( ( stat ) => stat.goal_achieved ).length;
                const streak = analytics?.currentStreakDays || 0;
                const studiedDays = dailyStats.filter( ( stat ) => stat.total_seconds > 0 ).length;

                let progress = 0;
                let isEarned = earnedAchievementIds.has( ach.id );

                if ( ach.achievement_type === 'hours' ) {
                  progress = Math.min( 1, totalHours / Math.max( 1, ach.threshold ) );
                  isEarned = isEarned || totalHours >= ach.threshold;
                } else if ( ach.achievement_type === 'sessions' ) {
                  progress = Math.min( 1, totalSessions / Math.max( 1, ach.threshold ) );
                  isEarned = isEarned || totalSessions >= ach.threshold;
                } else if ( ach.achievement_type === 'streak' ) {
                  progress = Math.min( 1, streak / Math.max( 1, ach.threshold ) );
                  isEarned = isEarned || streak >= ach.threshold;
                } else if ( ach.achievement_type === 'deep_work' ) {
                  progress = Math.min( 1, deepWorkSessions / Math.max( 1, ach.threshold ) );
                  isEarned = isEarned || deepWorkSessions >= ach.threshold;
                } else if ( ach.achievement_type === 'daily_goal' ) {
                  progress = Math.min( 1, dailyGoalsAchieved / Math.max( 1, ach.threshold ) );
                  isEarned = isEarned || dailyGoalsAchieved >= ach.threshold;
                } else if ( ach.achievement_type === 'weekly_goal' ) {
                  const weeklyTargetSecs = Math.max( 60, weeklyGoalMinutes * 60 );
                  progress = Math.min( 1, maxWeeklyFocusSeconds / ( weeklyTargetSecs * Math.max( 1, ach.threshold ) ) );
                  isEarned = isEarned || progress >= 1;
                } else {
                  progress = Math.min( 1, studiedDays / Math.max( 1, ach.threshold ) );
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
                      {isEarned ? 100 : Math.round( progress * 100 )}%
                    </Text>
                    {isEarned && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Share ${ ach.title }`}
                      hitSlop={8} onPress={() => router.push( `/share?template=focus_achievement&entityType=achievement&entityId=${ ach.id }&title=${ encodeURIComponent( ach.title ) }&subtitle=${ encodeURIComponent( ach.description ) }&metricValue=${ encodeURIComponent( ach.icon ) }` as never )}>
                      <Ionicons name="share-outline" size={22} color={colors.accent} />
                    </TouchableOpacity>}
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
        animationType={reducedMotion ? "none" : "fade"}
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
  backBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeChip: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  reportHeader: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: Spacing.sm,
  },
  exportRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 6,
  },
  exportPill: {
    minHeight: 40,
    minWidth: 48,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  exportPillText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.4,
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
  overviewCard: {
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderRadius: BorderRadius.lg,
  },
  overviewEyebrow: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  overviewMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  overviewValue: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
  },
  overviewComparison: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    paddingBottom: 5,
  },
  overviewDivider: {
    height: StyleSheet.hairlineWidth,
    opacity: 0.45,
    marginVertical: Spacing.xs,
  },
  overviewMetrics: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  overviewMetric: {
    flex: 1,
    gap: 2,
  },
  overviewMetricValue: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  overviewMetricLabel: {
    fontSize: Typography.fontSize.xs,
    opacity: 0.88,
  },
  trendSection: {
    gap: Spacing.sm,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.sm,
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
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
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
  cardSubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'left',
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
