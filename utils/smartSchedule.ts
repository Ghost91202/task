import type { StudyExam, StudyTask } from '../types';

export interface ProposedScheduleBlock {
  taskId: string;
  title: string;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  scheduledStartIso: string;
  scheduledEndIso: string;
  durationMinutes: number;
  priority: number;
  reason: string;
}

export interface SmartScheduleResult {
  blocks: ProposedScheduleBlock[];
  unplacedTasks: StudyTask[];
  totalPlannedMinutes: number;
  breakMinutesIncluded: number;
}

function toMinutes( hhmm: string ): number | null {
  const m = hhmm.match( /(\d{2}):(\d{2})/ );
  if ( !m ) return null;
  const h = parseInt( m[ 1 ], 10 );
  const min = parseInt( m[ 2 ], 10 );
  if ( h < 0 || h > 23 || min < 0 || min > 59 ) return null;
  return h * 60 + min;
}

function formatClock( totalMinutes: number ): { hour: number; minute: number; hhmm: string } {
  const clamped = Math.max( 0, Math.min( 23 * 60 + 59, totalMinutes ) );
  const hour = Math.floor( clamped / 60 );
  const minute = clamped % 60;
  return {
    hour,
    minute,
    hhmm: `${ String( hour ).padStart( 2, '0' ) }:${ String( minute ).padStart( 2, '0' ) }`,
  };
}

export function buildSmartScheduleProposal( params: {
  dateKey: string;
  tasks: StudyTask[];
  exams: StudyExam[];
  availableHours: number;
  startHour?: number;
  breakMinutes?: number;
} ): SmartScheduleResult {
  const startMinuteOfDay = ( params.startHour ?? 9 ) * 60;
  const maxAvailableMinutes = Math.max( 30, Math.round( params.availableHours * 60 ) );
  const breakStep = params.breakMinutes ?? 10;

  // Preserve existing time-blocked ranges on this day so we never silently reschedule or overlap
  const occupied: Array<{ start: number; end: number }> = [];
  for ( const task of params.tasks ) {
    if ( task.completed_at || !task.scheduled_start || !task.scheduled_end ) continue;
    if ( !task.scheduled_start.startsWith( params.dateKey ) ) continue;
    const s = toMinutes( task.scheduled_start.slice( 11, 16 ) );
    const e = toMinutes( task.scheduled_end.slice( 11, 16 ) );
    if ( s !== null && e !== null && e > s ) occupied.push( { start: s, end: e } );
  }
  occupied.sort( ( a, b ) => a.start - b.start );

  const examSubjectIds = new Set(
    params.exams
      .filter( ( e ) => {
        const diff = ( Date.parse( e.exam_date ) - Date.parse( `${ params.dateKey }T00:00:00` ) ) / 86_400_000;
        return diff >= 0 && diff <= 14 && e.subject_id;
      } )
      .map( ( e ) => e.subject_id! )
  );

  const candidates = params.tasks
    .filter( ( t ) => !t.completed_at && !t.scheduled_start && !t.recurrence_rule?.startsWith("hz1:") )
    .sort( ( a, b ) => {
      const aExamBoost = a.subject_id && examSubjectIds.has( a.subject_id ) ? 1 : 0;
      const bExamBoost = b.subject_id && examSubjectIds.has( b.subject_id ) ? 1 : 0;
      if ( aExamBoost !== bExamBoost ) return bExamBoost - aExamBoost;
      if ( a.priority !== b.priority ) return a.priority - b.priority;
      const aDue = a.due_at ? Date.parse( a.due_at ) : Number.MAX_SAFE_INTEGER;
      const bDue = b.due_at ? Date.parse( b.due_at ) : Number.MAX_SAFE_INTEGER;
      return aDue - bDue;
    } );

  const blocks: ProposedScheduleBlock[] = [];
  const unplacedTasks: StudyTask[] = [];
  let cursor = startMinuteOfDay;
  let usedFocusMinutes = 0;
  let breakMinutesIncluded = 0;

  for ( const task of candidates ) {
    const dur = Math.max( 15, Math.min( 180, task.estimated_minutes || 30 ) );
    if ( usedFocusMinutes + dur > maxAvailableMinutes ) {
      unplacedTasks.push( task );
      continue;
    }

    // Advance cursor past any occupied blocks
    let placed = false;
    while ( cursor + dur <= 22 * 60 + 30 ) {
      const conflict = occupied.find( ( o ) => cursor < o.end && cursor + dur > o.start );
      if ( !conflict ) {
        placed = true;
        break;
      }
      cursor = conflict.end + breakStep;
    }

    if ( !placed ) {
      unplacedTasks.push( task );
      continue;
    }

    const startClock = formatClock( cursor );
    const endClock = formatClock( cursor + dur );
    blocks.push( {
      taskId: task.id,
      title: task.title,
      startHour: startClock.hour,
      startMinute: startClock.minute,
      endHour: endClock.hour,
      endMinute: endClock.minute,
      scheduledStartIso: `${ params.dateKey }T${ startClock.hhmm }:00`,
      scheduledEndIso: `${ params.dateKey }T${ endClock.hhmm }:00`,
      durationMinutes: dur,
      priority: task.priority,
      reason: task.subject_id && examSubjectIds.has( task.subject_id )
        ? 'Upcoming exam priority'
        : `Priority P${ task.priority }`,
    } );

    occupied.push( { start: cursor, end: cursor + dur } );
    usedFocusMinutes += dur;
    cursor += dur + breakStep;
    breakMinutesIncluded += breakStep;
  }

  return {
    blocks,
    unplacedTasks,
    totalPlannedMinutes: usedFocusMinutes,
    breakMinutesIncluded: Math.max( 0, breakMinutesIncluded - ( blocks.length > 0 ? breakStep : 0 ) ),
  };
}
