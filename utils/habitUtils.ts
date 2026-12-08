import type { Habit } from '../types';
import { getCurrentLocalDate } from './dateUtils';

export function isHabitDueOnDate( habit: Habit, date: Date = new Date() ): boolean {
  if ( habit.is_archived ) return false;
  if ( habit.frequency === 'daily' ) return true;
  if ( habit.frequency === 'weekly' ) {
    return habit.days.length > 0 ? habit.days.includes( date.getDay() ) : true;
  }
  return habit.days.includes( date.getDay() );
}

export function computeHabitStreak( completedDates: string[], todayKey = getCurrentLocalDate() ): number {
  if ( completedDates.length === 0 ) return 0;
  const set = new Set( completedDates );
  const [ y, m, d ] = todayKey.split( '-' ).map( Number );
  const cursor = new Date( Date.UTC( y, m - 1, d ) );
  if ( !set.has( todayKey ) ) {
    cursor.setUTCDate( cursor.getUTCDate() - 1 );
    const yesterdayKey = cursor.toISOString().slice( 0, 10 );
    if ( !set.has( yesterdayKey ) ) return 0;
  }
  let streak = 0;
  while ( true ) {
    const key = cursor.toISOString().slice( 0, 10 );
    if ( !set.has( key ) ) break;
    streak++;
    cursor.setUTCDate( cursor.getUTCDate() - 1 );
  }
  return streak;
}
