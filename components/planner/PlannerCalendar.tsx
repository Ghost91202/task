import React, { useState, useCallback, useMemo } from 'react';
import { View, ScrollView, Pressable, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText as Text } from '../ui/AppText';
import { Field, line, MonthGrid, Pill } from './ScheduleFields';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { plannerRepository } from '../../repositories/plannerRepository';
import { learningRepository } from '../../repositories/learningRepository';
import { loadAdaptiveData } from '../../repositories/adaptiveRepository';
import { getLocalSessions } from '../../database/localDb';
import { workOptions } from '../../utils/workLedger';
import { getCurrentLocalDate, toLocalDateKey } from '../../utils/dateUtils';
import {
  calendarWindow,
  activeOn,
  checkBlock,
  clock,
  daysBetween,
  decodeSchedule,
  distribute,
  freshSchedule,
  itemDays,
  levels,
  minute,
  monthShift,
  origins,
  replaceBlock,
  shift,
  span,
  sumPlan,
  validDay,
  type AgendaItem,
  type Block,
  type Schedule,
} from '../../utils/horizon';
import type { LongTermGoal, LongTermGoalLevel, StudyExam } from '../../types';

const names = {
  annual: 'Year',
  quarterly: 'Quarter',
  monthly: 'Month',
  weekly: 'Week',
  daily: 'Day',
};
const minutes = (n: number) =>
  n >= 60
    ? Math.floor(n / 60) + 'h ' + (Math.round(n) % 60) + 'm'
    : Math.round(n) + 'm';
function legacy(due: string | null, estimate: number) {
  const day =
    due && validDay(due.slice(0, 10))
      ? due.length === 10
        ? due
        : toLocalDateKey(due)
      : getCurrentLocalDate();
  const s = freshSchedule(day, estimate);
  if (!due) {
    s.kind = 'flexible';
    s.end = '';
  }
  return s;
}
export function PlannerCalendar({
  owner,
  professional,
}: {
  owner: string;
  professional: boolean;
}) {
  const router = useRouter();
  const c = useSettingsStore((s) => s.colors);
  const [today, setToday] = useState(getCurrentLocalDate());
  const [date, select] = useState(today);
  const [level, levelTo] = useState<LongTermGoalLevel>('monthly');
  const [items, load] = useState<AgendaItem[]>([]);
  const [goals, setGoals] = useState<LongTermGoal[]>([]);
  const [exams, setExams] = useState<StudyExam[]>([]);
  const [name, setName] = useState('');
  const [parent, link] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [form, show] = useState(false);
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const [chosen, choose] = useState('');
  const [proposal, preview] = useState<ReturnType<typeof distribute>>();
  const [blockDay, setDay] = useState(today);
  const [time, at] = useState('09:00');
  const [length, duration] = useState('25');
  const [revision, refresh] = useState(0);
  const [limit, more] = useState(20);
  const period = span(level, date);
  const label = (title: string) => (
    <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>
      {title}
    </Text>
  );
  const note = (title: string) => (
    <Text style={{ color: c.textSecondary, fontSize: 13, lineHeight: 19 }}>
      {title}
    </Text>
  );
  const box = {
    backgroundColor: c.surface,
    borderRadius: 20,
    padding: 14,
    gap: 10,
    borderColor: c.borderSubtle,
    borderWidth: 1,
  };
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const timer = setInterval(() => {
        const day = getCurrentLocalDate();
        if (day !== today) {
          setToday(day);
          select((d) => (d === today ? day : d));
        }
      }, 60000);
      async function fetchData() {
        if (revision > 0) preview(undefined);
        const plans = await plannerRepository.getGoals(owner);
        if (!live) return;
        setGoals(
          plans.filter(
            (g) =>
              (g.category === 'professional') === professional &&
              g.status !== 'archived',
          ),
        );
        if (professional) {
          const d = await loadAdaptiveData(owner);
          const ready = new Set(workOptions(d, owner).tasks.map((t) => t.id));
          if (live)
            load(
              d.workTasks
                .filter(
                  (t) =>
                    t.userId === owner &&
                    !t.archived &&
                    t.kanbanStatus !== 'cancelled',
                )
                .map((t) => {
                  const rule =
                    t.horizon ?? legacy(t.dueDate, t.estimatedMinutes);
                  if (!t.horizon && t.recurrence) {
                    rule.kind = 'repeat';
                    rule.frequency = t.recurrence;
                    rule.end = '';
                    if (!t.dueDate) rule.start = toLocalDateKey(t.createdAt);
                  }
                  return {
                    id: t.id,
                    title: t.title,
                    updated: t.updatedAt,
                    project: t.projectId,
                    goal: t.goalId ?? null,
                    actual: t.actualMinutes,
                    done: t.kanbanStatus === 'done',
                    blocked: !ready.has(t.id),
                    rule,
                  };
                }),
            );
        } else {
          const [tasks, sessions, tests] = await Promise.all([
            learningRepository.getTasks(owner),
            getLocalSessions(owner),
            learningRepository.getExams(owner),
          ]);
          if (!live) return;
          setExams(tests);
          const totals = new Map<string, number>();
          for (const s of sessions)
            if (
              s.status === 'completed' &&
              s.session_type !== 'break' &&
              s.task_id
            )
              totals.set(
                s.task_id,
                (totals.get(s.task_id) ?? 0) + (s.duration_seconds ?? 0) / 60,
              );
          load(
            tasks
              .filter((t) => t.user_id === owner)
              .map((t) => {
                const rule =
                  decodeSchedule(t.recurrence_rule) ??
                  legacy(t.due_at, t.estimated_minutes);
                if (
                  t.scheduled_start &&
                  t.scheduled_end &&
                  !rule.blocks.some((b) => b.id === 'legacy')
                ) {
                  const a = new Date(t.scheduled_start),
                    b = new Date(t.scheduled_end);
                  if (b > a)
                    rule.blocks.push({
                      id: 'legacy',
                      day: toLocalDateKey(a),
                      at: a.getHours() * 60 + a.getMinutes(),
                      minutes: Math.ceil((+b - +a) / 60000),
                      locked: true,
                    });
                }
                return {
                  id: t.id,
                  title: t.title,
                  updated: t.updated_at,
                  subject: t.subject_id,
                  goal: t.goal_id ?? null,
                  actual: totals.get(t.id) ?? 0,
                  done: !!t.completed_at,
                  rule,
                };
              }),
          );
        }
      }
      void fetchData().catch(() => {
        if (live) fail('Could not load this workspace. Refresh to try again.');
      });
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, [owner, professional, revision, today]),
  );
  const { counts, byMonth, visible } = useMemo(() => {
    const counts = new Map<string, number>(),
      byMonth = new Map<string, number>(),
      visible: AgendaItem[] = [];
    const calendarDays = calendarWindow();
    for (const item of items) {
      const days = calendarDays(item, period.start, period.end);
      if (
        days.size ||
        (item.rule.kind === 'flexible' &&
          !item.done &&
          item.rule.start <= period.end &&
          (!item.rule.end || item.rule.end >= period.start))
      )
        visible.push(item);
      const months = new Set<string>();
      for (const d of days) {
        counts.set(d, (counts.get(d) ?? 0) + 1);
        months.add(d.slice(0, 7));
      }
      for (const m of months) byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
    }
    return { counts, byMonth, visible };
  }, [items, period.start, period.end]);
  const agenda =
    level === 'monthly'
      ? visible.filter(
          (i) =>
            itemDays(i, date, date).size ||
            (i.rule.kind === 'flexible' && activeOn(i.rule, date)),
        )
      : visible;
  const plans = goals.filter(
    (g) => g.level === level && g.period_key === period.period,
  );
  const parents = goals.filter(
    (g) =>
      levels.indexOf(g.level) < levels.indexOf(level) &&
      g.status === 'active' &&
      span(g.level, date).period === g.period_key,
  );
  const fixed = exams
    .filter((e) => /^([01]\d|2[0-3]):[0-5]\d/.test(e.start_time ?? ''))
    .map((e) => ({
      id: e.id,
      day: e.exam_date.slice(0, 10),
      at: minute(e.start_time!.slice(0, 5)),
      minutes: e.duration_minutes || 60,
    }));
  const other = (item: AgendaItem) => [
    ...fixed,
    ...items
      .filter((i) => i.id !== item.id && !i.done)
      .flatMap((i) => i.rule.blocks),
  ];
  function reset() {
    choose('');
    preview(undefined);
    link(null);
    show(false);
    more(20);
    fail('');
  }
  function navigate(d: string, next = level) {
    select(d);
    levelTo(next);
    reset();
  }
  function jump(n: number) {
    navigate(
      level === 'daily' || level === 'weekly'
        ? shift(date, n * (level === 'weekly' ? 7 : 1))
        : monthShift(
            date,
            n * (level === 'annual' ? 12 : level === 'quarterly' ? 3 : 1),
          ),
    );
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    working(true);
    fail('');
    try {
      await action();
      preview(undefined);
      refresh((v) => v + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Change could not be saved.');
    } finally {
      working(false);
    }
  }
  function save(item: AgendaItem, rule: Schedule, goal = item.goal) {
    return run(async () => {
      await plannerRepository.saveSchedule(
        owner,
        professional,
        item.id,
        item.updated,
        rule,
        goal,
      );
    });
  }
  function focus(item: AgendaItem, b?: Block) {
    const timer = useTimerStore.getState();
    if (timer.status !== 'idle') {
      fail('Finish your current timer before changing focus.');
      return;
    }
    if (item.blocked) {
      fail('Complete prerequisites first.');
      return;
    }
    if (!professional) {
      timer.selectSubject(item.subject ?? null);
      timer.selectTask(item.id);
    }
    if (b) timer.selectMode('custom', b.minutes);
    const open = () =>
      router.push({
        pathname: '/(tabs)/timer',
        params: professional
          ? { workTask: item.id, workProject: item.project ?? '' }
          : { view: 'timer' },
      });
    if (item.rule.shield && !timer.strictFocusEnabled)
      Alert.alert(
        'Strict focus',
        'Enable strict focus for this and future sessions? You can change this in the timer.',
        [
          { text: 'Cancel' },
          { text: 'Timer only', onPress: open },
          {
            text: 'Enable',
            onPress: () =>
              void timer
                .setStrictFocusEnabled(true, owner)
                .then(open)
                .catch(() => fail('Unable to enable strict focus.')),
          },
        ],
      );
    else open();
  }
  function detail(item: AgendaItem) {
    const s = item.rule,
      blocks = s.blocks;
    const move = (id: string) => {
      try {
        const next = replaceBlock(s, id, blockDay, minute(time), other(item));
        if (blockDay < today) throw Error('Choose today or a future date.');
        Alert.alert('Move focus block?', blockDay + ' · ' + time, [
          { text: 'Cancel' },
          { text: 'Move', onPress: () => void save(item, next) },
        ]);
      } catch (e) {
        fail(String(e));
      }
    };
    const start = period.start > today ? period.start : today;
    return (
      <>
        {note(
          'Estimate ' +
            minutes(s.total) +
            ' · Scheduled ' +
            minutes(blocks.reduce((a, b) => a + b.minutes, 0)) +
            ' · Focused ' +
            minutes(item.actual),
        )}
        <View style={line}>
          {!item.done && <Pill label="Focus" on press={() => focus(item)} />}
          {plans.map((p) => (
            <Pill
              key={p.id}
              label={
                item.goal === p.id ? 'Unlink ' + p.title : 'Link ' + p.title
              }
              on={item.goal === p.id}
              press={() => void save(item, s, item.goal === p.id ? null : p.id)}
            />
          ))}
        </View>
        {s.kind === 'repeat' && (
          <>
            {note(s.frequency + ' · ' + s.zone)}
            <View style={line}>
              <Pill
                label={s.paused ? 'Resume series' : 'Pause series'}
                press={() => void save(item, { ...s, paused: !s.paused })}
              />
              {origins(s, date).map((origin) => (
                <React.Fragment key={origin}>
                  {(['done', 'skip', 'move'] as const).map((state) => (
                    <Pill
                      key={state}
                      label={
                        state === 'done'
                          ? 'Complete occurrence'
                          : state === 'skip'
                            ? 'Skip date'
                            : 'Move to date below'
                      }
                      press={() => {
                        if (
                          state === 'move' &&
                          (!validDay(blockDay) ||
                            blockDay === date ||
                            activeOn(s, blockDay))
                        ) {
                          fail('Pick a different empty date.');
                          return;
                        }
                        const linked = blocks.filter(
                          (b) => b.origin === origin && !b.done,
                        );
                        if (linked.some((b) => b.locked)) {
                          fail('Unlock related blocks first.');
                          return;
                        }
                        if (state === 'move')
                          try {
                            for (const b of linked)
                              checkBlock({ ...b, day: blockDay }, [
                                ...other(item),
                                ...blocks.filter((x) => x.origin !== origin),
                              ]);
                          } catch (e) {
                            fail(String(e));
                            return;
                          }
                        void save(item, {
                          ...s,
                          exceptions: {
                            ...s.exceptions,
                            [origin]: {
                              state,
                              to: state === 'move' ? blockDay : undefined,
                              title: item.title,
                              minutes: s.total,
                            },
                          },
                          blocks: blocks.flatMap((b) =>
                            !linked.includes(b)
                              ? [b]
                              : state === 'move'
                                ? [{ ...b, day: blockDay }]
                                : state === 'done'
                                  ? [{ ...b, done: true }]
                                  : [],
                          ),
                        });
                      }}
                    />
                  ))}
                </React.Fragment>
              ))}
            </View>
            {s.exceptions[date] &&
              note('Occurrence · ' + s.exceptions[date].state)}
          </>
        )}
        {!item.done && (
          <>
            {label('Focus blocks')}
            <View style={line}>
              <Field
                label="Date · YYYY-MM-DD"
                value={blockDay}
                change={setDay}
              />
              <Field label="Start · HH:mm" value={time} change={at} />
              <Field numeric label="Minutes" value={length} change={duration} />
            </View>
            <View style={line}>
              <Pill
                label="Add block"
                press={() => {
                  try {
                    const b = {
                      id: blockDay + '@' + minute(time) + '-' + s.revision,
                      day: blockDay,
                      at: minute(time),
                      minutes: Number(length),
                      origin: origins(s, blockDay)[0],
                    };
                    checkBlock(b, [...blocks, ...other(item)]);
                    if (b.minutes < s.minimum || b.minutes > s.maximum)
                      throw Error(
                        'Check your minimum and maximum session length.',
                      );
                    if (!activeOn(s, blockDay))
                      throw Error('Choose a date in this task’s schedule.');
                    void save(item, { ...s, blocks: [...blocks, b] });
                  } catch (e) {
                    fail(String(e));
                  }
                }}
              />
              {s.strategy !== 'manual' && (
                <Pill
                  label="Suggest blocks"
                  press={() => {
                    try {
                      const now = new Date();
                      preview(
                        distribute(
                          s,
                          start,
                          other(item),
                          start === today
                            ? now.getHours() * 60 + now.getMinutes() + 1
                            : 0,
                        ),
                      );
                    } catch (e) {
                      fail(String(e));
                    }
                  }}
                />
              )}
            </View>
            {proposal && (
              <View style={{ gap: 6 }}>
                {note(
                  proposal.blocks.length +
                    ' proposed · ' +
                    minutes(proposal.remaining) +
                    ' unallocated',
                )}
                {proposal.blocks.slice(0, 10).map((b) => noteRow(b))}
                {proposal.blocks.length > 10 &&
                  note(
                    'Plus ' + (proposal.blocks.length - 10) + ' more blocks',
                  )}
                <View style={line}>
                  {!!proposal.blocks.length && (
                    <Pill
                      label="Confirm schedule"
                      on
                      press={() =>
                        void save(item, {
                          ...s,
                          blocks: [...blocks, ...proposal.blocks],
                        })
                      }
                    />
                  )}
                  <Pill label="Discard" press={() => preview(undefined)} />
                </View>
              </View>
            )}
          </>
        )}
        {blocks
          .filter(
            (b) =>
              (b.day >= period.start && b.day <= period.end) ||
              (b.day < today && !b.done),
          )
          .slice(0, 40)
          .map((b) => (
            <View key={b.id} style={{ gap: 4 }}>
              {noteRow(b)}
              {!b.done && b.id !== 'legacy' && !item.done && (
                <View style={line}>
                  <Pill label="Timer" press={() => focus(item, b)} />
                  <Pill
                    label="Done"
                    press={() =>
                      void save(item, {
                        ...s,
                        blocks: blocks.map((x) =>
                          x === b ? { ...x, done: true } : x,
                        ),
                      })
                    }
                  />
                  <Pill
                    label={b.locked ? 'Unlock' : 'Lock'}
                    press={() =>
                      void save(item, {
                        ...s,
                        blocks: blocks.map((x) =>
                          x === b ? { ...x, locked: !x.locked } : x,
                        ),
                      })
                    }
                  />
                  {!b.locked && <Pill label="Move" press={() => move(b.id)} />}
                </View>
              )}
            </View>
          ))}
      </>
    );
  }
  function noteRow(b: Block) {
    return (
      <Text key={b.id} style={{ color: c.text }}>
        {b.done ? '✓ ' : b.day < today ? 'Missed · ' : ''}
        {b.day} · {clock(b.at)} · {b.minutes}m
      </Text>
    );
  }
  function card(item: AgendaItem) {
    const open = chosen === item.id;
    return (
      <View key={item.id} style={box}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => {
            choose(open ? '' : item.id);
            preview(undefined);
            setDay(date);
            at(item.rule.time);
            duration(
              String(
                Math.min(item.rule.target, item.rule.total, item.rule.maximum),
              ),
            );
          }}
          style={{ gap: 5, minHeight: 46 }}
        >
          <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>
            {item.done ? '✓ ' : ''}
            {item.title}
          </Text>
          {note(
            item.rule.kind +
              ' · ' +
              item.rule.start +
              (item.rule.end && item.rule.start !== item.rule.end
                ? ' → ' + item.rule.end
                : '') +
              ' · ' +
              minutes(item.rule.total),
          )}
        </Pressable>
        {open && detail(item)}
      </View>
    );
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingHorizontal: 14, paddingVertical: 6, gap: 8 }}>
        <View style={line}>
          <Pill
            label="‹ Back"
            press={() =>
              router.canGoBack()
                ? router.back()
                : router.replace('/(tabs)/tasks')
            }
          />
          <View style={{ flex: 1 }}>{label('Planner')}</View>
          <Pill label="Today" press={() => navigate(today, 'daily')} />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 5 }}
        >
          {levels.map((l) => (
            <Pill
              key={l}
              label={names[l]}
              on={level === l}
              press={() => navigate(date, l)}
            />
          ))}
        </ScrollView>
        <View style={line}>
          <Pill label="‹" press={() => jump(-1)} />
          <Text
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 17,
              color: c.text,
              fontWeight: '700',
            }}
          >
            {period.period}
          </Text>
          <Pill label="›" press={() => jump(1)} />
        </View>
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: c.danger }}>
            {error}
          </Text>
        )}
        {busy && note('Saving…')}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 140 }}
      >
        {level === 'monthly' && (
          <View style={box}>
            <MonthGrid
              cursor={date}
              navigate={navigate}
              pick={(d) => navigate(d)}
              selected={(d) => date === d}
              counts={counts}
            />
          </View>
        )}
        {(level === 'annual' || level === 'quarterly') && (
          <View style={line}>
            {Array.from({ length: level === 'annual' ? 12 : 3 }, (_, i) => {
              const d = monthShift(period.start, i),
                m = d.slice(0, 7);
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  onPress={() => navigate(d, 'monthly')}
                  style={{ ...box, width: '31%', minHeight: 84 }}
                >
                  {label(
                    new Date(d + 'T12:00').toLocaleDateString(undefined, {
                      month: 'short',
                    }),
                  )}
                  {note((byMonth.get(m) ?? 0) + ' tasks')}
                </Pressable>
              );
            })}
          </View>
        )}
        {level === 'weekly' && (
          <View style={box}>
            {daysBetween(period.start, period.end).map((d) => (
              <Pill
                key={d}
                label={d + '  ·  ' + (counts.get(d) ?? 0) + ' tasks'}
                on={date === d}
                press={() => navigate(d, 'daily')}
              />
            ))}
          </View>
        )}
        <View style={line}>
          <Pill
            label={form ? 'Close' : '+ ' + names[level] + ' plan'}
            on
            press={() => show(!form)}
          />
          <Pill
            label="+ Task"
            press={() =>
              router.push({
                pathname: professional
                  ? '/adaptive/professional'
                  : '/planner/task-editor',
                params: {
                  planDay: date,
                  ...(professional ? { tab: 'board', compose: '1' } : {}),
                },
              })
            }
          />
          <Pill
            label={professional ? 'Task list' : 'Study tools'}
            press={() =>
              router.push(
                professional ? '/(tabs)/tasks' : '/planner?view=classic',
              )
            }
          />
          <Pill
            label="Refresh"
            press={() => {
              fail('');
              refresh((n) => n + 1);
            }}
          />
        </View>
        {form && (
          <View style={box}>
            <Field label="Plan name" value={name} change={setName} />
            <Field
              label="Target minutes (optional)"
              numeric
              value={target}
              change={setTarget}
            />
            {note('Parent plan')}
            <View style={line}>
              <Pill label="Independent" on={!parent} press={() => link(null)} />
              {parents.map((p) => (
                <Pill
                  key={p.id}
                  label={p.title}
                  on={parent === p.id}
                  press={() => link(p.id)}
                />
              ))}
            </View>
            <Pill
              label="Save plan"
              on
              press={() =>
                void run(async () => {
                  if (!Number.isSafeInteger(+target) || +target < 0)
                    throw Error('Enter whole minutes.');
                  await plannerRepository.createGoal(owner, {
                    level,
                    periodKey: period.period,
                    title: name,
                    targetMinutes: +target,
                    parentGoalId: parent,
                    category: professional ? 'professional' : 'study',
                  });
                  setName('');
                  setTarget('');
                  reset();
                })
              }
            />
          </View>
        )}
        {plans.map((p) => {
          const stats = sumPlan(p.id, goals, items);
          const ratio = stats.count ? stats.completed / stats.count : 0;
          return (
            <View key={p.id} style={box}>
              {label(p.title)}
              {p.parent_goal_id &&
                note(
                  'Part of ' +
                    (goals.find((g) => g.id === p.parent_goal_id)?.title ??
                      'another plan'),
                )}
              {note(
                stats.completed +
                  ' / ' +
                  stats.count +
                  ' tasks · ' +
                  minutes(stats.minutes) +
                  ' focused' +
                  (p.target_minutes ? ' of ' + minutes(p.target_minutes) : ''),
              )}
              <View
                style={{
                  height: 6,
                  backgroundColor: c.surfaceSecondary,
                  borderRadius: 4,
                }}
              >
                <View
                  style={{
                    height: 6,
                    width: `${ratio * 100}%`,
                    backgroundColor: c.accent,
                    borderRadius: 4,
                  }}
                />
              </View>
              <Pill
                label={
                  p.status === 'completed'
                    ? 'Reopen plan'
                    : 'Mark plan complete'
                }
                press={() =>
                  void run(() =>
                    plannerRepository.toggleGoalStatus(
                      owner,
                      p.id,
                      p.status !== 'completed',
                    ),
                  )
                }
              />
            </View>
          );
        })}
        {exams
          .filter(
            (e) =>
              e.exam_date.slice(0, 10) >= period.start &&
              e.exam_date.slice(0, 10) <= period.end,
          )
          .map((e) => (
            <View key={e.id} style={box}>
              {note('Exam · ' + e.exam_date.slice(0, 10))}
              {label(e.title)}
            </View>
          ))}
        {level !== 'annual' && (
          <>
            {label(level === 'monthly' ? date : 'Agenda')}
            {!agenda.length &&
              note(
                'No tasks planned here. Create a task or choose another period.',
              )}
            {agenda.slice(0, limit).map(card)}
            {agenda.length > limit && (
              <Pill label="More tasks" press={() => more((n) => n + 20)} />
            )}
          </>
        )}
        {level === 'daily' &&
          date === today &&
          items
            .filter(
              (t) =>
                !t.done &&
                !agenda.includes(t) &&
                t.rule.blocks.some((b) => !b.done && b.day < today),
            )
            .map(card)}
      </ScrollView>
    </SafeAreaView>
  );
}
