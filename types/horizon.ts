// Project Horizon 1.0 — Multi-Horizon Planning & Scheduling Types
// Strictly separates:
//   - HorizonTask (canonical unit of work — one record even across months/years)
//   - ScheduledFocusBlock (planned time period to work on a task)
//   - FocusSession (actual recorded execution)

import type { PriorityLevel, UserPersona } from './adaptive';

export type PlanningHorizon = 'year' | 'quarter' | 'month' | 'week' | 'day';

export type TaskScheduleType =
  | 'single_day'
  | 'multi_day'
  | 'specific_dates'
  | 'recurring'
  | 'long_term'
  | 'flexible';

export type SchedulingStrategy =
  | 'balanced'
  | 'deadline_first'
  | 'front_loaded'
  | 'availability_aware'
  | 'manual';

export type CompletionMode =
  | 'manual'
  | 'checklist'
  | 'milestones'
  | 'quantity'
  | 'time_target';

export type RecurrenceFrequency =
  | 'daily'
  | 'weekdays'
  | 'weekends'
  | 'weekly'
  | 'every_n_days'
  | 'every_n_weeks'
  | 'monthly'
  | 'yearly'
  | 'custom_weekdays';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number; // used for every_n_days / every_n_weeks (min 1)
  weekdays: number[]; // 0=Sun..6=Sat for custom_weekdays
  startDate: string; // YYYY-MM-DD
  endType: 'never' | 'on_date' | 'after_count';
  endDate?: string | null;
  maxOccurrences?: number | null;
  timezone: string;
  paused?: boolean;
}

export interface RecurrenceException {
  date: string; // YYYY-MM-DD
  action: 'completed' | 'skipped' | 'rescheduled' | 'edited';
  movedToDate?: string | null;
  note?: string;
}

export interface HorizonMilestone {
  id: string;
  title: string;
  dueDate: string | null; // YYYY-MM-DD
  completed: boolean;
}

export interface HorizonObjective {
  id: string;
  userId: string;
  horizon: Exclude<PlanningHorizon, 'day'>;
  parentId: string | null;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  targetFocusMinutes: number;
  manualProgressPercent: number | null;
  persona: UserPersona;
  projectOrSubjectId: string | null;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HorizonTask {
  id: string;
  userId: string;
  title: string;
  description: string;
  persona: UserPersona;
  projectOrSubjectId: string | null;
  parentObjectiveId: string | null;
  priority: PriorityLevel;
  scheduleType: TaskScheduleType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (same as startDate for single_day)
  specificDates: string[]; // non-consecutive YYYY-MM-DD
  recurrence: RecurrenceRule | null;
  recurrenceExceptions: RecurrenceException[];
  schedulingStrategy: SchedulingStrategy;
  workingDays: number[]; // 0=Sun..6=Sat
  estimatedMinutes: number;
  actualMinutes: number;
  minSessionMinutes: number;
  maxSessionMinutes: number;
  preferredTimeSlot?: 'morning' | 'afternoon' | 'evening' | 'any';
  completionMode: CompletionMode;
  quantityTarget?: number;
  quantityDone?: number;
  milestones: HorizonMilestone[];
  checklist: { id: string; text: string; done: boolean }[];
  labels: string[];
  shieldProfileId?: string | null;
  completed: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledFocusBlock {
  id: string;
  userId: string;
  taskId: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string | null; // HH:mm
  durationMinutes: number;
  locked: boolean;
  completed: boolean;
  missed: boolean;
  skipped: boolean;
  actualMinutesLogged: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkloadDistributionResult {
  taskId: string;
  isValidRange: boolean;
  isFeasible: boolean;
  availableDays: number;
  totalRequiredMinutes: number;
  totalCapacityMinutes: number;
  scheduledMinutes: number;
  unscheduledMinutes: number;
  shortfallMinutes: number;
  proposedBlocks: ScheduledFocusBlock[];
  dailyWorkload: Record<string, number>;
  overloadedDates: string[];
  summary: string;
  suggestions: string[];
}

export interface HorizonTemplate {
  id: string;
  name: string;
  persona: UserPersona | 'both';
  durationDays: number;
  description: string;
  objectiveTitle: string;
  tasks: {
    title: string;
    estimatedMinutes: number;
    offsetStartDay: number;
    offsetEndDay: number;
    priority: PriorityLevel;
    milestones: string[];
  }[];
}
