import { useLocalRefresh } from '../../components/useLocalRefresh';
import React, { useCallback, useEffect, useState } from 'react';
import { ImageBackground, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { ListRow } from '../../components/ui/ListRow';

import { AuraEmptySprig, AuraSubjectEmblem } from '../../components/illustrations/AuraIllustrations';
import { SpringPress, StaggeredEntrance } from '../../components/motion/MotionPrimitives';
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
  const { colors, experienceMode } = useSettingsStore();
  const isWorkMode = experienceMode === 'professional';
  const { subjects, loadSubjects } = useSubjectStore();

  const [dueCardCount, setDueCardCount] = useState(0);
  const [totalCardCount, setTotalCardCount] = useState(0);
  const [nextCardFront, setNextCardFront] = useState<string | null>(null);
  const [dueBySubject, setDueBySubject] = useState<Record<string, number>>({});
  const [tasksBySubject, setTasksBySubject] = useState<Record<string, number>>({});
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
      if ((useAuthStore.getState().user?.id || 'guest_user') !== userId) return;
      setTotalCardCount(cards.length);
      const dueCards = cards.filter((c) => new Date(c.due_at).getTime() <= now);
      setDueCardCount(dueCards.length);
      setNextCardFront(dueCards[0]?.question ?? cards[0]?.question ?? null);

      const cardMap: Record<string, number> = {};
      for (const c of dueCards) {
        if (c.subject_id) cardMap[c.subject_id] = (cardMap[c.subject_id] ?? 0) + 1;
      }
      setDueBySubject(cardMap);

      const taskMap: Record<string, number> = {};
      for (const t of tasks) {
        if (!t.completed_at && t.subject_id) {
          taskMap[t.subject_id] = (taskMap[t.subject_id] ?? 0) + 1;
        }
      }
      setTasksBySubject(taskMap);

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

  const activeSubjects = subjects.filter((s) => !s.is_archived);
  const activeSubjectsCount = activeSubjects.length;
  const featured = activeSubjects.reduce<typeof activeSubjects[number] | undefined>((best,item)=>{
    const counts = isWorkMode ? tasksBySubject : dueBySubject;
    return !best || (counts[item.id]??0)>(counts[best.id]??0) ? item : best;
  },undefined);
  const reviewCount = featured ? dueBySubject[featured.id]??0 : 0;
  const workCount = featured ? tasksBySubject[featured.id]??0 : 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={[]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>{isWorkMode ? 'Work' : 'Study'}</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {isWorkMode ? 'Projects, objectives, and deep work.' : 'Student workspace'}
            </Text>
          </View>
          <Button
            size="sm"
            variant="secondary"
            title="Community"
            icon={<Ionicons name="people-outline" size={14} color={colors.text} />}
            onPress={() => router.push('/community' as never)}
          />
          <ExpandableGlobalSearch
            defaultCategory="tasks"
            placeholder="Search cards, exams, tasks, notes…"
          />
        </View>

        <SpringPress haptic accessibilityLabel={isWorkMode?'Open project tasks':'Open flashcards'}
          onPress={()=>router.push(isWorkMode?'/(tabs)/tasks':'/learn/cards')}
          style={{borderRadius:26,overflow:'hidden',marginBottom:18}}>
          <ImageBackground source={require('../../assets/tasklings/room_night.jpg')} resizeMode="cover">
            <View style={{minHeight:158,justifyContent:'flex-end',backgroundColor:'#081510A8',padding:18,gap:6}}>
              <Text style={{color:'#DDEADC',fontSize:12,fontWeight:'600'}}>{isWorkMode?'Project focus':'Review next'} · {featured ? (isWorkMode?workCount+' open tasks':reviewCount+' cards due') : (isWorkMode?openTasksCount+' open tasks':dueCardCount+' cards due')}</Text>
              <Text numberOfLines={2} style={{color:'#FFFFFF',fontWeight:'700',fontSize:23}}>{featured?.name ?? (isWorkMode?'Plan your work':totalCardCount?'Flashcards':'Create flashcards')}</Text>
              <Text numberOfLines={1} style={{color:'#F0F4ED',fontSize:13}}>{isWorkMode?'Open task queue →':nextCardFront && !featured?nextCardFront:'Open flashcards →'}</Text>
            </View>
          </ImageBackground>
        </SpringPress>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md }}>
          {[
            {
              key: 'cards',
              title: 'Flashcards',
              sub: 'Spaced recall',
              badge: totalCardCount === 0 ? '0 cards' : `${dueCardCount} due`,
              icon: 'layers-outline' as const,
              tint: colors.accent,
              route: '/learn/cards',
            },
            {
              key: 'exams',
              title: 'Examinations',
              sub: 'Revision plans',
              badge: `${upcomingExamsCount} upcoming`,
              icon: 'calendar-outline' as const,
              tint: colors.highlight,
              route: '/learn/exams',
            },
            {
              key: 'notes',
              title: isWorkMode?'Work notes':'Notes & Docs',
              sub: 'Study materials',
              badge: `${notesCount} notes`,
              icon: 'document-text-outline' as const,
              tint: colors.secondary,
              route: '/learn/journal',
            },
            {
              key: 'planner',
              title: isWorkMode?'Planner':'Study Planner',
              sub: 'Agenda & goals',
              badge: `${openTasksCount} open`,
              icon: 'today-outline' as const,
              tint: colors.success,
              route: '/planner',
            },
          ].map((tile) => (
            <SpringPress
              key={tile.key}
              haptic
              onPress={() => router.push(tile.route as never)}
              accessibilityLabel={`${tile.title}, ${tile.badge}`}
              style={{
                flexBasis:'46%',flexGrow:1,
                padding: Spacing.md,
                borderRadius: BorderRadius.xl,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    backgroundColor: colors.surfaceSecondary,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={tile.icon} size={16} color={tile.tint} />
                </View>
                <Text style={{ fontSize: 11, fontWeight: '700', flexShrink:1,color:colors.textSecondary }} numberOfLines={1}>
                  {tile.badge}
                </Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 4 }} numberOfLines={1}>
                {tile.title}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary }} numberOfLines={1}>
                {tile.sub}
              </Text>
            </SpringPress>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm }}>
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>{isWorkMode?'Projects':'All subjects'}</Text>
          <Button size="sm" variant="ghost" title="+ Add" onPress={()=>router.push('/subjects/editor' as never)}/>
          <Button
            size="sm"
            variant="ghost"
            title={`Manage (${activeSubjectsCount})`}
            onPress={() => router.push('/subjects/manage' as never)}
          />
        </View>

        {activeSubjects.length === 0 ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.md,
              padding: Spacing.base,
              marginBottom: Spacing.md,
              borderRadius: BorderRadius.xl,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
            }}
          >
            <AuraEmptySprig
              size={60}
              accent={colors.accent}
              secondary={colors.secondary}
              highlight={colors.highlight}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Add your subjects</Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 18 }}>
                Organize notes, flashcards, and exams by subject.
              </Text>
            </View>
            <Button
              size="sm"
              variant="secondary"
              title="Add"
              onPress={() => router.push('/subjects/editor' as never)}
            />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md }}>
            {activeSubjects.slice(0, 6).map((sub, idx) => {
              const dueHere = dueBySubject[sub.id] ?? 0;
              const openHere = tasksBySubject[sub.id] ?? 0;
              const nextAction =
                dueHere > 0
                  ? `${dueHere} card${dueHere === 1 ? '' : 's'} due`
                  : openHere > 0
                    ? `${openHere} task${openHere === 1 ? '' : 's'} open`
                    : `${Math.floor((sub.total_seconds || 0) / 60)}m logged`;
              return (
                <StaggeredEntrance key={sub.id} index={idx} style={{ width: '100%' }}>
                  <SpringPress haptic onPress={() => router.push(`/subjects/editor?id=${sub.id}` as never)}
                    accessibilityLabel={sub.name+', '+nextAction}
                    style={{padding:14,borderRadius:20,backgroundColor:colors.surface,flexDirection:'row',alignItems:'center',gap:12}}>
                    <AuraSubjectEmblem index={idx} color={sub.color || colors.accent} secondary={colors.secondary} size={36}/>
                    <View style={{flex:1,gap:4}}>
                    <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 2 }}>
                      {sub.name}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 12, color: colors.textSecondary }}>
                      {nextAction}
                    </Text>
                    </View>
                    <Ionicons name="chevron-forward" color={colors.textTertiary} size={18}/>
                  </SpringPress>
                </StaggeredEntrance>
              );
            })}
          </View>
        )}

        <ListRow
          icon="sparkles-outline"
          title="Study Coach"
          subtitle="Generate an editable study plan"
          onPress={() => router.push('/learn/coach' as never)}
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
