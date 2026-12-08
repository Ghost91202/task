import type { DailyStatistic, FocusSession, Subject } from '../types';

export type ReportRange = 7 | 30 | 90 | 'all';

export interface ProductivityReport {
  focusSeconds: number;
  completedSessions: number;
  terminalSessions: number;
  completionRate: number | null;
  consistencyPercent: number;
  activeDays: number;
  rangeDays: number | null;
  subjectSeconds: Array<{ id: string | null; name: string; seconds: number; sessions: number }>;
  durationBuckets: Array<{ label: string; count: number }>;
  goalDays: number;
  achievedGoalDays: number;
  goalCompletionRate: number | null;
  dailyFocusSeconds: Array<{ date: string; seconds: number }>;
  interruptionCount: number;
}

export function getReportStart(range: ReportRange, now = new Date()): Date | null {
  if (range === 'all') return null;
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - range + 1);
  return start;
}

export function buildProductivityReport(
  sessions: FocusSession[],
  dailyStats: DailyStatistic[],
  subjects: Subject[],
  interruptionCount: number,
  range: ReportRange,
  now = new Date()
): ProductivityReport {
  const rangeStart = getReportStart(range, now);
  const startTime = rangeStart?.getTime() ?? Number.NEGATIVE_INFINITY;
  const endTime = now.getTime();
  const inRangeSessions = sessions.filter((session) => {
    const timestamp = new Date(session.start_time).getTime();
    return Number.isFinite(timestamp) && timestamp >= startTime && timestamp <= endTime;
  });
  const completed = inRangeSessions.filter(
    (session) => session.status === 'completed' && session.session_type !== 'break'
  );
  const terminalSessions = inRangeSessions.filter((session) =>
    session.session_type !== 'break' &&
    (session.status === 'completed' || session.status === 'cancelled' || session.status === 'interrupted')
  );
  const focusSeconds = completed.reduce(
    (total, session) => total + Math.max(0, session.duration_seconds ?? 0),
    0
  );
  const activeDays = new Set(completed.map((session) => session.start_time.slice(0, 10))).size;
  const rangeDays = range === 'all' ? null : range;
  const subjectNames = new Map(subjects.map((subject) => [subject.id, subject.name]));
  const subjectTotals = new Map<string, { id: string | null; name: string; seconds: number; sessions: number }>();
  const buckets = [
    { label: '<15 min', count: 0 },
    { label: '15-29 min', count: 0 },
    { label: '30-59 min', count: 0 },
    { label: '60+ min', count: 0 },
  ];
  const dailyTotals = new Map<string, number>();

  for (const session of completed) {
    const seconds = Math.max(0, session.duration_seconds ?? 0);
    const subjectId = session.subject_id;
    const key = subjectId ?? 'unassigned';
    const subject = subjectTotals.get(key) ?? {
      id: subjectId,
      name: subjectId ? subjectNames.get(subjectId) ?? 'Other subject' : 'Unassigned',
      seconds: 0,
      sessions: 0,
    };
    subject.seconds += seconds;
    subject.sessions += 1;
    subjectTotals.set(key, subject);

    const minutes = seconds / 60;
    if (minutes < 15) buckets[0].count += 1;
    else if (minutes < 30) buckets[1].count += 1;
    else if (minutes < 60) buckets[2].count += 1;
    else buckets[3].count += 1;

    const date = session.start_time.slice(0, 10);
    dailyTotals.set(date, (dailyTotals.get(date) ?? 0) + seconds);
  }

  const filteredStats = dailyStats.filter((stat) => {
    const currentDate = now.toISOString().slice(0, 10);
    const firstDate = rangeStart?.toISOString().slice(0, 10) ?? '0000-01-01';
    return stat.stat_date >= firstDate && stat.stat_date <= currentDate;
  });
  const eligibleGoalDays = filteredStats;
  const achievedGoalDays = eligibleGoalDays.filter((stat) => stat.goal_achieved).length;
  const observedDates = inRangeSessions.map((session) => session.start_time.slice(0, 10)).filter(Boolean);
  const firstObserved = observedDates.sort()[0];
  const currentDate = now.toISOString().slice(0, 10);
  const daysInWindow = rangeDays ?? (firstObserved
    ? Math.max(1, Math.floor((Date.parse(`${currentDate}T00:00:00Z`) - Date.parse(`${firstObserved}T00:00:00Z`)) / 86400000) + 1)
    : 0);

  return {
    focusSeconds,
    completedSessions: completed.length,
    terminalSessions: terminalSessions.length,
    completionRate: terminalSessions.length
      ? Math.round((completed.length / terminalSessions.length) * 100)
      : null,
    consistencyPercent: daysInWindow > 0 ? Math.min(100, Math.round((activeDays / daysInWindow) * 100)) : 0,
    activeDays,
    rangeDays: range === 'all' ? null : range,
    subjectSeconds: Array.from(subjectTotals.values()).sort((a, b) => b.seconds - a.seconds),
    durationBuckets: buckets,
    goalDays: eligibleGoalDays.length,
    achievedGoalDays,
    goalCompletionRate: eligibleGoalDays.length
      ? Math.round((achievedGoalDays / eligibleGoalDays.length) * 100)
      : null,
    dailyFocusSeconds: Array.from(dailyTotals, ([date, seconds]) => ({ date, seconds }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    interruptionCount: Math.max(0, interruptionCount),
  };
}

export function getLevelProgress(totalXp: number, xpPerLevel = 500): {
  level: number;
  currentLevelXp: number;
  xpToNextLevel: number;
  progress: number;
} {
  const xp = Math.max(0, Math.floor(totalXp));
  const levelXp = Math.max(1, Math.floor(xpPerLevel));
  const currentLevelXp = xp % levelXp;
  return {
    level: Math.floor(xp / levelXp) + 1,
    currentLevelXp,
    xpToNextLevel: levelXp - currentLevelXp,
    progress: currentLevelXp / levelXp,
  };
}
