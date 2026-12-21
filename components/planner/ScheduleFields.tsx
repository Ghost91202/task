import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import {
  dayOf,
  daysBetween,
  monthShift,
  shift,
  span,
  validDay,
  freshSchedule,
  type Schedule,
  type Kind,
  type Frequency,
} from '../../utils/horizon';
import { plannerRepository } from '../../repositories/plannerRepository';
import type { LongTermGoal } from '../../types';

export const line = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 6,
} as const;
export function Pill({
  label,
  on,
  press,
}: {
  label: string;
  on?: boolean;
  press: () => void;
}) {
  const c = useSettingsStore((s) => s.colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={press}
      style={{
        paddingHorizontal: 12,
        minHeight: 42,
        justifyContent: 'center',
        borderRadius: 14,
        backgroundColor: on ? c.accent : c.surfaceSecondary,
      }}
    >
      <Text
        style={{
          color: on ? c.onAccent : c.text,
          fontSize: 13,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  value,
  change,
  numeric = false,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  numeric?: boolean;
}) {
  const c = useSettingsStore((s) => s.colors);
  return (
    <View style={{ flexGrow: 1, flexBasis: 118, gap: 4 }}>
      <Text style={{ fontSize: 12, color: c.textSecondary }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={numeric ? 'number-pad' : 'default'}
        value={value}
        onChangeText={change}
        style={{
          borderRadius: 12,
          minHeight: 44,
          paddingHorizontal: 10,
          backgroundColor: c.surfaceSecondary,
          color: c.text,
        }}
      />
    </View>
  );
}
const labels = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export function MonthGrid({
  cursor,
  navigate,
  pick,
  selected,
  counts,
}: {
  cursor: string;
  navigate: (d: string) => void;
  pick: (d: string) => void;
  selected: (day: string) => boolean;
  counts?: Map<string, number>;
}) {
  const c = useSettingsStore((s) => s.colors);
  const { start, end } = span('monthly', cursor);
  const days = daysBetween(
    shift(start, -((dayOf(start) + 6) % 7)),
    span('weekly', end).end,
  );
  const today = getCurrentLocalDate();
  const arrow = (n: number, title: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        (n < 0 ? 'Previous ' : 'Next ') +
        (Math.abs(n) === 12 ? 'year' : 'month')
      }
      onPress={() => navigate(monthShift(cursor, n))}
      style={{
        width: 38,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: c.text, fontSize: 21 }}>{title}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {arrow(-12, '«')}
        {arrow(-1, '‹')}
        <Text
          style={{
            flex: 1,
            fontWeight: '700',
            textAlign: 'center',
            color: c.text,
          }}
        >
          {new Date(start + 'T12:00').toLocaleDateString(undefined, {
            month: 'short',
            year: 'numeric',
          })}
        </Text>
        {arrow(1, '›')}
        {arrow(12, '»')}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {labels.map((x) => (
          <Text
            key={x}
            style={{
              flex: 1,
              textAlign: 'center',
              color: c.textSecondary,
              fontSize: 12,
            }}
          >
            {x}
          </Text>
        ))}
      </View>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row', gap: 2 }}>
          {days.slice(w * 7, w * 7 + 7).map((d) => {
            const on = selected(d),
              count = counts?.get(d);
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={d + (count ? ', ' + count + ' tasks' : '')}
                accessibilityState={{ selected: on }}
                onPress={() => pick(d)}
                style={{
                  flex: 1,
                  minHeight: 42,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 11,
                  borderWidth: 1,
                  borderColor: d === today ? c.accent : 'transparent',
                  backgroundColor: on
                    ? c.accent
                    : count
                      ? c.accentLight
                      : 'transparent',
                }}
              >
                <Text
                  style={{
                    color: on
                      ? c.onAccent
                      : d < start || d > end
                        ? c.textTertiary
                        : c.text,
                    fontWeight: on ? '700' : '500',
                  }}
                >
                  {Number(d.slice(8))}
                </Text>
                {!!count && (
                  <Text
                    style={{ fontSize: 10, color: on ? c.onAccent : c.text }}
                  >
                    {count}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
const kinds: Record<Kind, string> = {
  single: 'One day',
  range: 'Date range',
  dates: 'Pick dates',
  repeat: 'Repeat',
  flexible: 'Flexible',
};
const repeats: Frequency[] = [
  'daily',
  'weekdays',
  'weekends',
  'weekly',
  'monthly',
  'yearly',
  'custom',
];
export function ScheduleFields({
  value,
  change,
  owner,
  professional,
  goal,
  link,
  day,
  estimate,
}: {
  value?: Schedule;
  change: (s: Schedule) => void;
  owner: string;
  professional: boolean;
  goal?: string | null;
  link: (id: string | null) => void;
  day?: string | null;
  estimate: number;
}) {
  const c = useSettingsStore((s) => s.colors);
  const today = getCurrentLocalDate();
  const initial = day && validDay(day) ? day : today;
  const [cursor, go] = useState(value?.start ?? initial);
  const [edge, setEdge] = useState<'start' | 'end'>('start');
  const [goals, setGoals] = useState<LongTermGoal[]>([]);
  const [advanced, expand] = useState(false);
  const [open, show] = useState(!!value);
  useEffect(() => {
    let live = true;
    void plannerRepository
      .getGoals(owner)
      .then((rows) => {
        if (live)
          setGoals(
            rows.filter(
              (g) =>
                (g.category === 'professional') === professional &&
                g.status === 'active',
            ),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [owner, professional]);
  const s = value ?? freshSchedule(initial, estimate || 25);
  const patch = (next: Partial<Schedule>) => change({ ...s, ...next });
  const text = (str: string) => (
    <Text style={{ color: c.textSecondary, fontSize: 13 }}>{str}</Text>
  );
  function pick(d: string) {
    go(d);
    if (s.kind === 'dates') {
      const dates = (
        s.dates.includes(d) ? s.dates.filter((x) => x !== d) : [...s.dates, d]
      ).sort();
      patch({ dates, start: dates[0] ?? d, end: dates.at(-1) ?? d });
      return;
    }
    if (s.kind === 'single') {
      patch({ start: d, end: d });
      return;
    }
    if (s.kind === 'flexible') {
      patch({ start: today < d ? today : d, end: d });
      return;
    }
    if (edge === 'start') {
      patch({ start: d, end: s.end && s.end < d ? d : s.end });
      setEdge('end');
    } else {
      patch({
        start: d < s.start ? d : s.start,
        end: d < s.start ? s.start : d,
      });
      setEdge('start');
    }
  }
  function choose(kind: Kind) {
    show(true);
    setEdge('start');
    go(s.start);
    patch({
      kind,
      end:
        kind === 'repeat' || kind === 'flexible'
          ? ''
          : kind === 'range'
            ? shift(s.start, 6)
            : s.start,
      dates: [s.start],
    });
  }
  function number(
    key: 'minimum' | 'maximum' | 'target' | 'total' | 'every' | 'count',
    label: string,
  ) {
    return (
      <Field
        numeric
        label={label}
        value={String(s[key] || '')}
        change={(v) =>
          patch({ [key]: Number(v.replace(/\D/g, '').slice(0, 6)) })
        }
      />
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={line}>
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <Pill
            key={k}
            label={kinds[k]}
            on={value?.kind === k}
            press={() => choose(k)}
          />
        ))}
      </View>
      {value && (
        <>
          <Pill
            label={
              open
                ? 'Hide dates'
                : s.kind === 'dates'
                  ? s.dates.length + ' selected dates'
                  : s.start + ' · ' + (s.end || 'Open end')
            }
            press={() => {
              go(s.start);
              show(!open);
            }}
          />
          {open && (
            <>
              <View style={line}>
                {[
                  'Today',
                  'Tomorrow',
                  'This week',
                  'Next week',
                  'This month',
                  'Next month',
                ].map((label, i) => (
                  <Pill
                    key={label}
                    label={label}
                    press={() => {
                      if (i < 2) {
                        pick(shift(today, i));
                        return;
                      }
                      const p = span(
                        i < 4 ? 'weekly' : 'monthly',
                        i === 3
                          ? shift(today, 7)
                          : i === 5
                            ? monthShift(today, 1)
                            : today,
                      );
                      patch({ kind: 'range', start: p.start, end: p.end });
                      go(p.start);
                      setEdge('start');
                    }}
                  />
                ))}
              </View>
              {(s.kind === 'range' || s.kind === 'repeat') && (
                <View style={line}>
                  <Pill
                    label={'From ' + s.start}
                    on={edge === 'start'}
                    press={() => setEdge('start')}
                  />
                  <Pill
                    label={'Until ' + (s.end || 'open')}
                    on={edge === 'end'}
                    press={() => setEdge('end')}
                  />
                </View>
              )}
              {s.kind === 'dates' &&
                text(s.dates.length + ' selected · tap dates to add or remove')}
              {s.kind === 'flexible' && (
                <Pill
                  label={s.end ? 'Clear deadline' : 'No deadline'}
                  press={() => patch({ end: '' })}
                />
              )}
              <MonthGrid
                cursor={cursor}
                navigate={go}
                pick={pick}
                selected={(d) =>
                  s.kind === 'dates'
                    ? s.dates.includes(d)
                    : s.kind === 'flexible'
                      ? s.end === d
                      : d === s.start || (!!s.end && d >= s.start && d <= s.end)
                }
              />
            </>
          )}
          {s.kind === 'repeat' && (
            <>
              <View style={line}>
                {repeats.map((f) => (
                  <Pill
                    key={f}
                    label={f}
                    on={s.frequency === f}
                    press={() => patch({ frequency: f })}
                  />
                ))}
              </View>
              <View style={line}>
                {number('every', 'Interval')}
                {number('count', 'Occurrences (optional)')}
              </View>
              <View style={line}>
                <Pill
                  label="No end"
                  on={!s.end && !s.count}
                  press={() => patch({ end: '', count: 0 })}
                />
                <Pill
                  label={s.paused ? 'Resume' : 'Pause'}
                  press={() => patch({ paused: !s.paused })}
                />
              </View>
              {text(
                'Stops at the first limit. Calendar repeats use the last available day in shorter months.',
              )}
            </>
          )}
          {(s.kind === 'range' ||
            (s.kind === 'repeat' && s.frequency === 'custom')) && (
            <>
              <View style={line}>
                {labels.map((label, i) => {
                  const n = (i + 1) % 7;
                  return (
                    <Pill
                      key={label}
                      label={label}
                      on={s.weekdays.includes(n)}
                      press={() =>
                        patch({
                          weekdays: s.weekdays.includes(n)
                            ? s.weekdays.filter((x) => x !== n)
                            : [...s.weekdays, n],
                        })
                      }
                    />
                  );
                })}
              </View>
            </>
          )}
          <View style={line}>
            {number(
              'total',
              s.kind === 'repeat' ? 'Minutes per repeat' : 'Total minutes',
            )}
            <Field
              label="Preferred time"
              value={s.time}
              change={(time) => patch({ time })}
            />
          </View>
          <Pill
            label={
              advanced ? 'Hide block settings' : 'Workload and focus settings'
            }
            press={() => expand(!advanced)}
          />
          {advanced && (
            <>
              <View style={line}>
                {number('target', 'Daily limit (min)')}
                {number('minimum', 'Min block')}
                {number('maximum', 'Max block')}
              </View>
              <View style={line}>
                {(
                  ['even', 'early', 'available', 'deadline', 'manual'] as const
                ).map((k, i) => (
                  <Pill
                    key={k}
                    label={
                      [
                        'Evenly',
                        'Front-load',
                        'Availability',
                        'Deadline first',
                        'Manual',
                      ][i]
                    }
                    on={s.strategy === k}
                    press={() => patch({ strategy: k })}
                  />
                ))}
              </View>
              <View style={line}>
                <Pill
                  label="Block reminders"
                  on={s.remind}
                  press={() => patch({ remind: !s.remind })}
                />
                <Pill
                  label="Strict focus"
                  on={s.shield}
                  press={() => patch({ shield: !s.shield })}
                />
              </View>
              {text(
                s.zone +
                  ' · Review proposed blocks in Plan before saving them.',
              )}
            </>
          )}
        </>
      )}
      {!!goals.length && (
        <>
          {text('Link to a plan')}
          <View style={line}>
            <Pill label="Independent" on={!goal} press={() => link(null)} />
            {goals.map((g) => (
              <Pill
                key={g.id}
                label={g.period_key + ' · ' + g.title}
                on={goal === g.id}
                press={() => link(g.id)}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}
