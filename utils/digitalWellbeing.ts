export type AppCategory = 'social' | 'games' | 'entertainment' | 'custom';

export interface RestrictionScheduleLike {
	id: string;
	user_id: string;
	name: string;
	start_time: string;
	end_time: string;
	days: number[];
	enabled: boolean;
	timezone: string;
	created_at: string;
	updated_at: string;
}

export interface UsageLimitStatus {
	remainingMinutes: number;
	percentUsed: number;
	warning: boolean;
	reached: boolean;
}

export const DEFAULT_APP_SUGGESTIONS = [
	{ label: 'Instagram', packageName: 'com.instagram.android' },
	{ label: 'TikTok', packageName: 'com.zhiliaoapp.musically' },
	{ label: 'YouTube', packageName: 'com.google.android.youtube' },
	{ label: 'Netflix', packageName: 'com.netflix.mediaclient' },
	{ label: 'Steam', packageName: 'com.valvesoftware.android.steam.community' },
	{ label: 'Discord', packageName: 'com.discord' },
];

export function detectAppCategory( packageName: string ): AppCategory {
	const normalized = packageName.toLowerCase();
	if ( /(instagram|facebook|twitter|x.com|reddit|discord|telegram|whatsapp|snapchat|tiktok|linkedin)/.test( normalized ) ) return 'social';
	if ( /(pubg|minecraft|fortnite|clash|roblox|steam|among_us|game|battle)/.test( normalized ) ) return 'games';
	if ( /(youtube|netflix|spotify|hulu|prime|disney|stream|video|music)/.test( normalized ) ) return 'entertainment';
	return 'custom';
}

export function parseTimeMinutes( value: string ): number {
	const [ hours, minutes ] = value.split( ':' ).map( Number );
	if ( Number.isNaN( hours ) || Number.isNaN( minutes ) ) return 0;
	return hours * 60 + minutes;
}

export function normalizeDayIndex( day: number ): number {
	return ( ( Number( day ) + 6 ) % 7 );
}

function getTimePartsForZone( date: Date, timeZone?: string ): { day: number; hours: number; minutes: number } {
	if ( timeZone && typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function' ) {
		const parts = new Intl.DateTimeFormat( 'en-US', {
			timeZone,
			weekday: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
		} ).formatToParts( date );

		const partMap = Object.fromEntries(
			parts
				.filter( ( part ) => part.type !== 'literal' )
				.map( ( part ) => [ part.type, part.value ] ),
		);

		const weekday = partMap.weekday as string | undefined;
		const weekdayIndex = weekday ? [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ].indexOf( weekday ) : -1;
		const hours = Number( partMap.hour ?? 0 );
		const minutes = Number( partMap.minute ?? 0 );

		if ( weekdayIndex >= 0 ) {
			return { day: weekdayIndex, hours, minutes };
		}
	}

	return {
		day: date.getDay(),
		hours: date.getHours(),
		minutes: date.getMinutes(),
	};
}

export function isRestrictionActiveAt(
	schedule: Pick<RestrictionScheduleLike, 'enabled' | 'start_time' | 'end_time' | 'days'>,
	now: Date = new Date(),
): boolean {
	if ( !schedule.enabled ) return false;

	const scheduleTimeZone = 'timezone' in schedule && typeof schedule.timezone === 'string'
		? schedule.timezone
		: undefined;
	const currentParts = getTimePartsForZone( now, scheduleTimeZone );

	const currentMinutes = currentParts.hours * 60 + currentParts.minutes;
	const startMinutes = parseTimeMinutes( schedule.start_time );
	const endMinutes = parseTimeMinutes( schedule.end_time );
	const currentDay = normalizeDayIndex( currentParts.day );
	const daySet = new Set( schedule.days.map( ( day ) => normalizeDayIndex( day ) ) );

	if ( startMinutes <= endMinutes ) {
		return daySet.has( currentDay ) && currentMinutes >= startMinutes && currentMinutes < endMinutes;
	}

	const overnightActiveForCurrentDay = daySet.has( currentDay ) && currentMinutes >= startMinutes;
	const overnightActiveForPreviousDay = daySet.has( ( currentDay + 6 ) % 7 ) && currentMinutes < endMinutes;
	return overnightActiveForCurrentDay || overnightActiveForPreviousDay;
}

export function getUsageLimitStatus(
	limitMinutes: number,
	usedMinutes: number,
): UsageLimitStatus {
	const capLimit = Math.max( 0, limitMinutes );
	const capUsed = Math.max( 0, usedMinutes );
	const remainingMinutes = Math.max( 0, capLimit - capUsed );
	const percentUsed = capLimit > 0 ? Math.min( 100, Math.round( ( capUsed / capLimit ) * 100 ) ) : 0;
	const reached = capLimit > 0 && capUsed >= capLimit;
	const warning = reached || ( capLimit > 0 && percentUsed >= 60 );

	return {
		remainingMinutes,
		percentUsed,
		warning,
		reached,
	};
}

export async function getInstalledApps(): Promise<Array<{ label: string; packageName: string }>> {
	try {
		const Application = await import( 'expo-application' );
		const applicationApi = Application as any;
		const installed = typeof applicationApi?.getInstalledApplications === 'function'
			? await applicationApi.getInstalledApplications()
			: [];

		if ( Array.isArray( installed ) && installed.length > 0 ) {
			return installed
				.filter( ( app ) => typeof app?.packageName === 'string' && app.packageName )
				.map( ( app ) => ( {
					label: typeof app.appName === 'string' && app.appName ? app.appName : app.packageName,
					packageName: app.packageName,
				} ) );
		}
	} catch {
		// fall back to a curated list when native install enumeration is unavailable
	}

	return DEFAULT_APP_SUGGESTIONS;
}
