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

export function buildReminderSchedule( dueDate: Date ): LearningReminderOccurrence[] {
	if ( !dueDate || Number.isNaN( dueDate.getTime() ) ) return [];

	const occurrences: LearningReminderOccurrence[] = [];
	const dueTime = new Date( dueDate );
	const oneDayBefore = new Date( dueTime );
	oneDayBefore.setDate(oneDayBefore.getDate() - 1);

	if ( oneDayBefore.getTime() > Date.now() ) {
		occurrences.push( { label: '1-day reminder', date: oneDayBefore } );
	}

	if ( dueTime.getTime() > Date.now() ) {
		occurrences.push( { label: 'due date', date: dueTime } );
	}

	return occurrences;
}

