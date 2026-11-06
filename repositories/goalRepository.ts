import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import {
  deleteLocalGoal,
  enqueueSync,
  getQueuedRecordActions,
  getLocalGoals,
  insertLocalGoal,
  removeQueuedRecord,
  updateLocalGoal,
} from '../database/localDb';
import type { GoalType, StudyGoal, SubjectId, UserId } from '../types';
import { isUuid } from '../utils/idUtils';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';

export interface StudyGoalInput {
	subject_id: SubjectId | null;
	goal_type: GoalType;
	target_minutes: number;
	period_start: string | null;
	period_end: string | null;
}

export const goalRepository = {
	async getAll( userId: UserId ): Promise<StudyGoal[]> {
		const local = await getLocalGoals( userId );
		if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return local;

		const pageSize = 100;
		const goals: StudyGoal[] = [];
		for ( let offset = 0; ; offset += pageSize ) {
			const { data, error } = await supabase
				.from( 'study_goals' )
				.select( '*' )
				.eq( 'user_id', userId )
				.order( 'created_at', { ascending: false } )
				.range( offset, offset + pageSize - 1 );
			if ( error ) {
				if ( !reportPublicSchemaError( error ) ) {
					console.error( '[Goals] Cloud load failed; using local cache:', error.message );
				}
				return local;
			}
			goals.push( ...( data as StudyGoal[] ) );
			if ( data.length < pageSize ) {
				await Promise.all( goals.map( insertLocalGoal ) );
				const queuedActions = await getQueuedRecordActions( 'study_goals', userId );
				const merged = new Map( goals.map( ( goal ) => [ goal.id, goal ] ) );
				for ( const goal of local ) {
					if ( queuedActions.some( ( queued ) => queued.recordId === goal.id && queued.action !== 'delete' ) ) {
						merged.set( goal.id, goal );
					}
				}
				for ( const queued of queuedActions ) {
					if ( queued.action === 'delete' ) merged.delete( queued.recordId );
				}
				return Array.from( merged.values() );
			}
		}
	},

	async create( userId: UserId, input: StudyGoalInput ): Promise<StudyGoal> {
		if ( !userId.trim() ) throw new Error( 'A user ID is required to save a study goal.' );
		if ( input.subject_id && !isUuid( input.subject_id ) ) {
			throw new Error( 'Study goal subject ID must be a UUID.' );
		}

		const goal: StudyGoal = {
			id: Crypto.randomUUID(),
			user_id: userId,
			...input,
			created_at: new Date().toISOString(),
		};
		await insertLocalGoal( goal );
		if ( !isSupabaseConfigured || !isUuid( userId ) ) return goal;
		if ( isPublicSchemaMissing() ) {
			await enqueueSync( 'insert', 'study_goals', goal );
			return goal;
		}
		try {
			const { data, error } = await supabase.from( 'study_goals' ).insert( goal ).select( '*' ).single();
			if ( error ) throw error;
			await removeQueuedRecord( 'study_goals', userId, goal.id );
			return data as StudyGoal;
		} catch ( error ) {
			if ( !reportPublicSchemaError( error ) ) {
				console.error( '[Goals] Cloud create failed; queued for sync:', error );
			}
			await enqueueSync( 'insert', 'study_goals', goal );
			return goal;
		}
	},

	async update(
		userId: UserId,
		goalId: string,
		updates: Partial<StudyGoalInput>
	): Promise<void> {
		if ( !userId.trim() || !isUuid( goalId ) ) {
			throw new Error( 'A user ID and valid goal UUID are required.' );
		}
		if ( updates.subject_id && !isUuid( updates.subject_id ) ) {
			throw new Error( 'Study goal subject ID must be a UUID.' );
		}

		await updateLocalGoal( goalId, userId, updates );
		if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
		if ( isPublicSchemaMissing() ) {
			await enqueueSync( 'update', 'study_goals', { id: goalId, user_id: userId, ...updates } );
			return;
		}
		try {
			const { data, error } = await supabase
				.from( 'study_goals' )
				.update( updates )
				.eq( 'id', goalId )
				.eq( 'user_id', userId )
				.select( 'id' )
				.maybeSingle();
			if ( error ) throw error;
			if ( data ) {
				await removeQueuedRecord( 'study_goals', userId, goalId );
				return;
			}
			await enqueueSync( 'update', 'study_goals', { id: goalId, user_id: userId, ...updates } );
		} catch ( error ) {
			if ( !reportPublicSchemaError( error ) ) {
				console.error( '[Goals] Cloud update failed; queued for sync:', error );
			}
			await enqueueSync( 'update', 'study_goals', { id: goalId, user_id: userId, ...updates } );
		}
	},

	async delete( userId: UserId, goalId: string ): Promise<void> {
		if ( !userId.trim() || !isUuid( goalId ) ) {
			throw new Error( 'A user ID and valid goal UUID are required.' );
		}
		await deleteLocalGoal( goalId, userId );
		if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
		if ( isPublicSchemaMissing() ) {
			await enqueueSync( 'delete', 'study_goals', { id: goalId, user_id: userId } );
			return;
		}
		try {
			const { error } = await supabase
				.from( 'study_goals' )
				.delete()
				.eq( 'id', goalId )
				.eq( 'user_id', userId );
			if ( error ) throw error;
			await removeQueuedRecord( 'study_goals', userId, goalId );
		} catch ( error ) {
			if ( !reportPublicSchemaError( error ) ) {
				console.error( '[Goals] Cloud delete failed; queued for sync:', error );
			}
			await enqueueSync( 'delete', 'study_goals', { id: goalId, user_id: userId } );
		}
	},
};
