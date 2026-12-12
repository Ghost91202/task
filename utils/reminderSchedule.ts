export type LearningReminderLabel = '1-day reminder' | 'due date';

export interface LearningReminderOccurrence {
	label: LearningReminderLabel;
	date: Date;
}

export function adjustForQuietHours(
	date: Date,
	quietHoursEnabled: boolean,
	quietStart: string,
	quietEnd: string
): Date {
	if ( !quietHoursEnabled ) return date;
	const parseMinutes = ( hhmm: string ): number | null => {
		const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec( hhmm );
		if ( !m ) return null;
		return Number( m[ 1 ] ) * 60 + Number( m[ 2 ] );
	};
	const startMins = parseMinutes( quietStart );
	const endMins = parseMinutes( quietEnd );
	if ( startMins === null || endMins === null || startMins === endMins ) return date;

	const currentMins = date.getHours() * 60 + date.getMinutes();
	const isOvernight = startMins > endMins;
	const inQuietWindow = isOvernight
		? currentMins >= startMins || currentMins < endMins
		: currentMins >= startMins && currentMins < endMins;

	if ( !inQuietWindow ) return date;

	const adjusted = new Date( date );
	const endHour = Math.floor( endMins / 60 );
	const endMinute = endMins % 60;
	adjusted.setHours( endHour, endMinute, 0, 0 );
	if ( isOvernight && currentMins >= startMins ) {
		adjusted.setDate( adjusted.getDate() + 1 );
	}
	return adjusted;
}

export type PureReminderRecurrence =
	| 'ONCE'
	| 'DAILY'
	| 'WEEKDAYS'
	| 'WEEKENDS'
	| 'WEEKLY'
	| 'MONTHLY'
	| 'CUSTOM_DAYS';

function daysInMonth( year: number, monthIndex: number ): number {
	return new Date( year, monthIndex + 1, 0 ).getDate();
}

export function serializeRecurrenceRule( recurrence: PureReminderRecurrence, customDays?: number[] ): string {
	if ( recurrence !== 'CUSTOM_DAYS' ) return recurrence;
	const clean = Array.from( new Set( ( customDays ?? [] ).filter( ( d ) => Number.isInteger( d ) && d >= 0 && d <= 6 ) ) ).sort( ( a, b ) => a - b );
	return clean.length > 0 ? `CUSTOM_DAYS:${ clean.join( ',' ) }` : 'DAILY';
}

export function parseRecurrenceRule( raw?: string | null ): {
	recurrence: PureReminderRecurrence;
	customDays: number[];
} {
	if ( !raw ) return { recurrence: 'ONCE', customDays: [] };
	if ( raw.startsWith( 'CUSTOM_DAYS:' ) ) {
		const days = raw
			.slice( 'CUSTOM_DAYS:'.length )
			.split( ',' )
			.map( ( s ) => Number( s.trim() ) )
			.filter( ( n ) => Number.isInteger( n ) && n >= 0 && n <= 6 );
		return days.length > 0
			? { recurrence: 'CUSTOM_DAYS', customDays: Array.from( new Set( days ) ).sort( ( a, b ) => a - b ) }
			: { recurrence: 'DAILY', customDays: [] };
	}
	if (
		raw === 'ONCE' ||
		raw === 'DAILY' ||
		raw === 'WEEKDAYS' ||
		raw === 'WEEKENDS' ||
		raw === 'WEEKLY' ||
		raw === 'MONTHLY'
	) {
		return { recurrence: raw, customDays: [] };
	}
	return { recurrence: 'ONCE', customDays: [] };
}

export function getNextReminderOccurrence(
	current: Date,
	recurrence: PureReminderRecurrence,
	customDays: number[] = [],
	anchorDay?: number
): Date | null {
	if ( recurrence === 'ONCE' ) return null;
	const next = new Date( current );

	if ( recurrence === 'DAILY' ) {
		next.setDate( next.getDate() + 1 );
		return next;
	}
	if ( recurrence === 'WEEKLY' ) {
		next.setDate( next.getDate() + 7 );
		return next;
	}
	if ( recurrence === 'WEEKDAYS' ) {
		do {
			next.setDate( next.getDate() + 1 );
		} while ( next.getDay() === 0 || next.getDay() === 6 );
		return next;
	}
	if ( recurrence === 'WEEKENDS' ) {
		do {
			next.setDate( next.getDate() + 1 );
		} while ( next.getDay() !== 0 && next.getDay() !== 6 );
		return next;
	}
	if ( recurrence === 'MONTHLY' ) {
		const desiredDay = anchorDay ?? current.getDate();
		const targetMonth = current.getMonth() + 1;
		const targetYear = current.getFullYear() + Math.floor( targetMonth / 12 );
		const normalizedMonth = targetMonth % 12;
		const clampedDay = Math.min( desiredDay, daysInMonth( targetYear, normalizedMonth ) );
		return new Date(
			targetYear,
			normalizedMonth,
			clampedDay,
			current.getHours(),
			current.getMinutes(),
			current.getSeconds(),
			current.getMilliseconds()
		);
	}
	if ( recurrence === 'CUSTOM_DAYS' ) {
		const validDays = new Set( customDays.filter( ( d ) => d >= 0 && d <= 6 ) );
		if ( validDays.size === 0 ) {
			next.setDate( next.getDate() + 1 );
			return next;
		}
		for ( let offset = 1; offset <= 7; offset++ ) {
			const candidate = new Date( current );
			candidate.setDate( candidate.getDate() + offset );
			if ( validDays.has( candidate.getDay() ) ) return candidate;
		}
		return null;
	}
	return null;
}

export type TaskReminderOffsetMinutes = 0 | 5 | 10 | 15 | 30 | 60 | 1440;

export function formatOffsetLabel( offsetMinutes: number ): string {
	if ( offsetMinutes === 0 ) return 'starts now';
	if ( offsetMinutes < 60 ) return `starts in ${ offsetMinutes } minutes`;
	if ( offsetMinutes === 60 ) return 'starts in 1 hour';
	if ( offsetMinutes === 1440 ) return 'is tomorrow';
	return `in ${ Math.round( offsetMinutes / 60 ) } hours`;
}

export function computeTaskReminderOccurrences(
	dueDateTime: Date,
	offsetsMinutes: number[],
	nowMs = Date.now()
): { offsetMinutes: number; fireAt: Date; label: string }[] {
	if ( Number.isNaN( dueDateTime.getTime() ) ) return [];
	const unique = Array.from( new Set( offsetsMinutes.filter( ( m ) => Number.isFinite( m ) && m >= 0 ) ) ).sort( ( a, b ) => b - a );
	const results: { offsetMinutes: number; fireAt: Date; label: string }[] = [];
	for ( const offset of unique ) {
		const fireAt = new Date( dueDateTime.getTime() - offset * 60_000 );
		if ( fireAt.getTime() > nowMs ) {
			results.push( { offsetMinutes: offset, fireAt, label: formatOffsetLabel( offset ) } );
		}
	}
	return results;
}

export type ExamReminderIntervalKey = '30d' | '14d' | '7d' | '3d' | '1d' | '1h';

const EXAM_INTERVAL_MINUTES: Record<ExamReminderIntervalKey, { minutes: number; label: string }> = {
	'30d': { minutes: 30 * 1440, label: 'in 30 days' },
	'14d': { minutes: 14 * 1440, label: 'in 14 days' },
	'7d': { minutes: 7 * 1440, label: 'in 7 days' },
	'3d': { minutes: 3 * 1440, label: 'in 3 days' },
	'1d': { minutes: 1440, label: 'tomorrow' },
	'1h': { minutes: 60, label: 'in 1 hour' },
};

export function computeExamReminderOccurrences(
	examDateKey: string,
	startTime: string | null | undefined,
	intervals: ExamReminderIntervalKey[],
	nowMs = Date.now()
): { intervalKey: ExamReminderIntervalKey; fireAt: Date; relativeText: string }[] {
	if ( !/^\d{4}-\d{2}-\d{2}$/.test( examDateKey ) ) return [];
	const cleanTime = startTime && /^([01]\d|2[0-3]):([0-5]\d)$/.test( startTime ) ? startTime : '09:00';
	const examAt = new Date( `${ examDateKey }T${ cleanTime }:00` );
	if ( Number.isNaN( examAt.getTime() ) ) return [];

	const seen = new Set<ExamReminderIntervalKey>();
	const out: { intervalKey: ExamReminderIntervalKey; fireAt: Date; relativeText: string }[] = [];
	for ( const key of intervals ) {
		if ( seen.has( key ) || !EXAM_INTERVAL_MINUTES[ key ] ) continue;
		seen.add( key );
		const cfg = EXAM_INTERVAL_MINUTES[ key ];
		const fireAt = new Date( examAt.getTime() - cfg.minutes * 60_000 );
		if ( fireAt.getTime() > nowMs ) {
			out.push( { intervalKey: key, fireAt, relativeText: cfg.label } );
		}
	}
	return out.sort( ( a, b ) => a.fireAt.getTime() - b.fireAt.getTime() );
}

export function buildReminderSchedule( dueDate: Date ): LearningReminderOccurrence[] {
	if ( !dueDate || Number.isNaN( dueDate.getTime() ) ) return [];

	const occurrences: LearningReminderOccurrence[] = [];
	const dueTime = new Date( dueDate );
	const oneDayBefore = new Date( dueTime );
	oneDayBefore.setDate( oneDayBefore.getDate() - 1 );

	if ( oneDayBefore.getTime() > Date.now() ) {
		occurrences.push( { label: '1-day reminder', date: oneDayBefore } );
	}

	if ( dueTime.getTime() > Date.now() ) {
		occurrences.push( { label: 'due date', date: dueTime } );
	}

	return occurrences;
}
