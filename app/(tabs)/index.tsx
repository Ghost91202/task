import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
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
import { realtimeSync } from '../../services/supabase/realtimeSync';
import { SyncStatusPill } from '../../components/ui/SyncStatusPill';
import { useTimerStore } from '../../stores/timerStore';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { WeeklyBarChart } from '../../components/charts/WeeklyBarChart';
import { getGreeting, formatDate, formatMinutes, formatDuration } from '../../utils/timeUtils';
import { statsRepository } from '../../repositories/statsRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { learningRepository } from '../../repositories/learningRepository';
import type { AnalyticsSummary, FocusSession, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { EmptyState } from '../../components/ui/EmptyState';

export default function HomeDashboard() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, hapticsEnabled } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const { status, mode, durationSeconds, selectedSubjectId, selectSubject, startTimer } = useTimerStore();

  const [ refreshing, setRefreshing ] = useState( false );
  const [ completingTaskId, setCompletingTaskId ] = useState<string | null>( null );

  const userId = user?.id || 'guest_user';
  const dailyGoalMinutes = user?.daily_goal_minutes || 120;

  const {
    todaySessions,
    todayFocusSeconds: todayTotalSeconds,
    todayMinutes,
    progressRatio,
    currentStreak,
    weeklyData,
    recommendedTask: nextTask,
    analyticsSummary: analytics,
    init,
    refreshDashboard,
    onTaskToggled,
  } = useStudyStore();

  useEffect( () => {
    void init( userId, dailyGoalMinutes );
    void loadSubjects( userId );
    syncManager.startAutoSync( userId );
    realtimeSync.subscribe( userId );
  }, [ init, loadSubjects, userId, dailyGoalMinutes ] );

  useFocusEffect(
    useCallback( () => {
      void refreshDashboard( userId, dailyGoalMinutes );
    }, [ refreshDashboard, userId, dailyGoalMinutes ] )
  );

  const onRefresh = async () => {
    setRefreshing( true );
    try {
      await refreshDashboard( userId, dailyGoalMinutes );
      await syncManager.syncNow( userId );
    } finally {
      setRefreshing( false );
    }
  };

  // Selected subject info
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
      default:
        return `Custom ${ Math.round( durationSeconds / 60 ) }m`;
    }
  }, [ mode, durationSeconds ] );

  const handleStartFocus = async () => {
    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Medium ).catch( () => { } );
    }
    if ( status === 'running' || status === 'paused' ) {
      router.push( '/(tabs)/timer' );
    } else {
      if ( activeSubject && !selectedSubjectId ) {
        selectSubject( activeSubject.id );
      }
      await startTimer( userId );
      router.push( '/(tabs)/timer' );
    }
  };

  const handleQuickSubjectSelect = ( subjectId: string ) => {
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => { } );
    }
    selectSubject( subjectId );
    router.push( '/(tabs)/timer' );
  };

  const handleCompleteTask = async ( task: StudyTask ) => {
    if ( completingTaskId ) return;
    setCompletingTaskId( task.id );
    if ( hapticsEnabled ) {
      Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => { } );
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
            <Text style={[ styles.greeting, { color: colors.textSecondary } ]}>
              {getGreeting()}, {user?.display_name?.split( ' ' )[ 0 ] || 'Scholar'}
            </Text>
            <Text style={[ styles.dateText, { color: colors.text } ]}>
              {formatDate( new Date() )}
            </Text>
          </View>

          {/* Streak Badge with Info */}
          <TouchableOpacity
            style={[
              styles.streakBadge,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.borderSubtle,
              },
            ]}
            onPress={() => router.push( '/(tabs)/stats' )}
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

        {/* Daily Goal Hero Card */}
        <Card style={styles.heroCard} variant="elevated">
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
                  title={status === 'running' ? 'Resume Focus' : 'Start Focus'}
                  onPress={handleStartFocus}
                  variant="primary"
                  size="md"
                  style={styles.heroBtn}
                  icon={
                    <Ionicons
                      name={status === 'running' ? 'pause' : 'play'}
                      size={15}
                      color="#FFFFFF"
                    />
                  }
                />
              </View>

              {/* Preset subtitle with Change link */}
              <TouchableOpacity
                onPress={() => router.push( '/(tabs)/timer' )}
                style={styles.presetLink}
                activeOpacity={0.7}
              >
                <Text style={[ styles.presetText, { color: colors.textSecondary } ]}>
                  {modeDisplayName} {activeSubject ? `· ${ activeSubject.name }` : ''}
                </Text>
                <Text style={[ styles.changeText, { color: colors.accent } ]}>Change</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.heroRight}>
              <ProgressRing
                size={110}
                strokeWidth={9}
                progress={progressRatio}
                color={colors.accent}
                backgroundColor={colors.surfaceSecondary}
              >
                <Text style={[ styles.ringPercent, { color: colors.text } ]}>
                  {Math.round( progressRatio * 100 )}%
                </Text>
                <Text style={[ styles.ringLabel, { color: colors.textTertiary } ]}>
                  of goal
                </Text>
              </ProgressRing>
            </View>
          </View>
        </Card>

        {/* Smart Today Task Recommendation */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="sparkles" size={16} color={colors.accent} />
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Smart Today</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push( '/(tabs)/subjects' )}
            style={styles.sectionAction}
            accessibilityRole="button"
          >
            <Text style={[ styles.seeAllText, { color: colors.accent } ]}>Open Learn</Text>
          </TouchableOpacity>
        </View>

        {nextTask ? (
          <Card variant="outlined" style={styles.recommendationCard}>
            <View style={styles.recommendationHeader}>
              <TouchableOpacity
                onPress={() => handleCompleteTask( nextTask )}
                style={[
                  styles.checkbox,
                  { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary },
                ]}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={completingTaskId === nextTask.id ? 'checkmark' : 'ellipse-outline'}
                  size={18}
                  color={colors.accent}
                />
              </TouchableOpacity>

              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[ styles.recommendationTag, { color: colors.accent } ]}>
                  RECOMMENDED NEXT
                </Text>
                <Text style={[ styles.recommendationTitle, { color: colors.text } ]}>
                  {nextTask.title}
                </Text>
                <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
                  {nextTask.estimated_minutes} min · Priority {nextTask.priority}
                  {nextTask.due_at ? ` · Due ${ nextTask.due_at.slice( 0, 10 ) }` : ''}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => router.push( '/(tabs)/timer' )}
                style={[ styles.playTaskBtn, { backgroundColor: colors.accentLight } ]}
              >
                <Ionicons name="play" size={16} color={colors.accent} />
              </TouchableOpacity>
            </View>
          </Card>
        ) : (
          <Card variant="flat" style={styles.recommendationCard}>
            <Text style={[ styles.emptyTitle, { color: colors.text } ]}>No study tasks scheduled</Text>
            <Text style={[ styles.emptySubtitle, { color: colors.textSecondary } ]}>
              Add tasks in Learn and Smart Today will prioritize them based on your goals and deadlines.
            </Text>
            <Button
              title="Add a task"
              onPress={() => router.push( '/(tabs)/subjects' )}
              variant="outline"
              size="sm"
              style={styles.retryButton}
            />
          </Card>
        )}

        {/* Subjects Horizontal Carousel (with right padding & snap) */}
        <View style={styles.sectionHeader}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Subjects</Text>
          <TouchableOpacity
            onPress={() => router.push( '/(tabs)/subjects' )}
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

          {subjects.length === 0 && (
            <TouchableOpacity
              onPress={() => router.push( '/(tabs)/subjects' )}
              style={[
                styles.subjectChip,
                styles.addSubjectChip,
                { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
              <Text style={[ styles.chipName, { color: colors.accent, marginLeft: 8 } ]}>
                Create Subject
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        {/* Weekly Activity Summary */}
        <View style={styles.sectionHeader}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Weekly Activity</Text>
          <TouchableOpacity
            onPress={() => router.push( '/(tabs)/stats' )}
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

        {/* Today's Completed Sessions */}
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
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
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    gap: 4,
  },
  streakEmoji: {
    fontSize: 16,
  },
  streakNumber: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '800',
  },
  streakDays: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
  },
  heroCard: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.xl,
    marginBottom: Spacing.xl,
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
    fontSize: 34,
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
    minWidth: 140,
    borderRadius: BorderRadius.lg,
  },
  presetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 6,
  },
  presetText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
  },
  changeText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  ringPercent: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '800',
  },
  ringLabel: {
    fontSize: Typography.fontSize.xs,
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
    paddingVertical: 4,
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
    width: 28,
    height: 28,
    borderRadius: BorderRadius.full,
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
    width: 36,
    height: 36,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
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
  chipEmoji: {
    fontSize: 16,
  },
  chipName: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  chipDuration: {
    fontSize: 11,
    fontWeight: '500',
  },
  chartCard: {
    padding: Spacing.base,
    borderRadius: BorderRadius.xl,
  },
  loadingBox: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionsList: {
    gap: Spacing.xs,
  },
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
  sessionDot: {
    width: 10,
    height: 10,
    borderRadius: BorderRadius.full,
  },
  sessionSubject: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  sessionMode: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
    marginTop: 1,
  },
  sessionItemRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  sessionDuration: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '800',
  },
  ratingBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
  },
  ratingText: {
    fontSize: 10,
  },
  emptySessionsCard: {
    padding: Spacing.xl,
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: Spacing.xs,
  },
  emptyTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    lineHeight: 18,
  },
  loadErrorCard: {
    padding: Spacing.base,
    marginBottom: Spacing.base,
    borderRadius: BorderRadius.lg,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  retryButton: {
    marginTop: Spacing.sm,
    alignSelf: 'flex-start',
  },
} );
