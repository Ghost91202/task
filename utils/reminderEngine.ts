import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDb } from '../database/localDb';
import {
	getNextReminderOccurrence,
	parseRecurrenceRule,
	serializeRecurrenceRule,
	type PureReminderRecurrence,
} from './reminderSchedule';
import { resolveNotificationSound } from './soundCatalog';

export type ReminderMode = 'reminder' | 'alarm';
export type ReminderRecurrence = PureReminderRecurrence;

export interface LocalReminder {
	id: string;
	userId: string;
	sourceType: 'task' | 'exam' | 'habit' | 'flashcard' | 'focus' | 'planner' | 'wellbeing' | 'alarm';
	sourceId: string | null;
	title: string;
	body: string;
	scheduledAt: Date;
	timezone?: string;
	recurrence?: ReminderRecurrence;
	customDays?: number[];
	mode?: ReminderMode;
	sound?: string;
	vibrate?: boolean;
	snoozeMinutes?: number;
	data?: Record<string, unknown>;
}

export interface StoredReminderRecord {
	id: string;
	user_id: string;
	source_type: LocalReminder[ 'sourceType' ];
	source_id: string | null;
	title: string;
	body: string;
	scheduled_at: string;
	timezone: string | null;
	recurrence_rule: string | null;
	notification_mode: ReminderMode;
	sound: string;
	vibrate: number;
	snooze_minutes: number;
	enabled: number;
	next_occurrence: string | null;
	last_occurrence: string | null;
	updated_at: string;
}

interface StoredReminderSchedule {
	osIdentifiers: string[];
	nextOccurrence: string;
}

const REGISTRY_KEY = '7ask_local_reminder_registry';
const MAX_SCHEDULED_OCCURRENCES = 24;

async function readRegistry(): Promise<Record<string, StoredReminderSchedule>> {
	try {
		const raw = await AsyncStorage.getItem( REGISTRY_KEY );
		const parsed = raw ? JSON.parse( raw ) : {};
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}

async function writeRegistry( registry: Record<string, StoredReminderSchedule> ): Promise<void> {
	await AsyncStorage.setItem( REGISTRY_KEY, JSON.stringify( registry ) );
}

export function getNextRecurrence(
	current: Date,
	recurrence: ReminderRecurrence,
	customDays: number[] = [],
	anchorDay?: number
): Date | null {
	return getNextReminderOccurrence( current, recurrence, customDays, anchorDay );
}

export function getReminderOccurrences(
	start: Date,
	recurrence: ReminderRecurrence,
	horizonDays = 60,
	customDays: number[] = []
): Date[] {
	if ( Number.isNaN( start.getTime() ) ) return [];
	const occurrences: Date[] = [];
	const nowMs = Date.now();
	const end = new Date( Math.max( start.getTime(), nowMs ) );
	end.setDate( end.getDate() + horizonDays );

	const anchorDay = start.getDate();
	let cursor = new Date( start );
	let safety = 0;

	// If a recurring alarm start date is in the past, advance cleanly to its next valid occurrence
	while ( recurrence !== 'ONCE' && cursor.getTime() <= nowMs && safety < 400 ) {
		const next = getNextReminderOccurrence( cursor, recurrence, customDays, anchorDay );
		if ( !next ) break;
		cursor = next;
		safety++;
	}

	while (
		cursor.getTime() <= end.getTime() &&
		cursor.getTime() > nowMs &&
		occurrences.length < MAX_SCHEDULED_OCCURRENCES
	) {
		occurrences.push( new Date( cursor ) );
		const next = getNextReminderOccurrence( cursor, recurrence, customDays, anchorDay );
		if ( !next ) break;
		cursor = next;
	}

	return occurrences;
}

function getCategoryIdentifier( reminder: LocalReminder ): string | undefined {
	if ( reminder.mode === 'alarm' ) return '7ask_study_alarm';
	if ( reminder.sourceType === 'task' ) return '7ask_task_reminder';
	if ( reminder.sourceType === 'habit' ) return '7ask_habit_reminder';
	return undefined;
}

async function cancelOsTriggersOnly( reminderId: string ): Promise<void> {
	if ( Platform.OS === 'web' ) return;
	const registry = await readRegistry();
	const schedule = registry[ reminderId ];
	if ( !schedule ) return;
	const notifications = await import( 'expo-notifications' );
	for ( const identifier of schedule.osIdentifiers ) {
		try {
			await notifications.cancelScheduledNotificationAsync( identifier );
		} catch { }
	}
	delete registry[ reminderId ];
	await writeRegistry( registry );
}

export async function cancelLocalReminder( reminderId: string ): Promise<void> {
	await cancelOsTriggersOnly( `${ reminderId }:snooze` );
	await cancelOsTriggersOnly( reminderId );
	try {
		const db = await getDb();
		await db.runAsync(
			'UPDATE local_reminders SET enabled = 0, updated_at = ? WHERE id = ?',
			[ new Date().toISOString(), reminderId ]
		);
	} catch { }
}

export async function deleteLocalReminder( reminderId: string ): Promise<void> {
	await cancelOsTriggersOnly( `${ reminderId }:snooze` );
	await cancelOsTriggersOnly( reminderId );
	try {
		const db = await getDb();
		await db.runAsync( 'DELETE FROM local_reminder_occurrences WHERE reminder_id = ?', [ reminderId ] );
		await db.runAsync( 'DELETE FROM local_reminders WHERE id = ?', [ reminderId ] );
	} catch { }
}

export async function cancelUserReminders( userId: string ): Promise<void> {
	const db = await getDb();
	const rows = await db.getAllAsync<{ id: string }>(
		'SELECT id FROM local_reminders WHERE user_id = ? AND enabled = 1',
		[ userId ]
	);
	for ( const row of rows ) {
		await cancelOsTriggersOnly( `${ row.id }:snooze` );
		await cancelLocalReminder( row.id );
	}
}

export async function listUserReminders(
	userId: string,
	options?: { sourceType?: LocalReminder[ 'sourceType' ]; enabledOnly?: boolean }
): Promise<StoredReminderRecord[]> {
	try {
		const db = await getDb();
		const clauses = [ 'user_id = ?' ];
		const args: unknown[] = [ userId ];
		if ( options?.sourceType ) {
			clauses.push( 'source_type = ?' );
			args.push( options.sourceType );
		}
		if ( options?.enabledOnly ) {
			clauses.push( 'enabled = 1' );
		}
		return await db.getAllAsync<StoredReminderRecord>(
			`SELECT id,user_id,source_type,source_id,title,body,scheduled_at,timezone,recurrence_rule,notification_mode,sound,vibrate,snooze_minutes,enabled,next_occurrence,last_occurrence,updated_at
       FROM local_reminders WHERE ${ clauses.join( ' AND ' ) }
       ORDER BY enabled DESC, COALESCE(next_occurrence, scheduled_at) ASC LIMIT 120`,
			args as never
		);
	} catch {
		return [];
	}
}

export async function saveReminderRecordOnly( reminder: LocalReminder, enabled = true ): Promise<void> {
	const recurrence = reminder.recurrence ?? 'ONCE';
	const rule = serializeRecurrenceRule( recurrence, reminder.customDays );
	const occurrences = getReminderOccurrences( reminder.scheduledAt, recurrence, 60, reminder.customDays );
	const db = await getDb();
	await db.runAsync(
		`INSERT OR REPLACE INTO local_reminders
      (id,user_id,source_type,source_id,title,body,scheduled_at,timezone,recurrence_rule,notification_mode,sound,vibrate,snooze_minutes,enabled,os_identifier,next_occurrence,last_occurrence,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		[
			reminder.id,
			reminder.userId,
			reminder.sourceType,
			reminder.sourceId,
			reminder.title,
			reminder.body,
			reminder.scheduledAt.toISOString(),
			reminder.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
			rule,
			reminder.mode ?? 'reminder',
			reminder.sound ?? 'default',
			reminder.vibrate === false ? 0 : 1,
			reminder.snoozeMinutes ?? 10,
			enabled ? 1 : 0,
			'[]',
			occurrences[ 0 ] ? occurrences[ 0 ].toISOString() : reminder.scheduledAt.toISOString(),
			null,
			new Date().toISOString(),
		]
	);
}

export async function scheduleLocalReminder( reminder: LocalReminder ): Promise<string[]> {
	const recurrence = reminder.recurrence ?? 'ONCE';
	const rule = serializeRecurrenceRule( recurrence, reminder.customDays );
	const occurrences = getReminderOccurrences( reminder.scheduledAt, recurrence, 60, reminder.customDays );

	// Persist local SQLite metadata even offline / web preview
	await saveReminderRecordOnly( reminder, occurrences.length > 0 );
	if ( Platform.OS === 'web' ) {
		return occurrences.map( ( _o, index ) => `${ reminder.id }:web:${ index }` );
	}

	await cancelOsTriggersOnly( reminder.id );
	if ( occurrences.length === 0 ) return [];

	const notifications = await import( 'expo-notifications' );
	let permission = await notifications.getPermissionsAsync();
	if ( !permission.granted && permission.canAskAgain ) {
		const { configureNotifications } = await import( './deviceNotifications' );
		await configureNotifications();
		permission = await notifications.requestPermissionsAsync();
	}
	if ( !permission.granted ) {
		throw new Error( 'Enable Android notification permission so alarms and reminders can ring.' );
	}

	const registry = await readRegistry();
	const identifiers: string[] = [];
	const { resolveNotificationSound } = await import( './soundCatalog' );
	const resolvedSound = resolveNotificationSound( reminder.sound, reminder.mode === 'alarm' ? 'alarm' : 'reminder' );
	const channelId = resolvedSound.channelId;

	for ( let index = 0; index < occurrences.length; index++ ) {
		const occurrence = occurrences[ index ];
		const identifier = `${ reminder.id }:${ index }`;
		try {
			await notifications.scheduleNotificationAsync( {
				identifier,
				content: {
					title: reminder.title,
					body: reminder.body,
					sound: resolvedSound.soundValue,
					vibrate: reminder.vibrate === false ? undefined : [ 0, 300, 200, 300 ],
					categoryIdentifier: getCategoryIdentifier( reminder ),
					data: {
						kind: reminder.sourceType,
						sourceId: reminder.sourceId,
						reminderId: reminder.id,
						userId: reminder.userId,
						snoozeMinutes: reminder.snoozeMinutes ?? 10,
						soundProfile: reminder.sound ?? 'default',
						recurrenceRule: rule,
						...( reminder.data ?? {} ),
					},
				},
				trigger: {
					type: notifications.SchedulableTriggerInputTypes.DATE,
					date: occurrence,
					channelId,
				},
			} );
			identifiers.push( identifier );
		} catch ( err ) {
			if ( index === 0 ) {
				throw new Error( err instanceof Error ? err.message : 'Unable to schedule alarm on Android.' );
			}
		}
	}

	if ( identifiers.length === 0 ) return [];
	registry[ reminder.id ] = {
		osIdentifiers: identifiers,
		nextOccurrence: occurrences[ 0 ].toISOString(),
	};
	await writeRegistry( registry );

	const db = await getDb();
	await db.runAsync(
		'UPDATE local_reminders SET os_identifier = ?, next_occurrence = ?, enabled = 1, updated_at = ? WHERE id = ?',
		[ JSON.stringify( identifiers ), occurrences[ 0 ].toISOString(), new Date().toISOString(), reminder.id ]
	);

	return identifiers;
}

export async function snoozeLocalReminder( reminderId: string, minutes: number ): Promise<string[]> {
	const safeMinutes = Math.max( 1, Math.min( 120, Math.round( minutes ) ) );
	const db = await getDb();
	const row = await db.getFirstAsync<StoredReminderRecord>(
		'SELECT * FROM local_reminders WHERE id = ?',
		[ reminderId ]
	);
	if ( !row || row.enabled !== 1 ) return [];

	// Prevent duplicate active snoozes by cancelling any prior canonical snooze trigger first
	const snoozeTriggerKey = `${ reminderId }:snooze`;
	await cancelOsTriggersOnly( snoozeTriggerKey );

	const snoozedAt = new Date( Date.now() + safeMinutes * 60_000 );
	const occurrenceId = `${ reminderId }:snooze:${ snoozedAt.getTime() }`;
	await db.runAsync(
		`INSERT OR REPLACE INTO local_reminder_occurrences (id,reminder_id,scheduled_at,snoozed_until,status,updated_at)
     VALUES (?,?,?,?,?,?)`,
		[ occurrenceId, reminderId, row.scheduled_at, snoozedAt.toISOString(), 'snoozed', new Date().toISOString() ]
	);

	if ( Platform.OS === 'web' ) {
		return [ snoozeTriggerKey ];
	}

	const notifications = await import( 'expo-notifications' );
	let permission = await notifications.getPermissionsAsync();
	if ( !permission.granted && permission.canAskAgain ) {
		permission = await notifications.requestPermissionsAsync();
	}
	if ( !permission.granted ) return [];

	const soundConfig = resolveNotificationSound(
		row.sound ?? undefined,
		row.notification_mode === 'alarm' ? 'alarm' : 'reminder'
	);

	try {
		const scheduledId = await notifications.scheduleNotificationAsync( {
			identifier: snoozeTriggerKey,
			content: {
				title: row.title,
				body: `Snoozed (${ safeMinutes } min): ${ row.body }`,
				sound: soundConfig.soundValue,
				vibrate: row.vibrate === 0 ? undefined : [ 0, 300, 200, 300 ],
				categoryIdentifier: row.notification_mode === 'alarm' ? '7ask_study_alarm' : '7ask_task_reminder',
				data: {
					kind: row.source_type,
					sourceId: row.source_id,
					reminderId,
					userId: row.user_id,
					snoozeMinutes: safeMinutes,
					isSnooze: true,
				},
			},
			trigger: {
				type: notifications.SchedulableTriggerInputTypes.DATE,
				date: snoozedAt,
				channelId: soundConfig.channelId,
			},
		} );
		const registry = await readRegistry();
		registry[ snoozeTriggerKey ] = {
			osIdentifiers: [ scheduledId ],
			nextOccurrence: snoozedAt.toISOString(),
		};
		await writeRegistry( registry );
		return [ scheduledId ];
	} catch {
		return [];
	}
}

export async function dismissLocalReminder( reminderId: string ): Promise<void> {
	await cancelOsTriggersOnly( `${ reminderId }:snooze` );
	try {
		const db = await getDb();
		const row = await db.getFirstAsync<StoredReminderRecord>(
			'SELECT * FROM local_reminders WHERE id = ?',
			[ reminderId ]
		);
		if ( !row ) return;
		const nowIso = new Date().toISOString();
		const parsed = parseRecurrenceRule( row.recurrence_rule );
		if ( parsed.recurrence === 'ONCE' ) {
			await cancelLocalReminder( reminderId );
		} else {
			await db.runAsync(
				'UPDATE local_reminders SET last_occurrence = ?, updated_at = ? WHERE id = ?',
				[ nowIso, nowIso, reminderId ]
			);
		}
	} catch { }
}

export async function toggleLocalReminder( reminderId: string, enabled: boolean ): Promise<void> {
	const db = await getDb();
	const row = await db.getFirstAsync<StoredReminderRecord>(
		'SELECT * FROM local_reminders WHERE id = ?',
		[ reminderId ]
	);
	if ( !row ) return;
	if ( !enabled ) {
		await cancelLocalReminder( reminderId );
		return;
	}
	const { recurrence, customDays } = parseRecurrenceRule( row.recurrence_rule );
	await scheduleLocalReminder( {
		id: row.id,
		userId: row.user_id,
		sourceType: row.source_type,
		sourceId: row.source_id,
		title: row.title,
		body: row.body,
		scheduledAt: new Date( row.scheduled_at ),
		timezone: row.timezone ?? undefined,
		recurrence,
		customDays,
		mode: row.notification_mode,
		sound: ( row.sound as LocalReminder[ 'sound'] ) || 'default',
		vibrate: row.vibrate !== 0,
		snoozeMinutes: row.snooze_minutes || 10,
	} );
}

export async function reconcileUserReminders( userId: string ): Promise<void> {
	if ( Platform.OS === 'web' ) return;
	const rows = await listUserReminders( userId, { enabledOnly: true } );
	for ( const row of rows ) {
		if ( row.source_type !== 'alarm' && row.source_type !== 'planner' && row.source_type !== 'flashcard' ) {
			continue;
		}
		const { recurrence, customDays } = parseRecurrenceRule( row.recurrence_rule );
		await scheduleLocalReminder( {
			id: row.id,
			userId: row.user_id,
			sourceType: row.source_type,
			sourceId: row.source_id,
			title: row.title,
			body: row.body,
			scheduledAt: new Date( row.scheduled_at ),
			timezone: row.timezone ?? undefined,
			recurrence,
			customDays,
			mode: row.notification_mode,
			sound: ( row.sound as LocalReminder[ 'sound'] ) || 'default',
			vibrate: row.vibrate !== 0,
			snoozeMinutes: row.snooze_minutes || 10,
		} );
	}
}
