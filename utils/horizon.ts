import type { LongTermGoalLevel } from '../types';

export type Kind = 'single' | 'range' | 'dates' | 'repeat' | 'flexible';
export type Frequency =
  | 'daily'
  | 'weekdays'
  | 'weekends'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'custom';
export type Block = {
  id: string;
  day: string;
  at: number;
  minutes: number;
  done?: boolean;
  locked?: boolean;
  origin?: string;
};
export type Schedule = {
  version: 1;
  kind: Kind;
  start: string;
  end: string;
  dates: string[];
  weekdays: number[];
  frequency: Frequency;
  every: number;
  count: number;
  zone: string;
  time: string;
  minimum: number;
  maximum: number;
  target: number;
  strategy: 'even' | 'early' | 'deadline' | 'manual' | 'available';
  total: number;
  paused?: boolean;
  exceptions: Record<
    string,
    {
      state: 'done' | 'skip' | 'move';
      to?: string;
      title?: string;
      minutes?: number;
    }
  >;
  blocks: Block[];
  revision: number;
  remind?: boolean;
  shield?: boolean;
};
const MS = 86400000;
const stamp = (key: string) => Date.parse(key + 'T00:00:00Z');
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
export const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (key: string) => new Date(stamp(key)).getUTCDay();
export const shift = (key: string, n: number) => iso(stamp(key) + MS * n);
export function validDay(key: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(key) &&
    Number.isFinite(stamp(key)) &&
    iso(stamp(key)) === key
  );
}
export function monthShift(key: string, n: number) {
  const [y, m, d] = key.split('-').map(Number);
  return iso(
    Date.UTC(
      y,
      m - 1 + n,
      Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate()),
    ),
  );
}
export const clock = (m: number) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
export function minute(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw Error('Use 24-hour time, for example 09:30.');
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(-2));
}
export function span(level: LongTermGoalLevel, key: string) {
  const month = key.slice(0, 7) + '-01';
  const year = key.slice(0, 4);
  const q = Math.ceil(Number(key.slice(5, 7)) / 3);
  const monday = shift(key, -((dayOf(key) + 6) % 7));
  const start =
    level === 'annual'
      ? year + '-01-01'
      : level === 'quarterly'
        ? year + '-' + pad(3 * q - 2) + '-01'
        : level === 'monthly'
          ? month
          : level === 'weekly'
            ? monday
            : key;
  const end =
    level === 'weekly'
      ? shift(start, 6)
      : level === 'daily'
        ? key
        : shift(
            monthShift(
              start,
              level === 'annual' ? 12 : level === 'quarterly' ? 3 : 1,
            ),
            -1,
          );
  const jan4 = shift(monday, 3).slice(0, 4) + '-01-04';
  const week =
    1 +
    Math.floor(
      (stamp(monday) - stamp(shift(jan4, -((dayOf(jan4) + 6) % 7)))) / MS / 7,
    );
  const period =
    level === 'annual'
      ? year
      : level === 'quarterly'
        ? year + '-Q' + q
        : level === 'monthly'
          ? month.slice(0, 7)
          : level === 'weekly'
            ? jan4.slice(0, 4) + '-W' + pad(week)
            : key;
  return { start, end, period };
}
export function freshSchedule(day: string, minutes = 60): Schedule {
  return {
    version: 1,
    kind: 'single',
    start: day,
    end: day,
    dates: [day],
    weekdays: [1, 2, 3, 4, 5, 6, 0],
    frequency: 'daily',
    every: 1,
    count: 0,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    time: '09:00',
    minimum: 5,
    maximum: 90,
    target: 60,
    total: minutes,
    strategy: 'even',
    exceptions: {},
    blocks: [],
    revision: 0,
  };
}
export function decodeSchedule(raw?: string | null): Schedule | undefined {
  if (!raw?.startsWith('hz1:')) return;
  try {
    const s = JSON.parse(raw.slice(4));
    if (
      s?.version === 1 &&
      Array.isArray(s.blocks) &&
      s.exceptions &&
      validDay(s.start) &&
      Array.isArray(s.weekdays) &&
      Array.isArray(s.dates) &&
      s.every >= 1 &&
      s.every <= 999 &&
      typeof s.exceptions === 'object' &&
      Object.values(s.exceptions).every((e) => e && typeof e === 'object') &&
      s.blocks.every((b: Block) => b && validDay(b.day))
    ) {
      validate(s);
      return s;
    }
  } catch {
    return;
  }
}
export const encodeSchedule = (s: Schedule) => 'hz1:' + JSON.stringify(s);
export function validate(s: Schedule) {
  if (!validDay(s.start) || (s.end && (!validDay(s.end) || s.end < s.start)))
    throw Error('Check the start and end dates.');
  if (s.kind === 'range' && !s.end) throw Error('Choose an end date.');
  if (s.kind === 'dates' && (!s.dates.length || !s.dates.every(validDay)))
    throw Error('Select at least one date.');
  if (!s.weekdays.length) throw Error('Choose at least one working day.');
  if (
    ![s.every, s.count, s.minimum, s.maximum, s.target, s.total].every(
      Number.isSafeInteger,
    ) ||
    s.count < 0 ||
    s.every < 1 ||
    s.every > 999 ||
    s.total < 1 ||
    s.minimum < 1 ||
    s.maximum < s.minimum ||
    s.maximum > 1440 ||
    s.target < s.minimum
  )
    throw Error('Check the interval, total minutes and session limits.');
  minute(s.time);
}
export function deadline(s: Schedule) {
  if (s.kind === 'single') return s.start;
  if (s.kind === 'dates') return [...s.dates].sort().at(-1) ?? null;
  return s.end || null;
}
// Day keys use UTC arithmetic only as a calendar counter, never as local midnight.
export function occurs(s: Schedule, key: string): boolean {
  if (!validDay(key)) return false;
  if (s.kind === 'dates') return s.dates.includes(key);
  if (s.kind === 'single') return key === s.start;
  if (key < s.start || (s.end && key > s.end)) return false;
  if (s.kind === 'flexible') return true;
  const weekday = dayOf(key);
  if (s.kind === 'range') return s.weekdays.includes(weekday);
  if (s.paused) return false;
  const days = (stamp(key) - stamp(s.start)) / MS;
  let ordinal = 0;
  if (s.frequency === 'monthly' || s.frequency === 'yearly') {
    const months =
      (+key.slice(0, 4) - +s.start.slice(0, 4)) * 12 +
      (+key.slice(5, 7) - +s.start.slice(5, 7));
    const interval = s.every * (s.frequency === 'monthly' ? 1 : 12);
    if (months % interval || monthShift(s.start, months) !== key) return false;
    ordinal = months / interval + 1;
  } else if (s.frequency === 'daily' || s.frequency === 'weekly') {
    const interval = s.every * (s.frequency === 'weekly' ? 7 : 1);
    if (days % interval) return false;
    ordinal = days / interval + 1;
  } else {
    const weekdays =
      s.frequency === 'weekdays'
        ? [1, 2, 3, 4, 5]
        : s.frequency === 'weekends'
          ? [0, 6]
          : s.weekdays;
    const week = Math.floor(days / 7);
    if (week % s.every || !weekdays.includes(weekday)) return false;
    ordinal = (week / s.every) * weekdays.length;
    for (let i = 0; i <= days % 7; i++)
      if (weekdays.includes((dayOf(s.start) + i) % 7)) ordinal++;
  }
  return !s.count || ordinal <= s.count;
}
export function origins(s: Schedule, key: string) {
  const moved = Object.keys(s.exceptions).filter(
    (d) => s.exceptions[d].state === 'move' && s.exceptions[d].to === key,
  );
  if (!s.exceptions[key] && occurs(s, key)) moved.push(key);
  return moved;
}
export function activeOn(s: Schedule, key: string) {
  return (
    s.blocks.some((b) => b.day === key && !b.done) || origins(s, key).length > 0
  );
}
export function daysBetween(first: string, last: string, limit = 366) {
  const count = Math.floor((stamp(last) - stamp(first)) / MS) + 1;
  if (!Number.isFinite(count) || count <= 0) return [];
  return Array.from({ length: Math.min(count, limit) }, (_, i) =>
    shift(first, i),
  );
}
export function nextDay(s: Schedule, from: string) {
  const start = from > s.start ? from : s.start;

  const candidates = s.blocks
    .filter((b) => !b.done && b.day >= from)
    .map((b) => b.day);
  for (const e of Object.values(s.exceptions))
    if (e.state === 'move' && e.to && e.to >= from) candidates.push(e.to);
  if (s.kind === 'dates')
    candidates.push(...s.dates.filter((d) => d >= from && !s.exceptions[d]));
  else if (s.kind === 'single') {
    if (s.start >= from && activeOn(s, s.start)) candidates.push(s.start);
  } else if (!s.paused) {
    const step =
      s.kind === 'repeat' && ['monthly', 'yearly'].includes(s.frequency)
        ? s.every * (s.frequency === 'monthly' ? 1 : 12)
        : 0;
    const months =
      (+start.slice(0, 4) - +s.start.slice(0, 4)) * 12 +
      +start.slice(5, 7) -
      +s.start.slice(5, 7);
    const delta = Math.round((stamp(start) - stamp(s.start)) / MS);
    const stride =
      s.kind !== 'repeat' ? 1 : s.frequency === 'daily' ? s.every : s.every * 7;
    for (let i = 0; i < 14 + Object.keys(s.exceptions).length * 7; i++) {
      const day = step
        ? monthShift(s.start, (Math.floor(months / step) + i) * step)
        : shift(
            s.start,
            (Math.floor(delta / stride) + Math.floor(i / Math.min(7, stride))) *
              stride +
              (i % Math.min(7, stride)),
          );
      if (s.end && day > s.end) break;
      if (day >= from && occurs(s, day) && !s.exceptions[day]) {
        candidates.push(day);
        break;
      }
    }
  }
  return candidates.sort()[0];
}
export function checkBlock(b: Block, busy: Block[]) {
  if (
    !validDay(b.day) ||
    !Number.isInteger(b.at) ||
    !Number.isInteger(b.minutes) ||
    b.at < 0 ||
    b.minutes < 1 ||
    b.at + b.minutes > 1440
  )
    throw Error('Keep this block within one day.');
  if (
    busy.some(
      (x) =>
        x.day === b.day && x.at < b.at + b.minutes && b.at < x.at + x.minutes,
    )
  )
    throw Error('This time overlaps another block.');
}
export function distribute(
  s: Schedule,
  from: string,
  busy: Block[],
  startMinute = 0,
) {
  validate(s);
  if (s.strategy === 'manual')
    return {
      blocks: [] as Block[],
      remaining: Math.max(
        0,
        s.total - s.blocks.reduce((n, b) => n + b.minutes, 0),
      ),
    };
  const start = s.kind === 'dates' ? from : from > s.start ? from : s.start;
  const end = deadline(s) ?? shift(start, 27);
  const horizon = daysBetween(start, end, 366);
  const occupied = [...busy, ...s.blocks];
  const candidates = horizon.filter(
    (day) => origins(s, day).length && !s.blocks.some((b) => b.day === day),
  );
  if (s.strategy === 'available') {
    const load = new Map<string, number>();
    for (const b of occupied)
      load.set(b.day, (load.get(b.day) ?? 0) + b.minutes);
    candidates.sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0));
  }
  const blocks: Block[] = [];
  let left = Math.max(
    0,
    s.total - s.blocks.reduce((sum, b) => sum + b.minutes, 0),
  );
  for (let i = 0; i < candidates.length; i++) {
    const day = candidates[i];
    const recurring = s.kind === 'repeat';
    if (recurring) left = s.total;
    if (!left) break;
    let at = Math.max(day === from ? startMinute : 0, minute(s.time));
    const slots = occupied
      .filter((b) => b.day === day)
      .sort((a, b) => a.at - b.at);
    const evenly = Math.ceil(left / (candidates.length - i));
    const desired = recurring
      ? s.total
      : s.strategy === 'even'
        ? Math.max(s.minimum, evenly)
        : s.strategy === 'deadline'
          ? Math.max(s.minimum, Math.ceil(evenly * 1.5))
          : s.target;
    let budget = Math.min(s.target, desired, left);
    for (const slot of [...slots, { at: 1440, minutes: 0 }]) {
      if (slot.at + slot.minutes <= at) continue;
      while (budget >= s.minimum && slot.at - at >= s.minimum) {
        const minutes = Math.min(budget, s.maximum, slot.at - at);
        let id = day + '@' + at;
        while (s.blocks.some((b) => b.id === id)) id += '-';
        blocks.push({ id, day, at, minutes, origin: origins(s, day)[0] });
        at += minutes + 5;
        budget -= minutes;
        left -= minutes;
      }
      at = Math.max(at, slot.at + slot.minutes);
    }
  }
  return {
    blocks,
    remaining:
      s.kind === 'repeat'
        ? candidates.length * s.total -
          blocks.reduce((sum, b) => sum + b.minutes, 0)
        : left,
  };
}

export type AgendaItem = {
  id: string;
  title: string;
  goal: string | null;
  updated: string;
  done: boolean;
  actual: number;
  rule: Schedule;
  subject?: string | null;
  project?: string | null;
  blocked?: boolean;
};
export const levels: LongTermGoalLevel[] = [
  'annual',
  'quarterly',
  'monthly',
  'weekly',
  'daily',
];
export function itemDays(item: AgendaItem, first: string, last: string) {
  const rule = item.rule;
  const days = new Set<string>();
  const add = (d: string) => {
    if (d >= first && d <= last) days.add(d);
  };
  if (rule.kind === 'single') add(rule.start);
  else if (rule.kind === 'dates') rule.dates.forEach(add);
  else if (rule.kind === 'flexible') add(rule.end || rule.start);
  else
    for (const d of daysBetween(
      first > rule.start ? first : rule.start,
      rule.end && rule.end < last ? rule.end : last,
    ))
      if (occurs(rule, d)) add(d);
  for (const [d, e] of Object.entries(rule.exceptions)) {
    if (e.state === 'done') add(d);
    else days.delete(d);
    if (e.state === 'move' && e.to) add(e.to);
  }
  for (const b of rule.blocks) add(b.day);
  return days;
}
export function sumPlan(
  goalId: string,
  goals: { id: string; parent_goal_id: string | null }[],
  items: AgendaItem[],
) {
  const ids = new Set([goalId]);
  for (const id of ids)
    for (const goal of goals) if (goal.parent_goal_id === id) ids.add(goal.id);
  const unique = new Map(
    items.filter((t) => t.goal && ids.has(t.goal)).map((t) => [t.id, t]),
  );
  const tasks = [...unique.values()];
  return {
    count: tasks.length,
    completed: tasks.filter((t) => t.done).length,
    minutes: tasks.reduce((sum, t) => sum + t.actual, 0),
  };
}
export function replaceBlock(
  s: Schedule,
  id: string,
  day: string,
  at: number,
  busy: Block[],
) {
  const block = s.blocks.find((b) => b.id === id);
  if (!block || block.done || block.locked)
    throw Error('Only open, unlocked blocks can move.');
  const next = { ...block, day, at };
  checkBlock(next, [...busy, ...s.blocks.filter((b) => b.id !== id)]);
  return { ...s, blocks: s.blocks.map((b) => (b.id === id ? next : b)) };
}

// Reuse date expansion within a single render, never across accounts or edits.
export function calendarWindow() {
  const cache = new Map<string, ReadonlySet<string>>();
  return (
    item: AgendaItem,
    first: string,
    last: string,
  ): ReadonlySet<string> => {
    const s = item.rule;
    if (
      (s.kind !== 'range' && s.kind !== 'repeat') ||
      s.blocks.length ||
      Object.keys(s.exceptions).length
    )
      return itemDays(item, first, last);
    const key = [
      first,
      last,
      s.kind,
      s.start,
      s.end,
      s.frequency,
      s.weekdays.join(','),
      s.every,
      s.count,
      s.paused,
    ].join('|');
    const seen = cache.get(key);
    if (seen) return seen;
    const result = itemDays(item, first, last);
    if (cache.size < 128) cache.set(key, result);
    return result;
  };
}
