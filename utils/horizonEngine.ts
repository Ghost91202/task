// Project Horizon 1.0 — Multi-Horizon Planning & Intelligent Scheduling Engine
// Pure, deterministic, offline-first scheduling algorithms (no paid AI required).
// Handles leap years, Feb 29, cross-month/year ranges, custom week start,
// rolling recurrence expansion, adaptive rescheduling & honest capacity checks.

import type {
  HorizonObjective,
  HorizonTask,
  HorizonTemplate,
  RecurrenceRule,
  ScheduledFocusBlock,
  SchedulingStrategy,
  WorkloadDistributionResult,
} from '../types/horizon';

const DAY_MS = 86_400_000;

// ─── 1. Safe Calendar Date Helpers (UTC noon avoids DST drift) ────────────────
export function parseIsoDate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const dt = parseIsoDate(dateStr);
  if (!dt) return dateStr;
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatIsoDate(dt);
}

export function daysBetweenInclusive(startDate: string, endDate: string): number {
  const s = parseIsoDate(startDate);
  const e = parseIsoDate(endDate);
  if (!s || !e || e < s) return 0;
  return Math.floor((e.getTime() - s.getTime()) / DAY_MS) + 1;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getMonthGridDates(year: number, monthZeroIndexed: number, weekStartDay = 1): string[] {
  const first = new Date(Date.UTC(year, monthZeroIndexed, 1, 12, 0, 0));
  const offset = (first.getUTCDay() - weekStartDay + 7) % 7;
  const start = new Date(first);
  start.setUTCDate(start.getUTCDate() - offset);
  const dates: string[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(start);
    cur.setUTCDate(start.getUTCDate() + i);
    dates.push(formatIsoDate(cur));
  }
  return dates;
}

export function getWeekDates(anchorDate: string, weekStartDay = 1): string[] {
  const dt = parseIsoDate(anchorDate);
  if (!dt) return [];
  const offset = (dt.getUTCDay() - weekStartDay + 7) % 7;
  const start = new Date(dt);
  start.setUTCDate(start.getUTCDate() - offset);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    return formatIsoDate(d);
  });
}

// ─── 2. Active-Date Check (multi-day tasks NEVER vanish after midnight) ───────
export function isTaskActiveOnDate(task: HorizonTask, dateStr: string): boolean {
  if (task.archived) return false;
  if (task.scheduleType === 'specific_dates') {
    return task.specificDates.includes(dateStr);
  }
  if (task.scheduleType === 'recurring' && task.recurrence) {
    const expanded = expandRecurrenceWindow(task.recurrence, dateStr, dateStr, task.recurrenceExceptions);
    return expanded.includes(dateStr);
  }
  if (task.scheduleType === 'flexible') {
    return !task.completed && (!task.endDate || dateStr <= task.endDate);
  }
  return dateStr >= task.startDate && dateStr <= task.endDate;
}

// ─── 3. Rolling Recurrence Expander (bounded window, handles leap years) ──────
export function expandRecurrenceWindow(
  rule: RecurrenceRule,
  windowStart: string,
  windowEnd: string,
  exceptions: { date: string; action: string; movedToDate?: string | null }[] = [],
  hardCap = 366
): string[] {
  if (rule.paused) return [];
  const start = parseIsoDate(rule.startDate);
  const wStart = parseIsoDate(windowStart);
  const wEnd = parseIsoDate(windowEnd);
  if (!start || !wStart || !wEnd || wEnd < wStart) return [];

  const endLimit =
    rule.endType === 'on_date' && rule.endDate ? parseIsoDate(rule.endDate) : null;
  const skipped = new Set(exceptions.filter((e) => e.action === 'skipped').map((e) => e.date));
  const movedDates = exceptions
    .filter((e) => e.action === 'rescheduled' && e.movedToDate)
    .map((e) => e.movedToDate as string)
    .filter((d) => d >= windowStart && d <= windowEnd);

  const results = new Set<string>(movedDates);
  const interval = Math.max(1, rule.interval || 1);
  let totalGenerated = 0;

  const maxDate = endLimit && endLimit < wEnd ? endLimit : wEnd;
  const cur = new Date(start);
  let guard = 0;

  while (cur <= maxDate && guard++ < 5000 && results.size < hardCap) {
    const iso = formatIsoDate(cur);
    const dow = cur.getUTCDay();
    const diffDays = Math.floor((cur.getTime() - start.getTime()) / DAY_MS);
    const diffWeeks = Math.floor(diffDays / 7);

    let matches = false;
    switch (rule.frequency) {
      case 'daily':
        matches = true;
        break;
      case 'weekdays':
        matches = dow >= 1 && dow <= 5;
        break;
      case 'weekends':
        matches = dow === 0 || dow === 6;
        break;
      case 'weekly':
        matches = dow === start.getUTCDay();
        break;
      case 'every_n_days':
        matches = diffDays % interval === 0;
        break;
      case 'every_n_weeks':
        matches = dow === start.getUTCDay() && diffWeeks % interval === 0;
        break;
      case 'monthly':
        matches = cur.getUTCDate() === start.getUTCDate();
        break;
      case 'yearly':
        matches =
          cur.getUTCMonth() === start.getUTCMonth() &&
          cur.getUTCDate() === start.getUTCDate();
        break;
      case 'custom_weekdays':
        matches = rule.weekdays.includes(dow);
        break;
    }

    if (matches) {
      totalGenerated++;
      if (rule.endType === 'after_count' && rule.maxOccurrences && totalGenerated > rule.maxOccurrences) {
        break;
      }
      if (cur >= wStart && !skipped.has(iso)) {
        results.add(iso);
      }
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return Array.from(results).sort();
}

// ─── 4. Intelligent Workload Distribution Engine ──────────────────────────────
export function distributeTaskWorkload(input: {
  task: HorizonTask;
  dailyCapacityMinutes: number;
  existingBlocks?: ScheduledFocusBlock[];
  strategy?: SchedulingStrategy;
}): WorkloadDistributionResult {
  const { task } = input;
  const strategy = input.strategy ?? task.schedulingStrategy ?? 'balanced';
  const remainingMinutes = Math.max(0, task.estimatedMinutes - task.actualMinutes);
  const workingDaysSet = new Set(
    task.workingDays.length > 0 ? task.workingDays : [1, 2, 3, 4, 5]
  );

  // Validate date range
  const sDate = parseIsoDate(task.startDate);
  const eDate = parseIsoDate(task.endDate);
  if (!sDate || !eDate || eDate < sDate) {
    return {
      taskId: task.id,
      isValidRange: false,
      isFeasible: false,
      availableDays: 0,
      totalRequiredMinutes: remainingMinutes,
      totalCapacityMinutes: 0,
      scheduledMinutes: 0,
      unscheduledMinutes: remainingMinutes,
      shortfallMinutes: remainingMinutes,
      proposedBlocks: [],
      dailyWorkload: {},
      overloadedDates: [],
      summary: 'Invalid date range: end date must be on or after start date.',
      suggestions: ['Choose a valid start and end date before distributing workload.'],
    };
  }

  // Gather candidate dates
  let candidateDates: string[] = [];
  if (task.scheduleType === 'specific_dates') {
    candidateDates = [...new Set(task.specificDates)].sort();
  } else {
    const totalDays = Math.min(366, daysBetweenInclusive(task.startDate, task.endDate));
    for (let i = 0; i < totalDays; i++) {
      const iso = addDaysIso(task.startDate, i);
      const dt = parseIsoDate(iso);
      if (dt && workingDaysSet.has(dt.getUTCDay())) candidateDates.push(iso);
    }
  }

  const dailyWorkload: Record<string, number> = {};
  for (const b of input.existingBlocks ?? []) {
    if (b.skipped || b.completed) continue;
    dailyWorkload[b.date] = (dailyWorkload[b.date] ?? 0) + b.durationMinutes;
  }

  const availableCapPerDay = Math.max(15, input.dailyCapacityMinutes);
  let totalCapacityMinutes = 0;
  for (const d of candidateDates) {
    totalCapacityMinutes += Math.max(0, availableCapPerDay - (dailyWorkload[d] ?? 0));
  }

  if (strategy === 'manual' || candidateDates.length === 0 || remainingMinutes === 0) {
    return {
      taskId: task.id,
      isValidRange: true,
      isFeasible: remainingMinutes <= totalCapacityMinutes,
      availableDays: candidateDates.length,
      totalRequiredMinutes: remainingMinutes,
      totalCapacityMinutes,
      scheduledMinutes: 0,
      unscheduledMinutes: remainingMinutes,
      shortfallMinutes: Math.max(0, remainingMinutes - totalCapacityMinutes),
      proposedBlocks: [],
      dailyWorkload,
      overloadedDates: [],
      summary:
        remainingMinutes === 0
          ? 'All estimated effort has already been logged.'
          : 'Manual scheduling selected — assign focus blocks directly to days.',
      suggestions: [],
    };
  }

  const proposedBlocks: ScheduledFocusBlock[] = [];
  let remaining = remainingMinutes;
  const minBlock = Math.max(15, task.minSessionMinutes || 25);
  const maxBlock = Math.max(minBlock, task.maxSessionMinutes || 120);
  const evenShare = Math.ceil(remainingMinutes / candidateDates.length);
  const nowIso = new Date().toISOString();

  for (const date of candidateDates) {
    if (remaining <= 0) break;
    const used = dailyWorkload[date] ?? 0;
    const free = Math.max(0, availableCapPerDay - used);
    if (free < minBlock && remaining >= minBlock) continue;

    let target = evenShare;
    if (strategy === 'front_loaded' || strategy === 'deadline_first') {
      target = maxBlock;
    } else if (strategy === 'availability_aware') {
      target = Math.min(maxBlock, free);
    }

    const chunk = Math.min(remaining, Math.min(free, Math.min(maxBlock, Math.max(minBlock, target))));
    if (chunk <= 0) continue;

    proposedBlocks.push({
      id: `hblock_${task.id}_${date}`,
      userId: task.userId,
      taskId: task.id,
      title: task.title,
      date,
      startTime: task.preferredTimeSlot === 'morning' ? '09:00' : task.preferredTimeSlot === 'evening' ? '19:00' : null,
      durationMinutes: chunk,
      locked: false,
      completed: false,
      missed: false,
      skipped: false,
      actualMinutesLogged: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    dailyWorkload[date] = used + chunk;
    remaining -= chunk;
  }

  const scheduledMinutes = remainingMinutes - remaining;
  const shortfallMinutes = Math.max(0, remaining);
  const isFeasible = shortfallMinutes === 0;
  const overloadedDates = Object.entries(dailyWorkload)
    .filter(([, mins]) => mins > availableCapPerDay)
    .map(([d]) => d);

  const suggestions: string[] = [];
  if (!isFeasible) {
    suggestions.push(`Shortfall of ${shortfallMinutes} min (${(shortfallMinutes / 60).toFixed(1)}h). Extend deadline or add working days.`);
    suggestions.push('Alternatively, reduce task scope or lower non-critical commitments.');
  }

  return {
    taskId: task.id,
    isValidRange: true,
    isFeasible,
    availableDays: candidateDates.length,
    totalRequiredMinutes: remainingMinutes,
    totalCapacityMinutes,
    scheduledMinutes,
    unscheduledMinutes: remaining,
    shortfallMinutes,
    proposedBlocks,
    dailyWorkload,
    overloadedDates,
    summary: isFeasible
      ? `Distributed ${(scheduledMinutes / 60).toFixed(1)}h across ${proposedBlocks.length} focus block${proposedBlocks.length === 1 ? '' : 's'} (~${Math.round(scheduledMinutes / Math.max(1, proposedBlocks.length))}m/day).`
      : `Capacity shortfall: ${(shortfallMinutes / 60).toFixed(1)}h could not fit inside ${(totalCapacityMinutes / 60).toFixed(1)}h available capacity.`,
    suggestions,
  };
}

// ─── 5. Adaptive Rescheduling (never modifies locked/completed blocks!) ────────
export function rescheduleMissedBlock(input: {
  blocks: ScheduledFocusBlock[];
  blockId: string;
  targetDate: string;
}): ScheduledFocusBlock[] {
  const nowIso = new Date().toISOString();
  return input.blocks.map((b) => {
    if (b.id !== input.blockId) return b;
    if (b.locked || b.completed) return b; // preserve locked & completed history!
    return {
      ...b,
      date: input.targetDate,
      missed: false,
      skipped: false,
      updatedAt: nowIso,
    };
  });
}

// ─── 6. Task Completion Calculator (NEVER infers % solely from elapsed time!) ──
export function computeHorizonTaskProgress(task: HorizonTask): {
  completionPercent: number;
  timePercent: number;
  estimateExceeded: boolean;
} {
  const timePercent =
    task.estimatedMinutes > 0
      ? Math.round((task.actualMinutes / task.estimatedMinutes) * 100)
      : 0;
  const estimateExceeded = task.estimatedMinutes > 0 && task.actualMinutes > task.estimatedMinutes;

  let completionPercent = task.completed ? 100 : 0;
  if (!task.completed) {
    switch (task.completionMode) {
      case 'checklist':
        completionPercent =
          task.checklist.length > 0
            ? Math.round((task.checklist.filter((c) => c.done).length / task.checklist.length) * 100)
            : 0;
        break;
      case 'milestones':
        completionPercent =
          task.milestones.length > 0
            ? Math.round((task.milestones.filter((m) => m.completed).length / task.milestones.length) * 100)
            : 0;
        break;
      case 'quantity':
        completionPercent =
          (task.quantityTarget ?? 0) > 0
            ? Math.min(100, Math.round(((task.quantityDone ?? 0) / (task.quantityTarget ?? 1)) * 100))
            : 0;
        break;
      case 'time_target':
        completionPercent = Math.min(100, timePercent);
        break;
      case 'manual':
      default:
        completionPercent = task.completed ? 100 : 0;
    }
  }

  return { completionPercent, timePercent, estimateExceeded };
}

/**
 * Records actual session time onto canonical task & optional block.
 * Never caps actual duration at estimate; never auto-completes parent task!
 */
export function recordFocusExecutionOnTaskAndBlock(input: {
  task: HorizonTask;
  block?: ScheduledFocusBlock | null;
  actualMinutes: number;
  markBlockDone?: boolean;
}): { task: HorizonTask; block: ScheduledFocusBlock | null; suggestReviseEstimate: boolean } {
  const safeMins = Math.max(1, Math.round(input.actualMinutes));
  const nowIso = new Date().toISOString();
  const nextActual = input.task.actualMinutes + safeMins;
  const updatedTask: HorizonTask = {
    ...input.task,
    actualMinutes: nextActual,
    updatedAt: nowIso,
  };
  const updatedBlock = input.block
    ? {
        ...input.block,
        actualMinutesLogged: input.block.actualMinutesLogged + safeMins,
        completed: input.markBlockDone ?? input.block.completed,
        missed: false,
        updatedAt: nowIso,
      }
    : null;
  return {
    task: updatedTask,
    block: updatedBlock,
    suggestReviseEstimate: updatedTask.estimatedMinutes > 0 && nextActual > updatedTask.estimatedMinutes,
  };
}

// ─── 7. Hierarchical Objective Progress Rollup (zero double counting) ─────────
export function computeObjectiveRollupPercent(
  objectiveId: string,
  allObjectives: HorizonObjective[],
  allTasks: HorizonTask[]
): number {
  const self = allObjectives.find((o) => o.id === objectiveId);
  if (!self) return 0;
  if (self.completed) return 100;

  const childObjectives = allObjectives.filter((o) => o.parentId === objectiveId);
  const directTasks = allTasks.filter((t) => !t.archived && t.parentObjectiveId === objectiveId);

  const scores: number[] = [];
  for (const child of childObjectives) {
    scores.push(computeObjectiveRollupPercent(child.id, allObjectives, allTasks));
  }
  for (const task of directTasks) {
    scores.push(computeHorizonTaskProgress(task).completionPercent);
  }
  if (scores.length === 0) return self.manualProgressPercent ?? 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

// ─── 8. Built-in Multi-Horizon Planning Templates ─────────────────────────────
export const HORIZON_TEMPLATES: HorizonTemplate[] = [
  {
    id: 'student_30d_exam',
    name: '30-Day Exam Preparation',
    persona: 'student',
    durationDays: 30,
    description: 'Syllabus completion, revision cycle, mock tests & final review.',
    objectiveTitle: 'Ace upcoming exam in 30 days',
    tasks: [
      { title: 'Complete remaining high-priority syllabus', estimatedMinutes: 900, offsetStartDay: 0, offsetEndDay: 14, priority: 'critical', milestones: ['Core units', 'Practice sets'] },
      { title: 'Spaced revision cycle (Day 1/3/7/21)', estimatedMinutes: 480, offsetStartDay: 15, offsetEndDay: 22, priority: 'high', milestones: ['Weak chapters', 'Flashcards'] },
      { title: 'Full-length mock tests & mistake analysis', estimatedMinutes: 360, offsetStartDay: 23, offsetEndDay: 29, priority: 'high', milestones: ['Mock 1', 'Mock 2', 'Error log'] },
    ],
  },
  {
    id: 'student_90d_syllabus',
    name: '90-Day Syllabus Completion',
    persona: 'student',
    durationDays: 90,
    description: 'Phased roadmap from foundations to mocks.',
    objectiveTitle: 'Complete full exam syllabus in 90 days',
    tasks: [
      { title: 'Phase 1: Core foundations & notes', estimatedMinutes: 2400, offsetStartDay: 0, offsetEndDay: 45, priority: 'high', milestones: ['33% done', '66% done', '100% done'] },
      { title: 'Phase 2: PYQs & targeted practice', estimatedMinutes: 1200, offsetStartDay: 46, offsetEndDay: 70, priority: 'high', milestones: ['Subject A', 'Subject B'] },
      { title: 'Phase 3: Mocks & final revision', estimatedMinutes: 900, offsetStartDay: 71, offsetEndDay: 89, priority: 'critical', milestones: ['Mock series', 'Formula sheet'] },
    ],
  },
  {
    id: 'pro_2w_sprint',
    name: '2-Week Development Sprint',
    persona: 'professional',
    durationDays: 14,
    description: 'Build, review, test, and release cleanly.',
    objectiveTitle: 'Ship Sprint Deliverables',
    tasks: [
      { title: 'Implement core feature & edge cases', estimatedMinutes: 720, offsetStartDay: 0, offsetEndDay: 7, priority: 'critical', milestones: ['Backend', 'Frontend'] },
      { title: 'Code reviews & bug fixes', estimatedMinutes: 300, offsetStartDay: 8, offsetEndDay: 11, priority: 'high', milestones: ['PR review', 'Fixes'] },
      { title: 'QA testing & release deploy', estimatedMinutes: 240, offsetStartDay: 12, offsetEndDay: 13, priority: 'high', milestones: ['Staging QA', 'Prod deploy'] },
    ],
  },
  {
    id: 'pro_30d_project',
    name: 'Monthly Project Delivery',
    persona: 'professional',
    durationDays: 30,
    description: 'Scope, execute, review, and deliver a major milestone.',
    objectiveTitle: 'Deliver monthly project on schedule',
    tasks: [
      { title: 'Discovery, spec & architecture', estimatedMinutes: 360, offsetStartDay: 0, offsetEndDay: 5, priority: 'high', milestones: ['Spec approved'] },
      { title: 'Primary execution sprint', estimatedMinutes: 1200, offsetStartDay: 6, offsetEndDay: 22, priority: 'critical', milestones: ['Milestone 1', 'Milestone 2'] },
      { title: 'Review, polish & handoff', estimatedMinutes: 360, offsetStartDay: 23, offsetEndDay: 29, priority: 'high', milestones: ['Final sign-off'] },
    ],
  },
  {
    id: 'pro_90d_career',
    name: '90-Day Career Growth Roadmap',
    persona: 'professional',
    durationDays: 90,
    description: 'Skill mastery, portfolio showcase & feedback loops.',
    objectiveTitle: 'Advance to next career milestone',
    tasks: [
      { title: 'Core skill deep dive', estimatedMinutes: 1200, offsetStartDay: 0, offsetEndDay: 35, priority: 'high', milestones: ['Module 1', 'Module 2'] },
      { title: 'Ship flagship portfolio project', estimatedMinutes: 1200, offsetStartDay: 36, offsetEndDay: 70, priority: 'critical', milestones: ['MVP', 'Published'] },
      { title: 'Mock reviews & applications', estimatedMinutes: 600, offsetStartDay: 71, offsetEndDay: 89, priority: 'high', milestones: ['Feedback', 'Outreach'] },
    ],
  },
];
