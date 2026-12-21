import { useLocalRefresh } from '../../components/useLocalRefresh';
import React, { useCallback, useEffect, useState } from 'react';
import { ImageBackground, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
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
import { computeProjectProgressFromTasks, getRoleConfig } from '../../utils/roleIntelligence';
import { loadAdaptiveData, type AdaptiveWorkspaceData } from '../../repositories/adaptiveRepository';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function LearnScreen() {
  const owner=useAuthStore(s=>s.user?.id??'guest_user');
  const persona=useSettingsStore(s=>s.userPersona);
  return <LearningHub key={owner+':'+persona}/>;
}
function LearningHub() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, userPersona, jobRole } = useSettingsStore();
  const isWorkMode = userPersona === 'professional';
  const roleCfg = getRoleConfig(jobRole);
  const { subjects, loadSubjects } = useSubjectStore();

  const [dueCardCount, setDueCardCount] = useState(0);
  const [totalCardCount, setTotalCardCount] = useState(0);
  const [nextCardFront, setNextCardFront] = useState<string | null>(null);
  const [dueBySubject, setDueBySubject] = useState<Record<string, number>>({});
  const [tasksBySubject, setTasksBySubject] = useState<Record<string, number>>({});
  const [upcomingExamsCount, setUpcomingExamsCount] = useState(0);
  const [openTasksCount, setOpenTasksCount] = useState(0);

  const [proData, setProData] = useState<AdaptiveWorkspaceData | null>(null);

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
      const [cards, exams, tasks] = await Promise.all([
        learningRepository.getFlashcards(userId),
        learningRepository.getExams(userId),
        learningRepository.getTasks(userId),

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


    } catch {
      // Non-blocking hub summary
    }
  }, [userId]);

  useLocalRefresh(userId, useCallback(async () => {
    if (!isWorkMode) await Promise.all([loadSubjects(userId), loadSummary()]);
  }, [loadSubjects, loadSummary, userId,isWorkMode]));
  useFocusEffect(useCallback(()=>{
    if(!isWorkMode)return;
    let active=true;
    void loadAdaptiveData(userId).then(d=>{
      if(!active)return;
      setProData(d);
      const counts:Record<string,number>={};
      const open=d.workTasks.filter(t=>t.userId===userId&&!t.archived&&!['done','cancelled'].includes(t.kanbanStatus));
      for(const t of open)if(t.projectId)counts[t.projectId]=(counts[t.projectId]??0)+1;
      setTasksBySubject(counts);
      setOpenTasksCount(open.length);
    }).catch(()=>{if(active)setProData(null)});
    return ()=>{active=false};
  },[isWorkMode,userId]));

  const activeSubjects = isWorkMode ? [] : subjects.filter((s) => !s.is_archived);
  const activeSubjectsCount = activeSubjects.length;
  const choices = isWorkMode ? (proData?.projects??[]).filter(p=>p.userId===userId&&!p.archived) : activeSubjects;
  const featured = choices.reduce<{id:string;name:string} | undefined>((best,item)=>{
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
            placeholder="Search cards, exams, tasks…"
          />
        </View>

        <SpringPress
          haptic
          accessibilityLabel={userPersona === 'professional' ? 'Open Professional OS' : 'Open Student Prep OS'}
          onPress={() => router.push((userPersona === 'professional' ? '/adaptive/professional' : '/adaptive/student') as never)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: 18,
            backgroundColor: colors.accentLight,
            borderWidth: 1,
            borderColor: colors.accent,
            marginBottom: 14,
          }}
        >
          <Ionicons
            name={userPersona === 'professional' ? 'briefcase-outline' : 'school-outline'}
            size={20}
            color={colors.accent}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>
              {userPersona === 'professional' ? 'Professional OS' : 'Student Prep OS'}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
              {userPersona === 'professional'
                ? 'Big 3, projects, billable time, CSV export & weekly review'
                : 'Exam templates, syllabus tracker, study plan, mocks & mistakes'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.accent} />
        </SpringPress>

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
          {(isWorkMode
            ? [
                {
                  key: 'board',
                  title: `${roleCfg.shortLabel} Board`,
                  sub: 'Backlog → Done',
                  badge: 'Kanban',
                  icon: 'grid-outline' as const,
                  tint: colors.accent,
                  route: '/adaptive/professional?tab=board',
                },
                {
                  key: 'projects',
                  title: 'Projects',
                  sub: `${roleCfg.projectTemplates.length} templates`,
                  badge: 'Workspace',
                  icon: 'folder-outline' as const,
                  tint: colors.highlight,
                  route: '/adaptive/professional?tab=projects',
                },
                {
                  key: 'notes',
                  title: 'Work Notes',
                  sub: 'Specs & briefs',
                  badge: 'Notes',
                  icon: 'document-text-outline' as const,
                  tint: colors.secondary,
                  route: '/learn/journal',
                },
                {
                  key: 'planner',
                  title: 'Work Planner',
                  sub: 'Schedule & blocks',
                  badge: `${openTasksCount} open`,
                  icon: 'today-outline' as const,
                  tint: colors.success,
                  route: '/planner',
                },
              ]
            : [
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
                  title: 'Notes & Docs',
                  sub: 'Study materials',
                  badge: 'Notes',
                  icon: 'document-text-outline' as const,
                  tint: colors.secondary,
                  route: '/learn/journal',
                },
                {
                  key: 'planner',
                  title: 'Study Planner',
                  sub: 'Agenda & goals',
                  badge: `${openTasksCount} open`,
                  icon: 'today-outline' as const,
                  tint: colors.success,
                  route: '/planner',
                },
              ]
          ).map((tile) => (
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
          <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>
            {isWorkMode ? `${roleCfg.shortLabel} Projects` : 'All subjects'}
          </Text>
          {isWorkMode ? (
            <Button
              size="sm"
              variant="ghost"
              title="+ New Project"
              onPress={() => router.push('/adaptive/professional' as never)}
            />
          ) : (
            <>
              <Button size="sm" variant="ghost" title="+ Add" onPress={() => router.push('/subjects/editor' as never)} />
              <Button
                size="sm"
                variant="ghost"
                title={`Manage (${activeSubjectsCount})`}
                onPress={() => router.push('/subjects/manage' as never)}
              />
            </>
          )}
        </View>

        {isWorkMode ? (
          <View style={{ gap: Spacing.sm, marginBottom: Spacing.md }}>
            {(proData?.projects ?? []).filter((p) => !p.archived).length === 0 ? (
              <View
                style={{
                  padding: Spacing.base,
                  borderRadius: BorderRadius.xl,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.borderSubtle,
                  gap: 10,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                  Start your first {roleCfg.shortLabel} project
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
                  No school subjects shown here. Pick a role template or create a project in Professional OS.
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {roleCfg.projectTemplates.slice(0, 4).map((tpl) => (
                    <SpringPress
                      key={tpl.id}
                      haptic
                      onPress={() => router.push('/adaptive/professional' as never)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: BorderRadius.full,
                        backgroundColor: colors.accentLight,
                        borderWidth: 1,
                        borderColor: colors.accent,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accent }}>
                        + {tpl.name}
                      </Text>
                    </SpringPress>
                  ))}
                </View>
              </View>
            ) : (
              (proData?.projects ?? [])
                .filter((p) => !p.archived)
                .map((proj) => {
                  const prog = computeProjectProgressFromTasks(proData?.workTasks ?? [], proj.id);
                  return (
                    <SpringPress
                      key={proj.id}
                      haptic
                      onPress={() => router.push('/adaptive/professional' as never)}
                      style={{
                        padding: 14,
                        borderRadius: 20,
                        backgroundColor: colors.surface,
                        borderWidth: 1,
                        borderColor: colors.borderSubtle,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 12,
                          backgroundColor: colors.accentLight,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="folder-outline" size={18} color={colors.accent} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                          {proj.name}
                        </Text>
                        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.textSecondary }}>
                          {prog.percent !== null ? `${prog.done}/${prog.total} tasks done (${prog.percent}%)` : 'Open board to add tasks'}
                          {proj.billableDefault ? ` · Billable` : ''}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" color={colors.textTertiary} size={18} />
                    </SpringPress>
                  );
                })
            )}
          </View>
        ) : activeSubjects.length === 0 ? (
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
          icon={isWorkMode ? 'school-outline' : 'sparkles-outline'}
          title={isWorkMode ? 'Optional: Upskilling Track' : 'Study Coach'}
          subtitle={
            isWorkMode
              ? 'Courses, certifications & interview prep (hidden by default)'
              : 'Generate an editable study plan'
          }
          onPress={() => router.push((isWorkMode ? '/adaptive/student' : '/learn/coach') as never)}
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
