import type { FocusSession } from '../types';

export interface FocusInsights {
  sessionCount: number;
  focusedMinutes: number;
  activeDays: number;
  averageSessionMinutes: number;
  bestStartWindow: string | null;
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

export function getFocusInsights(
  sessions: FocusSession[],
  now = new Date()
): FocusInsights {
  const cutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const recentSessions = sessions.filter((session) => {
    const startTime = new Date(session.start_time).getTime();
    return session.status === 'completed' &&
      session.session_type !== 'break' &&
      Number.isFinite(startTime) &&
      startTime >= cutoff &&
      startTime <= now.getTime() &&
      (session.duration_seconds ?? 0) > 0;
  });
  const focusedSeconds = recentSessions.reduce(
    (total, session) => total + (session.duration_seconds ?? 0),
    0
  );
  const activeDays = new Set(
    recentSessions.map((session) => new Date(session.start_time).toLocaleDateString())
  ).size;
  const startCounts = new Array<number>(START_WINDOWS.length).fill(0);
  for (const session of recentSessions) {
    const hour = new Date(session.start_time).getHours();
    startCounts[Math.floor(hour / 6)] += 1;
  }
  const strongestWindowIndex = startCounts.indexOf(Math.max(...startCounts));
  const hasEnoughEvidence = recentSessions.length >= MIN_SESSIONS_FOR_PATTERNS &&
    focusedSeconds >= MIN_MINUTES_FOR_PATTERNS * 60;
  const ratedSessions = recentSessions.filter(
    (session) => typeof session.productivity_rating === 'number'
  );

  return {
    sessionCount: recentSessions.length,
    focusedMinutes: Math.round(focusedSeconds / 60),
    activeDays,
    averageSessionMinutes: recentSessions.length
      ? Math.round(focusedSeconds / recentSessions.length / 60)
      : 0,
    bestStartWindow: hasEnoughEvidence && startCounts[strongestWindowIndex] >= 3
      ? START_WINDOWS[strongestWindowIndex]
      : null,
    averageRating: hasEnoughEvidence && ratedSessions.length >= 3
      ? Math.round(
        ratedSessions.reduce(
          (total, session) => total + (session.productivity_rating ?? 0),
          0
        ) / ratedSessions.length * 10
      ) / 10
      : null,
    hasEnoughEvidence,
    sessionsNeeded: Math.max(0, MIN_SESSIONS_FOR_PATTERNS - recentSessions.length),
    minutesNeeded: Math.max(
      0,
      MIN_MINUTES_FOR_PATTERNS - Math.floor(focusedSeconds / 60)
    ),
  };
}
