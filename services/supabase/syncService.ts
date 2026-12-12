import { z } from 'zod';
import {
	getLocalSessionStatus,
	getPendingSyncQueue,
	markLocalSessionSynced,
	pruneOrphanedInterruptionSyncItems,
	recordSyncFailure,
	removeSyncQueueItem,
	retryBlockedSyncChanges,
} from '../../database/localDb';
import { isUuid } from '../../utils/idUtils';
import { isSupabaseConfigured, supabase } from './client';
import {
	isPublicSchemaMissing,
	markPublicSchemaAvailable,
	reportPublicSchemaError,
} from './schemaStatus';

const subjectSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	name: z.string().min( 1 ),
	description: z.string().nullable().optional(),
	color: z.string(),
	icon: z.string().nullable().optional(),
	goal_minutes_per_week: z.number().int().nonnegative(),
	total_seconds: z.number().int().nonnegative(),
	is_archived: z.boolean().optional(),
	archived_at: z.string().nullable().optional(),
	created_at: z.string(),
	updated_at: z.string(),
} );

const focusSessionSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	subject_id: z.string().uuid().nullable(),
	task_id: z.string().uuid().nullable().optional(),
	start_time: z.string(),
	end_time: z.string().nullable(),
	duration_seconds: z.number().int().nonnegative().nullable(),
	status: z.enum( [ 'active', 'completed', 'cancelled', 'interrupted' ] ),
	session_type: z.enum( [ 'focus', 'break', 'deep_work', 'short_focus' ] ),
	focus_mode: z.enum( [ 'pomodoro', 'deep_work', 'short_focus', 'long_focus', 'countdown', 'stopwatch', 'custom' ] ),
	productivity_rating: z.number().int().min( 1 ).max( 5 ).nullable(),
	notes: z.string().nullable(),
	accomplishment: z.string().nullable().optional(),
	distractions: z.string().nullable().optional(),
	created_at: z.string(),
} );

const focusInterruptionSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	session_id: z.string().uuid(),
	interrupted_at: z.string(),
	reason: z.string().max( 500 ).nullable(),
	created_at: z.string(),
} );

const preferencesSchema = z.object( {
	user_id: z.string().uuid(),
	theme: z.enum( [ 'system', 'light', 'dark' ] ),
	haptics_enabled: z.boolean(),
	notifications_enabled: z.boolean(),
	keep_screen_awake: z.boolean(),
	sound_enabled: z.boolean(),
	selected_sound: z.enum( [ 'rain', 'forest', 'white_noise', 'brown_noise', 'fireplace', 'ocean' ] ),
	sound_volume: z.number().min( 0 ).max( 1 ),
	updated_at: z.string(),
} );

const goalSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	subject_id: z.string().uuid().nullable(),
	goal_type: z.enum( [ 'daily', 'weekly', 'monthly', 'subject' ] ),
	target_minutes: z.number().int().positive(),
	period_start: z.string().nullable(),
	period_end: z.string().nullable(),
	created_at: z.string(),
} );

const studyPlanSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	title: z.string().min( 1 ).max( 160 ),
	description: z.string().nullable(),
	status: z.enum( [ 'active', 'completed', 'archived' ] ),
	created_at: z.string(),
	updated_at: z.string(),
} );

const studyTaskSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	plan_id: z.string().uuid().nullable(),
	parent_task_id: z.string().uuid().nullable(),
	subject_id: z.string().uuid().nullable(),
	title: z.string().min( 1 ).max( 200 ),
	details: z.string().nullable(),
	due_at: z.string().nullable(),
	priority: z.number().int().min( 1 ).max( 4 ),
	estimated_minutes: z.number().int().min( 1 ).max( 1440 ),
	completed_at: z.string().nullable(),
	sort_order: z.number().int(),
	goal_id: z.string().uuid().nullable().optional(),
	scheduled_start: z.string().nullable().optional(),
	scheduled_end: z.string().nullable().optional(),
	recurrence_rule: z.string().nullable().optional(),
	created_at: z.string(),
	updated_at: z.string(),
} );

const longTermGoalSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	parent_goal_id: z.string().uuid().nullable(),
	level: z.enum( [ 'annual', 'quarterly', 'monthly', 'weekly' ] ),
	title: z.string().min( 1 ).max( 160 ),
	description: z.string().nullable(),
	category: z.string().min( 1 ).max( 40 ),
	subject_id: z.string().uuid().nullable(),
	period_key: z.string().min( 4 ).max( 20 ),
	target_minutes: z.number().int().nonnegative(),
	status: z.enum( [ 'active', 'completed', 'archived' ] ),
	created_at: z.string(),
	updated_at: z.string(),
} );

const examSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	subject_id: z.string().uuid().nullable(),
	title: z.string().min( 1 ).max( 160 ),
	exam_date: z.string(),
	created_at: z.string(),
	updated_at: z.string(),
} );

const examTopicSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	exam_id: z.string().uuid(),
	title: z.string().min( 1 ).max( 200 ),
	is_completed: z.boolean(),
	created_at: z.string(),
} );

const flashcardSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	subject_id: z.string().uuid().nullable(),
	topic: z.string().nullable(),
	question: z.string().min( 1 ).max( 5000 ),
	answer: z.string().min( 1 ).max( 10000 ),
	due_at: z.string(),
	interval_days: z.number().int().positive().max(36500),
	correct_count: z.number().int().nonnegative(),
	incorrect_count: z.number().int().nonnegative(),
	is_difficult: z.boolean(),
	repetitions: z.number().int().nonnegative().nullable().optional(),
	ease_factor: z.number().min(1.3).nullable().optional(),
	created_at: z.string(),
	updated_at: z.string(),
} );

const learningNoteSchema = z.object( {
	id: z.string().uuid(),
	user_id: z.string().uuid(),
	subject_id: z.string().uuid().nullable(),
	title: z.string().min( 1 ).max( 160 ),
	content: z.string().max( 30000 ),
	created_at: z.string(),
	updated_at: z.string(),
} );

const appRestrictionSchema = z.object( {
	id: z.string().min( 1 ),
	user_id: z.string().uuid(),
	package_name: z.string().min( 1 ).max( 255 ),
	label: z.string().min( 1 ),
	category: z.enum( [ 'social', 'games', 'entertainment', 'video', 'browsing', 'custom' ] ),
	is_active: z.boolean(),
	daily_limit_minutes: z.number().int().positive().nullable(),
	temporary_until: z.number().int().nullable(),
	is_deleted: z.boolean().optional(),
	created_at: z.string(),
	updated_at: z.string(),
} );

const restrictionScheduleSchema = z.object( {
	id: z.string().min( 1 ),
	user_id: z.string().uuid(),
	name: z.string().min( 1 ),
	start_time: z.string().regex( /^(?:[01]\d|2[0-3]):[0-5]\d$/ ),
	end_time: z.string().regex( /^(?:[01]\d|2[0-3]):[0-5]\d$/ ),
	days: z.array( z.number().int().min( 0 ).max( 6 ) ),
	package_names: z.array( z.string().min( 1 ) ),
	enabled: z.boolean(),
	is_deleted: z.boolean().optional(),
	timezone: z.string().min( 1 ),
	created_at: z.string(),
	updated_at: z.string(),
} );

type LearningTable =
	| 'study_plans'
	| 'study_plan_tasks'
	| 'long_term_goals'
	| 'exams'
	| 'exam_topics'
	| 'flashcards'
	| 'learning_notes';

type WellbeingTable = 'app_restrictions' | 'restriction_schedules';

async function syncWellbeingRecord(
	tableName: WellbeingTable,
	action: 'insert' | 'update' | 'delete',
	payload: Record<string, unknown>,
	userId: string
): Promise<{ message: string } | null> {
	const id = typeof payload.id === 'string' ? payload.id : null;
	if ( !id ) return { message: 'Invalid queued wellbeing record ID.' };

	if ( action === 'delete' ) {
		return ( await supabase.from( tableName ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
	}

	if ( tableName === 'app_restrictions' ) {
		const parsed = appRestrictionSchema.safeParse( payload );
		if ( !parsed.success ) return { message: 'Invalid queued app restriction payload.' };
		if ( parsed.data.user_id !== userId ) return { message: 'Queued wellbeing owner does not match the queue owner.' };
		return ( await supabase.from( 'app_restrictions' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
	}

	const parsed = restrictionScheduleSchema.safeParse( payload );
	if ( !parsed.success ) return { message: 'Invalid queued restriction schedule payload.' };
	if ( parsed.data.user_id !== userId ) return { message: 'Queued wellbeing owner does not match the queue owner.' };
	return ( await supabase.from( 'restriction_schedules' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
}

async function syncLearningRecord(
	tableName: LearningTable,
	action: 'insert' | 'update' | 'delete',
	payload: Record<string, unknown>,
	userId: string
): Promise<{ message: string } | null> {
	const id = typeof payload.id === 'string' && isUuid( payload.id ) ? payload.id : null;
	if ( action === 'delete' ) {
		if ( !id ) return { message: 'Invalid queued learning record ID.' };
		switch ( tableName ) {
			case 'study_plans': return ( await supabase.from( 'study_plans' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'study_plan_tasks': return ( await supabase.from( 'study_plan_tasks' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'long_term_goals': return ( await supabase.from( 'long_term_goals' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'exams': return ( await supabase.from( 'exams' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'exam_topics': return ( await supabase.from( 'exam_topics' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'flashcards': return ( await supabase.from( 'flashcards' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
			case 'learning_notes': return ( await supabase.from( 'learning_notes' ).delete().eq( 'id', id ).eq( 'user_id', userId ) ).error;
		}
	}

	switch ( tableName ) {
		case 'study_plans': {
			const parsed = studyPlanSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued study plan payload.' };
			return ( await supabase.from( 'study_plans' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'study_plan_tasks': {
			const parsed = studyTaskSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued study task payload.' };
			return ( await supabase.from( 'study_plan_tasks' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'long_term_goals': {
			const parsed = longTermGoalSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued long-term goal payload.' };
			return ( await supabase.from( 'long_term_goals' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'exams': {
			const parsed = examSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued exam payload.' };
			return ( await supabase.from( 'exams' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'exam_topics': {
			const parsed = examTopicSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued exam topic payload.' };
			return ( await supabase.from( 'exam_topics' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'flashcards': {
			const parsed = flashcardSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued flashcard payload.' };
			return ( await supabase.from( 'flashcards' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
		case 'learning_notes': {
			const parsed = learningNoteSchema.safeParse( payload );
			if ( !parsed.success ) return { message: 'Invalid queued learning note payload.' };
			return ( await supabase.from( 'learning_notes' ).upsert( parsed.data, { onConflict: 'id' } ) ).error;
		}
	}
}

function asRecord( value: unknown ): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray( value )
		? value as Record<string, unknown>
		: null;
}

function getErrorMessage( error: unknown ): string {
	return error instanceof Error
		? error.message
		: typeof error === 'object' && error !== null && 'message' in error &&
			typeof error.message === 'string'
			? error.message
			: String( error );
}

function isTransientSyncError( error: unknown ): boolean {
	if ( typeof error !== 'object' || error === null ) return true;
	const details = error as { code?: unknown; status?: unknown; message?: unknown };
	const code = typeof details.code === 'string' ? details.code : '';
	const status = typeof details.status === 'number' ? details.status : 0;
	if ( code === 'PGRST204' || code === 'PGRST205' || /^23/.test( code ) ) return false;
	if ( status === 401 || status === 403 ) return false;
	if ( code === 'invalid_payload' ) return false;
	if ( details.message && typeof details.message === 'string' &&
		( details.message.startsWith( 'Invalid queued' ) || details.message.startsWith( 'Unsupported queued' ) )
	) return false;
	return true;
}

const syncInFlightByUser = new Map<string, Promise<void>>();

export async function syncPendingChanges(
	userId: string,
	checkSchemaBeforeRetry = false,
	includeDelayed = false
): Promise<void> {
	if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
	const existingSync = syncInFlightByUser.get( userId );
	if ( existingSync ) return existingSync;

	const run = ( async () => {
	if ( isPublicSchemaMissing() && !checkSchemaBeforeRetry ) return;

	if ( checkSchemaBeforeRetry || isPublicSchemaMissing() ) {
		const { error } = await supabase.from( 'profiles' ).select( 'id' ).limit( 0 );
		if ( error ) {
			if ( reportPublicSchemaError( error ) ) return;
			console.error( '[Supabase Sync] Deferred blocked operations because the schema check failed:', error.message );
			throw new Error( `Could not verify the Supabase schema before retrying changes: ${ error.message }` );
		}
		markPublicSchemaAvailable();
		await retryBlockedSyncChanges( userId );
	}

	await pruneOrphanedInterruptionSyncItems( userId );
	const queue = await getPendingSyncQueue( userId, includeDelayed );
	for ( const change of queue ) {
		const payload = asRecord( change.payload );
		if ( !payload ) {
			await recordSyncFailure( change.id, 'Invalid queued payload: expected an object.', false );
			continue;
		}
		if ( payload.user_id !== userId ) {
			await recordSyncFailure( change.id, 'Invalid queued payload: user ID does not match the queue owner.', false );
			continue;
		}
		if (
			change.table_name === 'focus_sessions' &&
			change.action === 'insert' &&
			payload.status === 'active'
		) continue;
		if ( change.table_name === 'focus_interruptions' && typeof payload.session_id === 'string' ) {
			const parentStatus = await getLocalSessionStatus( userId, payload.session_id );
			if ( parentStatus === null || parentStatus === 'cancelled' ) {
				await removeSyncQueueItem( change.id );
				continue;
			}
			if ( parentStatus === 'active' ) continue;
		}

		try {
			let error: { message: string } | null = null;
			const id = typeof payload.id === 'string' && isUuid( payload.id ) ? payload.id : null;

			if ( change.table_name === 'profiles' && change.action === 'update' ) {
				const goal = payload.daily_goal_minutes;
				if ( payload.id !== userId || typeof goal !== 'number' || !Number.isInteger( goal ) || goal <= 0 ) {
					throw new Error( 'Invalid queued profile update' );
				}
				const result = await supabase
					.from( 'profiles' )
					.update( { daily_goal_minutes: goal } )
					.eq( 'id', userId )
					.select( 'id' )
					.maybeSingle();
				error = result.error ?? ( result.data ? null : { message: 'The profile row does not exist.' } );
			} else if ( [
				'study_plans',
				'study_plan_tasks',
				'long_term_goals',
				'exams',
				'exam_topics',
				'flashcards',
				'learning_notes',
			].includes( change.table_name ) ) {
				error = await syncLearningRecord(
					change.table_name as LearningTable,
					change.action,
					payload,
					userId
				);
			} else if ( change.table_name === 'app_restrictions' || change.table_name === 'restriction_schedules' ) {
				error = await syncWellbeingRecord(
					change.table_name,
					change.action,
					payload,
					userId
				);
			} else if ( change.table_name === 'subjects' ) {
				if ( change.action === 'delete' && id ) {
					( { error } = await supabase.rpc( 'remove_subject', { p_subject: id, p_strategy: payload.strategy ?? 'unlink', p_target: payload.target_id ?? null } ) );
				} else if ( change.action === 'insert' ) {
					const parsed = subjectSchema.safeParse( payload );
					if ( !parsed.success ) throw new Error( 'Invalid queued subject payload' );
					( { error } = await supabase.from( 'subjects' ).upsert( parsed.data, { onConflict: 'id' } ) );
				} else if ( change.action === 'update' && id ) {
					const updates: Record<string, unknown> = {};
					for ( const field of [ 'name', 'description', 'color', 'icon', 'goal_minutes_per_week', 'is_archived', 'archived_at', 'updated_at' ] as const ) {
						if ( field in payload ) updates[ field ] = payload[ field ];
					}
					const res = await supabase.from( 'subjects' ).update( updates ).eq( 'id', id ).eq( 'user_id', userId ).select( 'id' ).maybeSingle();
					error = res.error;
					if ( !error && !res.data ) {
						const parsed = subjectSchema.safeParse( payload );
						if ( parsed.success ) {
							( { error } = await supabase.from( 'subjects' ).upsert( parsed.data, { onConflict: 'id' } ) );
						}
					}
				} else {
					throw new Error( 'Invalid queued subject operation' );
				}
			} else if ( change.table_name === 'focus_sessions' ) {
				if ( change.action === 'delete' && id ) {
					( { error } = await supabase.from( 'focus_sessions' ).delete().eq( 'id', id ).eq( 'user_id', userId ) );
				} else if ( change.action === 'insert' ) {
					const parsed = focusSessionSchema.safeParse( payload );
					if ( !parsed.success ) throw new Error( 'Invalid queued session payload' );
					( { error } = await supabase.from( 'focus_sessions' ).upsert( parsed.data, { onConflict: 'id' } ) );
				} else if ( change.action === 'update' && id ) {
					const updates: Record<string, unknown> = {};
					for ( const field of [
						'notes',
						'productivity_rating',
						'accomplishment',
						'distractions',
						'task_id',
					] as const ) {
						if ( field in payload ) updates[ field ] = payload[ field ];
					}
					const res = await supabase.from( 'focus_sessions' ).update( updates ).eq( 'id', id ).eq( 'user_id', userId ).select( 'id' ).maybeSingle();
					error = res.error;
					if ( !error && !res.data ) {
						const parsed = focusSessionSchema.safeParse( payload );
						if ( parsed.success ) {
							( { error } = await supabase.from( 'focus_sessions' ).upsert( parsed.data, { onConflict: 'id' } ) );
						}
					}
				} else {
					throw new Error( 'Invalid queued session operation' );
				}
			} else if ( change.table_name === 'focus_interruptions' && change.action === 'insert' ) {
				const parsed = focusInterruptionSchema.safeParse( payload );
				if ( !parsed.success ) throw new Error( 'Invalid queued focus interruption payload' );
				( { error } = await supabase.from( 'focus_interruptions' ).upsert( parsed.data, { onConflict: 'id' } ) );
			} else if ( change.table_name === 'user_preferences' && change.action !== 'delete' ) {
				const parsed = preferencesSchema.safeParse( payload );
				if ( !parsed.success ) throw new Error( 'Invalid queued preferences payload' );
				( { error } = await supabase.from( 'user_preferences' ).upsert( parsed.data, { onConflict: 'user_id' } ) );
			} else if ( change.table_name === 'study_goals' ) {
				if ( change.action === 'delete' && id ) {
					( { error } = await supabase.from( 'study_goals' ).delete().eq( 'id', id ).eq( 'user_id', userId ) );
				} else if ( change.action === 'insert' ) {
					const parsed = goalSchema.safeParse( payload );
					if ( !parsed.success ) throw new Error( 'Invalid queued goal payload' );
					( { error } = await supabase.from( 'study_goals' ).upsert( parsed.data, { onConflict: 'id' } ) );
				} else if ( change.action === 'update' && id ) {
					const updates: Record<string, unknown> = {};
					for ( const field of [ 'subject_id', 'goal_type', 'target_minutes', 'period_start', 'period_end' ] as const ) {
						if ( field in payload ) updates[ field ] = payload[ field ];
					}
					( { error } = await supabase.from( 'study_goals' ).update( updates ).eq( 'id', id ).eq( 'user_id', userId ) );
				} else {
					throw new Error( 'Invalid queued goal operation' );
				}
			} else {
				throw new Error( `Unsupported queued table: ${ change.table_name }` );
			}

			if ( error ) throw error;
			if (
				change.table_name === 'focus_sessions' &&
				change.action === 'insert' &&
				payload.status === 'completed'
			) {
				const { error: awardError } = await supabase.rpc( 'award_eligible_achievements' );
				if ( awardError ) {
					console.error( '[Achievements] Synced session but award check failed:', awardError.message );
				}
			}
			if (
				change.table_name === 'focus_sessions' &&
				( change.action === 'insert' || change.action === 'update' ) &&
				id
			) {
				await markLocalSessionSynced( userId, id );
			}
			await removeSyncQueueItem( change.id );
		} catch ( error ) {
			const errMsg = getErrorMessage( error );
			if (
				change.table_name === 'focus_interruptions' &&
				( errMsg.includes( '23503' ) || errMsg.includes( 'focus_interruptions_user_session_fkey' ) )
			) {
				await removeSyncQueueItem( change.id );
				continue;
			}
			const schemaUnavailable = reportPublicSchemaError( error );
			const retryable = isTransientSyncError( error );
			if ( !schemaUnavailable ) {
				console.error(
					`[Supabase Sync] ${ retryable ? 'Retryable' : 'Blocked' } queued change failed for ${ change.table_name }:`,
					errMsg
				);
			}
			await recordSyncFailure( change.id, errMsg, retryable );
			if ( schemaUnavailable ) return;
		}
	}
	} )();

	syncInFlightByUser.set( userId, run );
	try {
		await run;
	} finally {
		syncInFlightByUser.delete( userId );
	}
}
