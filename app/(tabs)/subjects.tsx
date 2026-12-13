import { useLocalRefresh } from '../../components/useLocalRefresh';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { ListRow } from '../../components/ui/ListRow';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function LearnScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const [dueCardCount, setDueCardCount] = useState(0);
  const [totalCardCount, setTotalCardCount] = useState(0);
  const [upcomingExamsCount, setUpcomingExamsCount] = useState(0);
  const [openTasksCount, setOpenTasksCount] = useState(0);
  const [notesCount, setNotesCount] = useState(0);

  const userId = user?.id || 'guest_user';

  // Forward deep-links like /(tabs)/subjects?section=planner cleanly to canonical routes
  useEffect(() => {
    if (section === 'planner') {
      router.replace('/planner' as never);
    } else if (section === 'cards') {
      router.replace('/learn/cards' as never);
    } else if (section === 'exams') {
      router.replace('/learn/exams' as never);
    } else if (section === 'journal') {
      router.replace('/learn/journal' as never);
    }
  }, [router, section]);

  const loadSummary = useCallback(async () => {
    try {
      const now = Date.now();
      const [cards, exams, tasks, notes] = await Promise.all([
        learningRepository.getFlashcards(userId),
        learningRepository.getExams(userId),
        learningRepository.getTasks(userId),
        learningRepository.getNotes(userId),
      ]);
      setTotalCardCount(cards.length);
      setDueCardCount(cards.filter((c) => new Date(c.due_at).getTime() <= now).length);
      setUpcomingExamsCount(
        exams.filter((e) => new Date(`${e.exam_date.slice(0, 10)}T23:59:59`).getTime() >= now).length
      );
      setOpenTasksCount(tasks.filter((t) => !t.completed_at).length);
      setNotesCount(notes.length);
    } catch {
      // Non-blocking hub summary
    }
  }, [userId]);

  useLocalRefresh(userId, useCallback(async () => {
    await Promise.all([loadSubjects(userId), loadSummary()]);
  }, [loadSubjects, loadSummary, userId]));

  const activeSubjectsCount = subjects.filter((s) => !s.is_archived).length;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>Learn</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Build knowledge, one day at a time.
            </Text>
          </View>
          <ExpandableGlobalSearch
            defaultCategory="tasks"
            placeholder="Search cards, exams, tasks, notes…"
          />
        </View>

        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroEyebrow, { color: colors.textTertiary }]}>YOUR REVISION</Text>
              <Text style={[styles.heroMetric, { color: colors.text }]}>
                {totalCardCount === 0 ? '0' : dueCardCount}
              </Text>
              <Text style={[styles.heroCaption, { color: colors.textSecondary }]}>
                {totalCardCount === 0
                  ? 'cards created yet'
                  : dueCardCount > 0
                    ? 'cards due today'
                    : `${totalCardCount} cards · all caught up`}
              </Text>
            </View>
            <View style={[styles.heroTile, { backgroundColor: colors.accentLight }]}>
              <Ionicons name="albums-outline" size={20} color={colors.accent} />
            </View>
          </View>

          <Button
            title={totalCardCount === 0 ? 'Create flashcards' : dueCardCount > 0 ? 'Start review' : 'Open flashcards'}
            onPress={() => router.push('/learn/cards' as never)}
            size="lg"
            style={{ marginTop: Spacing.md }}
          />
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Your learning space</Text>

        <ListRow
          icon="book-outline"
          title="Subjects"
          subtitle={
            activeSubjectsCount === 1
              ? '1 active subject'
              : `${activeSubjectsCount} active subjects`
          }
          onPress={() => router.push('/subjects/manage' as never)}
        />
        <ListRow
          icon="layers-outline"
          title="Flashcards"
          subtitle={
            totalCardCount === 0
              ? 'Decks and spaced repetition'
              : `${totalCardCount} cards · ${dueCardCount} due`
          }
          onPress={() => router.push('/learn/cards' as never)}
        />
        <ListRow
          icon="calendar-outline"
          title="Exams"
          subtitle={
            upcomingExamsCount > 0
              ? `${upcomingExamsCount} upcoming · syllabus & practice`
              : 'Upcoming dates and syllabus'
          }
          onPress={() => router.push('/learn/exams' as never)}
        />
        <ListRow
          icon="create-outline"
          title="Journal"
          subtitle={
            notesCount > 0
              ? `${notesCount} private note${notesCount === 1 ? '' : 's'} & reflections`
              : 'Private writing and reflections'
          }
          onPress={() => router.push('/learn/journal' as never)}
        />
        <ListRow
          icon="sparkles-outline"
          title="Study Coach"
          subtitle="Generate an editable study plan"
          onPress={() => router.push('/learn/coach' as never)}
        />
        <ListRow
          icon="today-outline"
          title="Study Planner"
          subtitle={
            openTasksCount > 0
              ? `${openTasksCount} open task${openTasksCount === 1 ? '' : 's'} · Day, week, month, year`
              : 'Day, week, month & year agenda'
          }
          onPress={() => router.push('/planner' as never)}
          showDivider={false}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing['3xl'],
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  title: {
    fontSize: Typography.fontSize['2xl'],
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  heroCard: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  heroMetric: {
    fontSize: 34,
    fontWeight: '700',
    marginTop: Spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  heroCaption: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  heroTile: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
});
