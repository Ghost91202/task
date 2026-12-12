import type { Subject } from '../types';
import { toLocalDateKey } from './dateUtils';

export interface ParsedNaturalTask {
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  durationMinutes: number | null;
  recurrenceRule: 'DAILY' | 'WEEKLY' | null;
  subjectId: string | null;
  subjectName: string | null;
  confidence: 'high' | 'medium' | 'low';
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function addDays( base: Date, days: number ): string {
  const next = new Date( base.getFullYear(), base.getMonth(), base.getDate() + days );
  return toLocalDateKey( next );
}

function nextWeekdayDate( base: Date, targetDay: number ): string {
  const current = base.getDay();
  let diff = ( targetDay - current + 7 ) % 7;
  if ( diff === 0 ) diff = 7;
  return addDays( base, diff );
}

export function parseNaturalLanguageTask(
  rawInput: string,
  subjects: Subject[] = [],
  now: Date = new Date()
): ParsedNaturalTask {
  let working = rawInput.trim();
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let durationMinutes: number | null = null;
  let recurrenceRule: 'DAILY' | 'WEEKLY' | null = null;
  let signals = 0;

  if ( !working ) {
    return {
      title: '',
      dueDate: null,
      dueTime: null,
      durationMinutes: null,
      recurrenceRule: null,
      subjectId: null,
      subjectName: null,
      confidence: 'low',
    };
  }

  // 1. Recurrence
  const dailyMatch = working.match( /\b(every\s*day|daily)\b/i );
  if ( dailyMatch ) {
    recurrenceRule = 'DAILY';
    dueDate = toLocalDateKey( now );
    working = working.replace( dailyMatch[ 0 ], ' ' );
    signals += 1;
  } else {
    const weeklyMatch = working.match( /\b(every\s*week|weekly)\b/i );
    if ( weeklyMatch ) {
      recurrenceRule = 'WEEKLY';
      dueDate = toLocalDateKey( now );
      working = working.replace( weeklyMatch[ 0 ], ' ' );
      signals += 1;
    }
  }

  // 2. Duration ("for 45 minutes", "for 1.5 hours", "30m", "1h")
  const durationMatch = working.match( /\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i );
  if ( durationMatch ) {
    const amount = parseFloat( durationMatch[ 1 ] );
    const unit = durationMatch[ 2 ].toLowerCase();
    const mins = unit.startsWith( 'h' ) ? Math.round( amount * 60 ) : Math.round( amount );
    if ( mins >= 5 && mins <= 480 ) {
      durationMinutes = mins;
      working = working.replace( durationMatch[ 0 ], ' ' );
      signals += 1;
    }
  }

  // 3. Time ("at 7 PM", "at 19:30", "at 7:15 am")
  const timeMatch = working.match( /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i )
    ?? working.match( /\b(?:at\s+)([01]?\d|2[0-3]):([0-5]\d)\b/i );
  if ( timeMatch ) {
    let hour = parseInt( timeMatch[ 1 ], 10 );
    const minute = timeMatch[ 2 ] ? parseInt( timeMatch[ 2 ], 10 ) : 0;
    const meridiem = timeMatch[ 3 ]?.toLowerCase();
    if ( meridiem === 'pm' && hour < 12 ) hour += 12;
    if ( meridiem === 'am' && hour === 12 ) hour = 0;
    if ( hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 ) {
      dueTime = `${ String( hour ).padStart( 2, '0' ) }:${ String( minute ).padStart( 2, '0' ) }`;
      working = working.replace( timeMatch[ 0 ], ' ' );
      signals += 1;
    }
  }

  // 4. Relative / weekday date
  const todayMatch = working.match( /\b(today|tonight)\b/i );
  const tomorrowMatch = working.match( /\b(tomorrow|tmrw)\b/i );
  const weekdayMatch = working.match(
    /\b(?:(?:on|by|before|next)\s+)?(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b/i
  );

  if ( todayMatch ) {
    dueDate = toLocalDateKey( now );
    working = working.replace( todayMatch[ 0 ], ' ' );
    signals += 1;
  } else if ( tomorrowMatch ) {
    dueDate = addDays( now, 1 );
    working = working.replace( tomorrowMatch[ 0 ], ' ' );
    signals += 1;
  } else if ( weekdayMatch ) {
    const dayIdx = WEEKDAYS[ weekdayMatch[ 1 ].toLowerCase() ];
    if ( dayIdx !== undefined ) {
      dueDate = nextWeekdayDate( now, dayIdx );
      working = working.replace( weekdayMatch[ 0 ], ' ' );
      signals += 1;
    }
  }

  // Clean stray prepositions at edges
  const cleanTitle = working
    .replace( /\s+/g, ' ' )
    .replace( /\b(?:on|by|before|at|for)\s*$/i, '' )
    .trim();

  // 5. Subject match (case-insensitive substring or exact word match)
  const lowerFull = rawInput.toLowerCase();
  const matchedSubject = subjects.find( ( s ) => {
    const name = s.name.trim().toLowerCase();
    return name.length >= 3 && lowerFull.includes( name );
  } ) ?? null;
  if ( matchedSubject ) signals += 1;

  return {
    title: cleanTitle || rawInput.trim(),
    dueDate,
    dueTime,
    durationMinutes,
    recurrenceRule,
    subjectId: matchedSubject?.id ?? null,
    subjectName: matchedSubject?.name ?? null,
    confidence: signals >= 2 ? 'high' : signals === 1 ? 'medium' : 'low',
  };
}
