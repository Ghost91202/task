import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useTimerStore } from '../../stores/timerStore';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { WeeklyBarChart } from '../../components/charts/WeeklyBarChart';
import { getGreeting, formatDate, formatMinutes, formatDuration } from '../../utils/timeUtils';
import { statsRepository } from '../../repositories/statsRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import type { AnalyticsSummary, FocusSession, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { EmptyState } from '../../components/ui/EmptyState';
import { learningRepository } from '../../repositories/learningRepository';

export default function HomeDashboard() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const { status, selectSubject } = useTimerStore();

  const [refreshing, setRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [todaySessions, setTodaySessions] = useState<FocusSession[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [nextTask, setNextTask] = useState<StudyTask | null>(null);

  const userId = user?.id || 'guest_user';
  const dailyGoalMinutes = user?.daily_goal_minutes || 120;

  const loadDashboardData = useCallback(async () => {
    setLoadError(null);
    try {
      const [allSessions, statsData, recommendedTask] = await Promise.all([
        sessionRepository.getAll(userId),
        statsRepository.getAnalytics(userId),
        learningRepository.getTodayRecommendation(userId),
        loadSubjects(userId),
      ]);

      const todayStr = new Date().toISOString().split('T')[0];
      const todayList = allSessions.filter(
        (s) => s.status === 'completed' && s.start_time.startsWith(todayStr)
      );

      setTodaySessions(todayList);
      setAnalytics(statsData);
      setNextTask(recommendedTask);
    } catch (error) {
      console.error('[Home] Could not load dashboard data:', error);
      setLoadError(error instanceof Error ? error.message : 'Unable to load your study activity.');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [loadSubjects, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboardData();
    }, [loadDashboardData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDashboardData();
  };

  // Calculate today's focused minutes
  const todayTotalSeconds = todaySessions.reduce(
    (acc, s) => acc + (s.duration_seconds || 0),
    0
  );
  const todayMinutes = Math.round(todayTotalSeconds / 60);
  const progressRatio = Math.min(1, todayMinutes / dailyGoalMinutes);
  const currentStreak = analytics?.currentStreakDays || 0;

  const handleQuickStart = (subjectId?: string) => {
    if (subjectId) {
      selectSubject(subjectId);
    }
    router.push('/(tabs)/timer');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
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
        {loadError ? (
          <Card variant="flat" style={styles.loadErrorCard}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Couldn&apos;t load your dashboard
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Your saved sessions are safe. Pull down to retry.
            </Text>
            <Button
              title="Try Again"
              onPress={() => void loadDashboardData()}
              variant="outline"
              size="sm"
              style={styles.retryButton}
            />
          </Card>
        ) : null}
        {/* Header Greeting */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: colors.textSecondary }]}>
              {getGreeting()}, {user?.display_name?.split(' ')[0] || 'Scholar'}
            </Text>
            <Text style={[styles.dateText, { color: colors.text }]}>
              {formatDate(new Date())}
            </Text>
          </View>

          {/* Streak Badge */}
          <TouchableOpacity
            style={[styles.streakBadge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/stats')}
            activeOpacity={0.7}
          >
            <Text style={styles.streakEmoji}>🔥</Text>
            <Text style={[styles.streakNumber, { color: colors.text }]}>
              {currentStreak}
            </Text>
            <Text style={[styles.streakDays, { color: colors.textSecondary }]}>
              {currentStreak === 1 ? 'day' : 'days'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Daily Goal Hero Card */}
        <Card style={styles.heroCard} variant="elevated">
          <View style={styles.heroContent}>
            <View style={styles.heroLeft}>
              <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>
                TODAY&apos;S FOCUS
              </Text>
              <Text style={[styles.heroTime, { color: colors.text }]}>
                {formatDuration(todayTotalSeconds)}
              </Text>
              <Text style={[styles.heroGoal, { color: colors.textSecondary }]}>
                Goal: {formatMinutes(dailyGoalMinutes)} ({Math.round(progressRatio * 100)}%)
              </Text>

              <Button
                title={status === 'running' ? 'Resume Focus' : 'Start Focus'}
                onPress={() => router.push('/(tabs)/timer')}
                variant="primary"
                size="md"
                style={styles.heroBtn}
                icon={<Ionicons name="play" size={16} color="#FFFFFF" />}
              />
            </View>

            <View style={styles.heroRight}>
              <ProgressRing
                size={110}
                strokeWidth={9}
                progress={progressRatio}
                color={colors.accent}
                backgroundColor={colors.surfaceSecondary}
              >
                <Text style={[styles.ringPercent, { color: colors.text }]}>
                  {Math.round(progressRatio * 100)}%
                </Text>
                <Text style={[styles.ringLabel, { color: colors.textTertiary }]}>
                  of goal
                </Text>
              </ProgressRing>
            </View>
          </View>
        </Card>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Smart Today</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/subjects')}>
            <Text style={[styles.seeAllText, { color: colors.accent }]}>Open Learn</Text>
          </TouchableOpacity>
        </View>
        {nextTask ? (
          <Card variant="outlined" style={styles.recommendationCard}>
            <View style={styles.recommendationHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.heroLabel, { color: colors.accent }]}>RECOMMENDED NEXT</Text>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>{nextTask.title}</Text>
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  {nextTask.estimated_minutes} min · Priority {nextTask.priority}
                  {nextTask.due_at ? ` · Due ${nextTask.due_at.slice(0, 10)}` : ''}
                </Text>
              </View>
              <Ionicons name="arrow-forward-circle-outline" size={26} color={colors.accent} />
            </View>
          </Card>
        ) : (
          <Card variant="flat" style={styles.recommendationCard}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No study tasks yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Add a task in Learn and Smart Today will recommend one using its priority and deadline.
            </Text>
            <Button
              title="Plan a task"
              onPress={() => router.push('/(tabs)/subjects')}
              variant="outline"
              size="sm"
              style={styles.retryButton}
            />
          </Card>
        )}

        {/* Quick Subjects Access */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Subjects</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/subjects')}>
            <Text style={[styles.seeAllText, { color: colors.accent }]}>Manage</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.subjectsRow}
        >
          {subjects.slice(0, 6).map((sub) => (
            <TouchableOpacity
              key={sub.id}
              activeOpacity={0.7}
              onPress={() => handleQuickStart(sub.id)}
              style={[
                styles.subjectChip,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View
                style={[styles.subjectIconCircle, { backgroundColor: `${sub.color}20` }]}
              >
                <Text style={styles.chipEmoji}>{sub.icon || '📚'}</Text>
              </View>
              <View>
                <Text style={[styles.chipName, { color: colors.text }]} numberOfLines={1}>
                  {sub.name}
                </Text>
                <Text style={[styles.chipDuration, { color: colors.textSecondary }]}>
                  {formatDuration(sub.total_seconds)}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Weekly Productivity Summary */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Weekly Activity</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stats')}>
            <Text style={[styles.seeAllText, { color: colors.accent }]}>Details</Text>
          </TouchableOpacity>
        </View>

        <Card variant="outlined" style={styles.chartCard}>
          {analytics?.weeklyData && analytics.weeklyData.some((day) => day.minutes > 0) ? (
            <WeeklyBarChart
              data={analytics.weeklyData}
              targetMinutesPerDay={dailyGoalMinutes}
            />
          ) : isLoading ? (
            <View style={styles.loadingBox}>
              <Text style={{ color: colors.textSecondary }}>Loading activity...</Text>
            </View>
          ) : (
            <EmptyState
              icon="📊"
              title="Your week starts here"
              description="Complete a focus session to see your weekly study activity."
              actionLabel="Start focusing"
              onAction={() => router.push('/(tabs)/timer')}
            />
          )}
        </Card>

        {/* Today's Completed Sessions */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Today&apos;s Sessions ({todaySessions.length})
          </Text>
        </View>

        {todaySessions.length === 0 ? (
          <Card variant="flat" style={styles.emptySessionsCard}>
            <Text style={styles.emptyIcon}>☕</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No sessions completed yet today
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Start a 25-minute Pomodoro or 90-minute Deep Work session to kickstart your day.
            </Text>
          </Card>
        ) : (
          <View style={styles.sessionsList}>
            {todaySessions.map((ses) => {
              const matchedSub = subjects.find((s) => s.id === ses.subject_id);
              const sessionMinutes = Math.round((ses.duration_seconds || 0) / 60);

              return (
                <Card key={ses.id} variant="outlined" style={styles.sessionItem}>
                  <View style={styles.sessionItemLeft}>
                    <View
                      style={[
                        styles.sessionDot,
                        { backgroundColor: matchedSub?.color || colors.accent },
                      ]}
                    />
                    <View>
                      <Text style={[styles.sessionSubject, { color: colors.text }]}>
                        {matchedSub?.name || 'Focused Study'}
                      </Text>
                      <Text style={[styles.sessionMode, { color: colors.textSecondary }]}>
                        {ses.focus_mode.toUpperCase()} · {new Date(ses.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.sessionItemRight}>
                    <Text style={[styles.sessionDuration, { color: colors.text }]}>
                      {sessionMinutes}m
                    </Text>
                    {ses.productivity_rating ? (
                      <Text style={styles.sessionRating}>
                        {'★'.repeat(ses.productivity_rating)}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing['3xl'],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xl,
  },
  greeting: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
    marginBottom: 2,
  },
  dateText: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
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
    fontWeight: '700',
  },
  streakDays: {
    fontSize: Typography.fontSize.xs,
  },
  heroCard: {
    marginBottom: Spacing.xl,
    padding: Spacing.xl,
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLeft: {
    flex: 1,
    paddingRight: Spacing.md,
  },
  heroLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: Typography.letterSpacing.widest,
    marginBottom: 4,
  },
  heroTime: {
    fontSize: Typography.fontSize['3xl'],
    fontWeight: '700',
    marginBottom: 2,
  },
  heroGoal: {
    fontSize: Typography.fontSize.xs,
    marginBottom: Spacing.md,
  },
  heroBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.lg,
    height: 40,
  },
  heroRight: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPercent: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  ringLabel: {
    fontSize: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '600',
  },
  seeAllText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  subjectsRow: {
    gap: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  subjectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
    minWidth: 130,
  },
  subjectIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipEmoji: {
    fontSize: 16,
  },
  chipName: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  chipDuration: {
    fontSize: Typography.fontSize.xs,
  },
  chartCard: {
    marginBottom: Spacing.xl,
    padding: Spacing.base,
  },
  loadingBox: {
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadErrorCard: {
    alignItems: 'center',
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  retryButton: {
    marginTop: Spacing.md,
  },
  recommendationCard: {
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  recommendationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  emptySessionsCard: {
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
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    lineHeight: 18,
  },
  sessionsList: {
    gap: Spacing.sm,
  },
  sessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
  },
  sessionItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  sessionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  sessionSubject: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  sessionMode: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  sessionItemRight: {
    alignItems: 'flex-end',
  },
  sessionDuration: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  sessionRating: {
    fontSize: 10,
    color: '#F59E0B',
    marginTop: 2,
  },
});
