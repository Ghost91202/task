import type { FocusInterruption, FocusSession, Subject } from '../types';
import { toLocalDateKey } from './dateUtils';

export interface FocusInsights {
  sessionCount: number;
  focusedMinutes: number;
  activeDays: number;
  averageSessionMinutes: number;
  bestStartWindow: string | null;
  bestWeekday: string | null;
  topSubjectName: string | null;
  avgInterruptionsPerSession: number | null;
  completionRatePercent: number | null;
  shortSessionObservation: string | null;
  averageRating: number | null;
  hasEnoughEvidence: boolean;
  sessionsNeeded: number;
  minutesNeeded: number;
}

const MIN_SESSIONS_FOR_PATTERNS = 8;
const MIN_MINUTES_FOR_PATTERNS = 180;
const START_WINDOWS = [
  '12 AM–6 AM',
  '6 AM–12 PM',
  '12 PM–6 PM',
  '6 PM–12 AM',
];
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface FocusInsightsContext {
  startTime?: number;
  subjects?: Subject[];
  interruptions?: FocusInterruption[];
}

export function getFocusInsights(
  sessions: FocusSession[],
  now = new Date(),
  context?: FocusInsightsContext
): FocusInsights {
  const nowMs = now.getTime();
  const cutoff = context?.startTime ?? nowMs - 30 * 24 * 60 * 60 * 1000;
  const windowSessions = sessions.filter((session) => {
    const startTime = new Date(session.start_time).getTime();
    return session.session_type !== 'break' &&
      Number.isFinite(startTime) &&
      startTime >= cutoff &&
      startTime <= nowMs;
  });

  const recentSessions = windowSessions.filter(
    (session) => session.status === 'completed' && (session.duration_seconds ?? 0) > 0
  );
  const terminalSessions = windowSessions.filter(
    (session) => session.status === 'completed' || session.status === 'cancelled' || session.status === 'interrupted'
  );
  const completionRatePercent = terminalSessions.length > 0
    ? Math.round((recentSessions.length / terminalSessions.length) * 100)
    : null;

  const focusedSeconds = recentSessions.reduce(
    (total, session) => total + (session.duration_seconds ?? 0),
    0
  );
  const activeDays = new Set(
    recentSessions.map((session) => toLocalDateKey(session.start_time))
  ).size;

  const startCounts = new Array<number>(START_WINDOWS.length).fill(0);
  const weekdayCounts = new Array<number>(WEEKDAYS.length).fill(0);
  const subjectSeconds = new Map<string, number>();

  for (const session of recentSessions) {
    const start = new Date(session.start_time);
    startCounts[Math.floor(start.getHours() / 6)] += 1;
    weekdayCounts[start.getDay()] += 1;
    if (session.subject_id) {
      subjectSeconds.set(
        session.subject_id,
        (subjectSeconds.get(session.subject_id) ?? 0) + (session.duration_seconds ?? 0)
      );
    }
  }

  const strongestWindowIndex = startCounts.indexOf(Math.max(...startCounts));
  const strongestWeekdayIndex = weekdayCounts.indexOf(Math.max(...weekdayCounts));
  const hasEnoughEvidence = recentSessions.length >= MIN_SESSIONS_FOR_PATTERNS &&
    focusedSeconds >= MIN_MINUTES_FOR_PATTERNS * 60;
  const ratedSessions = recentSessions.filter(
    (session) => typeof session.productivity_rating === 'number'
  );

  let topSubjectName: string | null = null;
  if (context?.subjects?.length && subjectSeconds.size > 0) {
    let bestId: string | null = null;
    let bestSeconds = 0;
    for (const [subId, secs] of subjectSeconds.entries()) {
      if (secs > bestSeconds) {
        bestSeconds = secs;
        bestId = subId;
      }
    }
    if (bestId && bestSeconds > 0) {
      topSubjectName = context.subjects.find((s) => s.id === bestId)?.name ?? null;
    }
  }

  let avgInterruptionsPerSession: number | null = null;
  if (context?.interruptions && recentSessions.length > 0) {
    const recentIds = new Set(recentSessions.map((s) => s.id));
    const windowInterruptions = context.interruptions.filter((item) => {
      if (recentIds.has(item.session_id)) return true;
      const t = new Date(item.interrupted_at).getTime();
      return Number.isFinite(t) && t >= cutoff && t <= nowMs;
    });
    avgInterruptionsPerSession = Math.round((windowInterruptions.length / recentSessions.length) * 10) / 10;
  }

  const averageSessionMinutes = recentSessions.length
    ? Math.round(focusedSeconds / recentSessions.length / 60)
    : 0;
  const averageRating = hasEnoughEvidence && ratedSessions.length >= 3
    ? Math.round(
      ratedSessions.reduce(
        (total, session) => total + (session.productivity_rating ?? 0),
        0
      ) / ratedSessions.length * 10
    ) / 10
    : null;

  let shortSessionObservation: string | null = null;
  if (terminalSessions.length >= 3 && completionRatePercent !== null && completionRatePercent < 70) {
    shortSessionObservation = 'Many sessions end early — try shorter 15–20 min blocks to build consistency.';
  } else if (hasEnoughEvidence && averageSessionMinutes >= 45 && (averageRating === null || averageRating >= 4)) {
    shortSessionObservation = 'You sustain deep 45+ minute sessions with strong self-rated focus.';
  } else if (avgInterruptionsPerSession !== null && recentSessions.length >= 4 && avgInterruptionsPerSession >= 2) {
    shortSessionObservation = 'App interruptions average 2+ per session — consider enabling Strict Mode or blocking top distractions.';
  }

  return {
    sessionCount: recentSessions.length,
    focusedMinutes: Math.round(focusedSeconds / 60),
    activeDays,
    averageSessionMinutes,
    bestStartWindow: hasEnoughEvidence && startCounts[strongestWindowIndex] >= 3
      ? START_WINDOWS[strongestWindowIndex]
      : null,
    bestWeekday: hasEnoughEvidence && weekdayCounts[strongestWeekdayIndex] >= 2
      ? WEEKDAYS[strongestWeekdayIndex]
      : null,
    topSubjectName,
    avgInterruptionsPerSession,
    completionRatePercent,
    shortSessionObservation,
    averageRating,
    hasEnoughEvidence,
    sessionsNeeded: Math.max(0, MIN_SESSIONS_FOR_PATTERNS - recentSessions.length),
    minutesNeeded: Math.max(
      0,
      MIN_MINUTES_FOR_PATTERNS - Math.floor(focusedSeconds / 60)
    ),
  };
}
