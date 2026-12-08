import type { Habit, HabitCompletion, StudyTask } from '../types';
import type { ProductivityReport } from './productivityReports';
import { toLocalDateKey } from './dateUtils';
import { isHabitDueOnDate } from './habitUtils';

export interface ProductivityScoreFactor {
  key: 'focus_target' | 'session_completion' | 'task_execution' | 'habit_consistency';
  label: string;
  weight: number;
  score: number | null;
  detail: string;
}

export interface ProductivityScoreResult {
  score: number | null;
  hasData: boolean;
  tier: 'Peak' | 'Strong' | 'Steady' | 'Building' | 'No data';
  summary: string;
  factors: ProductivityScoreFactor[];
}

export function computeProductivityScore( params: {
  report: ProductivityReport;
  dailyGoalMinutes: number;
  tasks: StudyTask[];
  habits: Habit[];
  habitCompletions: HabitCompletion[];
  now?: Date;
} ): ProductivityScoreResult {
  const { report, dailyGoalMinutes, tasks, habits, habitCompletions, now = new Date() } = params;
  const factors: ProductivityScoreFactor[] = [];

  // 1. Focus Target (35%)
  let focusTargetScore: number | null = null;
  let focusDetail = 'Complete a focus session to measure daily target progress.';
  if ( dailyGoalMinutes > 0 && ( report.completedSessions > 0 || report.goalDays > 0 ) ) {
    const windowDays = report.rangeDays ?? Math.max( 1, report.activeDays );
    const targetMinutes = dailyGoalMinutes * windowDays;
    const achievedMinutes = report.focusSeconds / 60;
    const volumeScore = targetMinutes > 0 ? Math.min( 100, Math.round( ( achievedMinutes / targetMinutes ) * 100 ) ) : 0;
    if ( report.goalCompletionRate !== null && report.goalDays > 0 ) {
      focusTargetScore = Math.round( report.goalCompletionRate * 0.6 + volumeScore * 0.4 );
      focusDetail = `${ report.achievedGoalDays }/${ report.goalDays } tracked goal days met (${ Math.round( achievedMinutes ) }m focused)`;
    } else {
      focusTargetScore = volumeScore;
      focusDetail = `${ Math.round( achievedMinutes ) }m of ${ targetMinutes }m target across window`;
    }
  }
  factors.push( {
    key: 'focus_target',
    label: 'Focus target',
    weight: 35,
    score: focusTargetScore,
    detail: focusDetail,
  } );

  // 2. Session Completion (25%)
  const completionScore = report.completionRate;
  factors.push( {
    key: 'session_completion',
    label: 'Session completion',
    weight: 25,
    score: completionScore,
    detail: completionScore !== null
      ? `${ report.completedSessions } of ${ report.terminalSessions } sessions finished cleanly`
      : 'No finished or cancelled sessions in this range yet.',
  } );

  // 3. Task Execution (20%)
  let taskScore: number | null = null;
  let taskDetail = 'Add tasks in Study Planner to include task completion.';
  if ( tasks.length > 0 ) {
    const doneCount = tasks.filter( ( t ) => Boolean( t.completed_at ) ).length;
    taskScore = Math.round( ( doneCount / tasks.length ) * 100 );
    taskDetail = `${ doneCount } of ${ tasks.length } tasks completed`;
  }
  factors.push( {
    key: 'task_execution',
    label: 'Task execution',
    weight: 20,
    score: taskScore,
    detail: taskDetail,
  } );

  // 4. Habit Consistency (20%)
  let habitScore: number | null = null;
  let habitDetail = 'Create a daily or weekly habit to track routine consistency.';
  const activeHabits = habits.filter( ( h ) => !h.is_archived );
  if ( activeHabits.length > 0 ) {
    const lookbackDays = Math.min( 14, report.rangeDays ?? 14 );
    const completionSet = new Set( habitCompletions.map( ( c ) => `${ c.habit_id }:${ c.completed_date }` ) );
    let dueCount = 0;
    let completedCount = 0;
    const todayKey = toLocalDateKey( now );
    const [ y, m, d ] = todayKey.split( '-' ).map( Number );
    for ( let offset = 0; offset < lookbackDays; offset++ ) {
      const date = new Date( y, m - 1, d - offset, 12, 0, 0, 0 );
      const key = toLocalDateKey( date );
      for ( const habit of activeHabits ) {
        const createdKey = toLocalDateKey( habit.created_at );
        if ( createdKey > key ) continue;
        if ( !isHabitDueOnDate( habit, date ) ) continue;
        dueCount++;
        if ( completionSet.has( `${ habit.id }:${ key }` ) ) {
          completedCount++;
        }
      }
    }
    if ( dueCount > 0 ) {
      habitScore = Math.min( 100, Math.round( ( completedCount / dueCount ) * 100 ) );
      habitDetail = `${ completedCount } of ${ dueCount } due habit check-ins over ${ lookbackDays }d`;
    }
  }
  factors.push( {
    key: 'habit_consistency',
    label: 'Habit consistency',
    weight: 20,
    score: habitScore,
    detail: habitDetail,
  } );

  const activeFactors = factors.filter( ( f ) => f.score !== null );
  if ( activeFactors.length === 0 ) {
    return {
      score: null,
      hasData: false,
      tier: 'No data',
      summary: 'Complete a focus session, task, or habit check-in to unlock your score.',
      factors,
    };
  }

  const totalWeight = activeFactors.reduce( ( sum, f ) => sum + f.weight, 0 );
  const weightedSum = activeFactors.reduce( ( sum, f ) => sum + ( f.score ?? 0 ) * f.weight, 0 );
  const score = Math.max( 0, Math.min( 100, Math.round( weightedSum / totalWeight ) ) );

  let tier: ProductivityScoreResult['tier'] = 'Building';
  let summary = 'Small consistent blocks will lift your weekly rhythm.';
  if ( score >= 85 ) {
    tier = 'Peak';
    summary = 'Strong goal adherence, clean sessions, and steady daily routines.';
  } else if ( score >= 70 ) {
    tier = 'Strong';
    summary = 'Consistent execution across your focus blocks and study commitments.';
  } else if ( score >= 50 ) {
    tier = 'Steady';
    summary = 'Solid baseline — finishing started sessions and daily habits will push this higher.';
  }

  return {
    score,
    hasData: true,
    tier,
    summary,
    factors,
  };
}
