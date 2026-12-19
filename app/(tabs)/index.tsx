import { useLocalRefresh } from '../../components/useLocalRefresh';
import { useShallow } from 'zustand/react/shallow';
import { AppText as Text } from '../../components/ui/AppText';
import { Alert } from '../../utils/appAlert';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { connectivityService } from '../../services/sync/connectivityService';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useStudyStore } from '../../stores/studyStore';
import { syncManager } from '../../services/sync/syncManager';
import { useTimerStore } from '../../stores/timerStore';
import { FlowCard } from '../../components/ui/FlowCard';
import { Button } from '../../components/ui/Button';
import { ListRow } from '../../components/ui/ListRow';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { WeeklyBarChart } from '../../components/charts/WeeklyBarChart';
import { HabitsGoalsSheet } from '../../components/home/HabitsGoalsSheet';
import { DashboardEditSheet } from '../../components/home/DashboardEditSheet';
import { CommunityPulseBar } from '../../components/home/CommunityPulseBar';
import { QuickCaptureSheet } from '../../components/capture/QuickCaptureSheet';
import { DailyWorkspace } from '../../components/avatar/DailyWorkspace';
import { AvatarCompanionSheet } from '../../components/avatar/AvatarCompanionSheet';
import { SpringPress, StaggeredEntrance } from '../../components/motion/MotionPrimitives';
import { useAvatarStore } from '../../stores/avatarStore';
import { EXPERIENCE_MODES } from '../../theme/experienceModes';
import { formatStreakCopy } from '../../theme/ageProfiles';
import { useToastStore } from '../../components/ui/Toast';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
import { getGreeting, formatDueStatus, formatMinutes, formatDuration } from '../../utils/timeUtils';
import { buildHomeContextSummary } from '../../utils/homeContext';
import { syncAndroidWidgets } from '../../utils/widgetSync';
import { getCurrentLocalDate, toLocalDateKey } from '../../utils/dateUtils';
import { learningRepository } from '../../repositories/learningRepository';
import { habitRepository, isHabitDueOnDate } from '../../repositories/habitRepository';
import type { Habit, HabitCompletion, StudyExam, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { Spacing, TouchTarget } from '../../theme/spacing';

export default function HomeDashboard() {
  const router = useRouter();
  const { capture } = useLocalSearchParams<{ capture?: string }>();
  const { user, isGuest } = useAuthStore();
  const { unreadCount, refresh: refreshNotifications } = useNotificationStore();
  const {
    colors,
    hapticsEnabled,
    dashboardWidgets,
    contentDensity,
    contextualHomeEnabled,
    preferredHomeStat,
    pinnedSubjectIds,
    experienceMode,
  } = useSettingsStore();
  const modeConfig = EXPERIENCE_MODES[ experienceMode ] || EXPERIENCE_MODES.student;
  const illustrated = experienceMode === 'student' || experienceMode === 'comfort';
  const [dailyTasks, setDailyTasks] = useState(0);
  const dispatchAvatar = useAvatarStore( ( s ) => s.dispatch );
  const { subjects, loadSubjects } = useSubjectStore();
  const { status, mode, durationSeconds, remainingSeconds, selectedSubjectId, selectSubject, startTimer } = useTimerStore( useShallow( s => ( {
    status: s.status, mode: s.mode, durationSeconds: s.durationSeconds,
    remainingSeconds: Math.ceil( s.remainingSeconds / 60 ) * 60,
    selectedSubjectId: s.selectedSubjectId, selectSubject: s.selectSubject, startTimer: s.startTimer,
  } ) ) );

  const [ refreshing, setRefreshing ] = useState( false );
  const [ completingTaskId, setCompletingTaskId ] = useState<string | null>( null );
  const [ expandedTaskId, setExpandedTaskId ] = useState<string | null>( null );
  const [ habitsSheetVisible, setHabitsSheetVisible ] = useState( false );
  const [ quickCaptureVisible, setQuickCaptureVisible ] = useState( false );
  const isQuickCaptureOpen = quickCaptureVisible || capture === '1';
  const [ editDashboardVisible, setEditDashboardVisible ] = useState( false );
  const [ avatarSheetVisible, setAvatarSheetVisible ] = useState( false );
  const [ renderNowMs, setRenderNowMs ] = useState( () => Date.now() );
  useFocusEffect(useCallback(() => {
    setRenderNowMs(Date.now());
    const tick = setInterval(() => setRenderNowMs(Date.now()), 60000);
    return () => clearInterval(tick);
  }, []));
  const [ isOffline, setIsOffline ] = useState( false );
  const [ habits, setHabits ] = useState<Habit[]>( [] );
  const [ habitCompletions, setHabitCompletions ] = useState<HabitCompletion[]>( [] );
  const [ allOpenTasks, setAllOpenTasks ] = useState<StudyTask[]>( [] );
  const [ exams, setExams ] = useState<StudyExam[]>( [] );
  const [ topTasks, setTopTasks ] = useState<StudyTask[]>( [] );

  const userId = user?.id || 'guest_user';
  const dailyGoalMinutes = user?.daily_goal_minutes || 120;
  const weeklyGoalMinutes = user?.weekly_goal_minutes || 600;
  const todayKey = getCurrentLocalDate();

  const {
    todaySessions,
    todayFocusSeconds: todayTotalSeconds,
    todayMinutes,
    progressRatio,
    currentStreak,
    recommendedTask: nextTask,
    analyticsSummary: analytics,
    dueFlashcardsCount,
    init,
    refreshDashboard,
    onTaskToggled,
  } = useStudyStore();

  const firstFocus = React.useRef( true );
  useEffect( () => {
    connectivityService.init();
    const timer = useTimerStore.getState();
    dispatchAvatar( { type: 'app_opened' }, timer.status === 'running' && !timer.isBreak );
    return connectivityService.subscribe( ( isOnline ) => {
      setIsOffline( !isOnline );
      dispatchAvatar( { type: 'offline_changed', offline: !isOnline }, useTimerStore.getState().status === 'running' );
    } );
  }, [ dispatchAvatar ] );

  const loadHabitsAndTasks = useCallback( async () => {
    try {
      const [ loadedHabits, loadedCompletions, loadedTasks, loadedExams ] = await Promise.all( [
        habitRepository.getHabits( userId ),
        habitRepository.getCompletions( userId ),
        learningRepository.getTasks( userId ),
        learningRepository.getExams( userId ),
      ] );
      if ((useAuthStore.getState().user?.id || 'guest_user') !== userId) return;
      setDailyTasks(loadedTasks.filter(t => t.completed_at && toLocalDateKey(new Date(t.completed_at)) === todayKey).length);
      setHabits( loadedHabits );
      setHabitCompletions( loadedCompletions );
      setExams( loadedExams );
      const openTasks = loadedTasks
        .filter( ( t ) => !t.completed_at )
        .sort( ( a, b ) => {
          const da = a.due_at ? Date.parse( a.due_at ) : Number.MAX_SAFE_INTEGER;
          const db = b.due_at ? Date.parse( b.due_at ) : Number.MAX_SAFE_INTEGER;
          if ( da !== db ) return da - db;
          return ( a.priority ?? 3 ) - ( b.priority ?? 3 );
        } );
      setAllOpenTasks( openTasks );
      setTopTasks( openTasks.slice( 0, 3 ) );

      const nextExam = loadedExams
        .map( ( e ) => ( {
          exam: e,
          days: Math.ceil( ( Date.parse( `${ e.exam_date.slice( 0, 10 ) }T09:00:00` ) - Date.now() ) / 86_400_000 ),
        } ) )
        .filter( ( x ) => x.days >= 0 )
        .sort( ( a, b ) => a.days - b.days )[ 0 ];

      const settingsSnapshot = useSettingsStore.getState();
      const studySnapshot = useStudyStore.getState();
      const timerSnapshot = useTimerStore.getState();
      const avatarSnapshot = useAvatarStore.getState();
      syncAndroidWidgets( {
        defaultFocusMinutes: settingsSnapshot.defaultFocusMinutes,
        todayMinutes: studySnapshot.todayMinutes,
        dailyGoalMinutes,
        openTasksCount: openTasks.length,
        nextTaskTitle: openTasks[ 0 ]?.title ?? '',
        nextExamTitle: nextExam?.exam.title ?? '',
        nextExamDaysLeft: nextExam ? nextExam.days : -1,
        streakDays: studySnapshot.currentStreak,
        weeklyMinutes: ( studySnapshot.analyticsSummary?.weeklyData ?? [] ).reduce( ( sum, d ) => sum + d.minutes, 0 ),
        focusStatus:
          timerSnapshot.status === 'running'
            ? ( timerSnapshot.isBreak ? 'break' : 'focusing' )
            : timerSnapshot.status === 'paused'
              ? 'paused'
              : 'idle',
        avatarId: settingsSnapshot.avatarId,
        avatarName: settingsSnapshot.avatarName || undefined,
        avatarState: avatarSnapshot.state,
        avatarMessage: avatarSnapshot.message,
      } );
    } catch { }
  }, [ userId, dailyGoalMinutes, todayKey ] );

  useEffect( () => {
    firstFocus.current = true;
    void init( userId, dailyGoalMinutes ).catch( () => {} );
    void loadSubjects( userId ).catch( () => {} );
    const id = setTimeout( () => {
      void loadHabitsAndTasks().catch( () => {} );
      if ( !isGuest && user?.id ) void refreshNotifications( user.id ).catch( () => {} );
    }, 0 );
    return () => clearTimeout( id );
  }, [ init, loadSubjects, loadHabitsAndTasks, userId, dailyGoalMinutes, isGuest, user?.id, refreshNotifications ] );

  useLocalRefresh( userId, useCallback( async () => {
    // Mount already starts both reads.
    if ( firstFocus.current ) {
      firstFocus.current = false;
      return;
    }
    await Promise.all( [ refreshDashboard( userId, dailyGoalMinutes ), loadHabitsAndTasks() ] );
  }, [ refreshDashboard, loadHabitsAndTasks, userId, dailyGoalMinutes ] ) );

  const onRefresh = async () => {
    setRefreshing( true );
    try {
      await Promise.all( [
        refreshDashboard( userId, dailyGoalMinutes ),
        loadSubjects( userId ),
        loadHabitsAndTasks(),
        syncManager.syncNow( userId ),
      ] );
    } finally {
      setRefreshing( false );
    }
  };

  const activeSubject = useMemo(
    () => subjects.find( ( s ) => s.id === selectedSubjectId ) || subjects[ 0 ],
    [ selectedSubjectId, subjects ]
  );

  const modeDisplayName = useMemo( () => {
    switch ( mode ) {
      case 'pomodoro':
        return '25 min';
      case 'deep_work':
        return '90 min';
      case 'short_focus':
        return '15 min';
      case 'long_focus':
        return '60 min';
      case 'countdown':
        return `${ Math.round( durationSeconds / 60 ) } min`;
      case 'stopwatch':
        return 'Stopwatch';
      default:
        return `${ Math.round( durationSeconds / 60 ) } min`;
    }
  }, [ mode, durationSeconds ] );

  const handleStartFocus = async () => {
    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Medium ).catch( () => {} );
    }
    if ( status === 'running' || status === 'paused' ) {
      router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
    } else {
      if ( activeSubject && !selectedSubjectId ) {
        selectSubject( activeSubject.id );
      }
      await startTimer( userId );
      router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
    }
  };

  const handleCompleteTask = async ( task: StudyTask ) => {
    if ( completingTaskId ) return;
    setCompletingTaskId( task.id );
    if ( hapticsEnabled ) {
      Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => {} );
    }
    try {
      void onTaskToggled( task.id, true, userId );
      dispatchAvatar( { type: 'task_completed', label: task.title }, status === 'running' );
      await learningRepository.toggleTask( userId, task.id, true );
      await Promise.all( [
        refreshDashboard( userId, dailyGoalMinutes ),
        loadHabitsAndTasks(),
      ] );
      useToastStore.getState().show( `Completed "${ task.title }"`, 'success', 5000, {
        label: 'Undo',
        onPress: async () => {
          await learningRepository.toggleTask( userId, task.id, false );
          void onTaskToggled( task.id, false, userId );
          await Promise.all( [ refreshDashboard( userId, dailyGoalMinutes ), loadHabitsAndTasks() ] );
        },
      } );
    } catch ( error ) {
      console.error( '[Home] Could not complete task:', error );
    } finally {
      setCompletingTaskId( null );
    }
  };

  const handleDeleteTask = ( task: StudyTask ) => {
    Alert.alert( 'Delete task?', `Remove "${ task.title }" from your plan?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setExpandedTaskId( null );
          void learningRepository.deleteTask( userId, task.id ).then( async () => {
            await Promise.all( [ refreshDashboard( userId, dailyGoalMinutes ), loadHabitsAndTasks() ] );
          } );
        },
      },
    ] );
  };

  const dueHabits = habits.filter( ( h ) => isHabitDueOnDate( h ) );
  const completedTodaySet = new Set(
    habitCompletions.filter( ( c ) => c.completed_date === todayKey ).map( ( c ) => c.habit_id )
  );
  const weeklyMinutes = useMemo(
    () => ( analytics?.weeklyData ?? [] ).reduce( ( sum, d ) => sum + d.minutes, 0 ),
    [ analytics ]
  );

  const visibleWidgets = useMemo(
    () => dashboardWidgets.filter( ( w ) => w.visible ).map( ( w ) => w.id ),
    [ dashboardWidgets ]
  );

  const displayTasks = useMemo( () => {
    if ( topTasks.length > 0 ) return topTasks;
    return nextTask ? [ nextTask ] : [];
  }, [ nextTask, topTasks ] );

  const orderedSubjects = useMemo( () => {
    if ( pinnedSubjectIds.length === 0 ) return subjects;
    const pinnedSet = new Set( pinnedSubjectIds );
    return [
      ...subjects.filter( ( s ) => pinnedSet.has( s.id ) ),
      ...subjects.filter( ( s ) => !pinnedSet.has( s.id ) ),
    ];
  }, [ pinnedSubjectIds, subjects ] );

  const homeContext = useMemo(
    () =>
      buildHomeContextSummary( {
        now: new Date(renderNowMs),
        isOffline,
        timerStatus: status,
        timerRemainingSeconds: remainingSeconds,
        activeSubjectName: activeSubject?.name ?? null,
        tasks: allOpenTasks,
        exams,
        habits,
        habitCompletions,
        dueCardsCount: dueFlashcardsCount,
        todayMinutes,
        dailyGoalMinutes,
        subjects,
      } ),
    [
      activeSubject?.name,
      allOpenTasks,
      dailyGoalMinutes,
      dueFlashcardsCount,
      exams,
      habitCompletions,
      habits,
      renderNowMs,
      isOffline,
      remainingSeconds,
      status,
      subjects,
      todayMinutes,
    ]
  );

  const heroPrimaryMetric = useMemo( () => {
    switch ( preferredHomeStat ) {
      case 'streak':
        return { eyebrow: 'STUDY STREAK', value: `${ currentStreak }d`, sub: 'consecutive days' };
      case 'tasks_done':
        return {
          eyebrow: 'TODAY’S QUEUE',
          value: `${ homeContext.todayTasksCount + homeContext.overdueCount }`,
          sub: `${ homeContext.overdueCount } overdue · ${ homeContext.dueHabitsCount } habits`,
        };
      case 'weekly_minutes':
        return { eyebrow: 'THIS WEEK', value: formatMinutes( weeklyMinutes ), sub: `of ${ formatMinutes( weeklyGoalMinutes ) } weekly goal` };
      case 'focus_time':
      default:
        return { eyebrow: 'FOCUS TODAY', value: formatDuration( todayTotalSeconds ), sub: `of ${ formatMinutes( dailyGoalMinutes ) } daily goal` };
    }
  }, [
    currentStreak,
    dailyGoalMinutes,
    homeContext.dueHabitsCount,
    homeContext.overdueCount,
    homeContext.todayTasksCount,
    preferredHomeStat,
    todayTotalSeconds,
    weeklyGoalMinutes,
    weeklyMinutes,
  ] );

  const eyebrowDate = new Date()
    .toLocaleDateString( 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' } )
    .toUpperCase()
    .replace( ',', ' ·' );

  const renderWidget = ( widgetId: string ) => {
    switch ( widgetId ) {
      case 'focus_hero':
        if ( illustrated ) {
          return (
            <StaggeredEntrance key="focus_hero" index={0} style={styles.section}>
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <SpringPress
                  haptic
                  onPress={handleStartFocus}
                  accessibilityLabel={status === 'running' || status === 'paused' ? 'Open active focus timer' : 'Start focus session'}
                  style={{
                    flex: 1.15,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: Spacing.sm,
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: 20,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  }}
                >
                  <ProgressRing
                    size={52}
                    strokeWidth={5}
                    progress={progressRatio}
                    color={colors.accent}
                    backgroundColor={colors.surfaceSecondary}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }} tabularNums>
                      {Math.round( progressRatio * 100 )}%
                    </Text>
                  </ProgressRing>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.7, color: colors.textTertiary }}>
                      {heroPrimaryMetric.eyebrow}
                    </Text>
                    <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 1 }} tabularNums numberOfLines={1}>
                      {heroPrimaryMetric.value}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary }} numberOfLines={1}>
                      of {formatMinutes( dailyGoalMinutes )}
                    </Text>
                  </View>
                </SpringPress>

                <SpringPress
                  haptic
                  onPress={() => router.push( '/(tabs)/tasks' as never )}
                  accessibilityLabel="Open today's plan"
                  style={{
                    flex: 0.85,
                    justifyContent: 'center',
                    paddingVertical: 14,
                    paddingHorizontal: 14,
                    borderRadius: 20,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.7, color: colors.textTertiary }}>
                    QUEUE
                  </Text>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginTop: 1 }} tabularNums>
                    {allOpenTasks.length}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }} numberOfLines={1}>
                    {allOpenTasks.length === 1 ? 'task open' : 'tasks open'}
                  </Text>
                </SpringPress>
              </View>

              {status === 'idle' && (
                <View style={{ flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm }}>
                  {( [
                    { label: '15m Sprint', mins: 15 },
                    { label: '25m Focus', mins: 25 },
                    { label: '50m Deep', mins: 50 },
                  ] as const ).map( ( q ) => (
                    <SpringPress
                      key={q.mins}
                      haptic
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: colors.accentLight,
                      }}
                      accessibilityLabel={`Start ${ q.mins } minute focus session`}
                      onPress={() => {
                        useTimerStore.getState().selectMode( 'custom', q.mins );
                        void startTimer( userId );
                        router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
                      }}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.accent }}>
                        {q.label}
                      </Text>
                    </SpringPress>
                  ) )}
                </View>
              )}
            </StaggeredEntrance>
          );
        }

        return (
          <StaggeredEntrance key="focus_hero" index={0}>
          <FlowCard
            variant="orbit"
            radius="hero"
            animated
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
              },
            ]}
          >
            <View style={styles.heroContent}>
              <View style={styles.heroLeft}>
                <Text style={[ styles.eyebrow, { color: colors.textSecondary } ]}>
                  {heroPrimaryMetric.eyebrow}
                </Text>
                <Text style={[ styles.heroMetric, { color: colors.text } ]} tabularNums>
                  {heroPrimaryMetric.value}
                </Text>
                <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                  {heroPrimaryMetric.sub}
                </Text>
              </View>

              <SpringPress
                haptic
                onPress={handleStartFocus}
                accessibilityLabel={status === 'running' || status === 'paused' ? 'Open active focus timer' : 'Start focus session'}
              >
                <ProgressRing
                  size={92}
                  strokeWidth={7}
                  progress={progressRatio}
                  color={colors.accent}
                  backgroundColor={colors.surfaceSecondary}
                >
                  <Text style={[ styles.ringPercent, { color: colors.text } ]} tabularNums>
                    {Math.round( progressRatio * 100 )}%
                  </Text>
                  <Text style={[ styles.ringLabel, { color: colors.textSecondary } ]}>
                    {status === 'running' ? 'active' : 'tap to focus'}
                  </Text>
                </ProgressRing>
              </SpringPress>
            </View>

            <View style={styles.heroCtaWrap}>
              <Button
                title={status === 'running' || status === 'paused' ? 'Open focus timer' : 'Start focus'}
                onPress={handleStartFocus}
                variant="primary"
                size="lg"
                style={{ width: '100%' }}
                icon={
                  <Ionicons
                    name={status === 'running' ? 'pause' : 'play'}
                    size={16}
                    color={colors.onAccent}
                  />
                }
              />
              {status === 'idle' && (
                <View style={{ flexDirection: 'row', gap: Spacing.xs, width: '100%', marginTop: Spacing.xs }}>
                  {( [
                    { label: '15m Sprint', mins: 15 },
                    { label: '25m Focus', mins: 25 },
                    { label: '50m Deep', mins: 50 },
                  ] as const ).map( ( q ) => (
                    <SpringPress
                      key={q.mins}
                      haptic
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 12,
                        alignItems: 'center',
                        backgroundColor: colors.surfaceSecondary,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                      }}
                      accessibilityLabel={`Start ${ q.mins } minute focus session`}
                      onPress={() => {
                        useTimerStore.getState().selectMode('custom', q.mins);
                        void startTimer(userId);
                        router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>
                        {q.label}
                      </Text>
                    </SpringPress>
                  ) )}
                </View>
              )}
              <TouchableOpacity
                onPress={() => router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } )}
                accessibilityRole="button"
                style={styles.presetCaptionBtn}
              >
                <Text style={[ styles.presetCaption, { color: colors.textSecondary } ]} numberOfLines={1}>
                  {modeDisplayName}{activeSubject ? ` · ${ activeSubject.name }` : ''}
                </Text>
              </TouchableOpacity>
            </View>
          </FlowCard>
          </StaggeredEntrance>
        );

      case 'quick_actions':
        return (
          <StaggeredEntrance key="quick_actions" index={1} style={styles.section}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}
            >
              {( [
                { id: 'cards', label: dueFlashcardsCount > 0 ? `Cards (${ dueFlashcardsCount })` : 'Flashcards', icon: 'albums-outline' as const, tint: colors.accent, bg: colors.accentLight, onPress: () => router.push( '/learn/cards' as never ) },
                { id: 'exams', label: 'Exams', icon: 'school-outline' as const, tint: colors.warning, bg: colors.warningLight, onPress: () => router.push( '/learn/exams' as never ) },
                { id: 'wellbeing', label: 'Wellbeing', icon: 'shield-checkmark-outline' as const, tint: colors.success, bg: colors.successLight, onPress: () => router.push( { pathname: '/(tabs)/timer', params: { view: 'wellbeing' } } ) },
                { id: 'rooms', label: 'Focus rooms', icon: 'people-outline' as const, tint: colors.accent, bg: colors.accentLight, onPress: () => router.push( { pathname: '/(tabs)/timer', params: { view: 'rooms' } } ) },
              ] ).map( ( act ) => (
                <SpringPress
                  key={act.id}
                  haptic
                  onPress={act.onPress}
                  accessibilityLabel={act.label}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    borderRadius: 16,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  }}
                >
                  <View style={{ width: 28, height: 28, borderRadius: 10, backgroundColor: act.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={act.icon} size={16} color={act.tint} />
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>
                    {act.label}
                  </Text>
                </SpringPress>
              ) )}
            </ScrollView>
            <View style={{ marginTop: Spacing.sm }}>
              <CommunityPulseBar onPress={() => router.push( '/community' as never )} />
            </View>
          </StaggeredEntrance>
        );

      case 'next_task':
        return (
          <View key="next_task" style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Today’s timeline</Text>
                <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, backgroundColor: colors.accentLight }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: colors.accent }}>
                    NOW · {new Date().toLocaleTimeString( [], { hour: '2-digit', minute: '2-digit' } )}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => router.push( '/(tabs)/tasks' as never )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.linkText, { color: colors.accent } ]}>Plan →</Text>
              </TouchableOpacity>
            </View>

            {displayTasks.length === 0 ? (
              <ListRow
                title="No tasks scheduled"
                subtitle="Plan your study blocks for today"
                icon="add-circle-outline"
                showDivider={false}
                onPress={() => router.push( '/planner/task-editor' as never )}
              />
            ) : (
              <View>
                {displayTasks.map( ( task, idx ) => {
                  const sub = subjects.find( ( s ) => s.id === task.subject_id );
                  const isOverdue = Boolean( task.due_at && new Date( task.due_at ).getTime() < Date.now() );
                  const isMenuOpen = expandedTaskId === task.id;
                  const meta = [
                    sub?.name ?? 'General',
                    `${ task.estimated_minutes } min`,
                    task.due_at ? formatDueStatus( task.due_at ) : null,
                  ].filter( Boolean ).join( ' · ' );

                  return (
                    <View
                      key={task.id}
                      style={[
                        styles.taskRowWrap,
                        idx < displayTasks.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                      ]}
                    >
                      <View style={styles.taskRow}>
                        <TouchableOpacity
                          onPress={() => void handleCompleteTask( task )}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: false }}
                          accessibilityLabel={`Complete ${ task.title }`}
                          style={styles.checkHit}
                        >
                          <Ionicons
                            name={completingTaskId === task.id ? 'checkmark-circle' : 'ellipse-outline'}
                            size={22}
                            color={colors.accent}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            useTimerStore.getState().selectTask( task.id );
                            useTimerStore.getState().selectSubject( task.subject_id );
                            router.push( '/(tabs)/timer' );
                          }}
                          style={{ flex: 1, minWidth: 0 }}
                        >
                          <Text style={[ styles.taskTitle, { color: colors.text } ]} numberOfLines={1}>
                            {task.title}
                          </Text>
                          <Text
                            style={[ styles.taskMeta, { color: isOverdue ? colors.danger : colors.textSecondary } ]}
                            numberOfLines={1}
                          >
                            {meta}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setExpandedTaskId( isMenuOpen ? null : task.id )}
                          accessibilityRole="button"
                          accessibilityLabel={`Task options for ${ task.title }`}
                          style={styles.moreHit}
                        >
                          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
                        </TouchableOpacity>
                      </View>
                      {isMenuOpen && (
                        <View style={styles.taskMenuBar}>
                          <Button
                            title="Start focus"
                            size="sm"
                            onPress={() => {
                              setExpandedTaskId( null );
                              useTimerStore.getState().selectTask( task.id );
                              useTimerStore.getState().selectSubject( task.subject_id );
                              router.push( '/(tabs)/timer' );
                            }}
                          />
                          <Button
                            title="Edit"
                            size="sm"
                            variant="outline"
                            onPress={() => {
                              setExpandedTaskId( null );
                              router.push( `/planner/task-editor?id=${ task.id }` as never );
                            }}
                          />
                          <Button
                            title="Delete"
                            size="sm"
                            variant="ghost"
                            onPress={() => handleDeleteTask( task )}
                          />
                        </View>
                      )}
                    </View>
                  );
                } )}
              </View>
            )}
          </View>
        );

      case 'weekly_chart':
        return (
          <View key="weekly_chart" style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>This week</Text>
              <TouchableOpacity
                onPress={() => router.push( '/insights' as never )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.linkText, { color: colors.accent } ]}>Insights</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.weekStatHeader}>
              <View style={styles.weekStatRow}>
                <Text style={[ styles.statVal, { color: colors.text } ]}>{formatMinutes( weeklyMinutes )}</Text>
                <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                  {' '}/ {formatMinutes( weeklyGoalMinutes )}
                </Text>
              </View>
              <View style={[ styles.pillChip, { backgroundColor: colors.accentLight } ]}>
                <Text style={[ styles.pillChipText, { color: colors.accent } ]}>
                  {Math.min( 100, Math.round( ( weeklyMinutes / Math.max( 1, weeklyGoalMinutes ) ) * 100 ) )}% of goal
                </Text>
              </View>
            </View>

            {analytics?.weeklyData && analytics.weeklyData.some( ( d ) => d.minutes > 0 ) ? (
              <WeeklyBarChart
                data={analytics.weeklyData}
                targetMinutesPerDay={dailyGoalMinutes}
              />
            ) : (
              <Text style={[ styles.caption, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
                Complete a focus session of at least 1 minute to populate your weekly bar chart.
              </Text>
            )}
          </View>
        );

      case 'habits_goals':
        return (
          <View key="habits_goals" style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Habits</Text>
              <TouchableOpacity
                onPress={() => setHabitsSheetVisible( true )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.linkText, { color: colors.accent } ]}>Manage</Text>
              </TouchableOpacity>
            </View>

            {illustrated && !!dueHabits.length && <View style={{flexDirection:'row',gap:5,marginVertical:8}}>
              {dueHabits.map(h=><View key={h.id} style={{flex:1,height:12,borderRadius:6,backgroundColor:completedTodaySet.has(h.id)?colors.accent:colors.border}}/>)}
            </View>}
            {dueHabits.length === 0 ? (
              <ListRow
                title="Daily study habits"
                subtitle="Track reading, reviews, or distraction-free streaks"
                icon="checkmark-outline"
                showDivider={false}
                onPress={() => setHabitsSheetVisible( true )}
              />
            ) : (
              <ListRow
                title="Daily study habits"
                subtitle={`${ dueHabits.filter( ( h ) => completedTodaySet.has( h.id ) ).length } of ${ dueHabits.length } complete today`}
                icon="checkmark-done-outline"
                showDivider={false}
                onPress={() => setHabitsSheetVisible( true )}
              />
            )}
          </View>
        );

      case 'subjects':
        return subjects.length > 0 ? (
          <View key="subjects" style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Subjects</Text>
              <TouchableOpacity
                onPress={() => router.push( '/subjects/manage' as never )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.linkText, { color: colors.accent } ]}>Manage</Text>
              </TouchableOpacity>
            </View>
            {orderedSubjects.slice( 0, 3 ).map( ( sub, idx ) => (
              <ListRow
                key={sub.id}
                title={pinnedSubjectIds.includes( sub.id ) ? `${ sub.name } · Pinned` : sub.name}
                subtitle={`${ formatDuration( sub.total_seconds ) } focused`}
                icon="book-outline"
                showDivider={idx < Math.min( orderedSubjects.length, 3 ) - 1}
                onPress={() => {
                  selectSubject( sub.id );
                  router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
                }}
              />
            ) )}
          </View>
        ) : null;

      case 'today_sessions':
        return todaySessions.length > 0 ? (
          <View key="today_sessions" style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                Today’s sessions ({todaySessions.length})
              </Text>
            </View>
            {todaySessions.slice( 0, 4 ).map( ( ses, idx ) => {
              const matchedSub = subjects.find( ( s ) => s.id === ses.subject_id );
              const mins = Math.floor( ( ses.duration_seconds || 0 ) / 60 );
              return (
                <ListRow
                  key={ses.id}
                  title={matchedSub?.name || 'Focused study'}
                  subtitle={`${ ses.focus_mode.replace( '_', ' ' ) } · ${ mins }m`}
                  icon="time-outline"
                  showDivider={idx < Math.min( todaySessions.length, 4 ) - 1}
                />
              );
            } )}
          </View>
        ) : null;

      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          contentDensity === 'compact' && { paddingHorizontal: Spacing.md },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
          />
        }
      >
        {/* Minimal Brand Top Header */}
        <View style={styles.topBar}>
          <Text style={[ styles.brandText, { color: colors.text } ]}>
            <Text style={{ color: colors.accent }}>7</Text>ask<Text style={{ color: colors.accent }}>.</Text>
          </Text>
          <View style={styles.headerActions}>
            <ExpandableGlobalSearch defaultCategory="all" placeholder="Search tasks, rooms, users…" />
            <TouchableOpacity
              onPress={() => router.push( '/taskling' as never )}
              accessibilityRole="button"
              accessibilityLabel="Open Taskling companion"
              style={styles.iconActionBtn}
            >
              <Ionicons name="sparkles-outline" size={20} color={colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push( '/notifications' as never )}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              style={styles.iconActionBtn}
            >
              <Ionicons name="notifications-outline" size={21} color={colors.textSecondary} />
              {unreadCount > 0 && (
                <View style={[ styles.badgeDot, { backgroundColor: colors.danger } ]}>
                  <Text style={styles.badgeDotText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push( '/profile' as never )}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open Profile and Settings"
              style={[ styles.iconActionBtn, { minWidth: 44, minHeight: 44, zIndex: 5 } ]}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  backgroundColor: colors.accentLight,
                  borderWidth: 1,
                  borderColor: colors.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
                  {( user?.display_name || 'S' ).slice( 0, 1 ).toUpperCase()}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Date Eyebrow + Greeting + Streak Pill */}
        <Text style={[ styles.eyebrow, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
          {eyebrowDate}
        </Text>
        <View style={styles.greetingRow}>
          <Text style={[ styles.greetingHeading, { color: colors.text, fontSize: experienceMode === 'professional' ? 21 : experienceMode === 'comfort' ? 28 : 25 } ]} numberOfLines={2}>
            {getGreeting()}, {user?.display_name?.split( ' ' )[ 0 ] || 'Scholar'}.
          </Text>
          {modeConfig.showStreaks && (
            <TouchableOpacity
              onPress={() => router.push( '/(tabs)/growth' as never )}
              accessibilityRole="button"
              accessibilityLabel={currentStreak > 0 ? `${ currentStreak } day study streak` : 'Start your streak today'}
              style={[ styles.pillChip, { backgroundColor: colors.accentLight } ]}
            >
              <Text style={[ styles.pillChipText, { color: colors.accent } ]}>
                {formatStreakCopy( currentStreak )}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => setEditDashboardVisible( true )}
            accessibilityRole="button"
            accessibilityLabel="Customize dashboard"
            style={[ styles.pillChip, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Text style={[ styles.pillChipText, { color: colors.textSecondary } ]}>Edit</Text>
          </TouchableOpacity>
        </View>

        {illustrated && <DailyWorkspace key={userId}
          hour={new Date(renderNowMs).getHours()} tasks={dailyTasks} minutes={todayMinutes}
          active={status !== 'idle'} onFocus={handleStartFocus} onAdd={() => setQuickCaptureVisible(true)}
          onTap={() => dispatchAvatar({type:'user_tapped'},status==='running')}
          onCustomize={() => setAvatarSheetVisible(true)}
        />}

        {contextualHomeEnabled && experienceMode !== 'minimal' && !illustrated && (
          <TouchableOpacity
            onPress={() => router.push( homeContext.primaryRoute as never )}
            activeOpacity={0.85}
            accessibilityRole="button"
            style={[
              styles.contextBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[ styles.eyebrow, { color: colors.accent } ]}>{homeContext.eyebrow}</Text>
              <Text style={[ styles.contextTitle, { color: colors.text } ]} numberOfLines={2}>
                {homeContext.headline}
              </Text>
              <Text style={[ styles.caption, { color: colors.textSecondary } ]} numberOfLines={2}>
                {homeContext.subline}
              </Text>
            </View>
            <View style={[ styles.contextCta, { backgroundColor: colors.accentLight } ]}>
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                {homeContext.primaryActionLabel}
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {exams.filter( ( e ) => Date.parse( `${ e.exam_date.slice( 0, 10 ) }T23:59:59` ) >= renderNowMs ).length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Deadlines</Text>
              <TouchableOpacity onPress={() => router.push( '/learn/exams' as never )} accessibilityRole="button">
                <Text style={[ styles.linkText, { color: colors.accent } ]}>All exams →</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
              {exams
                .map( ( exam ) => ( {
                  exam,
                  days: Math.max( 0, Math.ceil( ( Date.parse( `${ exam.exam_date.slice( 0, 10 ) }T09:00:00` ) - renderNowMs ) / 86_400_000 ) ),
                } ) )
                .filter( ( item ) => Date.parse( `${ item.exam.exam_date.slice( 0, 10 ) }T23:59:59` ) >= renderNowMs )
                .sort( ( a, b ) => a.days - b.days )
                .slice( 0, 5 )
                .map( ( { exam, days } ) => (
                  <SpringPress
                    key={exam.id}
                    onPress={() => router.push( '/learn/exams' as never )}
                    accessibilityLabel={`${ exam.title }, ${ days === 0 ? 'today' : `${ days } days left` }`}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      borderRadius: 14,
                      backgroundColor: colors.surface,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                      minWidth: 148,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: days <= 3 ? colors.warning : colors.accent }}>
                      {days === 0 ? 'TODAY' : `${ days }D LEFT`}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.text, marginTop: 2 }}>
                      {exam.title}
                    </Text>
                  </SpringPress>
                ) )}
            </ScrollView>
          </View>
        )}

        {visibleWidgets.map( ( id ) => renderWidget( id ) )}
      </ScrollView>

      <QuickCaptureSheet
        visible={isQuickCaptureOpen}
        onClose={() => {
          setQuickCaptureVisible( false );
          if ( capture === '1' ) router.setParams( { capture: undefined } );
        }}
        userId={userId}
        subjects={subjects}
        onCaptured={() => {
          void loadHabitsAndTasks();
          void refreshDashboard( userId, dailyGoalMinutes );
        }}
      />

      <DashboardEditSheet
        visible={editDashboardVisible}
        onClose={() => setEditDashboardVisible( false )}
        userId={userId}
        subjects={subjects}
      />

      <HabitsGoalsSheet
        visible={habitsSheetVisible}
        onClose={() => setHabitsSheetVisible( false )}
        userId={userId}
        subjects={subjects}
        todayMinutes={todayMinutes}
        weeklyMinutes={weeklyMinutes}
        onUpdated={() => {
          void loadHabitsAndTasks();
          void refreshDashboard( userId, dailyGoalMinutes );
        }}
      />

      <AvatarCompanionSheet
        visible={avatarSheetVisible}
        onClose={() => setAvatarSheetVisible( false )}
        userId={userId}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing[ '4xl' ],
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: Spacing.sm,
  },
  brandText: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -1.2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconActionBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginTop: 6,
    marginBottom: Spacing.base,
  },
  greetingHeading: {
    flex: 1,
    fontSize: 25,
    fontWeight: '600',
    letterSpacing: -0.9,
  },
  pillChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  pillChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroCard: {
    padding: Spacing.lg,
    borderRadius: 20,
    gap: Spacing.base,
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  heroLeft: { flex: 1 },
  heroMetric: {
    fontSize: 34,
    fontWeight: '600',
    letterSpacing: -1.4,
    fontVariant: [ 'tabular-nums' ],
    marginVertical: 4,
  },
  caption: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 17,
  },
  ringPercent: {
    fontSize: 17,
    fontWeight: '600',
    fontVariant: [ 'tabular-nums' ],
  },
  ringLabel: {
    fontSize: 10,
  },
  heroCtaWrap: {
    gap: Spacing.xs,
  },
  presetCaptionBtn: {
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetCaption: {
    fontSize: Typography.fontSize.xs,
  },
  section: {
    marginTop: Spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  sectionAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '600',
  },
  taskRowWrap: {
    paddingVertical: 2,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    gap: Spacing.sm,
  },
  checkHit: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
  },
  moreHit: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  taskTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  taskMeta: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  taskMenuBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    paddingBottom: Spacing.sm,
    paddingLeft: 36,
  },
  weekStatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  weekStatRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  statVal: {
    fontSize: 21,
    fontWeight: '600',
    letterSpacing: -0.7,
    fontVariant: [ 'tabular-nums' ],
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  contextTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    marginTop: 2,
  },
  contextCta: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: 8,
  },
} );
