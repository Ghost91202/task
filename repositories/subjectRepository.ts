import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import {
  getDb,
  getLocalSubjects,
  getLocalSubjectAssociations,
  seedGuestSubjects,
  getQueuedRecordActions,
  insertLocalSubject,
  deleteLocalSubject,
  enqueueSync,
  accountTransaction,
} from '../database/localDb';
import type { Subject, CreateSubjectPayload, SubjectAssociations, SubjectDeleteStrategy } from '../types';
import { isUuid } from '../utils/idUtils';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import { fetchWithCache } from '../utils/queryCache';

const getAllInFlight = new Map<string, Promise<Subject[]>>();
const SUBJECT_CLOUD_COOLDOWN_MS = 45_000;

export const subjectRepository = {
  async getAll( userId: string, forceCloudSync: boolean = false, includeArchived: boolean = false ): Promise<Subject[]> {
    const key = `${ userId }:${ forceCloudSync ? 'force' : 'local' }:${ includeArchived ? 'all' : 'active' }`;
    const pending = getAllInFlight.get( key );
    if ( pending ) return pending;

    const promise = ( async () => {
      const local = await getLocalSubjects( userId, includeArchived );

      // Local-first: Return immediately if local subjects exist, and avoid hitting Supabase on every tab switch
      if ( local.length > 0 && !forceCloudSync ) {
        if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
          void fetchWithCache( {
            userId,
            namespace: 'subjects_sync',
            staleTimeMs: SUBJECT_CLOUD_COOLDOWN_MS,
            fetcher: () => this.fetchAndCacheRemote( userId ),
          } ).catch( () => {} );
        }
        return local;
      }

      if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
        const result = await fetchWithCache( {
          userId, namespace: 'subjects_sync', staleTimeMs: SUBJECT_CLOUD_COOLDOWN_MS,
          force: forceCloudSync, fetcher: () => this.fetchAndCacheRemote( userId ),
        } );
        if ( result.fromCache ) return local;
        const remote = result.data;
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

      await seedGuestSubjects( userId, defaultStarter );
      return getLocalSubjects( userId, includeArchived );
    } )();

    getAllInFlight.set( key, promise );
    try {
      return await promise;
    } finally {
      getAllInFlight.delete( key );
    }
  },

  async getById( userId: string, subjectId: string ): Promise<Subject | null> {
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
        .select( 'id,user_id,name,color,icon,goal_minutes_per_week,total_seconds,created_at,updated_at' )
        .eq( 'user_id', userId )
        .order( 'created_at', { ascending: true } );

      if ( error || !data ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Subjects] Could not fetch cloud subjects:', error?.message ?? 'No data returned' );
        }
        return null;
      }

      await accountTransaction( async ( tx ) => {
        const queued = await tx.getAllAsync<{ record_id: string }>(
          "SELECT record_id FROM sync_queue WHERE table_name = 'subjects' AND user_id = ?", [ userId ]
        );
        const pendingIds = new Set( queued.map( row => row.record_id ) );
        for ( const row of data ) {
          if ( !pendingIds.has( row.id ) ) await insertLocalSubject( row as Subject, tx );
        }
      } );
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

    await accountTransaction( async tx => {
      await insertLocalSubject( newSubject, tx );
      if ( isUuid( userId ) ) await enqueueSync( 'insert', 'subjects', newSubject, tx );
    } );

    return newSubject;
  },

  async update( id: string, updates: Partial<Subject>, userId: string ): Promise<void> {
    const now = new Date().toISOString();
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
    await accountTransaction( async tx => {
      const result = await tx.runAsync(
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
      if ( !result.changes ) throw new Error( 'Subject is no longer available.' );
      if ( isUuid( userId ) ) {
        await enqueueSync( 'update', 'subjects', { id, user_id: userId, ...safeUpdates, updated_at: now }, tx );
      }
    } );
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
  },
};
