import { enqueueSync, getDb, getQueuedRecordActions } from '../database/localDb';
import type {
	AppBlockEntry,
	AppCategory,
	AppRestrictionSchedule,
	AppUsageLog,
	DetoxSession,
	WellbeingSummary,
} from '../types';
import { detectAppCategory, isRestrictionActiveAt } from '../utils/digitalWellbeing';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import { isPublicSchemaMissing, markPublicSchemaAvailable, reportPublicSchemaError } from '../services/supabase/schemaStatus';

const nowIso = () => new Date().toISOString();
const localDateKey = ( date: Date ) => [
	date.getFullYear(),
	String( date.getMonth() + 1 ).padStart( 2, '0' ),
	String( date.getDate() ).padStart( 2, '0' ),
].join( '-' );

function isNewer( candidate: string, previous: string ): boolean {
	const candidateTime = Date.parse( candidate );
	const previousTime = Date.parse( previous );
	return Number.isFinite( candidateTime ) && Number.isFinite( previousTime )
		? candidateTime > previousTime
		: candidate > previous;
}

function cloudBlockedApp( app: AppBlockEntry ) {
	return { ...app, is_active: Boolean( app.is_active ), is_deleted: Boolean( app.is_deleted ) };
}

function cloudSchedule( schedule: AppRestrictionSchedule ) {
	return { ...schedule, enabled: Boolean( schedule.enabled ), is_deleted: Boolean( schedule.is_deleted ) };
}

async function queueCloudRecord(
	action: 'insert' | 'update',
	tableName: 'app_restrictions' | 'restriction_schedules',
	userId: string,
	payload: AppBlockEntry | AppRestrictionSchedule,
): Promise<void> {
	if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
	await enqueueSync( action, tableName, tableName === 'app_restrictions'
		? cloudBlockedApp( payload as AppBlockEntry )
		: cloudSchedule( payload as AppRestrictionSchedule ) );
	try {
		const { syncPendingChanges } = await import( '../services/supabase/syncService' );
		await syncPendingChanges( userId );
	} catch ( error ) {
		console.warn( '[Wellbeing] Cloud write queued for retry; local setting is retained:', error );
	}
}

async function syncBlockedAppsFromCloud(
	userId: string,
	localRows: AppBlockEntry[],
): Promise<AppBlockEntry[]> {
	if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) {
		return localRows.filter( ( app ) => !app.is_deleted );
	}

	try {
		const pendingIds = new Set(
			( await getQueuedRecordActions( 'app_restrictions', userId ) ).map( ( action ) => action.recordId ),
		);
		const { data, error } = await supabase.from( 'app_restrictions' ).select( '*' ).eq( 'user_id', userId );
		if ( error ) {
			if ( !reportPublicSchemaError( error ) ) console.warn( '[Wellbeing] Could not fetch cloud restrictions:', error.message );
			return localRows.filter( ( app ) => !app.is_deleted );
		}
		markPublicSchemaAvailable();

		const remoteRows = data ?? [];
		const remoteIds = new Set( remoteRows.map( ( app ) => app.id as string ) );
		const db = await getDb();
		for ( const remote of remoteRows ) {
			const local = localRows.find( ( app ) => app.id === remote.id );
			if ( pendingIds.has( remote.id ) ) continue;
			if ( local && isNewer( local.updated_at, remote.updated_at ) ) {
				await enqueueSync( 'update', 'app_restrictions', cloudBlockedApp( local ) );
				continue;
			}
			await db.runAsync(
				`INSERT OR REPLACE INTO local_blocked_apps
				 (id, user_id, package_name, label, category, is_active, daily_limit_minutes, temporary_until, is_deleted, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					remote.id,
					userId,
					remote.package_name,
					remote.label,
					remote.category,
					remote.is_active ? 1 : 0,
					remote.daily_limit_minutes,
					remote.temporary_until,
					remote.is_deleted ? 1 : 0,
					remote.created_at,
					remote.updated_at,
				],
			);
		}

		for ( const local of localRows ) {
			if ( pendingIds.has( local.id ) ) continue;
			if ( !remoteIds.has( local.id ) ) await enqueueSync( 'insert', 'app_restrictions', cloudBlockedApp( local ) );
		}
		const { syncPendingChanges } = await import( '../services/supabase/syncService' );
		await syncPendingChanges( userId );
		return ( await db.getAllAsync<AppBlockEntry>(
			'SELECT * FROM local_blocked_apps WHERE user_id = ? AND is_deleted = 0 ORDER BY updated_at DESC',
			[ userId ],
		) ).map( cloudBlockedApp );
	} catch ( error ) {
		console.warn( '[Wellbeing] Cloud restriction sync deferred; local settings are retained:', error );
		return localRows.filter( ( app ) => !app.is_deleted );
	}
}

async function syncSchedulesFromCloud(
	userId: string,
	localRows: AppRestrictionSchedule[],
): Promise<AppRestrictionSchedule[]> {
	if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) {
		return localRows.filter( ( schedule ) => !schedule.is_deleted );
	}

	try {
		const pendingIds = new Set(
			( await getQueuedRecordActions( 'restriction_schedules', userId ) ).map( ( action ) => action.recordId ),
		);
		const { data, error } = await supabase.from( 'restriction_schedules' ).select( '*' ).eq( 'user_id', userId );
		if ( error ) {
			if ( !reportPublicSchemaError( error ) ) console.warn( '[Wellbeing] Could not fetch cloud schedules:', error.message );
			return localRows.filter( ( schedule ) => !schedule.is_deleted );
		}
		markPublicSchemaAvailable();

		const remoteRows = data ?? [];
		const remoteIds = new Set( remoteRows.map( ( schedule ) => schedule.id as string ) );
		const db = await getDb();
		for ( const remote of remoteRows ) {
			const local = localRows.find( ( schedule ) => schedule.id === remote.id );
			if ( pendingIds.has( remote.id ) ) continue;
			if ( local && isNewer( local.updated_at, remote.updated_at ) ) {
				await enqueueSync( 'update', 'restriction_schedules', cloudSchedule( local ) );
				continue;
			}
			await db.runAsync(
				`INSERT OR REPLACE INTO local_restriction_schedules
				 (id, user_id, name, start_time, end_time, days, package_names, enabled, is_deleted, timezone, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					remote.id,
					userId,
					remote.name,
					remote.start_time,
					remote.end_time,
					JSON.stringify( remote.days ),
					JSON.stringify( remote.package_names ),
					remote.enabled ? 1 : 0,
					remote.is_deleted ? 1 : 0,
					remote.timezone,
					remote.created_at,
					remote.updated_at,
				],
			);
		}

		for ( const local of localRows ) {
			if ( pendingIds.has( local.id ) ) continue;
			if ( !remoteIds.has( local.id ) ) await enqueueSync( 'insert', 'restriction_schedules', cloudSchedule( local ) );
		}
		const { syncPendingChanges } = await import( '../services/supabase/syncService' );
		await syncPendingChanges( userId );
		return ( await db.getAllAsync<AppRestrictionSchedule>(
			'SELECT * FROM local_restriction_schedules WHERE user_id = ? AND is_deleted = 0 ORDER BY created_at DESC',
			[ userId ],
		) ).map( ( schedule ) => ( {
			...schedule,
			days: typeof schedule.days === 'string' ? JSON.parse( schedule.days ) as number[] : schedule.days,
			package_names: typeof schedule.package_names === 'string' ? JSON.parse( schedule.package_names ) as string[] : schedule.package_names,
			enabled: Boolean( schedule.enabled ),
			is_deleted: Boolean( schedule.is_deleted ),
		} ) );
	} catch ( error ) {
		console.warn( '[Wellbeing] Cloud schedule sync deferred; local settings are retained:', error );
		return localRows.filter( ( schedule ) => !schedule.is_deleted );
	}
}

export const wellbeingRepository = {
	async getBlockedApps( userId: string ): Promise<AppBlockEntry[]> {
		const db = await getDb();
		const localRows = await db.getAllAsync<AppBlockEntry>(
			'SELECT * FROM local_blocked_apps WHERE user_id = ? ORDER BY updated_at DESC',
			[ userId ],
		);
		return syncBlockedAppsFromCloud( userId, localRows.map( cloudBlockedApp ) );
	},

	async saveBlockedApp(
		userId: string,
		input: {
			package_name: string;
			label?: string;
			category?: AppCategory;
			enabled?: boolean;
			daily_limit_minutes?: number | null;
			temporary_until?: number | null;
		},
	): Promise<AppBlockEntry> {
		const normalizedPackage = input.package_name.trim();
		if ( !normalizedPackage ) throw new Error( 'Package name is required.' );
		if (
			input.daily_limit_minutes !== undefined &&
			input.daily_limit_minutes !== null &&
			( !Number.isInteger( input.daily_limit_minutes ) || input.daily_limit_minutes < 1 )
		) {
			throw new Error( 'Daily usage limits must be a positive whole number of minutes.' );
		}
		if ( input.temporary_until !== undefined && input.temporary_until !== null &&
			( !Number.isSafeInteger( input.temporary_until ) || input.temporary_until <= 0 ) ) {
			throw new Error( 'Temporary block expiry must be a valid timestamp.' );
		}

		const db = await getDb();
		const existing = await db.getFirstAsync<AppBlockEntry>(
			'SELECT * FROM local_blocked_apps WHERE user_id = ? AND package_name = ?',
			[ userId, normalizedPackage ],
		);

		const category: AppCategory = input.category ?? detectAppCategory( normalizedPackage );
		const timestamp = nowIso();
		const app: AppBlockEntry = {
			id: existing?.id ?? `appblock_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			user_id: userId,
			package_name: normalizedPackage,
			label: ( input.label ?? existing?.label ?? normalizedPackage ).trim() || normalizedPackage,
			category,
			is_active: input.enabled ?? existing?.is_active ?? true,
			daily_limit_minutes: input.daily_limit_minutes === undefined
				? existing?.daily_limit_minutes ?? null
				: input.daily_limit_minutes,
			temporary_until: input.temporary_until === undefined
				? existing?.temporary_until ?? null
				: input.temporary_until,
			is_deleted: false,
			created_at: existing?.created_at ?? timestamp,
			updated_at: timestamp,
		};

		await db.runAsync(
			`INSERT INTO local_blocked_apps
			 (id, user_id, package_name, label, category, is_active, daily_limit_minutes, temporary_until, is_deleted, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         package_name = excluded.package_name,
         label = excluded.label,
         category = excluded.category,
         is_active = excluded.is_active,
			   daily_limit_minutes = excluded.daily_limit_minutes,
			   temporary_until = excluded.temporary_until,
		   is_deleted = excluded.is_deleted,
         updated_at = excluded.updated_at`,
			[
				app.id,
				app.user_id,
				app.package_name,
				app.label,
				app.category,
				app.is_active ? 1 : 0,
				(app.daily_limit_minutes ?? null),
				app.temporary_until,
				0,
				app.created_at,
				app.updated_at,
			],
		);
		await queueCloudRecord( existing ? 'update' : 'insert', 'app_restrictions', userId, app );

		return app;
	},

	async removeBlockedApp( userId: string, packageName: string ): Promise<void> {
		const db = await getDb();
		const existing = await db.getFirstAsync<AppBlockEntry>(
			'SELECT * FROM local_blocked_apps WHERE user_id = ? AND package_name = ?',
			[ userId, packageName ],
		);
		if ( !existing ) return;
		const deleted = { ...existing, is_deleted: true, updated_at: nowIso() };
		await db.runAsync(
			'UPDATE local_blocked_apps SET is_deleted = 1, updated_at = ? WHERE user_id = ? AND package_name = ?',
			[ deleted.updated_at, userId, packageName ],
		);
		await queueCloudRecord( 'update', 'app_restrictions', userId, deleted );
	},

	async getSchedules( userId: string ): Promise<AppRestrictionSchedule[]> {
		const db = await getDb();
		const rows = await db.getAllAsync<
			Omit<AppRestrictionSchedule, 'days' | 'package_names'> & {
				days: string | number[];
				package_names: string | string[];
			}
		>(
			'SELECT * FROM local_restriction_schedules WHERE user_id = ? ORDER BY created_at DESC',
			[ userId ],
		);

		const localRows = rows.map( ( row ) => ( {
			...row,
			enabled: Boolean( row.enabled ),
			is_deleted: Boolean( row.is_deleted ),
			days: typeof row.days === 'string'
				? ( () => {
					try {
						const parsed = JSON.parse( row.days );
						return Array.isArray( parsed ) ? parsed.map( ( value ) => Number( value ) ) : [];
					} catch {
						return [];
					}
				} )()
				: Array.isArray( row.days )
					? row.days.map( ( value ) => Number( value ) )
					: [],
			package_names: typeof row.package_names === 'string'
				? ( () => {
					try {
						const parsed = JSON.parse( row.package_names );
						return Array.isArray( parsed ) ? parsed.filter( ( value ) => typeof value === 'string' ) : [];
					} catch {
						return [];
					}
				} )()
				: Array.isArray( row.package_names )
					? row.package_names.filter( ( value ) => typeof value === 'string' )
					: [],
		} ) );
		return syncSchedulesFromCloud( userId, localRows );
	},

	async saveSchedule(
		userId: string,
		input: {
			id?: string;
			name: string;
			start_time: string;
			end_time: string;
			days: number[];
			package_names: string[];
			enabled?: boolean;
			timezone?: string;
		},
	): Promise<AppRestrictionSchedule> {
		const db = await getDb();
		const timestamp = nowIso();
		const existing = input.id
			? await db.getFirstAsync<{ created_at: string }>(
				'SELECT created_at FROM local_restriction_schedules WHERE user_id = ? AND id = ?',
				[ userId, input.id ],
			)
			: null;
		const schedule: AppRestrictionSchedule = {
			id: input.id ?? `schedule_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			user_id: userId,
			name: input.name.trim() || 'Focus schedule',
			start_time: input.start_time,
			end_time: input.end_time,
			days: input.days,
			package_names: Array.from( new Set( input.package_names.map( ( value ) => value.trim() ).filter( Boolean ) ) ),
			enabled: input.enabled ?? true,
			is_deleted: false,
			timezone: input.timezone ?? 'UTC',
			created_at: existing?.created_at ?? timestamp,
			updated_at: timestamp,
		};

		await db.runAsync(
			`INSERT INTO local_restriction_schedules
	(id, user_id, name, start_time, end_time, days, package_names, enabled, is_deleted, timezone, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         start_time = excluded.start_time,
         end_time = excluded.end_time,
         days = excluded.days,
		 package_names = excluded.package_names,
         enabled = excluded.enabled,
		 is_deleted = excluded.is_deleted,
         timezone = excluded.timezone,
         updated_at = excluded.updated_at`,
			[
				schedule.id,
				schedule.user_id,
				schedule.name,
				schedule.start_time,
				schedule.end_time,
				JSON.stringify( schedule.days ),
				JSON.stringify( schedule.package_names ),
				schedule.enabled ? 1 : 0,
				0,
				schedule.timezone,
				schedule.created_at,
				schedule.updated_at,
			],
		);
		await queueCloudRecord( existing ? 'update' : 'insert', 'restriction_schedules', userId, schedule );

		return schedule;
	},

	async getActiveSchedules( userId: string, now: Date = new Date(), packageName?: string ): Promise<AppRestrictionSchedule[]> {
		const schedules = await this.getSchedules( userId );
		return schedules.filter( ( schedule ) => isRestrictionActiveAt( schedule, now, packageName ) );
	},

	async removeSchedule( userId: string, scheduleId: string ): Promise<void> {
		const db = await getDb();
		const existing = await db.getFirstAsync<AppRestrictionSchedule>(
			'SELECT * FROM local_restriction_schedules WHERE user_id = ? AND id = ?',
			[ userId, scheduleId ],
		);
		if ( !existing ) return;
		const deleted = {
			...existing,
			is_deleted: true,
			updated_at: nowIso(),
			days: typeof existing.days === 'string' ? JSON.parse( existing.days ) as number[] : existing.days,
			package_names: typeof existing.package_names === 'string'
				? JSON.parse( existing.package_names ) as string[]
				: existing.package_names,
			enabled: Boolean( existing.enabled ),
		};
		await db.runAsync(
			'UPDATE local_restriction_schedules SET is_deleted = 1, updated_at = ? WHERE user_id = ? AND id = ?',
			[ deleted.updated_at, userId, scheduleId ],
		);
		await queueCloudRecord( 'update', 'restriction_schedules', userId, deleted );
	},

	async getUsageLogs( userId: string, date: string ): Promise<AppUsageLog[]> {
		const db = await getDb();
		return db.getAllAsync<AppUsageLog>(
			'SELECT * FROM local_app_usage_logs WHERE user_id = ? AND usage_date = ? ORDER BY usage_minutes DESC',
			[ userId, date ],
		);
	},

	async addUsageLog(
		userId: string,
		input: { package_name: string; label: string; category: AppCategory; usage_minutes: number; launches: number; usage_date?: string },
	): Promise<AppUsageLog> {
		const timestamp = nowIso();
		const usageDate = input.usage_date ?? timestamp.slice( 0, 10 );
		const db = await getDb();
		const existing = await db.getFirstAsync<AppUsageLog>(
			'SELECT * FROM local_app_usage_logs WHERE user_id = ? AND package_name = ? AND usage_date = ?',
			[ userId, input.package_name, usageDate ],
		);

		const appUsage: AppUsageLog = {
			id: existing?.id ?? `usage_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			user_id: userId,
			package_name: input.package_name,
			label: input.label,
			category: input.category,
			usage_minutes: ( existing?.usage_minutes ?? 0 ) + Math.max( 0, input.usage_minutes ),
			launches: ( existing?.launches ?? 0 ) + Math.max( 0, input.launches ),
			usage_date: usageDate,
			created_at: existing?.created_at ?? timestamp,
			updated_at: timestamp,
		};

		await db.runAsync(
			`INSERT INTO local_app_usage_logs
       (id, user_id, package_name, label, category, usage_minutes, launches, usage_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         usage_minutes = excluded.usage_minutes,
         launches = excluded.launches,
         updated_at = excluded.updated_at`,
			[
				appUsage.id,
				appUsage.user_id,
				appUsage.package_name,
				appUsage.label,
				appUsage.category,
				appUsage.usage_minutes,
				appUsage.launches,
				appUsage.usage_date,
				appUsage.created_at,
				appUsage.updated_at,
			],
		);

		return appUsage;
	},

	async setUsageSnapshot(
		userId: string,
		input: { package_name: string; label: string; category: AppCategory; usage_minutes: number; launches: number; usage_date?: string },
	): Promise<void> {
		const timestamp = nowIso();
		const usageDate = input.usage_date ?? timestamp.slice( 0, 10 );
		const id = `usage_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`;
		const db = await getDb();

		await db.runAsync(
			`INSERT INTO local_app_usage_logs
       (id, user_id, package_name, label, category, usage_minutes, launches, usage_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, package_name, usage_date) DO UPDATE SET
         label = excluded.label,
         category = excluded.category,
         usage_minutes = excluded.usage_minutes,
         launches = excluded.launches,
         updated_at = excluded.updated_at`,
			[
				id,
				userId,
				input.package_name,
				input.label,
				input.category,
				Math.max( 0, input.usage_minutes ),
				Math.max( 0, input.launches ),
				usageDate,
				timestamp,
				timestamp,
			],
		);
	},

	async getDetoxSessions( userId: string ): Promise<DetoxSession[]> {
		const db = await getDb();
		return db.getAllAsync<DetoxSession>(
			'SELECT * FROM local_detox_sessions WHERE user_id = ? ORDER BY started_at DESC',
			[ userId ],
		);
	},

	async saveDetoxSession(
		userId: string,
		input: { id?: string; duration_minutes: number; completed: boolean; started_at?: string; ended_at?: string | null },
	): Promise<DetoxSession> {
		const db = await getDb();
		const timestamp = nowIso();
		const session: DetoxSession = {
			id: input.id ?? `detox_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			user_id: userId,
			duration_minutes: input.duration_minutes,
			completed: input.completed,
			started_at: input.started_at ?? timestamp,
			ended_at: input.ended_at ?? ( input.completed ? timestamp : null ),
			created_at: timestamp,
			updated_at: timestamp,
		};

		await db.runAsync(
			`INSERT INTO local_detox_sessions
       (id, user_id, duration_minutes, completed, started_at, ended_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         duration_minutes = excluded.duration_minutes,
         completed = excluded.completed,
         started_at = excluded.started_at,
         ended_at = excluded.ended_at,
         updated_at = excluded.updated_at`,
			[
				session.id,
				session.user_id,
				session.duration_minutes,
				session.completed ? 1 : 0,
				session.started_at,
				session.ended_at,
				(session.created_at ?? timestamp),
				(session.updated_at ?? timestamp),
			],
		);

		return session;
	},

	async getWellbeingSummary( userId: string ): Promise<WellbeingSummary> {
		const [ blocked, schedules, logs ] = await Promise.all( [
			this.getBlockedApps( userId ),
			this.getSchedules( userId ),
			this.getUsageLogs( userId, localDateKey( new Date() ) ),
		] );

		const activeSchedules = schedules.filter( ( schedule ) => isRestrictionActiveAt( schedule, new Date() ) ).length;
		const trackedMinutes = logs.reduce( ( total, item ) => total + item.usage_minutes, 0 );
		const completedDetox = ( await this.getDetoxSessions( userId ) ).filter( ( entry ) => entry.completed ).length;

		return {
			blockedApps: blocked.filter( ( entry ) => entry.is_active ).length,
			activeSchedules,
			trackedMinutes,
			completedDetox,
		};
	},
};
