import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

// Allow bare Node ESM tests to follow extensionless TypeScript relative imports (e.g. `./dateUtils`).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { computeProductivityScore } = await import('../utils/productivityScore.ts');
const { getFocusInsights } = await import('../utils/focusInsights.ts');
const { isHabitDueOnDate, computeHabitStreak } = await import('../utils/habitUtils.ts');
const { escapeCsvCell, buildReportCsv, buildReportHtml, buildReportJson } = await import('../utils/reportExport.ts');
const { adjustForQuietHours } = await import('../utils/reminderSchedule.ts');
const { buildProductivityReport } = await import('../utils/productivityReports.ts');

test('computeProductivityScore returns null when no user activity exists', () => {
  const emptyReport = buildProductivityReport([], [], [], 0, 7, new Date('2026-12-08T12:00:00Z'));
  const result = computeProductivityScore({
    report: emptyReport,
    dailyGoalMinutes: 120,
    tasks: [],
    habits: [],
    habitCompletions: [],
    now: new Date('2026-12-08T12:00:00Z'),
  });
  assert.equal(result.hasData, false);
  assert.equal(result.score, null);
  assert.equal(result.tier, 'No data');
});

test('computeProductivityScore weights only active factors fairly', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const sessions = [
    {
      id: 's1',
      user_id: 'u1',
      subject_id: null,
      start_time: '2026-12-08T09:00:00Z',
      end_time: '2026-12-08T11:00:00Z',
      duration_seconds: 7200,
      status: 'completed',
      session_type: 'focus',
      focus_mode: 'pomodoro',
      productivity_rating: 5,
      notes: null,
      created_at: '2026-12-08T09:00:00Z',
    },
  ];
  const dailyStats = [
    {
      id: 'd1',
      user_id: 'u1',
      stat_date: '2026-12-08',
      total_seconds: 7200,
      sessions_completed: 1,
      goal_achieved: true,
      created_at: '2026-12-08T11:00:00Z',
    },
  ];
  const tasks = [
    {
      id: 't1',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: null,
      title: 'Finish essay',
      details: null,
      due_at: null,
      priority: 2,
      estimated_minutes: 30,
      completed_at: '2026-12-08T10:00:00Z',
      sort_order: 0,
      created_at: '2026-12-08T08:00:00Z',
      updated_at: '2026-12-08T10:00:00Z',
    },
  ];
  const report = buildProductivityReport(sessions, dailyStats, [], 0, 7, now);
  const score = computeProductivityScore({
    report,
    dailyGoalMinutes: 120,
    tasks,
    habits: [],
    habitCompletions: [],
    now,
  });
  assert.equal(score.hasData, true);
  assert.ok(score.score !== null && score.score > 50 && score.score <= 100);
  assert.equal(score.factors.find((f) => f.key === 'habit_consistency')?.score, null);
  assert.equal(score.factors.find((f) => f.key === 'task_execution')?.score, 100);
});

test('getFocusInsights unlocks pattern fields once 8 sessions and 180m are logged', () => {
  const now = new Date('2026-12-08T18:00:00');
  const sessions = Array.from({ length: 8 }, (_, idx) => {
    const start = new Date(2026, 11, 1 + idx, 9, 0, 0);
    return {
      id: `s-${idx}`,
      user_id: 'u1',
      subject_id: 'sub-1',
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + 30 * 60 * 1000).toISOString(),
      duration_seconds: 1800,
      status: 'completed',
      session_type: 'focus',
      focus_mode: 'deep_work',
      productivity_rating: 4,
      notes: null,
      created_at: start.toISOString(),
    };
  });
  const subjects = [
    {
      id: 'sub-1',
      user_id: 'u1',
      name: 'Algorithms',
      color: '#176B58',
      goal_minutes_per_week: 300,
      total_seconds: 14400,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
  ];
  const interruptions = [
    { id: 'i1', user_id: 'u1', session_id: 's-0', interrupted_at: now.toISOString(), reason: 'youtube', created_at: now.toISOString() },
    { id: 'i2', user_id: 'u1', session_id: 's-1', interrupted_at: now.toISOString(), reason: 'reddit', created_at: now.toISOString() },
  ];

  const insights = getFocusInsights(sessions, now, { subjects, interruptions });
  assert.equal(insights.hasEnoughEvidence, true);
  assert.equal(insights.focusedMinutes, 240);
  assert.equal(insights.bestStartWindow, '6 AM–12 PM');
  assert.ok(insights.bestWeekday === null || typeof insights.bestWeekday === 'string');
  assert.equal(insights.topSubjectName, 'Algorithms');
  assert.equal(insights.avgInterruptionsPerSession, 0.3);
  assert.equal(insights.completionRatePercent, 100);
});

test('habit scheduling and streak calculation respect custom days and consecutive dates', () => {
  const customHabit = {
    id: 'h1',
    user_id: 'u1',
    title: 'Practice Physics',
    icon: '🧪',
    frequency: 'custom',
    days: [1, 3, 5], // Mon, Wed, Fri
    auto_metric: 'manual',
    target_value: 1,
    reminder_time: null,
    is_archived: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };
  assert.equal(isHabitDueOnDate(customHabit, new Date(2026, 11, 7, 12)), true); // Monday
  assert.equal(isHabitDueOnDate(customHabit, new Date(2026, 11, 8, 12)), false); // Tuesday

  assert.equal(computeHabitStreak(['2026-12-07', '2026-12-06', '2026-12-05'], '2026-12-08'), 3);
  assert.equal(computeHabitStreak(['2026-12-06', '2026-12-05'], '2026-12-08'), 0);
});

test('reportExport escapes CSV formulas, quotes, and HTML entities cleanly', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-12'), '-12');
  assert.equal(escapeCsvCell('Math, "Calculus"'), '"Math, ""Calculus"""');

  const now = new Date('2026-12-08T12:00:00Z');
  const report = buildProductivityReport([], [], [], 0, 7, now);
  const insights = getFocusInsights([], now);
  const payload = {
    range: 7,
    generatedAt: now,
    report,
    focusInsights: insights,
    productivityScore: null,
    subjects: [],
    sessions: [],
    interruptionCount: 0,
  };
  const csv = buildReportCsv(payload);
  assert.match(csv, /Focus Productivity Report/);
  const json = JSON.parse(buildReportJson(payload));
  assert.equal(json.range, 'Last 7 days');

  payload.report.subjectSeconds = [{ id: 's1', name: '<script>alert(1)</script>', sessions: 1, seconds: 600 }];
  const html = buildReportHtml(payload);
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;'));
});

test('adjustForQuietHours defers overnight reminder notifications until quietEnd', () => {
  const lateNight = new Date(2026, 11, 8, 23, 30, 0, 0);
  const shiftedLate = adjustForQuietHours(lateNight, true, '22:00', '07:00');
  assert.equal(shiftedLate.getDate(), 9);
  assert.equal(shiftedLate.getHours(), 7);
  assert.equal(shiftedLate.getMinutes(), 0);

  const earlyMorning = new Date(2026, 11, 9, 5, 15, 0, 0);
  const shiftedMorning = adjustForQuietHours(earlyMorning, true, '22:00', '07:00');
  assert.equal(shiftedMorning.getDate(), 9);
  assert.equal(shiftedMorning.getHours(), 7);

  const afternoon = new Date(2026, 11, 9, 14, 0, 0, 0);
  const unchanged = adjustForQuietHours(afternoon, true, '22:00', '07:00');
  assert.equal(unchanged.getHours(), 14);
});
