import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  HORIZON_TEMPLATES,
  addDaysIso,
  computeHorizonTaskProgress,
  computeObjectiveRollupPercent,
  daysBetweenInclusive,
  distributeTaskWorkload,
  expandRecurrenceWindow,
  getMonthGridDates,
  getWeekDates,
  isLeapYear,
  isTaskActiveOnDate,
  parseIsoDate,
  recordFocusExecutionOnTaskAndBlock,
  rescheduleMissedBlock,
} = await import('../utils/horizonEngine.ts');

function makeTask(overrides = {}) {
  return {
    id: 't1',
    userId: 'u1',
    title: 'Build auth module',
    description: '',
    persona: 'professional',
    projectOrSubjectId: null,
    parentObjectiveId: null,
    priority: 'high',
    scheduleType: 'multi_day',
    startDate: '2026-01-05',
    endDate: '2026-01-12',
    specificDates: [],
    recurrence: null,
    recurrenceExceptions: [],
    schedulingStrategy: 'balanced',
    workingDays: [1, 2, 3, 4, 5],
    estimatedMinutes: 480,
    actualMinutes: 0,
    minSessionMinutes: 30,
    maxSessionMinutes: 120,
    completionMode: 'manual',
    milestones: [],
    checklist: [],
    labels: [],
    completed: false,
    archived: false,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

test('date helpers handle leap years, Feb 29, cross-year transitions & invalid ranges', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2026), false);
  assert.ok(parseIsoDate('2024-02-29'));
  assert.equal(parseIsoDate('2026-02-29'), null);
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetweenInclusive('2026-12-30', '2027-01-02'), 4);
  assert.equal(daysBetweenInclusive('2026-01-10', '2026-01-05'), 0);
  assert.equal(getMonthGridDates(2026, 1, 1).length, 42);
  assert.equal(getWeekDates('2026-12-20', 0)[0], '2026-12-20'); // Sunday start
  assert.equal(getWeekDates('2026-12-20', 1)[0], '2026-12-14'); // Monday start
});

test('multi-day & specific-date tasks stay active across dates as single canonical records', () => {
  const multi = makeTask({ startDate: '2026-12-28', endDate: '2027-01-05' });
  assert.equal(isTaskActiveOnDate(multi, '2026-12-28'), true);
  assert.equal(isTaskActiveOnDate(multi, '2026-12-31'), true);
  assert.equal(isTaskActiveOnDate(multi, '2027-01-01'), true);
  assert.equal(isTaskActiveOnDate(multi, '2027-01-06'), false);

  const specific = makeTask({
    scheduleType: 'specific_dates',
    specificDates: ['2026-01-05', '2026-01-08', '2026-01-12'],
  });
  assert.equal(isTaskActiveOnDate(specific, '2026-01-05'), true);
  assert.equal(isTaskActiveOnDate(specific, '2026-01-06'), false);
  assert.equal(isTaskActiveOnDate(specific, '2026-01-12'), true);
});

test('rolling recurrence expander respects skip/reschedule exceptions & occurrence caps', () => {
  const dates = expandRecurrenceWindow(
    {
      frequency: 'daily',
      interval: 1,
      weekdays: [],
      startDate: '2026-01-01',
      endType: 'after_count',
      maxOccurrences: 5,
      timezone: 'UTC',
    },
    '2026-01-01',
    '2026-01-31',
    [
      { date: '2026-01-02', action: 'skipped' },
      { date: '2026-01-03', action: 'rescheduled', movedToDate: '2026-01-10' },
    ]
  );
  assert.equal(dates.includes('2026-01-02'), false);
  assert.equal(dates.includes('2026-01-10'), true);
  assert.equal(dates.includes('2026-01-06'), false); // capped at 5 occurrences
});

test('workload distribution: 30h across 20 working days and honest shortfall reporting', () => {
  const feasible = distributeTaskWorkload({
    task: makeTask({
      startDate: '2026-01-05',
      endDate: '2026-01-30', // 20 weekdays
      estimatedMinutes: 1800, // 30 hours
      workingDays: [1, 2, 3, 4, 5],
      minSessionMinutes: 30,
      maxSessionMinutes: 120,
    }),
    dailyCapacityMinutes: 120,
    strategy: 'balanced',
  });
  assert.equal(feasible.isValidRange, true);
  assert.equal(feasible.isFeasible, true);
  assert.equal(feasible.scheduledMinutes, 1800);
  assert.equal(feasible.proposedBlocks.length, 20);
  assert.equal(feasible.proposedBlocks[0].durationMinutes, 90);

  // Only 20h capacity available for 30h work -> 10h shortfall honestly reported
  const tight = distributeTaskWorkload({
    task: makeTask({
      startDate: '2026-01-05',
      endDate: '2026-01-30',
      estimatedMinutes: 1800,
      workingDays: [1, 2, 3, 4, 5],
    }),
    dailyCapacityMinutes: 60,
    strategy: 'balanced',
  });
  assert.equal(tight.isFeasible, false);
  assert.equal(tight.shortfallMinutes, 600);
  assert.match(tight.summary, /shortfall/i);

  // Invalid date range rejected safely
  const invalid = distributeTaskWorkload({
    task: makeTask({ startDate: '2026-01-15', endDate: '2026-01-05' }),
    dailyCapacityMinutes: 120,
  });
  assert.equal(invalid.isValidRange, false);
});

test('completing a block never completes parent task; actual time never capped; locked blocks protected', () => {
  const task = makeTask({ estimatedMinutes: 120, actualMinutes: 90, completionMode: 'manual' });
  const block = {
    id: 'b1',
    userId: 'u1',
    taskId: 't1',
    title: 'Block 1',
    date: '2026-01-05',
    startTime: null,
    durationMinutes: 60,
    locked: false,
    completed: false,
    missed: false,
    skipped: false,
    actualMinutesLogged: 0,
    createdAt: '',
    updatedAt: '',
  };
  const res = recordFocusExecutionOnTaskAndBlock({
    task,
    block,
    actualMinutes: 60,
    markBlockDone: true,
  });
  assert.equal(res.block.completed, true);
  assert.equal(res.task.completed, false); // never auto-completed!
  assert.equal(res.task.actualMinutes, 150); // never capped at 120!
  assert.equal(res.suggestReviseEstimate, true);

  const lockedBlock = { ...block, id: 'b_lock', locked: true, date: '2026-01-05' };
  const moved = rescheduleMissedBlock({ blocks: [lockedBlock, block], blockId: 'b_lock', targetDate: '2026-01-09' });
  assert.equal(moved.find((x) => x.id === 'b_lock').date, '2026-01-05');
});

test('completion modes, hierarchical rollup & built-in templates work cleanly', () => {
  const msTask = makeTask({
    completionMode: 'milestones',
    milestones: [
      { id: 'm1', title: 'M1', dueDate: null, completed: true },
      { id: 'm2', title: 'M2', dueDate: null, completed: false },
    ],
  });
  assert.equal(computeHorizonTaskProgress(msTask).completionPercent, 50);

  const objs = [
    { id: 'yr', userId: 'u1', horizon: 'year', parentId: null, title: 'Year', description: '', startDate: '2026-01-01', endDate: '2026-12-31', targetFocusMinutes: 0, manualProgressPercent: null, persona: 'professional', projectOrSubjectId: null, completed: false, createdAt: '', updatedAt: '' },
    { id: 'q1', userId: 'u1', horizon: 'quarter', parentId: 'yr', title: 'Q1', description: '', startDate: '2026-01-01', endDate: '2026-03-31', targetFocusMinutes: 0, manualProgressPercent: null, persona: 'professional', projectOrSubjectId: null, completed: false, createdAt: '', updatedAt: '' },
  ];
  assert.equal(computeObjectiveRollupPercent('yr', objs, [{ ...msTask, parentObjectiveId: 'q1' }]), 50);
  assert.ok(HORIZON_TEMPLATES.some((t) => t.persona === 'student'));
  assert.ok(HORIZON_TEMPLATES.some((t) => t.persona === 'professional'));
});
