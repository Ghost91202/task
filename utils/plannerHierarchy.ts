import type { FocusSession, LongTermGoal, StudyTask } from '../types';

export interface RolledUpGoalStats {
  totalTasks: number;
  completedTasks: number;
  focusedMinutes: number;
  targetMinutes: number;
  progressRatio: number;
}

/**
 * Computes hierarchical roll-up statistics for any Annual, Quarterly, Monthly, or Weekly goal
 * by aggregating linked tasks, descendant sub-goals, and completed focus sessions tied to those tasks.
 */
export function computeGoalRollup(
  goal: LongTermGoal,
  allGoals: LongTermGoal[],
  tasks: StudyTask[],
  completedSessions: FocusSession[]
): RolledUpGoalStats {
  const goalIds = new Set<string>( [ goal.id ] );
  let expanded = true;
  while ( expanded ) {
    expanded = false;
    for ( const g of allGoals ) {
      if ( g.parent_goal_id && goalIds.has( g.parent_goal_id ) && !goalIds.has( g.id ) ) {
        goalIds.add( g.id );
        expanded = true;
      }
    }
  }

  const linkedTasks = tasks.filter( ( t ) => t.goal_id && goalIds.has( t.goal_id ) );
  const linkedTaskIds = new Set( linkedTasks.map( ( t ) => t.id ) );
  const completedTasks = linkedTasks.filter( ( t ) => Boolean( t.completed_at ) ).length;

  const focusedSeconds = completedSessions.reduce( ( sum, session ) => {
    if ( session.status !== 'completed' || session.session_type === 'break' ) return sum;
    if ( session.task_id && linkedTaskIds.has( session.task_id ) ) {
      return sum + ( session.duration_seconds || 0 );
    }
    return sum;
  }, 0 );

  const focusedMinutes = Math.round( focusedSeconds / 60 );
  const totalTasks = linkedTasks.length;

  let progressRatio = 0;
  if ( goal.status === 'completed' ) {
    progressRatio = 1;
  } else if ( goal.target_minutes > 0 && totalTasks > 0 ) {
    const taskRatio = completedTasks / totalTasks;
    const minRatio = Math.min( 1, focusedMinutes / goal.target_minutes );
    progressRatio = ( taskRatio + minRatio ) / 2;
  } else if ( totalTasks > 0 ) {
    progressRatio = completedTasks / totalTasks;
  } else if ( goal.target_minutes > 0 ) {
    progressRatio = Math.min( 1, focusedMinutes / goal.target_minutes );
  }

  return {
    totalTasks,
    completedTasks,
    focusedMinutes,
    targetMinutes: goal.target_minutes,
    progressRatio: Math.max( 0, Math.min( 1, progressRatio ) ),
  };
}

export function getPeriodKeysForDate( date: Date ): {
  year: string;
  quarter: string;
  month: string;
  week: string;
} {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const q = Math.ceil( m / 3 );
  const startOfYear = new Date( y, 0, 1 );
  const dayOfYear = Math.floor( ( date.getTime() - startOfYear.getTime() ) / 86_400_000 ) + 1;
  const weekNum = Math.max( 1, Math.min( 53, Math.ceil( dayOfYear / 7 ) ) );

  return {
    year: String( y ),
    quarter: `${ y }-Q${ q }`,
    month: `${ y }-${ String( m ).padStart( 2, '0' ) }`,
    week: `${ y }-W${ String( weekNum ).padStart( 2, '0' ) }`,
  };
}
