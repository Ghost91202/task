import { addTemplate, recommendWork, planWorkday } from '../../utils/workLedger';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  useWindowDimensions,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  updateAdaptiveData,
  addTimeEntry,
  loadAdaptiveData,
  moveWorkTaskStatus,
  saveBigThreeForDate,
  toggleBigThreeItem,
  upsertProject,
  upsertWorkTask,
  type AdaptiveWorkspaceData,
} from '../../repositories/adaptiveRepository';
import {
  exportTimeEntriesCsv,
  generateWeeklyReview,
  getCarryForwardBigThree,
  summarizeTimeEntries,
} from '../../utils/adaptiveProfessionalEngine';
import {
  KANBAN_COLUMNS,
  computeProjectProgressFromTasks,
  getRoleConfig,
} from '../../utils/roleIntelligence';
import { RoleTaskComposerSheet } from '../../components/adaptive/RoleTaskComposerSheet';
import { isFeatureEnabled } from '../../constants/featureFlags';
import { getCurrentLocalDate, getLastNDaysLocal, toLocalDateKey } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { useToastStore } from '../../components/ui/Toast';
import type { KanbanStatus, ProjectTemplateConfig } from '../../types/roleIntelligence';

type ProTab = 'big3' | 'board' | 'projects' | 'time' | 'review';

const TAB_ITEMS: { id: ProTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'big3', label: 'Big 3', icon: 'flag-outline' },
  { id: 'board', label: 'Board', icon: 'grid-outline' },
  { id: 'projects', label: 'Projects', icon: 'folder-outline' },
  { id: 'time', label: 'Time', icon: 'time-outline' },
  { id: 'review', label: 'Review', icon: 'bar-chart-outline' },
];

const PRIORITY_COLORS: Record<string, string> = {
  critical: '#E05F5F',
  high: '#E07A5F',
  medium: '#5B8DEF',
  low: '#8A94A6',
};

export default function ProfessionalAdaptiveWorkspace() {
  const owner=useAuthStore(s=>s.user?.id || 'guest_user');
  return <Workspace key={owner}/>;
}
function Workspace() {
  const router = useRouter();
  const compact=useWindowDimensions().width<490;
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const colors=useSettingsStore(s=>s.colors);
  const jobRole=useSettingsStore(s=>s.jobRole);
  const roleCfg = getRoleConfig(jobRole);
  const showToast = useToastStore((s) => s.show);
  const todayKey = getCurrentLocalDate();

  const params=useLocalSearchParams<{planDay?:string;tab?:string;compose?:string}>();
  const [tab, setTab] = useState<ProTab>(TAB_ITEMS.find(t=>t.id===params.tab)?.id??'big3');
  const [composerVisible, setComposerVisible] = useState(params.compose==='1');
  const [data, setData] = useState<AdaptiveWorkspaceData | null>(null);

  const [newOutcome, setNewOutcome] = useState('');
  const [projName, setProjName] = useState('');
  const [projRate, setProjRate] = useState('0');
  const [timeTask, setTimeTask] = useState('');
  const [timeMins, setTimeMins] = useState('45');
  const [timeBillable, setTimeBillable] = useState(true);

  const billing = !!data?.billingEnabled;
  const [dismissed,dismiss]=useState<string[]>([]);
  const preferences=useSettingsStore(s=>s.onboardingProfile);
  const breakMinutes=useSettingsStore(s=>s.defaultShortBreakMinutes);
  const [capacity,setCapacity]=useState(preferences?.deepWorkMinutes??25);
  const [previewAt,preview]=useState<number>();
  const plan=useMemo(()=>{
    if(!previewAt||!data)return [];
    const now=new Date(previewAt);
    if(preferences?.workingDays?.length&&!preferences.workingDays.includes(now.getDay()))return [];
    const start=preferences?.workStartTime?Date.parse(todayKey+'T'+preferences.workStartTime):previewAt;
    const end=preferences?.workEndTime?Date.parse(todayKey+'T'+preferences.workEndTime):Date.parse(todayKey+'T23:59');
    const fixed=data.workTasks.filter(t=>t.userId===userId&&!t.archived&&t.dueDate===todayKey&&t.dueTime&&t.kanbanStatus!=='done')
      .map(t=>({start:Date.parse(todayKey+'T'+t.dueTime),end:Date.parse(todayKey+'T'+t.dueTime)+t.estimatedMinutes*60000}));
    const flexible={...data,workTasks:data.workTasks.filter(t=>!(t.dueDate===todayKey&&t.dueTime))};
    return planWorkday(flexible,userId,todayKey,Math.max(start,Math.ceil(previewAt/60000)*60000),end,capacity,fixed,breakMinutes);
  },[previewAt,data,preferences,todayKey,userId,capacity,breakMinutes]);
  const suggestion=useMemo(()=>data ? recommendWork(data,userId,todayKey,capacity,dismissed) : undefined,[data,userId,todayKey,capacity,dismissed]);
  useFocusEffect(useCallback(() => {
    let active = true;
    void loadAdaptiveData(userId).then((loaded) => {
      if (active) setData(loaded);
    });
    return () => { active = false; };
  }, [userId,setData]));

  const todayBigThree = useMemo(
    () => (data?.bigThree ?? []).filter((b) => b.date === todayKey).sort((a, b) => a.rank - b.rank),
    [data?.bigThree, todayKey]
  );

  const activeWorkTasks = useMemo(
    () => (data?.workTasks ?? []).filter((t) => !t.archived && t.kanbanStatus !== 'done' && t.kanbanStatus !== 'cancelled'),
    [data?.workTasks]
  );

  const activeProjects = useMemo(
    () => (data?.projects ?? []).filter((p) => !p.archived),
    [data?.projects]
  );

  const carryForwardCandidates = useMemo(
    () => getCarryForwardBigThree(data?.bigThree ?? [], todayKey),
    [data?.bigThree, todayKey]
  );

  const timeSummary = useMemo(
    () => summarizeTimeEntries(data?.timeEntries ?? []),
    [data?.timeEntries]
  );

  const bigThreeDone = todayBigThree.filter((b) => b.completed).length;

  const weeklyReview = useMemo(() => {
    const dates=getLastNDaysLocal(7,new Date(todayKey+'T12:00:00'));
    const week=new Set(dates);
    const sessions=(data?.timeEntries??[]).filter(e=>e.sourceSessionId && week.has(toLocalDateKey(e.startedAt)));
    const priorities=(data?.bigThree??[]).filter(b=>week.has(b.date));
    const summary=summarizeTimeEntries(sessions);
    return generateWeeklyReview({
      weekStartDate:dates[0],totalFocusMinutes:Math.round(summary.totalMinutes),
      deepWorkMinutes:Math.round(sessions.reduce((sum,e)=>sum+(e.durationMinutes>=45?e.durationMinutes:0),0)),
      bigThreeCompleted:priorities.filter(b=>b.completed).length,bigThreeTotal:priorities.length,
      projectMinutes:activeProjects.map(p=>({projectName:p.name,minutes:summary.byProject[p.id]??0})),
      contextSwitches:null,meetingMinutes:null,peakLabel:'Unavailable',
      lastShutdown:data?.shutdownRituals[0]??null,
    });
  },[activeProjects,data,todayKey]);

  const handleAddBigThree = async () => {
    if (!newOutcome.trim()) return;
    if (todayBigThree.length >= 3) {
      showToast('Big 3 is capped at 3 primary outcomes', 'warning');
      return;
    }
    const nextItems = [
      ...todayBigThree,
      {
        id: `big3_${todayKey}_${Date.now()}`,
        userId,
        date: todayKey,
        rank: (todayBigThree.length + 1) as 1 | 2 | 3,
        title: newOutcome.trim(),
        linkedTaskId: null,
        projectId: activeProjects[0]?.id ?? null,
        estimatedMinutes: 60,
        actualMinutes: 0,
        completed: false,
        carriedForwardFrom: null,
        updatedAt: new Date().toISOString(),
      },
    ];
    setData(await saveBigThreeForDate(userId, todayKey, nextItems));
    setNewOutcome('');
  };

  const handleCarryForward = async () => {
    const merged = [...todayBigThree, ...carryForwardCandidates].slice(0, 3).map((item, idx) => ({
      ...item,
      rank: (idx + 1) as 1 | 2 | 3,
    }));
    setData(await saveBigThreeForDate(userId, todayKey, merged));
    showToast('Carried forward unfinished outcomes', 'success');
  };

  const handleAddProject = async () => {
    if (!projName.trim()) return;
    const rate = billing ? Math.max(0, Number(projRate) || 0) : 0;
    setData(
      await upsertProject(userId, {
        id: `proj_${Date.now()}`,
        userId,
        clientId: null,
        name: projName.trim(),
        color: colors.accent,
        description: '',
        deadline: null,
        estimatedHours: 20,
        billableDefault: rate > 0,
        hourlyRate: rate || null,
        milestones: [],
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    );
    setProjName('');
    showToast('Project created', 'success');
  };

  const handleApplyProjectTemplate = async (tpl: ProjectTemplateConfig) => {
    const now = new Date();
    const projectId = `proj_${tpl.id}_${now.getTime()}`;
    const nowIso = now.toISOString();
    const project: AdaptiveWorkspaceData['projects'][number] = {
      id: projectId,
      userId,
      clientId: null,
      name: tpl.name,
      color: colors.accent,
      description: tpl.description,
      deadline: null,
      estimatedHours: 24,
      billableDefault: false,
      hourlyRate: null,
      milestones: tpl.defaultMilestones.map((m, i) => ({
        id: `ms_${projectId}_${i}`,
        title: m,
        dueDate: null,
        completed: false,
      })),
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const tasks: AdaptiveWorkspaceData['workTasks'] = tpl.defaultTaskTitles.map((title,i)=>({
        id: `wtask_${projectId}_${i}`,
        userId,
        projectId,
        title,
        taskTypeId: roleCfg.taskTypes[0]?.id ?? 'task',
        kanbanStatus: i === 0 ? 'todo' : 'backlog',
        priority: i === 0 ? 'high' : 'medium',
        dueDate: null,
        dueTime: null,
        estimatedMinutes: roleCfg.taskTypes[0]?.defaultMinutes ?? 45,
        actualMinutes: 0,
        notes: '',
        customFields: {},
        checklist: [],
        labels: [roleCfg.shortLabel],
        recurrence: null,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
    const updated = await updateAdaptiveData(userId,d=>addTemplate(d,userId,project,tasks,tpl.id));
    setData(updated);
    if(!updated.projects.some(p=>p.id===projectId)) {
      showToast('This template already has an active project.', 'info');
      return;
    }
    showToast(`Created ${tpl.name} with ${tpl.defaultTaskTitles.length} starter tasks`, 'success');
  };

  const handleAddTimeEntry = async () => {
    if (!timeTask.trim()) return;
    const mins = Math.max(5, Number(timeMins) || 45);
    const activeProj = activeProjects[0] ?? null;
    const now = new Date();
    const start = new Date(now.getTime() - mins * 60_000);
    setData(
      await addTimeEntry(userId, {
        id: `time_${Date.now()}`,
        userId,
        projectId: activeProj?.id ?? null,
        clientId: activeProj?.clientId ?? null,
        taskTitle: timeTask.trim(),
        sourceSessionId: null,
        startedAt: start.toISOString(),
        endedAt: now.toISOString(),
        durationMinutes: mins,
        billable: billing && timeBillable,
        hourlyRate: billing ? activeProj?.hourlyRate ?? 0 : 0,
        notes: '',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      })
    );
    setTimeTask('');
    showToast('Time entry saved', 'success');
  };

  const handleExportCsv = async () => {
    const csv = exportTimeEntriesCsv(data?.timeEntries ?? [], data?.projects ?? []);
    await Share.share({ message: csv, title: '7ask Timesheet Export (CSV)' });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.title, { color: colors.text }]}>Professional OS</Text>
            {!compact && <View style={[styles.rolePill, { backgroundColor: colors.accentLight }]}>
              <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '800' }}>
                {roleCfg.shortLabel.toUpperCase()}
              </Text>
            </View>}
          </View>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {compact?roleCfg.shortLabel+' · ':''}{activeProjects.length} projects · {activeWorkTasks.length} open
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/adaptive/shutdown' as never)}
          style={[styles.shutdownPill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        >
          <Ionicons name="moon-outline" size={14} color={colors.accent} />
          <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>Shutdown</Text>
        </TouchableOpacity>
      </View>

      {/* Bento Metrics Command Strip */}
      <View style={styles.bentoRow}>
        <View style={[styles.bentoTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.bentoVal, { color: colors.text }]}>
            {bigThreeDone}/{todayBigThree.length || 3}
          </Text>
          <Text style={[styles.bentoLbl, { color: colors.textTertiary }]}>Big 3</Text>
        </View>
        <View style={[styles.bentoTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.bentoVal, { color: colors.text }]}>{activeWorkTasks.length}</Text>
          <Text style={[styles.bentoLbl, { color: colors.textTertiary }]}>Open</Text>
        </View>
        <View style={[styles.bentoTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.bentoVal, { color: colors.text }]}>{timeSummary.totalMinutes}m</Text>
          <Text style={[styles.bentoLbl, { color: colors.textTertiary }]}>Logged</Text>
        </View>
        {billing && <View style={[styles.bentoTile, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}>
          <Text style={[styles.bentoVal, { color: colors.accent }]}>
            {timeSummary.estimatedEarnings > 0 ? `$${Math.round(timeSummary.estimatedEarnings)}` : '—'}
          </Text>
          <Text style={[styles.bentoLbl, { color: colors.accent }]}>Billable</Text>
        </View>}
      </View>

      {/* Segmented Icon Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow} style={styles.tabScroll}>
        {TAB_ITEMS.map((item) => {
          const active = tab === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              accessibilityRole="tab"
              accessibilityState={{selected:active}}
              onPress={() => setTab(item.id)}
              style={[
                styles.tabChip,
                compact && {paddingHorizontal:8,minHeight:44},
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              {!compact && <Ionicons name={item.icon} size={14} color={active ? colors.onAccent : colors.textSecondary} />}
              <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
         {tab==='big3' && suggestion && <View style={[styles.card,{backgroundColor:colors.surface,borderColor:colors.borderSubtle,gap:10}]}>
          <Text style={{color:colors.accent,fontWeight:'700'}}>NEXT UP · {roleCfg.shortLabel}</Text>
          <Text style={[styles.cardTitle,{color:colors.text}]}>{suggestion.task.title}</Text>
          <Text style={{color:colors.textSecondary}}>{suggestion.reason} · {suggestion.task.estimatedMinutes} min</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
            {[15,25,45,60].map(n=><Button key={n} size="sm" variant={capacity===n?'primary':'outline'} title={n+'m'} onPress={()=>setCapacity(n)}/>)}
          </View>
          <Button title="Open focus timer" onPress={()=>router.push({pathname:'/(tabs)/timer',params:{workTask:suggestion.task.id,workProject:suggestion.task.projectId??''}})}/>
          <Button title={previewAt?'Hide plan':'Preview today’s focus blocks'} variant="outline" onPress={()=>preview(previewAt?undefined:Date.now())}/>
          {!!previewAt&&<>
            <Text style={{color:colors.textSecondary}}>Reserves timed tasks and {breakMinutes}-minute breaks. External calendars are excluded. Tap a block to open the timer.</Text>
            {!plan.length&&<Text style={{color:colors.text}}>No available blocks left today.</Text>}
            {plan.map(slot=><Button key={slot.taskId} title={[slot.start,slot.end].map(ms=>new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})).join(' – ')+' · '+slot.title} variant="outline" onPress={()=>router.push({pathname:'/(tabs)/timer',params:{workTask:slot.taskId}})}/>)}
          </>}
          <Button title="Suggest another task"  variant="outline" onPress={()=>dismiss(ids=>[...ids,suggestion.task.id])}/>
        </View>}
        {tab === 'big3' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 10 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Today’s Big 3 Outcomes</Text>
                <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '800' }}>
                  {todayBigThree.length ? `${Math.round((bigThreeDone / todayBigThree.length) * 100)}%` : '0%'}
                </Text>
              </View>
              <ProgressBar
                progress={todayBigThree.length ? bigThreeDone / todayBigThree.length : 0}
                color={colors.accent}
                height={6}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={newOutcome}
                  onChangeText={setNewOutcome}
                  placeholder="Lock in a high-impact outcome..."
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]}
                />
                <TouchableOpacity
                  onPress={() => void handleAddBigThree()}
                  style={[styles.addBtn, { backgroundColor: colors.accent }]}
                >
                  <Ionicons name="add" size={20} color={colors.onAccent} />
                </TouchableOpacity>
              </View>
            </View>

            {todayBigThree.length === 0 && carryForwardCandidates.length > 0 && (
              <Button
                title={`Carry forward ${carryForwardCandidates.length} unfinished`}
                onPress={() => void handleCarryForward()}
                variant="outline"
                size="md"
              />
            )}

            {todayBigThree.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Ionicons name="flag-outline" size={24} color={colors.textTertiary} />
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>Set your top 3 outcomes</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center' }}>
                  Choose the three things that make today a win before opening messages.
                </Text>
              </View>
            ) : (
              todayBigThree.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  onPress={()=>void toggleBigThreeItem(userId,item.id).then(setData).catch(error=>showToast(error instanceof Error?error.message:'Priority unavailable','warning'))}
                  style={[
                    styles.row,
                    {
                      backgroundColor: colors.surface,
                      borderColor: item.completed ? colors.accent : colors.borderSubtle,
                    },
                  ]}
                >
                  <Ionicons
                    name={item.completed ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={item.completed ? colors.accent : colors.textTertiary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: item.completed ? colors.textTertiary : colors.text,
                        textDecorationLine: item.completed ? 'line-through' : 'none',
                        fontWeight: '700',
                        fontSize: 14,
                      }}
                    >
                      {item.rank}. {item.title}
                    </Text>
                    <Text style={{ color: colors.textTertiary, fontSize: 11, marginTop: 2 }}>
                      Est. {item.estimatedMinutes}m
                      {item.carriedForwardFrom ? ` · Carried from ${item.carriedForwardFrom}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {tab === 'board' && (
          <View style={{ gap: Spacing.sm }}>
            <Button
              title={`+ New ${roleCfg.shortLabel} Task (Smart Parser)`}
              onPress={() => setComposerVisible(true)}
              size="md"
            />
            {KANBAN_COLUMNS.map((col) => {
              const items = (data?.workTasks ?? []).filter(
                (t) => !t.archived && t.kanbanStatus === col.id
              );
              const nextIdx = KANBAN_COLUMNS.findIndex((c) => c.id === col.id) + 1;
              const nextCol = KANBAN_COLUMNS[nextIdx]?.id as KanbanStatus | undefined;
              return (
                <View
                  key={col.id}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: col.color }} />
                      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>{col.label}</Text>
                    </View>
                    <Text style={{ color: colors.textTertiary, fontSize: 11, fontWeight: '700' }}>
                      {items.length}
                    </Text>
                  </View>
                  {items.length === 0 ? (
                    <Text style={{ color: colors.textTertiary, fontSize: 11 }}>No tasks in {col.label.toLowerCase()}</Text>
                  ) : (
                    items.map((task) => {
                      const pColor = PRIORITY_COLORS[task.priority] ?? colors.textTertiary;
                      return (
                        <TouchableOpacity
                          key={task.id}
                          onPress={async () => {
                            if (!nextCol) return;
                            try {setData(await moveWorkTaskStatus(userId, task.id, nextCol));}
                            catch(error){showToast(error instanceof Error?error.message:'Could not move this task','warning');}
                          }}
                          style={[styles.taskCard, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
                        >
                          <View style={{ flex: 1, gap: 4 }}>
                            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                              {task.title}
                            </Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                              <View style={[styles.microBadge, { backgroundColor: `${pColor}22` }]}>
                                <Text style={{ color: pColor, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }}>
                                  {task.priority}
                                </Text>
                              </View>
                              <View style={[styles.microBadge, { backgroundColor: colors.surface }]}>
                                <Text style={{ color: colors.textSecondary, fontSize: 10, fontWeight: '700' }}>
                                  {task.taskTypeId.replace('_', ' ')}
                                </Text>
                              </View>
                              <Text style={{ color: colors.textTertiary, fontSize: 10 }}>
                                {task.estimatedMinutes}m{task.dueDate ? ` · ${task.dueDate}` : ''}
                              </Text>
                            </View>
                          </View>
                          {nextCol && (
                            <View style={[styles.movePill, { backgroundColor: colors.accentLight }]}>
                              <Ionicons name="arrow-forward" size={14} color={colors.accent} />
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })
                  )}
                </View>
              );
            })}
          </View>
        )}

        {tab === 'projects' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Create Project</Text>
              <TextInput value={projName} onChangeText={setProjName} placeholder="Project or client name" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
              {billing && <TextInput value={projRate} onChangeText={setProjRate} keyboardType="numeric" placeholder="Hourly rate (0 if non-billable)" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />}
              <Button title="Create Project" onPress={() => void handleAddProject()} size="md" />
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
              {roleCfg.shortLabel.toUpperCase()} TEMPLATES (ONE-TAP WITH STARTER TASKS)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
              {roleCfg.projectTemplates.map((tpl) => (
                <TouchableOpacity
                  key={tpl.id}
                  onPress={() => void handleApplyProjectTemplate(tpl)}
                  style={[styles.tplCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Ionicons name="layers-outline" size={16} color={colors.accent} />
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>{tpl.name}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 10 }} numberOfLines={2}>
                    {tpl.defaultMilestones.length} milestones · {tpl.defaultTaskTitles.length} tasks
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {activeProjects.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Ionicons name="folder-open-outline" size={24} color={colors.textTertiary} />
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>Your workspace is ready</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12, textAlign: 'center' }}>
                  Create your first project or tap a template above to organize your work.
                </Text>
              </View>
            ) : (
              activeProjects.map((p) => {
                const prog = computeProjectProgressFromTasks(data?.workTasks ?? [], p.id);
                return (
                  <View key={p.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>{p.name}</Text>
                        <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                          {billing && p.billableDefault ? `Billable · $${p.hourlyRate ?? 0}/hr` : 'Internal project'}
                          {p.milestones.length ? ` · ${p.milestones.length} milestones` : ''}
                        </Text>
                      </View>
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>
                        {timeSummary.byProject[p.id] ?? 0}m
                      </Text>
                    </View>
                    <ProgressBar progress={prog.percent !== null ? prog.percent / 100 : 0} color={colors.accent} height={6} />
                    <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                      {prog.percent !== null
                        ? `${prog.done}/${prog.total} tasks completed (${prog.percent}%)`
                        : 'No linked tasks yet — add tasks on the Board tab.'}
                    </Text>
                  </View>
                );
              })
            )}

            {isFeatureEnabled('upskillingTrack') && (
              <TouchableOpacity
                onPress={() => router.push('/adaptive/student' as never)}
                style={[styles.row, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}
              >
                <Ionicons name="school-outline" size={18} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                    Optional: Upskilling Track
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                    Certifications & interview prep without switching your persona.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.accent} />
              </TouchableOpacity>
            )}
          </View>
        )}

        {tab === 'time' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 6 }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Timesheet Summary</Text>
              <Text style={[styles.muted, { color: colors.textSecondary }]}>
                Total: {timeSummary.totalMinutes}m{billing && ' · Billable: '+timeSummary.billableMinutes+'m · Est. earnings: $'+timeSummary.estimatedEarnings.toFixed(2)}
              </Text>
              <Button title={billing?'Disable billing':'Enable billing'} variant="outline" onPress={()=>void updateAdaptiveData(userId,d=>({...d,billingEnabled:!billing})).then(setData).catch(()=>showToast('Could not save billing preference','error'))}/>
              <Button title="Export CSV Timesheet" onPress={() => void handleExportCsv()} variant="outline" size="sm" style={{ marginTop: 6 }} />
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 8 }]}>
              <TextInput value={timeTask} onChangeText={setTimeTask} placeholder="What did you work on?" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput value={timeMins} onChangeText={setTimeMins} keyboardType="numeric" placeholder="Minutes" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
                {billing && <TouchableOpacity
                  onPress={() => setTimeBillable((v) => !v)}
                  style={[styles.tabChip, { backgroundColor: timeBillable ? colors.accent : colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: timeBillable ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>
                    {timeBillable ? 'Billable' : 'Non-billable'}
                  </Text>
                </TouchableOpacity>}
              </View>
              <Button title="Log Time Entry" onPress={() => void handleAddTimeEntry()} size="md" />
            </View>

            {(data?.timeEntries ?? []).slice(0, 15).map((e) => (
              <View key={e.id} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>{e.taskTitle}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                    {e.startedAt.slice(0, 10)}{billing && (e.billable ? ' · Billable' : ' · Internal')}
                  </Text>
                </View>
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>{e.durationMinutes}m</Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'review' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 6 }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Last 7 days</Text>
              <Text style={[styles.muted, { color: colors.textSecondary }]}>
                Total focus: {weeklyReview.totalFocusMinutes}m · In sessions of 45+ min: {weeklyReview.deepWorkMinutes}m
              </Text>
              <Text style={[styles.muted, { color: colors.textSecondary }]}>
                Big 3 completion: {weeklyReview.bigThreeRatePercent ?? '—'}% · Last shutdown: {weeklyReview.lastShutdownDate ?? 'Not logged'}
              </Text>
              <Text style={[styles.sectionLabel, { color: colors.textTertiary, marginTop: 10 }]}>
                ACTIONABLE RECOMMENDATIONS
              </Text>
              {weeklyReview.totalFocusMinutes>0 && weeklyReview.recommendations.map((rec, i) => (
                <Text key={i} style={[styles.muted, { color: colors.text }]}>
                  • {rec}
                </Text>
              ))}
            </View>

            {!isFeatureEnabled('googleCalendarSync') && (
              <View style={[styles.card, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                  External Integrations (Feature-Flagged)
                </Text>
                <Text style={[styles.muted, { color: colors.textTertiary, marginTop: 4 }]}>
                  Google Calendar OAuth, GitHub issue sync, Team Focus Rooms, and Slack status sync remain disabled until external credentials are connected.
                </Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {composerVisible && data && <RoleTaskComposerSheet planDay={params.planDay}
        tasks={data.workTasks}
        visible={composerVisible}
        onClose={() => setComposerVisible(false)}
        userId={userId}
        projects={activeProjects}
        onSave={async (task) => {
          setData(await upsertWorkTask(userId, task));
          showToast('Task added to board', 'success');
        }}
      />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, gap: Spacing.sm },
  backBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '800' },
  rolePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: BorderRadius.full },
  subtitle: { fontSize: 11, marginTop: 1 },
  shutdownPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: BorderRadius.full, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  bentoRow: { flexDirection: 'row', paddingHorizontal: Spacing.base, gap: 6, marginBottom: Spacing.sm },
  bentoTile: { flex: 1, borderRadius: BorderRadius.lg, borderWidth: 1, paddingVertical: 10, alignItems: 'center' },
  bentoVal: { fontSize: 16, fontWeight: '800' },
  bentoLbl: { fontSize: 10, fontWeight: '700', marginTop: 1 },
  tabScroll: { maxHeight: 44, marginBottom: 4 },
  tabRow: { paddingHorizontal: Spacing.base, gap: 7, alignItems: 'center' },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1 },
  body: { padding: Spacing.base, paddingBottom: 44, gap: Spacing.sm },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  muted: { fontSize: 12, lineHeight: 17 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: BorderRadius.lg, borderWidth: 1, padding: 13 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: BorderRadius.md, borderWidth: 1, padding: 11 },
  microBadge: { borderRadius: BorderRadius.full, paddingHorizontal: 7, paddingVertical: 2 },
  movePill: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 42, height: 42, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center' },
  tplCard: { width: 156, borderRadius: BorderRadius.lg, borderWidth: 1, padding: 12, gap: 4 },
  emptyBox: { borderRadius: BorderRadius.xl, borderWidth: 1, borderStyle: 'dashed', padding: 24, alignItems: 'center', gap: 6 },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: 10, paddingVertical: 9, fontSize: 13 },
});
