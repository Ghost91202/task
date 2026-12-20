import type { FocusSession, Subject } from '../types';
import type { FocusInsights } from './focusInsights';
import type { ProductivityReport, ReportRange } from './productivityReports';
import type { ProductivityScoreResult } from './productivityScore';

export type ReportExportFormat = 'csv' | 'json' | 'pdf';

export interface ReportExportPayload {
  range: ReportRange;
  generatedAt: Date;
  report: ProductivityReport;
  focusInsights: FocusInsights;
  productivityScore: ProductivityScoreResult | null;
  subjects: Subject[];
  sessions: FocusSession[];
  interruptionCount: number;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '');
  if (/^[=+@\t]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str))) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(',');
}

function rangeLabel(range: ReportRange): string {
  return range === 1 ? 'Today' : range === 'all' ? 'All time' : `Last ${range} days`;
}

export function buildReportCsv(payload: ReportExportPayload): string {
  const { report, focusInsights, productivityScore, subjects, sessions, interruptionCount, range, generatedAt } = payload;
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  const lines: string[] = [
    csvRow(['Focus Productivity Report']),
    csvRow(['Generated At', generatedAt.toISOString()]),
    csvRow(['Range', rangeLabel(range)]),
    csvRow(['Focused Seconds', report.focusSeconds]),
    csvRow(['Focused Minutes', Math.round(report.focusSeconds / 60)]),
    csvRow(['Completed Sessions', report.completedSessions]),
    csvRow(['Completion Rate %', report.completionRate ?? 'N/A']),
    csvRow(['Consistency %', report.consistencyPercent]),
    csvRow(['Active Days', report.activeDays]),
    csvRow(['Goal Days Met', report.goalDays > 0 ? `${report.achievedGoalDays}/${report.goalDays}` : 'N/A']),
    csvRow(['Interruptions', interruptionCount]),
    csvRow(['Productivity Score', productivityScore?.score ?? 'N/A']),
    csvRow(['Peak Focus Window', focusInsights.bestStartWindow ?? 'Needs 8 sessions & 180m']),
    '',
    csvRow(['Subject', 'Sessions', 'Minutes']),
    ...report.subjectSeconds.map((item) =>
      csvRow([item.name, item.sessions, Math.round(item.seconds / 60)])
    ),
    '',
    csvRow(['Session Start', 'Subject', 'Mode', 'Status', 'Duration Minutes', 'Rating', 'Duration Seconds']),
    ...sessions.map((session) =>
      csvRow([
        session.start_time,
        session.subject_id ? (subjectMap.get(session.subject_id) ?? 'General') : 'General',
        session.focus_mode,
        session.status,
        Math.round((session.duration_seconds ?? 0) / 60),
        session.productivity_rating ?? '',
        session.duration_seconds ?? 0,
      ])
    ),
  ];
  return lines.join('\n');
}

export function buildReportJson(payload: ReportExportPayload): string {
  const { report, focusInsights, productivityScore, subjects, sessions, interruptionCount, range, generatedAt } = payload;
  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));
  return JSON.stringify(
    {
      generatedAt: generatedAt.toISOString(),
      range: rangeLabel(range),
      summary: {
        focusSeconds: report.focusSeconds,
        focusedMinutes: Math.round(report.focusSeconds / 60),
        completedSessions: report.completedSessions,
        terminalSessions: report.terminalSessions,
        completionRatePercent: report.completionRate,
        consistencyPercent: report.consistencyPercent,
        activeDays: report.activeDays,
        goalDays: report.goalDays,
        achievedGoalDays: report.achievedGoalDays,
        interruptionCount,
      },
      productivityScore,
      focusInsights,
      subjects: report.subjectSeconds.map((item) => ({
        name: item.name,
        sessions: item.sessions,
        minutes: Math.round(item.seconds / 60),
      })),
      dailyFocusSeconds: report.dailyFocusSeconds,
      recentSessions: sessions.map((session) => ({
        id: session.id,
        startTime: session.start_time,
        subject: session.subject_id ? (subjectMap.get(session.subject_id) ?? 'General') : 'General',
        focusMode: session.focus_mode,
        status: session.status,
        durationSeconds: session.duration_seconds ?? 0,
        durationMinutes: Math.round((session.duration_seconds ?? 0) / 60),
        rating: session.productivity_rating,
      })),
    },
    null,
    2
  );
}

export function buildReportHtml(payload: ReportExportPayload): string {
  const { report, focusInsights, productivityScore, interruptionCount, range, generatedAt } = payload;
  const focusedMinutes = Math.floor(report.focusSeconds / 60);
  const subjectRows = report.subjectSeconds.length > 0
    ? report.subjectSeconds
      .map(
        (item) =>
          `<tr><td>${escapeHtml(item.name)}</td><td>${item.sessions}</td><td>${Math.round(item.seconds / 60)} min</td></tr>`
      )
      .join('')
    : '<tr><td colspan="3">No subject-tagged sessions in this range.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Focus Productivity Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #172B35; padding: 28px; line-height: 1.45; }
    h1 { color: #176B58; margin: 0 0 6px; font-size: 24px; }
    .meta { color: #526660; font-size: 13px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 20px; }
    .card { border: 1px solid #DDE7E2; border-radius: 12px; padding: 12px 14px; background: #F4F7F5; }
    .label { font-size: 11px; color: #526660; text-transform: uppercase; letter-spacing: 0.4px; }
    .val { font-size: 20px; font-weight: 700; margin-top: 4px; color: #172B35; }
    h2 { font-size: 16px; margin: 20px 0 8px; color: #172B35; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #DDE7E2; font-size: 13px; }
    th { background: #E9F0ED; font-weight: 600; }
  </style>
</head>
<body>
  <h1>Focus Productivity Report</h1>
  <div class="meta">${escapeHtml(rangeLabel(range))} · Generated ${escapeHtml(generatedAt.toLocaleString())}</div>
  <div class="grid">
    <div class="card"><div class="label">Focused Time</div><div class="val">${focusedMinutes} min ${report.focusSeconds % 60} sec</div></div>
    <div class="card"><div class="label">Completed Sessions</div><div class="val">${report.completedSessions}</div></div>
    <div class="card"><div class="label">Completion Rate</div><div class="val">${report.completionRate !== null ? `${report.completionRate}%` : '—'}</div></div>
    <div class="card"><div class="label">Productivity Score</div><div class="val">${productivityScore?.score !== null && productivityScore?.score !== undefined ? `${productivityScore.score}/100 (${escapeHtml(productivityScore.tier)})` : '—'}</div></div>
    <div class="card"><div class="label">Goal Days Met</div><div class="val">${report.goalDays > 0 ? `${report.achievedGoalDays}/${report.goalDays}` : '—'}</div></div>
    <div class="card"><div class="label">Interruptions</div><div class="val">${interruptionCount}</div></div>
  </div>
  <h2>Focus DNA</h2>
  <p>Best window: <strong>${escapeHtml(focusInsights.bestStartWindow ?? 'Needs 8 sessions & 180 min')}</strong> · Best day: <strong>${escapeHtml(focusInsights.bestWeekday ?? 'Pending')}</strong> · Top subject: <strong>${escapeHtml(focusInsights.topSubjectName ?? 'General')}</strong></p>
  <h2>Subject Breakdown</h2>
  <table>
    <thead><tr><th>Subject</th><th>Sessions</th><th>Time</th></tr></thead>
    <tbody>${subjectRows}</tbody>
  </table>
</body>
</html>`;
}

function triggerWebDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportProductivityReport(
  format: ReportExportFormat,
  payload: ReportExportPayload
): Promise<{ ok: boolean; message: string }> {
  const { Platform, Share } = await import('react-native');
  const dateStamp = payload.generatedAt.toISOString().slice(0, 10);

  if (format === 'csv') {
    const csv = buildReportCsv(payload);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      triggerWebDownload(`focus-report-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8');
      return { ok: true, message: `Downloaded focus-report-${dateStamp}.csv` };
    }
    await Share.share({ title: `Focus Report (${dateStamp})`, message: csv });
    return { ok: true, message: 'CSV report ready to share.' };
  }

  if (format === 'json') {
    const json = buildReportJson(payload);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      triggerWebDownload(`focus-report-${dateStamp}.json`, json, 'application/json;charset=utf-8');
      return { ok: true, message: `Downloaded focus-report-${dateStamp}.json` };
    }
    await Share.share({ title: `Focus Report (${dateStamp})`, message: json });
    return { ok: true, message: 'JSON report ready to share.' };
  }

  const html = buildReportHtml(payload);
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    triggerWebDownload(`focus-report-${dateStamp}.html`, html, 'text/html;charset=utf-8');
    return { ok: true, message: 'Downloaded printable HTML report (open and print to save PDF).' };
  }

  const Print = await import('expo-print');
  const Sharing = await import('expo-sharing');
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Export Productivity Report',
    });
    return { ok: true, message: 'PDF report generated.' };
  }
  await Share.share({ title: `Focus Report (${dateStamp})`, url: uri, message: `Focus Report (${dateStamp})` });
  return { ok: true, message: 'PDF report generated.' };
}
