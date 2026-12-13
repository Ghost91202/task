// Centralized Date & Timezone Utilities
// Provides reliable local calendar day calculations, UTC boundaries, and timezone conversions.

/**
 * Gets the current device timezone name (e.g. 'Asia/Kolkata', 'America/New_York', 'Europe/London').
 * Fallbacks safely to 'UTC' if unavailable.
 */
export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Parses the minute offset of a timezone at a specific reference date (e.g. Asia/Kolkata -> +330, New York -> -300).
 */
export function getTimeZoneOffsetMinutes(
  date: Date = new Date(),
  timeZone: string = getDeviceTimeZone()
): number {
  try {
    const parts = new Intl.DateTimeFormat( 'en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    } ).formatToParts( date );
    const tzPart = parts.find( ( p ) => p.type === 'timeZoneName' )?.value || 'GMT';
    const match = tzPart.match( /GMT([+-])(\d+)(?::(\d+))?/ );
    if ( !match ) return 0;
    const sign = match[ 1 ] === '-' ? -1 : 1;
    const hours = parseInt( match[ 2 ], 10 );
    const mins = parseInt( match[ 3 ] || '0', 10 );
    return sign * ( hours * 60 + mins );
  } catch {
    return 0;
  }
}

/**
 * Formats a Date object or UTC timestamp into 'YYYY-MM-DD' representing the local calendar day in the given timezone.
 */
export function toLocalDateKey(
  dateOrTimestamp: Date | string | number = new Date(),
  timeZone?: string
): string {
  const d = typeof dateOrTimestamp === 'number'
    ? new Date( dateOrTimestamp )
    : typeof dateOrTimestamp === 'string'
      ? new Date( dateOrTimestamp )
      : dateOrTimestamp;

  if ( isNaN( d.getTime() ) ) {
    return new Date().toISOString().slice( 0, 10 );
  }

  // Local getters follow DST and device timezone changes without building an Intl
  // formatter per session. Keep the explicit IANA timezone path for remote dates.
  if ( timeZone === undefined ) {
    const year = String( d.getFullYear() ).padStart( 4, '0' );
    const month = String( d.getMonth() + 1 ).padStart( 2, '0' );
    const day = String( d.getDate() ).padStart( 2, '0' );
    return `${ year }-${ month }-${ day }`;
  }
  if ( timeZone === 'UTC' ) return d.toISOString().slice( 0, 10 );

  try {
    const formatter = new Intl.DateTimeFormat( 'en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    } );
    return formatter.format( d ); // en-CA produces YYYY-MM-DD
  } catch {
    // Fallback if timezone string is invalid
    const year = d.getFullYear();
    const month = String( d.getMonth() + 1 ).padStart( 2, '0' );
    const day = String( d.getDate() ).padStart( 2, '0' );
    return `${ year }-${ month }-${ day }`;
  }
}

/**
 * Returns today's local date key 'YYYY-MM-DD'.
 */
export function getCurrentLocalDate( timeZone?: string ): string {
  return toLocalDateKey( new Date(), timeZone );
}

/**
 * Calculates the exact UTC ISO start ('YYYY-MM-DDT00:00:00.000Z') and end ('YYYY-MM-DDT23:59:59.999Z')
 * corresponding to the local calendar day 'YYYY-MM-DD' in the given timezone.
 */
export function getLocalDayBoundsUTC(
  dateStr: string, // 'YYYY-MM-DD'
  timeZone: string = getDeviceTimeZone()
): { startUTC: string; endUTC: string; startMs: number; endMs: number } {
  const [ year, month, day ] = dateStr.split( '-' ).map( Number );

  const approxStart = new Date( Date.UTC( year, month - 1, day, 0, 0, 0, 0 ) );
  const startOffset = getTimeZoneOffsetMinutes( approxStart, timeZone );
  const startMs = Date.UTC( year, month - 1, day, 0, 0, 0, 0 ) -
    getTimeZoneOffsetMinutes( new Date( approxStart.getTime() - startOffset * 60000 ), timeZone ) * 60000;

  const approxEnd = new Date( Date.UTC( year, month - 1, day, 23, 59, 59, 999 ) );
  const endOffset = getTimeZoneOffsetMinutes( approxEnd, timeZone );
  const endMs = Date.UTC( year, month - 1, day, 23, 59, 59, 999 ) -
    getTimeZoneOffsetMinutes( new Date( approxEnd.getTime() - endOffset * 60000 ), timeZone ) * 60000;

  return {
    startUTC: new Date( startMs ).toISOString(),
    endUTC: new Date( endMs ).toISOString(),
    startMs,
    endMs,
  };
}

/**
 * Checks whether two dates/timestamps belong to the exact same calendar day in the local timezone.
 */
export function isSameLocalDay(
  d1: Date | string | number,
  d2: Date | string | number,
  timeZone: string = getDeviceTimeZone()
): boolean {
  return toLocalDateKey( d1, timeZone ) === toLocalDateKey( d2, timeZone );
}

/**
 * Returns the last N local calendar date keys leading up to today, sorted chronologically ascending.
 */
export function getLastNDaysLocal(
  days: number = 7,
  now: Date = new Date(),
  timeZone: string = getDeviceTimeZone()
): string[] {
  const result: string[] = [];
  const todayKey = toLocalDateKey( now, timeZone );
  const [ year, month, day ] = todayKey.split( '-' ).map( Number );
  for ( let i = days - 1; i >= 0; i-- ) {
    const d = new Date( Date.UTC( year, month - 1, day - i ) );
    result.push( toLocalDateKey( d, 'UTC' ) );
  }
  return result;
}

/**
 * Returns the 7 local calendar date keys for the current week starting on Monday.
 */
export function getLocalWeekDates(
  now: Date = new Date(),
  timeZone: string = getDeviceTimeZone()
): string[] {
  const todayKey = toLocalDateKey( now, timeZone );
  const [ year, month, day ] = todayKey.split( '-' ).map( Number );
  const utcDate = new Date( Date.UTC( year, month - 1, day ) );
  // In UTC Date: 0 is Sunday, 1 is Monday ... 6 is Saturday
  const dayOfWeek = ( utcDate.getUTCDay() + 6 ) % 7; // Monday = 0, Sunday = 6

  const result: string[] = [];
  for ( let i = 0; i < 7; i++ ) {
    const d = new Date( Date.UTC( year, month - 1, day - dayOfWeek + i ) );
    result.push( toLocalDateKey( d, 'UTC' ) );
  }
  return result;
}

/**
 * Computes yesterday's local date key.
 */
export function getYesterdayLocalDate( timeZone: string = getDeviceTimeZone() ): string {
  const todayKey = getCurrentLocalDate( timeZone );
  const [ year, month, day ] = todayKey.split( '-' ).map( Number );
  const yesterdayUtc = new Date( Date.UTC( year, month - 1, day - 1 ) );
  return toLocalDateKey( yesterdayUtc, 'UTC' );
}
