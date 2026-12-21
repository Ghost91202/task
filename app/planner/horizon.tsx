import React, { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  loadHorizonData,
  toggleHorizonTaskComplete,
  updateHorizonBlock,
  upsertHorizonObjective,
  upsertHorizonTask,
  type HorizonStoreData,
} from '../../repositories/horizonRepository';
import {
  HORIZON_TEMPLATES,
  addDaysIso,
  computeHorizonTaskProgress,
  computeObjectiveRollupPercent,
  distributeTaskWorkload,
  getMonthGridDates,
  getWeekDates,
  isTaskActiveOnDate,
  rescheduleMissedBlock,
} from '../../utils/horizonEngine';
import type {
  HorizonTask,
  HorizonTemplate,
  RecurrenceFrequency,
  SchedulingStrategy,
  TaskScheduleType,
} from '../../types/horizon';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { useToastStore } from '../../components/ui/Toast';

type HorizonTab = 'year' | 'month' | 'week' | 'day';
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SCHEDULE_OPTIONS: { id: TaskScheduleType; label: string }[] = [
  { id: 'single_day', label: 'Single day' },
  { id: 'multi_day', label: 'Date range' },
  { id: 'recurring', label: 'Recurring' },
  { id: 'flexible', label: 'Flexible' },
];
const STRATEGY_OPTIONS: { id: SchedulingStrategy; label: string }[] = [
  { id: 'balanced', label: 'Evenly' },
  { id: 'front_loaded', label: 'Front-load' },
  { id: 'availability_aware', label: 'Fit capacity' },
  { id: 'manual', label: 'Manual' },
];

export default function HorizonPlannerScreen() {
  const {legacy}=useLocalSearchParams<{legacy?:string}>();
  return legacy==='1'?<StandalonePlanner/>:<Redirect href="/planner"/>;
}
function StandalonePlanner() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const { colors, userPersona } = useSettingsStore();
  const showToast = useToastStore((s) => s.show);
  const todayKey = getCurrentLocalDate();

  const [tab, setTab] = useState<HorizonTab>('month');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [data, setData] = useState<HorizonStoreData | null>(null);

  // Composer sheet state
  const [composerOpen, setComposerOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [scheduleType, setScheduleType] = useState<TaskScheduleType>('multi_day');
  const [startDate, setStartDate] = useState(todayKey);
  const [endDate, setEndDate] = useState(addDaysIso(todayKey, 13));
  const [estimatedHours, setEstimatedHours] = useState('12');
  const [strategy, setStrategy] = useState<SchedulingStrategy>('balanced');
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>('weekdays');

  useEffect(() => {
    let active = true;
    void loadHorizonData(userId).then((loaded) => {
      if (active) setData(loaded);
    });
    return () => { active = false; };
  }, [userId]);

  const tasks = useMemo(() => (data?.tasks ?? []).filter((t) => !t.archived), [data?.tasks]);
  const blocks = useMemo(() => data?.blocks ?? [], [data?.blocks]);
  const objectives = useMemo(() => data?.objectives ?? [], [data?.objectives]);
  const weekStart = data?.weekStartDay ?? 1;
  const dailyCap = data?.dailyCapacityMinutes ?? 240;

  const selYear = Number(selectedDate.slice(0, 4));
  const selMonthIdx = Number(selectedDate.slice(5, 7)) - 1;

  const monthGrid = useMemo(() => getMonthGridDates(selYear, selMonthIdx, weekStart), [selMonthIdx, selYear, weekStart]);
  const weekDates = useMemo(() => getWeekDates(selectedDate, weekStart), [selectedDate, weekStart]);

  const workloadByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of blocks) {
      if (b.skipped) continue;
      map[b.date] = (map[b.date] ?? 0) + b.durationMinutes;
    }
    return map;
  }, [blocks]);

  const previewTask: HorizonTask | null = useMemo(() => {
    if (!title.trim() && !composerOpen) return null;
    const nowIso = new Date().toISOString();
    const estMins = Math.max(15, Math.round((Number(estimatedHours) || 2) * 60));
    return {
      id: 'preview_task',
      userId,
      title: title.trim() || 'Draft task',
      description: '',
      persona: userPersona,
      projectOrSubjectId: null,
      parentObjectiveId: null,
      priority: 'medium',
      scheduleType,
      startDate,
      endDate: scheduleType === 'single_day' ? startDate : endDate,
      specificDates: [],
      recurrence:
        scheduleType === 'recurring'
          ? {
              frequency: recurrenceFreq,
              interval: 1,
              weekdays: [1, 2, 3, 4, 5],
              startDate,
              endType: 'never',
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            }
          : null,
      recurrenceExceptions: [],
      schedulingStrategy: strategy,
      workingDays: [1, 2, 3, 4, 5],
      estimatedMinutes: estMins,
      actualMinutes: 0,
      minSessionMinutes: 30,
      maxSessionMinutes: 120,
      completionMode: 'manual',
      milestones: [],
      checklist: [],
      labels: [],
      completed: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }, [composerOpen, endDate, estimatedHours, recurrenceFreq, scheduleType, startDate, strategy, title, userId, userPersona]);

  const distributionPreview = useMemo(() => {
    if (!previewTask || previewTask.scheduleType === 'recurring' || previewTask.scheduleType === 'flexible') return null;
    return distributeTaskWorkload({
      task: previewTask,
      dailyCapacityMinutes: dailyCap,
      existingBlocks: blocks,
      strategy,
    });
  }, [blocks, dailyCap, previewTask, strategy]);

  const handleSaveTask = async () => {
    if (!title.trim()) {
      showToast('Enter a task title', 'warning');
      return;
    }
    if (distributionPreview && !distributionPreview.isValidRange) {
      showToast('End date must be on or after start date', 'warning');
      return;
    }
    const now = new Date();
    const taskId = `htask_${now.getTime()}`;
    const newTask: HorizonTask = {
      ...(previewTask as HorizonTask),
      id: taskId,
      title: title.trim(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const generated =
      distributionPreview?.proposedBlocks.map((b) => ({
        ...b,
        id: `hblock_${taskId}_${b.date}`,
        taskId,
      })) ?? undefined;
    setData(await upsertHorizonTask(userId, newTask, generated));
    setTitle('');
    setComposerOpen(false);
    showToast(
      generated?.length
        ? `Saved with ${generated.length} scheduled focus blocks`
        : 'Saved to Multi-Horizon Planner',
      'success'
    );
  };

  const handleApplyTemplate = async (tpl: HorizonTemplate) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const objId = `hobj_${tpl.id}_${now.getTime()}`;
    let next = await upsertHorizonObjective(userId, {
      id: objId,
      userId,
      horizon: tpl.durationDays >= 60 ? 'quarter' : 'month',
      parentId: null,
      title: tpl.objectiveTitle,
      description: tpl.description,
      startDate: todayKey,
      endDate: addDaysIso(todayKey, Math.max(0, tpl.durationDays - 1)),
      targetFocusMinutes: tpl.tasks.reduce((s, t) => s + t.estimatedMinutes, 0),
      manualProgressPercent: null,
      persona: userPersona,
      projectOrSubjectId: null,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    for (let i = 0; i < tpl.tasks.length; i++) {
      const def = tpl.tasks[i];
      const tId = `htask_${objId}_${i}`;
      const task: HorizonTask = {
        id: tId,
        userId,
        title: def.title,
        description: '',
        persona: userPersona,
        projectOrSubjectId: null,
        parentObjectiveId: objId,
        priority: def.priority,
        scheduleType: 'multi_day',
        startDate: addDaysIso(todayKey, def.offsetStartDay),
        endDate: addDaysIso(todayKey, def.offsetEndDay),
        specificDates: [],
        recurrence: null,
        recurrenceExceptions: [],
        schedulingStrategy: 'balanced',
        workingDays: [1, 2, 3, 4, 5, 6],
        estimatedMinutes: def.estimatedMinutes,
        actualMinutes: 0,
        minSessionMinutes: 30,
        maxSessionMinutes: 120,
        completionMode: 'milestones',
        milestones: def.milestones.map((m, mi) => ({ id: `ms_${tId}_${mi}`, title: m, dueDate: null, completed: false })),
        checklist: [],
        labels: [tpl.name],
        completed: false,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const dist = distributeTaskWorkload({ task, dailyCapacityMinutes: dailyCap, existingBlocks: next.blocks });
      next = await upsertHorizonTask(userId, task, dist.proposedBlocks);
    }
    setData(next);
    setTemplatesOpen(false);
    showToast(`Applied ${tpl.name}`, 'success');
  };

  const dayTasks = tasks.filter((t) => isTaskActiveOnDate(t, selectedDate));
  const dayBlocks = blocks.filter((b) => b.date === selectedDate && !b.skipped);
  const eligibleTemplates = HORIZON_TEMPLATES.filter((t) => t.persona === 'both' || t.persona === userPersona);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Horizon Planner</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {MONTH_NAMES[selMonthIdx]} {selYear} · {tasks.length} active plans
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setTemplatesOpen(true)}
          style={[styles.pillBtn, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        >
          <Ionicons name="albums-outline" size={14} color={colors.accent} />
          <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>Templates</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setComposerOpen(true)}
          style={[styles.addBtn, { backgroundColor: colors.accent }]}
          accessibilityLabel="Add multi-horizon task"
        >
          <Ionicons name="add" size={20} color={colors.onAccent} />
        </TouchableOpacity>
      </View>

      {/* Primary Horizon Switcher: Year | Month | Week | Day */}
      <View style={[styles.segmentBar, { backgroundColor: colors.surfaceSecondary }]}>
        {(['year', 'month', 'week', 'day'] as HorizonTab[]).map((h) => {
          const active = tab === h;
          return (
            <TouchableOpacity
              key={h}
              onPress={() => setTab(h)}
              style={[styles.segmentItem, active && { backgroundColor: colors.surface }]}
            >
              <Text style={{ color: active ? colors.accent : colors.textSecondary, fontWeight: active ? '800' : '600', fontSize: 12, textTransform: 'capitalize' }}>
                {h}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* YEAR VIEW */}
        {tab === 'year' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={styles.navRow}>
              <TouchableOpacity onPress={() => setSelectedDate(`${selYear - 1}-01-01`)} style={styles.iconBtn}>
                <Ionicons name="chevron-back" size={18} color={colors.text} />
              </TouchableOpacity>
              <Text style={[styles.cardTitle, { color: colors.text }]}>{selYear} Annual Roadmap</Text>
              <TouchableOpacity onPress={() => setSelectedDate(`${selYear + 1}-01-01`)} style={styles.iconBtn}>
                <Ionicons name="chevron-forward" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>
            <View style={styles.yearGrid}>
              {MONTH_NAMES.map((mName, idx) => {
                const prefix = `${selYear}-${String(idx + 1).padStart(2, '0')}`;
                const count = tasks.filter((t) => t.startDate.slice(0, 7) <= prefix && t.endDate.slice(0, 7) >= prefix).length;
                return (
                  <TouchableOpacity
                    key={mName}
                    onPress={() => {
                      setSelectedDate(`${prefix}-01`);
                      setTab('month');
                    }}
                    style={[
                      styles.monthTile,
                      {
                        backgroundColor: idx === selMonthIdx ? colors.accentLight : colors.surface,
                        borderColor: idx === selMonthIdx ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13 }}>{mName}</Text>
                    <Text style={{ color: count > 0 ? colors.accent : colors.textTertiary, fontSize: 10, fontWeight: '700' }}>
                      {count} plan{count === 1 ? '' : 's'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>OBJECTIVES</Text>
            {objectives.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Apply a template or add a multi-day task to see rolled-up roadmap progress.
                </Text>
              </View>
            ) : (
              objectives.map((obj) => {
                const pct = computeObjectiveRollupPercent(obj.id, objectives, tasks);
                return (
                  <View key={obj.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 6 }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{obj.title}</Text>
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>{pct}%</Text>
                    </View>
                    <ProgressBar progress={pct / 100} color={colors.accent} height={6} />
                    <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                      {obj.horizon.toUpperCase()} · {obj.startDate} → {obj.endDate}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* MONTH VIEW */}
        {tab === 'month' && (
          <View style={{ gap: Spacing.sm }}>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.monthGrid}>
                {monthGrid.map((iso) => {
                  const isCurrentMonth = Number(iso.slice(5, 7)) - 1 === selMonthIdx;
                  const isSelected = iso === selectedDate;
                  const isToday = iso === todayKey;
                  const load = workloadByDate[iso] ?? 0;
                  const hasMulti = tasks.some((t) => t.startDate !== t.endDate && isTaskActiveOnDate(t, iso));
                  return (
                    <TouchableOpacity
                      key={iso}
                      onPress={() => setSelectedDate(iso)}
                      style={[
                        styles.dayCell,
                        isSelected && { backgroundColor: colors.accent, borderRadius: 10 },
                        !isSelected && isToday && { borderWidth: 1, borderColor: colors.accent, borderRadius: 10 },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: isSelected || isToday ? '800' : '600',
                          color: isSelected ? colors.onAccent : isCurrentMonth ? colors.text : colors.textTertiary,
                        }}
                      >
                        {Number(iso.slice(8, 10))}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
                        {hasMulti && <View style={[styles.dot, { backgroundColor: isSelected ? colors.onAccent : colors.accent }]} />}
                        {load > 0 && <View style={[styles.dot, { backgroundColor: load > dailyCap ? '#E05F5F' : '#5B8DEF' }]} />}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
              ACTIVE ON {selectedDate} ({dayTasks.length})
            </Text>
            {dayTasks.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>No plans scheduled on this day.</Text>
              </View>
            ) : (
              dayTasks.map((t) => {
                const prog = computeHorizonTaskProgress(t);
                const todayBlockMins = blocks.filter((b) => b.taskId === t.id && b.date === selectedDate && !b.skipped).reduce((s, b) => s + b.durationMinutes, 0);
                return (
                  <TouchableOpacity
                    key={t.id}
                    onPress={async () => setData(await toggleHorizonTaskComplete(userId, t.id))}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 5 }]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name={t.completed ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={t.completed ? colors.accent : colors.textTertiary} />
                      <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{t.title}</Text>
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 11 }}>{prog.completionPercent}%</Text>
                    </View>
                    <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                      {t.startDate === t.endDate ? t.startDate : `${t.startDate} → ${t.endDate}`} · Today: {todayBlockMins}m planned · Logged: {t.actualMinutes}/{t.estimatedMinutes}m
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}

        {/* WEEK VIEW */}
        {tab === 'week' && (
          <View style={{ gap: Spacing.xs }}>
            {weekDates.map((iso) => {
              const load = workloadByDate[iso] ?? 0;
              const overloaded = load > dailyCap;
              return (
                <TouchableOpacity
                  key={iso}
                  onPress={() => {
                    setSelectedDate(iso);
                    setTab('day');
                  }}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: overloaded ? '#E05F5F' : colors.borderSubtle, gap: 5 }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>
                      {iso}{iso === todayKey ? ' (Today)' : ''}
                    </Text>
                    <Text style={{ color: overloaded ? '#E05F5F' : colors.accent, fontWeight: '800', fontSize: 12 }}>
                      {load} / {dailyCap}m
                    </Text>
                  </View>
                  <ProgressBar progress={dailyCap > 0 ? Math.min(1, load / dailyCap) : 0} color={overloaded ? '#E05F5F' : colors.accent} height={5} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* DAY VIEW */}
        {tab === 'day' && (
          <View style={{ gap: Spacing.sm }}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{selectedDate} · Focus Blocks ({dayBlocks.length})</Text>
            {dayBlocks.length === 0 ? (
              <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>No focus blocks assigned for this day.</Text>
              </View>
            ) : (
              dayBlocks.map((b) => (
                <View key={b.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: b.completed ? colors.accent : colors.borderSubtle, gap: 6 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity
                      onPress={async () => setData(await updateHorizonBlock(userId, b.id, { completed: !b.completed }))}
                    >
                      <Ionicons name={b.completed ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={b.completed ? colors.accent : colors.textTertiary} />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{b.title}</Text>
                      <Text style={{ color: colors.textTertiary, fontSize: 11 }}>
                        {b.durationMinutes}m planned · Completing this block won’t close the full multi-day task
                      </Text>
                    </View>
                    {!b.completed && !b.locked && (
                      <TouchableOpacity
                        onPress={async () => {
                          const nextBlocks = rescheduleMissedBlock({ blocks, blockId: b.id, targetDate: addDaysIso(b.date, 1) });
                          const updated = await updateHorizonBlock(userId, b.id, { date: nextBlocks.find((x) => x.id === b.id)?.date ?? addDaysIso(b.date, 1) });
                          setData(updated);
                          showToast('Moved block to tomorrow', 'info');
                        }}
                        style={[styles.pillBtn, { backgroundColor: colors.accentLight, borderColor: colors.accent }]}
                      >
                        <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '800' }}>+1d</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Multi-Horizon Composer */}
      <BottomSheet visible={composerOpen} onClose={() => setComposerOpen(false)} title="New Multi-Horizon Plan" subtitle="One canonical task — scheduled blocks stay separate.">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
          <TextInput value={title} onChangeText={setTitle} placeholder="e.g. Build authentication module" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {SCHEDULE_OPTIONS.map((opt) => (
              <TouchableOpacity key={opt.id} onPress={() => setScheduleType(opt.id)} style={[styles.pillBtn, { backgroundColor: scheduleType === opt.id ? colors.accent : colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
                <Text style={{ color: scheduleType === opt.id ? colors.onAccent : colors.text, fontSize: 11, fontWeight: '700' }}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={startDate} onChangeText={setStartDate} placeholder="Start YYYY-MM-DD" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
            {scheduleType !== 'single_day' && (
              <TextInput value={endDate} onChangeText={setEndDate} placeholder="End YYYY-MM-DD" placeholderTextColor={colors.textTertiary} style={[styles.input, { flex: 1, color: colors.text, borderColor: colors.borderSubtle }]} />
            )}
          </View>
          <TextInput value={estimatedHours} onChangeText={setEstimatedHours} keyboardType="numeric" placeholder="Total estimated hours (e.g. 12)" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, borderColor: colors.borderSubtle }]} />
          {scheduleType === 'recurring' && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['daily', 'weekdays', 'weekly', 'monthly'] as RecurrenceFrequency[]).map((f) => (
                <TouchableOpacity key={f} onPress={() => setRecurrenceFreq(f)} style={[styles.pillBtn, { backgroundColor: recurrenceFreq === f ? colors.accentLight : colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
                  <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>{f}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {STRATEGY_OPTIONS.map((s) => (
              <TouchableOpacity key={s.id} onPress={() => setStrategy(s.id)} style={[styles.pillBtn, { backgroundColor: strategy === s.id ? colors.accentLight : colors.surfaceSecondary, borderColor: strategy === s.id ? colors.accent : colors.borderSubtle }]}>
                <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {distributionPreview && (
            <View style={[styles.card, { backgroundColor: distributionPreview.isFeasible ? colors.accentLight : '#FDECEC', borderColor: distributionPreview.isFeasible ? colors.accent : '#E05F5F' }]}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>{distributionPreview.summary}</Text>
            </View>
          )}
          <Button title="Save & Schedule Blocks" onPress={() => void handleSaveTask()} size="lg" />
        </ScrollView>
      </BottomSheet>

      {/* Templates Sheet */}
      <BottomSheet visible={templatesOpen} onClose={() => setTemplatesOpen(false)} title="Planning Templates" subtitle="Previewed and applied only when you tap.">
        <View style={{ gap: 8, paddingBottom: 24 }}>
          {eligibleTemplates.map((tpl) => (
            <TouchableOpacity key={tpl.id} onPress={() => void handleApplyTemplate(tpl)} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: 4 }]}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{tpl.name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{tpl.description}</Text>
              <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                {tpl.durationDays} days · {tpl.tasks.length} phased tasks
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, gap: 8 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '800' },
  subtitle: { fontSize: 11 },
  pillBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: BorderRadius.full, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segmentBar: { flexDirection: 'row', marginHorizontal: Spacing.base, borderRadius: BorderRadius.lg, padding: 3, marginBottom: 8 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: BorderRadius.md },
  body: { padding: Spacing.base, paddingBottom: 40, gap: Spacing.sm },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  monthTile: { width: '31.5%', borderRadius: BorderRadius.lg, borderWidth: 1, padding: 12, gap: 2 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.28%', alignItems: 'center', paddingVertical: 8 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  sectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  emptyBox: { borderRadius: BorderRadius.lg, borderWidth: 1, borderStyle: 'dashed', padding: 20, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: 10, paddingVertical: 9, fontSize: 13 },
});
