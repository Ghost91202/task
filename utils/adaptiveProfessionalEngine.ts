// Project Adaptive — Professional Deep Work & Intelligence Engine
// Covers Big 3, Calendar focus windows, Context-switch estimates, Peak Energy,
// Burnout Guard, Shutdown Ritual, Weekly Review, and Billable Time CSV export.

import type {
  BigThreeItem,
  CalendarEventLite,
  EnergyCheckIn,
  FocusWindowSuggestion,
  ProjectRecord,
  ShutdownRitualRecord,
  TimeEntryRecord,
} from '../types/adaptive';
import { escapeCsvCell } from './reportExport';

// ─── 1. Big 3 Daily Outcomes ──────────────────────────────────────────────────
export function reorderBigThree(items: BigThreeItem[], fromIndex: number, toIndex: number): BigThreeItem[] {
  const copy = [...items].sort((a, b) => a.rank - b.rank);
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= copy.length || toIndex >= copy.length) {
    return copy;
  }
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.slice(0, 3).map((item, idx) => ({
    ...item,
    rank: (idx + 1) as 1 | 2 | 3,
    updatedAt: new Date().toISOString(),
  }));
}

export function getCarryForwardBigThree(
  previousItems: BigThreeItem[],
  todayDate: string
): BigThreeItem[] {
  return previousItems
    .filter((item) => !item.completed && item.date < todayDate)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3)
    .map((item, idx) => ({
      ...item,
      id: `big3_${todayDate}_${idx + 1}_${item.linkedTaskId ?? 'custom'}`,
      date: todayDate,
      rank: (idx + 1) as 1 | 2 | 3,
      actualMinutes: 0,
      completed: false,
      carriedForwardFrom: item.date,
      updatedAt: new Date().toISOString(),
    }));
}

// ─── 2. Calendar Conflict & Focus Window Intelligence ─────────────────────────
export function analyzeCalendarFocusWindows(input: {
  date: string; // YYYY-MM-DD
  workStartTime: string; // HH:mm
  workEndTime: string; // HH:mm
  events: CalendarEventLite[];
  transitionBufferMinutes?: number;
  minDeepWorkMinutes?: number;
}): {
  conflicts: Array<{ a: string; b: string; overlapMinutes: number }>;
  focusWindows: FocusWindowSuggestion[];
  totalMeetingMinutes: number;
  longestFocusWindowMinutes: number;
  isFragmented: boolean;
} {
  const bufferMs = (input.transitionBufferMinutes ?? 10) * 60_000;
  const minDeep = input.minDeepWorkMinutes ?? 45;
  const workStartMs = Date.parse(`${input.date}T${input.workStartTime}:00`);
  const workEndMs = Date.parse(`${input.date}T${input.workEndTime}:00`);

  const validEvents = input.events
    .map((e) => ({ ...e, s: Date.parse(e.startIso), e: Date.parse(e.endIso) }))
    .filter((e) => Number.isFinite(e.s) && Number.isFinite(e.e) && e.e > e.s)
    .filter((e) => e.e > workStartMs && e.s < workEndMs)
    .sort((a, b) => a.s - b.s);

  const conflicts: Array<{ a: string; b: string; overlapMinutes: number }> = [];
  for (let i = 0; i < validEvents.length; i++) {
    for (let j = i + 1; j < validEvents.length; j++) {
      if (validEvents[j].s >= validEvents[i].e) break;
      const overlap = Math.min(validEvents[i].e, validEvents[j].e) - validEvents[j].s;
      if (overlap > 0) {
        conflicts.push({
          a: validEvents[i].title,
          b: validEvents[j].title,
          overlapMinutes: Math.round(overlap / 60_000),
        });
      }
    }
  }

  // Merge busy intervals
  const merged: Array<{ s: number; e: number }> = [];
  let totalMeetingMinutes = 0;
  for (const ev of validEvents) {
    const s = Math.max(workStartMs, ev.s);
    const e = Math.min(workEndMs, ev.e);
    totalMeetingMinutes += Math.round((e - s) / 60_000);
    if (!merged.length || s > merged[merged.length - 1].e) {
      merged.push({ s, e });
    } else {
      merged[merged.length - 1].e = Math.max(merged[merged.length - 1].e, e);
    }
  }

  const focusWindows: FocusWindowSuggestion[] = [];
  let cursor = workStartMs;
  for (const busy of merged) {
    const freeStart = cursor;
    const freeEnd = busy.s - bufferMs;
    const durMin = Math.round((freeEnd - freeStart) / 60_000);
    if (durMin >= 20) {
      focusWindows.push({
        startIso: new Date(freeStart).toISOString(),
        endIso: new Date(freeEnd).toISOString(),
        durationMinutes: durMin,
        quality: durMin >= minDeep ? 'deep' : 'short',
        reason:
          durMin >= minDeep
            ? `${durMin} min uninterrupted block before meeting`
            : `${durMin} min window for quick tasks or replies`,
      });
    }
    cursor = Math.max(cursor, busy.e + bufferMs);
  }

  const tailMin = Math.round((workEndMs - cursor) / 60_000);
  if (tailMin >= 20) {
    focusWindows.push({
      startIso: new Date(cursor).toISOString(),
      endIso: new Date(workEndMs).toISOString(),
      durationMinutes: tailMin,
      quality: tailMin >= minDeep ? 'deep' : 'short',
      reason:
        tailMin >= minDeep
          ? `${tailMin} min end-of-day deep work block`
          : `${tailMin} min wrap-up window`,
    });
  }

  const longestFocusWindowMinutes = focusWindows.reduce(
    (max, w) => Math.max(max, w.durationMinutes),
    0
  );
  const isFragmented = validEvents.length >= 4 && longestFocusWindowMinutes < 60;

  return {
    conflicts,
    focusWindows,
    totalMeetingMinutes,
    longestFocusWindowMinutes,
    isFragmented,
  };
}

// ─── 3. Time Tracking, Billable Earnings & CSV Export ─────────────────────────
export function deduplicateTimeEntries(entries: TimeEntryRecord[]): TimeEntryRecord[] {
  const seenSessionIds = new Set<string>();
  const seenIds = new Set<string>();
  const out: TimeEntryRecord[] = [];
  for (const entry of entries) {
    if (seenIds.has(entry.id)) continue;
    if (entry.sourceSessionId && seenSessionIds.has(entry.sourceSessionId)) continue;
    seenIds.add(entry.id);
    if (entry.sourceSessionId) seenSessionIds.add(entry.sourceSessionId);
    out.push(entry);
  }
  return out;
}

export function summarizeTimeEntries(entries: TimeEntryRecord[]) {
  const unique = deduplicateTimeEntries(entries);
  let totalMinutes = 0;
  let billableMinutes = 0;
  let estimatedEarnings = 0;
  const byProject = new Map<string, number>();

  for (const e of unique) {
    totalMinutes += e.durationMinutes;
    if (e.billable) {
      billableMinutes += e.durationMinutes;
      estimatedEarnings += (e.durationMinutes / 60) * Math.max(0, e.hourlyRate || 0);
    }
    const key = e.projectId ?? 'unassigned';
    byProject.set(key, (byProject.get(key) ?? 0) + e.durationMinutes);
  }

  return {
    entryCount: unique.length,
    totalMinutes,
    billableMinutes,
    estimatedEarnings: Math.round(estimatedEarnings * 100) / 100,
    byProject: Object.fromEntries(byProject.entries()),
  };
}

export function exportTimeEntriesCsv(
  entries: TimeEntryRecord[],
  projects: ProjectRecord[]
): string {
  const projectMap = new Map(projects.map((p) => [p.id, p.name]));
  const header = ['Date', 'Project', 'Task', 'Minutes', 'Billable', 'Hourly Rate', 'Estimated Amount', 'Notes']
    .map(escapeCsvCell)
    .join(',');
  const rows = deduplicateTimeEntries(entries).map((e) => {
    const amount = e.billable ? ((e.durationMinutes / 60) * (e.hourlyRate || 0)).toFixed(2) : '0.00';
    return [
      e.startedAt.slice(0, 10),
      e.projectId ? projectMap.get(e.projectId) ?? 'Project' : 'Unassigned',
      e.taskTitle,
      e.durationMinutes,
      e.billable ? 'Yes' : 'No',
      e.hourlyRate.toFixed(2),
      amount,
      e.notes,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

// ─── 4. Peak Energy & Context-Switch Intelligence ─────────────────────────────
export function estimatePeakEnergyHours(input: {
  sessions: Array<{ startTimeIso: string; durationMinutes: number; completed: boolean }>;
  checkIns?: EnergyCheckIn[];
}): {
  peakHour: number | null;
  peakLabel: string;
  basis: 'measured_estimate' | 'insufficient_data';
  disclaimer: string;
} {
  const buckets = new Map<number, number>();
  for (const s of input.sessions) {
    if (!s.completed || s.durationMinutes < 10) continue;
    const h = new Date(s.startTimeIso).getHours();
    buckets.set(h, (buckets.get(h) ?? 0) + s.durationMinutes);
  }
  for (const c of input.checkIns ?? []) {
    buckets.set(c.hourOfDay, (buckets.get(c.hourOfDay) ?? 0) + c.energyLevel * 12);
  }
  if (buckets.size === 0) {
    return {
      peakHour: null,
      peakLabel: 'Needs more sessions',
      basis: 'insufficient_data',
      disclaimer: 'Complete a few focus sessions or energy check-ins to estimate peak hours.',
    };
  }
  const best = Array.from(buckets.entries()).sort((a, b) => b[1] - a[1])[0];
  const h = best[0];
  const label = `${String(h).padStart(2, '0')}:00–${String((h + 2) % 24).padStart(2, '0')}:00`;
  return {
    peakHour: h,
    peakLabel: label,
    basis: 'measured_estimate',
    disclaimer: 'Behavioral estimate from your completed focus sessions and optional check-ins — not a medical assessment.',
  };
}

export function summarizeContextSwitches(input: {
  appSwitchesCount: number | null;
  longestUninterruptedMinutes: number;
  distractionMinutesLost: number | null;
}) {
  if (input.appSwitchesCount === null) {
    return {
      measured: false,
      summary: 'Enable Android Usage Access in Smart Shield to measure context switching.',
    };
  }
  return {
    measured: true,
    summary: `You switched between apps ${input.appSwitchesCount} times. Your longest uninterrupted focus period was ${input.longestUninterruptedMinutes} minutes.`,
    distractionMinutesLost: input.distractionMinutesLost,
  };
}

// ─── 5. Burnout Guard (Supportive, Non-Diagnostic) ────────────────────────────
export function evaluateBurnoutGuard(input: {
  todayWorkMinutes: number;
  dailyLimitMinutes: number;
  continuousSessionMinutes: number;
  unfinishedCarryOvers: number;
}): {
  status: 'healthy' | 'take_break' | 'wrap_up';
  message: string;
} {
  if (input.continuousSessionMinutes >= 90) {
    return {
      status: 'take_break',
      message: 'You have been in deep work for 90+ minutes. Step away for a 10-minute reset.',
    };
  }
  if (input.todayWorkMinutes >= input.dailyLimitMinutes) {
    return {
      status: 'wrap_up',
      message: `You reached your ${Math.round(input.dailyLimitMinutes / 60)}h daily work limit. Consider running your Shutdown Ritual.`,
    };
  }
  if (input.unfinishedCarryOvers >= 6) {
    return {
      status: 'take_break',
      message: 'Your queue is heavy with carry-overs. Trim to your Big 3 to protect energy.',
    };
  }
  return {
    status: 'healthy',
    message: 'Sustainable workload. Protect your deep work blocks and close on time.',
  };
}

// ─── 6. Professional Weekly Review Generator ──────────────────────────────────
export function generateWeeklyReview(input: {
  weekStartDate: string;
  totalFocusMinutes: number;
  deepWorkMinutes: number;
  bigThreeCompleted: number;
  bigThreeTotal: number;
  projectMinutes: Array<{ projectName: string; minutes: number }>;
  contextSwitches: number | null;
  meetingMinutes: number | null;
  peakLabel: string;
  lastShutdown?: ShutdownRitualRecord | null;
}) {
  const bigThreeRate =
    input.bigThreeTotal > 0 ? Math.round((input.bigThreeCompleted / input.bigThreeTotal) * 100) : null;
  const recommendations: string[] = [];
  if (bigThreeRate !== null && bigThreeRate < 60) {
    recommendations.push('Scope each Big 3 outcome to fit inside one 60–90 minute block.');
  }
  if (input.contextSwitches !== null && input.contextSwitches >= 40) {
    recommendations.push('Batch messaging apps into 2–3 scheduled check windows during work hours.');
  }
  if (input.deepWorkMinutes < 300) {
    recommendations.push('Block at least one protected 60-minute deep work window each morning.');
  }
  if (recommendations.length === 0) {
    recommendations.push('Strong execution rhythm. Protect your peak window and maintain shutdown consistency.');
  }

  return {
    weekStartDate: input.weekStartDate,
    totalFocusMinutes: input.totalFocusMinutes,
    deepWorkMinutes: input.deepWorkMinutes,
    bigThreeCompleted: input.bigThreeCompleted,
    bigThreeTotal: input.bigThreeTotal,
    bigThreeRatePercent: bigThreeRate,
    projectDistribution: [...input.projectMinutes].sort((a, b) => b.minutes - a.minutes),
    contextSwitches: input.contextSwitches,
    meetingMinutes: input.meetingMinutes,
    peakLabel: input.peakLabel,
    lastShutdownDate: input.lastShutdown?.date ?? null,
    recommendations,
  };
}
