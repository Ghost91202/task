export type AppCategory = 'social' | 'games' | 'entertainment' | 'custom';

export interface RestrictionScheduleLike {
	id: string;
	user_id: string;
	name: string;
	start_time: string;
	end_time: string;
	days: number[];
	package_names?: string[];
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

export function detectAppCategory( packageName: string ): AppCategory {
	const normalized = packageName.toLowerCase();
	if ( /(instagram|facebook|twitter|x\.com|reddit|discord|telegram|whatsapp|snapchat|tiktok|linkedin)/.test( normalized ) ) return 'social';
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
	if ( timeZone && timeZone !== 'LOCAL' && typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function' ) {
		const parts = new Intl.DateTimeFormat( 'en-US', {
			timeZone,
			weekday: 'short',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
			hourCycle: 'h23',
		} ).formatToParts( date );

		const partMap = Object.fromEntries(
			parts
				.filter( ( part ) => part.type !== 'literal' )
				.map( ( part ) => [ part.type, part.value ] ),
		);

		const weekday = partMap.weekday as string | undefined;
		const weekdayIndex = weekday ? [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ].indexOf( weekday ) : -1;
		const hours = Number( partMap.hour ?? 0 ) % 24;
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
	schedule: Pick<RestrictionScheduleLike, 'enabled' | 'start_time' | 'end_time' | 'days' | 'package_names'> & { timezone?: string },
	now: Date = new Date(),
	packageName?: string,
): boolean {
	if ( !schedule.enabled ) return false;
	if ( packageName && !schedule.package_names?.includes( packageName ) ) return false;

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

export function getTemporaryBlockExpiry( durationMinutes: number ): number {
	return Date.now() + Math.max( 0, durationMinutes ) * 60_000;
}

export type PermissionItemStatus =
	| 'enabled'
	| 'disabled'
	| 'setup_required'
	| 'service_connecting'
	| 'enabled_not_connected'
	| 'unavailable';

export interface PermissionHealthInput {
	accessibilityEnabled: boolean;
	accessibilityConnected: boolean;
	usageAccessEnabled: boolean;
	notificationEnabled: boolean;
	ignoringBatteryOptimizations: boolean;
}

export function deriveDistractionShieldStatus(
	health: Pick<PermissionHealthInput, 'accessibilityEnabled' | 'accessibilityConnected'>,
	moduleAvailable: boolean,
): { status: PermissionItemStatus; label: string } {
	if ( !moduleAvailable ) {
		return { status: 'unavailable', label: 'Unavailable on this device' };
	}
	if ( health.accessibilityEnabled && health.accessibilityConnected ) {
		return { status: 'enabled', label: 'Enabled' };
	}
	if ( health.accessibilityEnabled && !health.accessibilityConnected ) {
		return { status: 'enabled_not_connected', label: 'Enabled, not connected' };
	}
	return { status: 'setup_required', label: 'Setup required' };
}

export interface NativeRuleEvaluationInput {
	packageName: string;
	nowMs: number;
	accessibilityConsent: boolean;
	blockedPackages: string[];
	schedules: ( Pick<RestrictionScheduleLike, 'name' | 'enabled' | 'start_time' | 'end_time' | 'days' | 'package_names'> & { timezone?: string } )[];
	dailyLimits: Record<string, number>;
	dailyUsageMinutes: Record<string, number>;
	temporaryBlocks: Record<string, number>;
	temporaryExceptions: Record<string, number>;
	strictFocusUntil: number;
	detoxUntil: number;
	ownPackageName?: string;
}

const ESSENTIAL_EXCLUSIONS = new Set( [
	// UPI, Payments, Wallets & Banking
	'com.google.android.apps.nbu.paisa.user',
	'com.phonepe.app',
	'in.amazon.mShop.android.shopping',
	'com.kotak811mobilebankingapp.instantsavingsupiscanandpay',
	'com.google.android.apps.nbu.paisa.user.beta',
	'com.samsung.android.authfw',
	'com.android.credentials',
	'com.microsoft.authenticator',
	'net.one97.paytm',
	'in.org.npci.upiapp',
	'com.google.android.apps.walletnfcrel',
	'com.samsung.android.spay',
	'com.samsung.android.spaymini',
	'com.dreamplug.androidapp',
	'com.mobikwik_new',
	'com.freecharge.android',
	'com.sbi.lotusintouch',
	'com.sbi.SBIFreedomPlus',
	'com.snapwork.hdfc',
	'com.csam.icici.bank.imobile',
	'com.axis.mobile',
	'com.msf.kbank.mobile',
	'com.paypal.android.p2pmobile',
	'com.whatsapp',
	'com.whatsapp.w4b',
	// Authentication & Password Managers
	'com.google.android.apps.authenticator2',
	'com.azure.authenticator',
	'com.authy.authy',
	'com.x8bit.bitwarden',
	'com.onepassword.android',
	'com.lastpass.lpandroid',
	'com.dashlane',
	'com.kunzisoft.keepass.free',
	// System, Calling, Emergency, Settings, Security & Launchers
	'android',
	'com.android.systemui',
	'com.android.phone',
	'com.android.dialer',
	'com.google.android.dialer',
	'com.samsung.android.dialer',
	'com.samsung.android.incallui',
	'com.android.server.telecom',
	'com.android.emergency',
	'com.android.permissioncontroller',
	'com.google.android.permissioncontroller',
	'com.android.settings',
	'com.samsung.android.settings',
	'com.android.packageinstaller',
	'com.google.android.packageinstaller',
	'com.samsung.android.packageinstaller',
	'com.google.android.gms',
	'com.android.vending',
	'com.samsung.android.lool',
	'com.sec.android.app.launcher',
	'com.samsung.android.app.launcher',
	'com.google.android.apps.nexuslauncher',
	'com.android.launcher',
	'com.android.launcher3',
] );

export function isEssentialPackageName( packageName: string, ownPackageName?: string ): boolean {
	if ( ownPackageName && packageName === ownPackageName ) return true;
	if ( ESSENTIAL_EXCLUSIONS.has( packageName ) ) return true;
	if ( packageName.startsWith( 'com.google.android.inputmethod' ) ) return true;
	if ( packageName.startsWith( 'com.android.inputmethod' ) ) return true;
	if ( packageName.startsWith( 'com.samsung.android.honeyboard' ) ) return true;
	if ( packageName.startsWith( 'com.samsung.android.knox' ) ) return true;
	if ( packageName.startsWith( 'com.samsung.android.settings' ) ) return true;
	if ( packageName.startsWith( 'com.android.settings' ) ) return true;
	return false;
}

export function evaluateNativeBlockingRule(
	input: NativeRuleEvaluationInput,
): { blocked: boolean; reason?: string; ruleLabel?: string } {
	if ( !input.accessibilityConsent || !input.blockedPackages.includes(input.packageName) ) return { blocked: false };
	if ( isEssentialPackageName( input.packageName, input.ownPackageName ) ) return { blocked: false };

	const exceptionUntil = input.temporaryExceptions[ input.packageName ] ?? 0;
	if ( exceptionUntil > input.nowMs ) return { blocked: false };

	const limitMinutes = input.dailyLimits[ input.packageName ] ?? 0;
	const usedMinutes = input.dailyUsageMinutes[ input.packageName ] ?? 0;
	if ( limitMinutes > 0 && usedMinutes >= limitMinutes ) {
		return {
			blocked: true,
			reason: `Daily limit of ${ limitMinutes }m reached`,
			ruleLabel: 'Daily Usage Limit',
		};
	}

	const tempUntil = input.temporaryBlocks[ input.packageName ] ?? 0;
	if ( tempUntil > input.nowMs ) {
		return {
			blocked: true,
			reason: 'Quick block active',
			ruleLabel: 'Temporary Block',
		};
	}

	const nowDate = new Date( input.nowMs );
	const activeSchedule = input.schedules.find( ( schedule ) =>
		isRestrictionActiveAt( schedule, nowDate, input.packageName ),
	);
	if ( activeSchedule ) {
		return {
			blocked: true,
			reason: `Scheduled focus window: ${ activeSchedule.name }`,
			ruleLabel: activeSchedule.name,
		};
	}

	if ( input.blockedPackages.includes( input.packageName ) ) {
		if ( input.detoxUntil > input.nowMs ) {
			return {
				blocked: true,
				reason: 'Digital Detox session active',
				ruleLabel: 'Digital Detox',
			};
		}
		if ( input.strictFocusUntil > input.nowMs ) {
			return {
				blocked: true,
				reason: 'Strict Focus session active',
				ruleLabel: 'Strict Focus',
			};
		}
	}

	return { blocked: false };
}
