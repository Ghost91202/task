import { AppText as Text } from '../../components/ui/AppText';
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useStudyStore } from '../../stores/studyStore';
import { syncManager } from '../../services/sync/syncManager';
import { useTimerStore } from '../../stores/timerStore';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { WeeklyBarChart } from '../../components/charts/WeeklyBarChart';
import { HabitsGoalsSheet } from '../../components/home/HabitsGoalsSheet';
import { getGreeting, formatDate, formatMinutes, formatDuration } from '../../utils/timeUtils';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { learningRepository } from '../../repositories/learningRepository';
import { habitRepository, isHabitDueOnDate } from '../../repositories/habitRepository';
import type { Habit, HabitCompletion, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { EmptyState } from '../../components/ui/EmptyState';

export default function HomeDashboard() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, hapticsEnabled, dashboardWidgets } = useSettingsStore();
  const { subjects, isLoading: subjectsLoading, loadSubjects } = useSubjectStore();
  const { status, mode, durationSeconds, selectedSubjectId, selectSubject, startTimer } = useTimerStore();

  const [ refreshing, setRefreshing ] = useState( false );
  const [ completingTaskId, setCompletingTaskId ] = useState<string | null>( null );
  const [ habitsSheetVisible, setHabitsSheetVisible ] = useState( false );
  const [ habits, setHabits ] = useState<Habit[]>( [] );
  const [ habitCompletions, setHabitCompletions ] = useState<HabitCompletion[]>( [] );

  const userId = user?.id || 'guest_user';
  const dailyGoalMinutes = user?.daily_goal_minutes || 120;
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
    pendingTasksCount,
    init,
    refreshDashboard,
    onTaskToggled,
  } = useStudyStore();

  const loadHabits = useCallback( async () => {
    try {
      const [ loadedHabits, loadedCompletions ] = await Promise.all( [
        habitRepository.getHabits( userId ),
        habitRepository.getCompletions( userId ),
      ] );
      setHabits( loadedHabits );
      setHabitCompletions( loadedCompletions );
    } catch { }
  }, [ userId ] );

  useEffect( () => {
    void init( userId, dailyGoalMinutes );
    void loadSubjects( userId );
    const id = setTimeout( () => {
      void loadHabits();
    }, 0 );
    return () => clearTimeout( id );
  }, [ init, loadSubjects, loadHabits, userId, dailyGoalMinutes ] );

  useFocusEffect(
    useCallback( () => {
      void refreshDashboard( userId, dailyGoalMinutes );
      void loadHabits();
    }, [ refreshDashboard, loadHabits, userId, dailyGoalMinutes ] )
  );

  const onRefresh = async () => {
    setRefreshing( true );
    try {
      await Promise.all( [
        refreshDashboard( userId, dailyGoalMinutes ),
        loadSubjects( userId ),
        loadHabits(),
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
        return 'Pomodoro 25m';
      case 'deep_work':
        return 'Deep Work 90m';
      case 'short_focus':
        return 'Short Focus 15m';
      case 'long_focus':
        return 'Long Focus 60m';
      case 'countdown':
        return `Countdown ${ Math.round( durationSeconds / 60 ) }m`;
      case 'stopwatch':
        return 'Stopwatch ∞';
      default:
        return `Custom ${ Math.round( durationSeconds / 60 ) }m`;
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

  const handleQuickSubjectSelect = ( subjectId: string ) => {
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    selectSubject( subjectId );
    router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } );
  };

  const handleCompleteTask = async ( task: StudyTask ) => {
    if ( completingTaskId ) return;
    setCompletingTaskId( task.id );
    if ( hapticsEnabled ) {
      Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => {} );
    }
    try {
      void onTaskToggled( task.id, true, userId );
      await learningRepository.toggleTask( userId, task.id, true );
      await refreshDashboard( userId, dailyGoalMinutes );
    } catch ( error ) {
      console.error( '[Home] Could not complete task:', error );
    } finally {
      setCompletingTaskId( null );
    }
  };

  const handleToggleHabit = async ( habitId: string ) => {
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    await habitRepository.toggleCompletion( userId, habitId, todayKey );
    await loadHabits();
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

  const renderWidget = ( widgetId: string ) => {
    switch ( widgetId ) {
      case 'focus_hero':
        return (
          <Card key="focus_hero" style={styles.heroCard} variant="elevated">
            <View style={styles.heroContent}>
              <View style={styles.heroLeft}>
                <Text style={[ styles.heroLabel, { color: colors.textSecondary } ]}>
                  TODAY&apos;S FOCUS
                </Text>
                <Text style={[ styles.heroTime, { color: colors.text } ]}>
                  {formatDuration( todayTotalSeconds )}
                </Text>
                <Text style={[ styles.heroGoal, { color: colors.textSecondary } ]}>
                  Goal: {formatMinutes( dailyGoalMinutes )} ({Math.round( progressRatio * 100 )}%)
                </Text>

                <View style={styles.actionRow}>
                  <Button
                    title={status === 'running' || status === 'paused' ? 'Open timer' : 'Start focus'}
                    onPress={handleStartFocus}
                    variant="primary"
                    size="md"
                    style={styles.heroBtn}
                    icon={
                      <Ionicons
                        name={status === 'running' ? 'pause' : 'play'}
                        size={15}
                        color={colors.onAccent}
                      />
                    }
                  />
                </View>

                <TouchableOpacity
                  onPress={() => router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } )}
                  style={styles.presetLink}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                >
                  <Text style={[ styles.presetText, { color: colors.textSecondary } ]} numberOfLines={1}>
                    {modeDisplayName}{activeSubject ? ` · ${ activeSubject.name }` : ''}
                  </Text>
                  <Text style={[ styles.changeText, { color: colors.accent } ]}>Change</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.heroRight}>
                <ProgressRing
                  size={108}
                  strokeWidth={9}
                  progress={progressRatio}
                  color={colors.accent}
                  backgroundColor={colors.timerRingBg}
                >
                  <Text style={[ styles.ringPercent, { color: colors.text } ]}>
                    {Math.round( progressRatio * 100 )}%
                  </Text>
                  <Text style={[ styles.ringLabel, { color: colors.textSecondary } ]}>
                    of goal
                  </Text>
                </ProgressRing>
              </View>
            </View>
          </Card>
        );

      case 'quick_actions':
        return (
          <View key="quick_actions" style={styles.quickGrid}>
            <Button
              title={dueFlashcardsCount > 0 ? `Flashcards (${ dueFlashcardsCount })` : 'Flashcards'}
              variant="outline"
              size="sm"
              style={styles.quickBtn}
              icon={<Ionicons name="albums-outline" size={16} color={colors.accent} />}
              onPress={() => router.push( { pathname: '/(tabs)/subjects', params: { section: 'cards', opened: String( Date.now() ) } } )}
            />
            <Button
              title="Focus rooms"
              variant="outline"
              size="sm"
              style={styles.quickBtn}
              icon={<Ionicons name="people-outline" size={16} color={colors.accent} />}
              onPress={() => router.push( { pathname: '/(tabs)/timer', params: { view: 'rooms' } } )}
            />
            <Button
              title="Agenda"
              variant="outline"
              size="sm"
              style={styles.quickBtn}
              icon={<Ionicons name="calendar-outline" size={16} color={colors.accent} />}
              onPress={() => router.push( { pathname: '/(tabs)/subjects', params: { section: 'planner', opened: String( Date.now() ) } } )}
            />
            <Button
              title="Habits"
              variant="outline"
              size="sm"
              style={styles.quickBtn}
              icon={<Ionicons name="checkmark-done-outline" size={16} color={colors.accent} />}
              onPress={() => setHabitsSheetVisible( true )}
            />
          </View>
        );

      case 'next_task':
        return (
          <View key="next_task">
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="sparkles" size={16} color={colors.accent} />
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                  Next study task {pendingTasksCount > 0 ? `(${ pendingTasksCount })` : ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push( { pathname: '/(tabs)/subjects', params: { section: 'planner', opened: String( Date.now() ) } } )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.seeAllText, { color: colors.accent } ]}>Open Planner</Text>
              </TouchableOpacity>
            </View>

            {nextTask ? (
              <Card variant="outlined" style={styles.recommendationCard}>
                <View style={styles.recommendationHeader}>
                  <TouchableOpacity
                    onPress={() => void handleCompleteTask( nextTask )}
                    style={[
                      styles.checkbox,
                      { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary },
                    ]}
                    activeOpacity={0.7}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Complete ${ nextTask.title }`}
                  >
                    <Ionicons
                      name={completingTaskId === nextTask.id ? 'checkmark' : 'ellipse-outline'}
                      size={20}
                      color={colors.accent}
                    />
                  </TouchableOpacity>

                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[ styles.recommendationTag, { color: colors.accent } ]}>
                      RECOMMENDED NEXT
                    </Text>
                    <Text style={[ styles.recommendationTitle, { color: colors.text } ]}>
                      {nextTask.title}
                    </Text>
                    <Text style={[ styles.emptySubtitle, { color: colors.textSecondary, textAlign: 'left' } ]}>
                      {nextTask.estimated_minutes} min · Priority {nextTask.priority}
                      {nextTask.due_at ? ` · Due ${ nextTask.due_at.slice( 0, 10 ) }` : ''}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => router.push( { pathname: '/(tabs)/timer', params: { view: 'timer' } } )}
                    style={[ styles.playTaskBtn, { backgroundColor: colors.accentLight } ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Focus on ${ nextTask.title }`}
                  >
                    <Ionicons name="play" size={18} color={colors.accent} />
                  </TouchableOpacity>
                </View>
              </Card>
            ) : (
              <Card variant="flat" style={styles.recommendationCard}>
                <Text style={[ styles.emptyTitle, { color: colors.text } ]}>No study tasks scheduled</Text>
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary, textAlign: 'left' } ]}>
                  Add tasks in Learn and Today&apos;s Agenda will prioritize them by urgency and deadlines.
                </Text>
                <Button
                  title="Add a task"
                  onPress={() => router.push( { pathname: '/(tabs)/subjects', params: { section: 'planner', opened: String( Date.now() ) } } )}
                  variant="outline"
                  size="sm"
                  style={styles.retryButton}
                />
              </Card>
            )}
          </View>
        );

      case 'habits_goals':
        return (
          <View key="habits_goals">
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Habits & Goals</Text>
              <TouchableOpacity
                onPress={() => setHabitsSheetVisible( true )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.seeAllText, { color: colors.accent } ]}>Manage</Text>
              </TouchableOpacity>
            </View>
            <Card variant="outlined" style={styles.habitsCard}>
              {dueHabits.length === 0 ? (
                <View style={styles.habitEmptyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.emptyTitle, { color: colors.text } ]}>Build a daily study habit</Text>
                    <Text style={[ styles.emptySubtitle, { color: colors.textSecondary, textAlign: 'left' } ]}>
                      Track daily reading, flashcard reviews, or distraction-free blocks.
                    </Text>
                  </View>
                  <Button title="Add Habit" onPress={() => setHabitsSheetVisible( true )} variant="outline" size="sm" />
                </View>
              ) : (
                <View style={{ gap: Spacing.xs }}>
                  {dueHabits.slice( 0, 4 ).map( ( habit ) => {
                    const done = completedTodaySet.has( habit.id );
                    return (
                      <TouchableOpacity
                        key={habit.id}
                        onPress={() => void handleToggleHabit( habit.id )}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: done }}
                        style={styles.habitRow}
                      >
                        <Ionicons
                          name={done ? 'checkmark-circle' : 'ellipse-outline'}
                          size={22}
                          color={done ? colors.accent : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.habitTitle,
                            {
                              color: done ? colors.textSecondary : colors.text,
                              textDecorationLine: done ? 'line-through' : 'none',
                            },
                          ]}
                        >
                          {habit.icon} {habit.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  } )}
                </View>
              )}
            </Card>
          </View>
        );

      case 'subjects':
        return (
          <View key="subjects">
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Subjects</Text>
              <TouchableOpacity
                onPress={() => router.push( '/subjects/manage' as never )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.seeAllText, { color: colors.accent } ]}>Manage</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.subjectsRow}
              decelerationRate="fast"
              snapToAlignment="start"
            >
              {subjects.map( ( sub ) => (
                <TouchableOpacity
                  key={sub.id}
                  activeOpacity={0.7}
                  onPress={() => handleQuickSubjectSelect( sub.id )}
                  accessibilityRole="button"
                  accessibilityLabel={`Start focus for ${ sub.name }`}
                  style={[
                    styles.subjectChip,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.subjectIconCircle,
                      { backgroundColor: `${ sub.color }20` },
                    ]}
                  >
                    <Text style={styles.chipEmoji}>{sub.icon || '📚'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.chipName, { color: colors.text } ]} numberOfLines={1}>
                      {sub.name}
                    </Text>
                    <Text style={[ styles.chipDuration, { color: colors.textSecondary } ]}>
                      {formatDuration( sub.total_seconds )}
                    </Text>
                  </View>
                </TouchableOpacity>
              ) )}

              {subjects.length === 0 && !subjectsLoading && (
                <TouchableOpacity
                  onPress={() => router.push( '/subjects/editor' as never )}
                  accessibilityRole="button"
                  accessibilityLabel="Create Subject"
                  style={[
                    styles.subjectChip,
                    styles.addSubjectChip,
                    { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
                  <Text style={[ styles.chipName, { color: colors.accent } ]}>
                    Create Subject
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        );

      case 'weekly_chart':
        return (
          <View key="weekly_chart">
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Weekly Activity</Text>
              <TouchableOpacity
                onPress={() => router.push( '/insights' as never )}
                style={styles.sectionAction}
                accessibilityRole="button"
              >
                <Text style={[ styles.seeAllText, { color: colors.accent } ]}>Details</Text>
              </TouchableOpacity>
            </View>

            <Card variant="outlined" style={styles.chartCard}>
              {analytics?.weeklyData && analytics.weeklyData.some( ( day ) => day.minutes > 0 ) ? (
                <WeeklyBarChart
                  data={analytics.weeklyData}
                  targetMinutesPerDay={dailyGoalMinutes}
                />
              ) : (
                <EmptyState
                  icon="📊"
                  title="Your week starts here"
                  description="Complete a focus session of at least 1 minute to start building your chart."
                  actionLabel="Start focusing"
                  onAction={handleStartFocus}
                />
              )}
            </Card>
          </View>
        );

      case 'today_sessions':
        return (
          <View key="today_sessions">
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                Today&apos;s Sessions ({todaySessions.length})
              </Text>
            </View>

            {todaySessions.length === 0 ? (
              <Card variant="flat" style={styles.emptySessionsCard}>
                <Text style={styles.emptyIcon}>☕</Text>
                <Text style={[ styles.emptyTitle, { color: colors.text } ]}>
                  No focus sessions yet today
                </Text>
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
                  Start a 25-minute Pomodoro or 90-minute Deep Work session to build momentum.
                </Text>
              </Card>
            ) : (
              <View style={styles.sessionsList}>
                {todaySessions.map( ( ses ) => {
                  const matchedSub = subjects.find( ( s ) => s.id === ses.subject_id );
                  const sessionMinutes = Math.round( ( ses.duration_seconds || 0 ) / 60 );

                  return (
                    <Card key={ses.id} variant="outlined" style={styles.sessionItem}>
                      <View style={styles.sessionItemLeft}>
                        <View
                          style={[
                            styles.sessionDot,
                            { backgroundColor: matchedSub?.color || colors.accent },
                          ]}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[ styles.sessionSubject, { color: colors.text } ]} numberOfLines={1}>
                            {matchedSub?.name || 'Focused Study'}
                          </Text>
                          <Text style={[ styles.sessionMode, { color: colors.textSecondary } ]}>
                            {ses.focus_mode.toUpperCase()} ·{' '}
                            {new Date( ses.start_time ).toLocaleTimeString( [], {
                              hour: '2-digit',
                              minute: '2-digit',
                            } )}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.sessionItemRight}>
                        <Text style={[ styles.sessionDuration, { color: colors.text } ]}>
                          {sessionMinutes}m
                        </Text>
                        {ses.productivity_rating ? (
                          <View style={[ styles.ratingBadge, { backgroundColor: colors.surfaceSecondary } ]}>
                            <Text style={styles.ratingText}>
                              {'⭐'.repeat( Math.min( 5, ses.productivity_rating ) )}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </Card>
                  );
                } )}
              </View>
            )}
          </View>
        );

      default:
        return null;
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
        {/* Header Greeting */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.greeting, { color: colors.textSecondary } ]} numberOfLines={1}>
              {getGreeting()}, {user?.display_name?.split( ' ' )[ 0 ] || 'Scholar'}
            </Text>
            <Text style={[ styles.dateText, { color: colors.text } ]} numberOfLines={1}>
              {formatDate( new Date() )}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.streakBadge,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.borderSubtle,
              },
            ]}
            onPress={() => router.push( '/insights' as never )}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${ currentStreak } day focus streak (10+ min/day)`}
          >
            <Text style={styles.streakEmoji}>🔥</Text>
            <Text style={[ styles.streakNumber, { color: colors.text } ]}>
              {currentStreak}
            </Text>
            <Text style={[ styles.streakDays, { color: colors.textSecondary } ]}>
              {currentStreak === 1 ? 'day' : 'days'}
            </Text>
          </TouchableOpacity>
        </View>

        {visibleWidgets.map( ( id ) => renderWidget( id ) )}
      </ScrollView>

      <HabitsGoalsSheet
        visible={habitsSheetVisible}
        onClose={() => setHabitsSheetVisible( false )}
        userId={userId}
        subjects={subjects}
        todayMinutes={todayMinutes}
        weeklyMinutes={weeklyMinutes}
        onUpdated={() => {
          void loadHabits();
          void refreshDashboard( userId, dailyGoalMinutes );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.base,
    paddingBottom: Spacing[ '4xl' ],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  greeting: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
    marginBottom: 2,
  },
  dateText: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    gap: 4,
  },
  streakEmoji: { fontSize: 16 },
  streakNumber: { fontSize: Typography.fontSize.sm, fontWeight: '800' },
  streakDays: { fontSize: Typography.fontSize.xs, fontWeight: '500' },
  heroCard: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.xl,
    marginBottom: Spacing.md,
  },
  heroContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLeft: {
    flex: 1,
    paddingRight: Spacing.md,
  },
  heroRight: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  heroTime: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1,
    marginVertical: 4,
  },
  heroGoal: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
    marginBottom: Spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroBtn: {
    minWidth: 136,
    borderRadius: BorderRadius.lg,
  },
  presetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    marginTop: 4,
    gap: 6,
  },
  presetText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
    flexShrink: 1,
  },
  changeText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  ringPercent: { fontSize: Typography.fontSize.lg, fontWeight: '800' },
  ringLabel: { fontSize: Typography.fontSize.xs },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  quickBtn: {
    flexBasis: '48%',
    flexGrow: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionAction: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  seeAllText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  recommendationCard: {
    padding: Spacing.base,
    borderRadius: BorderRadius.lg,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendationTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  recommendationTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
    marginVertical: 2,
  },
  playTaskBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  habitsCard: {
    padding: Spacing.base,
    borderRadius: BorderRadius.lg,
  },
  habitEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  habitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: Spacing.md,
  },
  habitTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    flex: 1,
  },
  subjectsRow: {
    paddingVertical: Spacing.xs,
    gap: Spacing.sm,
    paddingRight: Spacing.xl,
  },
  subjectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minWidth: 140,
    minHeight: 54,
    gap: 10,
  },
  addSubjectChip: {
    justifyContent: 'center',
    borderStyle: 'dashed',
  },
  subjectIconCircle: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipEmoji: { fontSize: 16 },
  chipName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  chipDuration: { fontSize: 11, fontWeight: '500' },
  chartCard: { padding: Spacing.base, borderRadius: BorderRadius.xl },
  sessionsList: { gap: Spacing.xs },
  sessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.base,
    borderRadius: BorderRadius.lg,
  },
  sessionItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  sessionDot: { width: 10, height: 10, borderRadius: BorderRadius.full },
  sessionSubject: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  sessionMode: { fontSize: Typography.fontSize.xs, fontWeight: '500', marginTop: 1 },
  sessionItemRight: { alignItems: 'flex-end', gap: 2 },
  sessionDuration: { fontSize: Typography.fontSize.sm, fontWeight: '800' },
  ratingBadge: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: BorderRadius.sm },
  ratingText: { fontSize: 10 },
  emptySessionsCard: { padding: Spacing.xl, alignItems: 'center', borderRadius: BorderRadius.lg },
  emptyIcon: { fontSize: 32, marginBottom: Spacing.xs },
  emptyTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', marginBottom: 4 },
  emptySubtitle: { fontSize: Typography.fontSize.xs, textAlign: 'center', lineHeight: 18 },
  retryButton: { marginTop: Spacing.sm, alignSelf: 'flex-start' },
} );
