import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import {
  getDb,
  getLocalSubjects,
  getLocalSubjectAssociations,
  deduplicateLocalSubjects,
  getQueuedRecordActions,
  insertLocalSubject,
  deleteLocalSubject,
  enqueueSync,
  removeQueuedRecord,
} from '../database/localDb';
import type { Subject, CreateSubjectPayload, SubjectAssociations, SubjectDeleteStrategy } from '../types';
import { isUuid } from '../utils/idUtils';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';

const getAllInFlight = new Map<string, Promise<Subject[]>>();

export const subjectRepository = {
  async getAll( userId: string, forceCloudSync: boolean = false, includeArchived: boolean = false ): Promise<Subject[]> {
    const key = `${ userId }:${ forceCloudSync ? 'force' : 'local' }:${ includeArchived ? 'all' : 'active' }`;
    const pending = getAllInFlight.get( key );
    if ( pending ) return pending;

    const promise = ( async () => {
      await deduplicateLocalSubjects( userId );
      const local = await getLocalSubjects( userId, includeArchived );

      // Local-first: Return immediately if local subjects exist
      if ( local.length > 0 && !forceCloudSync ) {
        if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
          void this.fetchAndCacheRemote( userId ).catch( () => {} );
        }
        return local;
      }

      if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
        const remote = await this.fetchAndCacheRemote( userId );
        if ( !remote ) return local;
        const queuedActions = await getQueuedRecordActions( 'subjects', userId );
        const merged = new Map( remote.map( ( subject ) => [ subject.id, subject ] ) );
        for ( const subject of local ) {
          if ( queuedActions.some( ( queued ) => queued.recordId === subject.id && queued.action !== 'delete' ) ) {
            merged.set( subject.id, subject );
          }
        }
        for ( const queued of queuedActions ) {
          if ( queued.action === 'delete' ) merged.delete( queued.recordId );
        }
        const values = Array.from( merged.values() );
        return includeArchived ? values : values.filter( ( s ) => !s.is_archived );
      }

      if ( isUuid( userId ) ) return local;

      // Re-check local in case another call seeded while we waited
      const rechecked = await getLocalSubjects( userId );
      if ( rechecked.length > 0 ) return rechecked;

      // Guest profiles have no cloud trigger to create their starter subjects.
      const defaultStarter: Subject[] = [
        {
          id: Crypto.randomUUID(),
          user_id: userId,
          name: 'Mathematics',
          color: '#3B82F6',
          icon: '📐',
          goal_minutes_per_week: 300,
          total_seconds: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: Crypto.randomUUID(),
          user_id: userId,
          name: 'Reading',
          color: '#10B981',
          icon: '📖',
          goal_minutes_per_week: 300,
          total_seconds: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: Crypto.randomUUID(),
          user_id: userId,
          name: 'Computer Science',
          color: '#8B5CF6',
          icon: '💻',
          goal_minutes_per_week: 400,
          total_seconds: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: Crypto.randomUUID(),
          user_id: userId,
          name: 'Deep Work',
          color: '#4A7C59',
          icon: '🔥',
          goal_minutes_per_week: 500,
          total_seconds: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      for ( const s of defaultStarter ) {
        await insertLocalSubject( s );
      }
      return defaultStarter;
    } )();

    getAllInFlight.set( key, promise );
    try {
      return await promise;
    } finally {
      getAllInFlight.delete( key );
    }
  },

  async getById( userId: string, subjectId: string ): Promise<Subject | null> {
    if ( !isUuid( subjectId ) ) return null;
    if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
      const { data, error } = await supabase
        .from( 'subjects' )
        .select( '*' )
        .eq( 'id', subjectId )
        .eq( 'user_id', userId )
        .maybeSingle();
      if ( error ) {
        if ( reportPublicSchemaError( error ) ) {
          const db = await getDb();
          return db.getFirstAsync<Subject>(
            'SELECT * FROM local_subjects WHERE id = ? AND user_id = ?',
            [ subjectId, userId ]
          );
        }
        throw new Error( `Could not load subject: ${ error.message }` );
      }
      if ( data ) {
        await insertLocalSubject( data as Subject );
        return data as Subject;
      }
    }

    const db = await getDb();
    return db.getFirstAsync<Subject>(
      'SELECT * FROM local_subjects WHERE id = ? AND user_id = ?',
      [ subjectId, userId ]
    );
  },

  async fetchAndCacheRemote( userId: string ): Promise<Subject[] | null> {
    try {
      const { data, error } = await supabase
        .from( 'subjects' )
        .select( '*' )
        .eq( 'user_id', userId )
        .order( 'created_at', { ascending: true } );

      if ( error || !data ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Subjects] Could not fetch cloud subjects:', error?.message ?? 'No data returned' );
        }
        return null;
      }

      for ( const row of data ) {
        await insertLocalSubject( row as Subject );
      }
      return data as Subject[];
    } catch ( error ) {
      if ( !reportPublicSchemaError( error ) ) {
        console.error( '[Subjects] Cloud subject request failed:', error );
      }
      return null;
    }
  },

  async create( userId: string, payload: CreateSubjectPayload ): Promise<Subject> {
    const id = Crypto.randomUUID();
    const now = new Date().toISOString();
    const newSubject: Subject = {
      id,
      user_id: userId,
      name: payload.name.trim(),
      description: payload.description?.trim() || null,
      color: payload.color,
      icon: payload.icon || '📚',
      goal_minutes_per_week: payload.goal_minutes_per_week || 0,
      total_seconds: 0,
      is_archived: false,
      archived_at: null,
      created_at: now,
      updated_at: now,
    };

    // Save locally first
    await insertLocalSubject( newSubject );

    // Queue or push remote
    if ( isSupabaseConfigured && isUuid( userId ) ) {
      const baseRecord = {
        id: newSubject.id,
        user_id: newSubject.user_id,
        name: newSubject.name,
        color: newSubject.color,
        icon: newSubject.icon,
        goal_minutes_per_week: newSubject.goal_minutes_per_week,
        total_seconds: newSubject.total_seconds,
        created_at: newSubject.created_at,
        updated_at: newSubject.updated_at,
      };
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'insert', 'subjects', baseRecord );
        return newSubject;
      }
      try {
        let { error } = await supabase.from( 'subjects' ).insert( newSubject );
        if ( error && error.message?.includes( 'column' ) ) {
          ( { error } = await supabase.from( 'subjects' ).insert( baseRecord ) );
        }
        if ( error ) {
          reportPublicSchemaError( error );
          await enqueueSync( 'insert', 'subjects', baseRecord );
        } else {
          await removeQueuedRecord( 'subjects', userId, id );
        }
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Subjects] Cloud create failed; queued for sync:', error );
        }
        await enqueueSync( 'insert', 'subjects', baseRecord );
      }
    }

    return newSubject;
  },

  async update( id: string, updates: Partial<Subject>, userId: string ): Promise<void> {
    const now = new Date().toISOString();
    const db = await getDb();
    const safeUpdates = {
      ...( updates.name !== undefined ? { name: updates.name.trim() } : {} ),
      ...( updates.description !== undefined ? { description: updates.description?.trim() || null } : {} ),
      ...( updates.color !== undefined ? { color: updates.color } : {} ),
      ...( updates.icon !== undefined ? { icon: updates.icon } : {} ),
      ...( updates.goal_minutes_per_week !== undefined
        ? { goal_minutes_per_week: updates.goal_minutes_per_week }
        : {} ),
      ...( updates.is_archived !== undefined ? { is_archived: updates.is_archived } : {} ),
      ...( updates.archived_at !== undefined ? { archived_at: updates.archived_at } : {} ),
    };
    await db.runAsync(
      `UPDATE local_subjects
       SET name = COALESCE(?, name),
           description = CASE WHEN ? = 1 THEN ? ELSE description END,
           color = COALESCE(?, color),
           icon = COALESCE(?, icon),
           goal_minutes_per_week = COALESCE(?, goal_minutes_per_week),
           is_archived = COALESCE(?, is_archived),
           archived_at = CASE WHEN ? = 1 THEN ? ELSE archived_at END,
           updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        safeUpdates.name ?? null,
        updates.description !== undefined ? 1 : 0,
        safeUpdates.description ?? null,
        safeUpdates.color ?? null,
        safeUpdates.icon ?? null,
        safeUpdates.goal_minutes_per_week ?? null,
        updates.is_archived !== undefined ? ( updates.is_archived ? 1 : 0 ) : null,
        updates.archived_at !== undefined ? 1 : 0,
        safeUpdates.archived_at ?? null,
        now,
        id,
        userId,
      ]
    );

    if ( isSupabaseConfigured && isUuid( userId ) && isUuid( id ) ) {
      const legacySafeUpdates = {
        ...( safeUpdates.name !== undefined ? { name: safeUpdates.name } : {} ),
        ...( safeUpdates.color !== undefined ? { color: safeUpdates.color } : {} ),
        ...( safeUpdates.icon !== undefined ? { icon: safeUpdates.icon } : {} ),
        ...( safeUpdates.goal_minutes_per_week !== undefined
          ? { goal_minutes_per_week: safeUpdates.goal_minutes_per_week }
          : {} ),
        updated_at: now,
      };
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'update', 'subjects', { id, user_id: userId, ...legacySafeUpdates } );
        return;
      }
      try {
        let res = await supabase
          .from( 'subjects' )
          .update( { ...safeUpdates, updated_at: now } )
          .eq( 'id', id )
          .eq( 'user_id', userId )
          .select( 'id' )
          .maybeSingle();
        if ( res.error && res.error.message?.includes( 'column' ) ) {
          res = await supabase
            .from( 'subjects' )
            .update( legacySafeUpdates )
            .eq( 'id', id )
            .eq( 'user_id', userId )
            .select( 'id' )
            .maybeSingle();
        }
        if ( res.error ) throw res.error;
        if ( res.data ) {
          await removeQueuedRecord( 'subjects', userId, id );
          return;
        }
        await enqueueSync( 'update', 'subjects', { id, user_id: userId, ...legacySafeUpdates } );
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Subjects] Cloud update failed; queued for sync:', error );
        }
        await enqueueSync( 'update', 'subjects', { id, user_id: userId, ...legacySafeUpdates } );
      }
    }
  },

  async getAssociations( userId: string, id: string ): Promise<SubjectAssociations> {
    return getLocalSubjectAssociations( userId, id );
  },

  async archive( id: string, archived: boolean, userId: string ): Promise<void> {
    await this.update(
      id,
      {
        is_archived: archived,
        archived_at: archived ? new Date().toISOString() : null,
      },
      userId
    );
  },

  async delete(
    id: string,
    userId: string,
    strategy: SubjectDeleteStrategy = 'unlink',
    reassignSubjectId: string | null = null
  ): Promise<void> {
    await deleteLocalSubject( id, userId, strategy, reassignSubjectId );
    if ( isSupabaseConfigured && isUuid( userId ) && isUuid( id ) ) {
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'delete', 'subjects', { id, user_id: userId } );
        return;
      }
      try {
        const targetId = strategy === 'reassign' && reassignSubjectId && isUuid( reassignSubjectId )
          ? reassignSubjectId
          : null;
        if ( targetId ) {
          await Promise.all( [
            supabase.from( 'focus_sessions' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'study_plan_tasks' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'exams' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'flashcards' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'learning_notes' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'study_goals' ).update( { subject_id: targetId } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
          ] );
        } else {
          if ( strategy === 'delete_tasks' ) {
            await supabase
              .from( 'study_plan_tasks' )
              .delete()
              .eq( 'subject_id', id )
              .eq( 'user_id', userId )
              .is( 'completed_at', null );
          }
          await Promise.all( [
            supabase.from( 'focus_sessions' ).update( { subject_id: null } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'exams' ).update( { subject_id: null } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'flashcards' ).update( { subject_id: null } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'learning_notes' ).update( { subject_id: null } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'study_plan_tasks' ).update( { subject_id: null } ).eq( 'subject_id', id ).eq( 'user_id', userId ),
            supabase.from( 'study_goals' ).delete().eq( 'subject_id', id ).eq( 'user_id', userId ),
          ] );
        }
        const { error } = await supabase.from( 'subjects' ).delete().eq( 'id', id ).eq( 'user_id', userId );
        if ( error ) throw error;
        await removeQueuedRecord( 'subjects', userId, id );
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Subjects] Cloud delete failed; queued for sync:', error );
        }
        await enqueueSync( 'delete', 'subjects', { id, user_id: userId } );
      }
    }
  },
};
