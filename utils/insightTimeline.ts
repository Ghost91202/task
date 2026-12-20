import { toLocalDateKey } from './dateUtils';
import type { ProductivityReport, ReportRange } from './productivityReports';
import type { FocusSession } from '../types';

export function insightTimeline(report: ProductivityReport, range: ReportRange, now: Date) {
  const byDate = new Map(report.dailyFocusSeconds.map((d) => [d.date, d.seconds]));
  const day = (offset: number) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    const key = toLocalDateKey(date);
    return {
      date: key,
      seconds: byDate.get(key) ?? 0,
      label: date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
    };
  };
  const recent = Array.from({ length: range === 'all' ? 84 : range }, (_, i) =>
    day(i - (range === 'all' ? 84 : range) + 1),
  );
  const bars: { key: string; label: string; caption: string; seconds: number }[] = [];
  if (range === 'all' || range === 365) {
    // Collapse long histories into years without dropping earlier activity.
    const first = range===365 ? recent[0].date : report.dailyFocusSeconds[0]?.date ?? toLocalDateKey(now);
    const startMonth = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)) - 1;
    const endMonth = now.getFullYear() * 12 + now.getMonth();
    const yearly = range === 'all' && endMonth - startMonth >= 12;
    const totals = new Map<string, number>();
    for (const item of report.dailyFocusSeconds) {
      const key = item.date.slice(0, yearly ? 4 : 7);
      totals.set(key, (totals.get(key) ?? 0) + item.seconds);
    }
    for (
      let i = yearly ? Math.floor(startMonth / 12) : startMonth;
      i <= (yearly ? now.getFullYear() : endMonth);
      i++
    ) {
      const date = new Date(Math.floor(i / 12), i % 12, 1, 12);
      const key = yearly ? String(i) : toLocalDateKey(date).slice(0, 7);
      bars.push({
        key,
        label: yearly ? key : date.toLocaleDateString(undefined, { month: 'short' }),
        caption: yearly ? key : date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        seconds: totals.get(key) ?? 0,
      });
    }
  } else {
    const step = range <= 7 ? 1 : range === 30 ? 5 : 15;
    for (let i = 0; i < recent.length; i += step) {
      const chunk = recent.slice(i, i + step);
      const first = chunk[0],
        last = chunk[chunk.length - 1];
      bars.push({
        key: first.date,
        label: step === 1 ? first.weekday : first.label,
        caption: step === 1 ? first.label : first.label + ' – ' + last.label,
        seconds: chunk.reduce((n, d) => n + d.seconds, 0),
      });
    }
  }
  return { recent, bars };
}

export function historyMatches(
  session: FocusSession,
  subjectName: string,
  query: string,
  subject: string | null,
) {
  return (
    session.status === 'completed' &&
    session.session_type !== 'break' &&
    (!subject || subject === (session.subject_id ?? 'unassigned')) &&
    [subjectName, session.notes, session.focus_mode, toLocalDateKey(session.start_time)].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase()),
    )
  );
}

export function focusDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return s ? s + 's' : '0m';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm' + (s % 60 ? ' ' + (s % 60) + 's' : '');
  return Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}
