import { fetchWithCache } from '../utils/queryCache';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import * as Crypto from 'expo-crypto';
import { isUuid } from '../utils/idUtils';
import { toLocalDateKey } from '../utils/dateUtils';
import {
  getLocalSessions,
  getUnsyncedLocalSessions,
  getQueuedRecordActions,
  insertLocalSession,
  insertLocalInterruption,
  updateLocalSession,
  markLocalSessionSynced,
  deleteLocalSession,
  updateLocalSubjectTotalSeconds,
  recordLocalDailyStat,
  enqueueSync,
  removeQueuedRecord,
} from '../database/localDb';
import type { FocusInterruption, FocusSession } from '../types';

export const sessionRepository = {
  async getAll( userId: string, forceCloudSync: boolean = false ): Promise<FocusSession[]> {
    const local = await getLocalSessions( userId );
    if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
      const reconcile = fetchWithCache( {
        userId, namespace: 'sync_sessions', staleTimeMs: 60000, force: forceCloudSync,
        fetcher: async () => {
          const rows = await this.fetchAndCacheRemote( userId );
          if ( !rows ) throw new Error( 'Session reconciliation unavailable.' );
          // Keep only a freshness marker for background reads. SQLite owns the rows.
          return forceCloudSync ? rows : null;
        },
      } );
      if ( local.length && !forceCloudSync ) {
        void reconcile.catch( () => {} );
        return local;
      }
      const result = await reconcile.catch( () => null );
      if ( !result || result.fromCache ) return local;
      if ( !result.data ) return getLocalSessions( userId );
      const remote = result.data;
      if ( remote ) {
        const merged = new Map( remote.map( ( session ) => [ session.id, session ] ) );
        const unsynced = await getUnsyncedLocalSessions( userId );
        for ( const session of unsynced ) merged.set( session.id, session );
        const queuedActions = await getQueuedRecordActions( 'focus_sessions', userId );
        for ( const queued of queuedActions ) {
          if ( queued.action === 'delete' ) merged.delete( queued.recordId );
        }
        return Array.from( merged.values() ).sort(
          ( first, second ) => second.start_time.localeCompare( first.start_time )
        );
      }
    }
    return local;
  },

  async fetchAndCacheRemote( userId: string ): Promise<FocusSession[] | null> {
    try {
      const sessions: FocusSession[] = [];
      const pageSize = 500;
      for ( let offset = 0; ; offset += pageSize ) {
        const { data, error } = await supabase
          .from( 'focus_sessions' )
          .select( '*' )
          .eq( 'user_id', userId )
          .order( 'start_time', { ascending: false } )
          .range( offset, offset + pageSize - 1 );

        if ( error || !data ) {
          if ( !reportPublicSchemaError( error ) ) {
            console.error( '[Sessions] Could not fetch cloud sessions:', error?.message ?? 'No data returned' );
          }
          return null;
        }
        sessions.push( ...( data as FocusSession[] ) );
        if ( data.length < pageSize ) break;
      }

      const pending = new Set( ( await getQueuedRecordActions( 'focus_sessions', userId ) ).map( q => q.recordId ) );
      for ( const row of sessions ) {
        if ( pending.has( row.id ) ) continue;
        await insertLocalSession( row as FocusSession, true );
      }
      return sessions;
    } catch ( error ) {
      if ( !reportPublicSchemaError( error ) ) {
        console.error( '[Sessions] Cloud session request failed:', error );
      }
      return null;
    }
  },

  async createActiveSession( session: FocusSession ): Promise<void> {
    await insertLocalSession( session, false );
    if ( !isSupabaseConfigured || !isUuid( session.user_id ) || !isUuid( session.id ) ) return;

    await enqueueSync( 'insert', 'focus_sessions', session );
  },

  async recordInterruption( userId: string, sessionId: string, reason: string ): Promise<void> {
    const interruptedAt = new Date().toISOString();
    const interruption: FocusInterruption = {
      id: Crypto.randomUUID(),
      user_id: userId,
      session_id: sessionId,
      interrupted_at: interruptedAt,
      reason: reason.slice( 0, 500 ),
      created_at: interruptedAt,
    };
    await insertLocalInterruption( interruption );
    if ( isSupabaseConfigured && isUuid( userId ) && isUuid( sessionId ) ) {
      await enqueueSync( 'insert', 'focus_interruptions', interruption );
    }
  },

  async saveCompletedSession(
    session: FocusSession,
    dailyGoalMinutes: number = 120
  ): Promise<void> {
    // 1. Calculate actual duration consistently
    const start = new Date( session.start_time ).getTime();
    const end = session.end_time ? new Date( session.end_time ).getTime() : Date.now();
    const calculatedDurationSeconds = Math.max( 0, Math.floor( ( end - start ) / 1000 ) );

    const validatedSession: FocusSession = {
      ...session,
      duration_seconds: session.duration_seconds || calculatedDurationSeconds,
      status: 'completed',
    };

    // 2. Insert into local SQLite
    await insertLocalSession( validatedSession, false );

    // 3. Update subject total seconds if subject was assigned
    if ( validatedSession.subject_id && validatedSession.duration_seconds ) {
      await updateLocalSubjectTotalSeconds(
        validatedSession.user_id,
        validatedSession.subject_id
      );
    }

    // 4. Update daily statistics
    const statDate = toLocalDateKey( session.start_time );
    await recordLocalDailyStat(
      validatedSession.user_id,
      statDate,
      dailyGoalMinutes
    );

    // 5. Cloud sync if Supabase is available
    if ( isSupabaseConfigured && isUuid( validatedSession.user_id ) && isUuid( validatedSession.id ) ) {
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'insert', 'focus_sessions', validatedSession );
        return;
      }
      try {
        const remoteSession = {
          ...validatedSession,
          subject_id: validatedSession.subject_id && isUuid( validatedSession.subject_id )
            ? validatedSession.subject_id
            : null,
        };
        const { error } = await supabase
          .from( 'focus_sessions' )
          .upsert( remoteSession, { onConflict: 'id' } );

        if ( error ) {
          reportPublicSchemaError( error );
          await enqueueSync( 'insert', 'focus_sessions', remoteSession );
        } else {
          await removeQueuedRecord(
            'focus_sessions',
            validatedSession.user_id,
            validatedSession.id
          );
          await markLocalSessionSynced( validatedSession.user_id, validatedSession.id );
          const { error: awardError } = await supabase.rpc( 'award_eligible_achievements' );
          if ( awardError ) console.error( '[Achievements] Award check failed:', awardError.message );
        }
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Sessions] Cloud save failed; queued for sync:', error );
        }
        await enqueueSync( 'insert', 'focus_sessions', { ...validatedSession } );
      }
    }
  },

  async updateNotes(
    userId: string,
    sessionId: string,
    notes: string,
    productivityRating?: number,
    accomplishment?: string,
    distractions?: string
  ): Promise<void> {
    const updates = {
      notes,
      productivity_rating: productivityRating,
      accomplishment,
      distractions,
    };
    await updateLocalSession( userId, sessionId, updates );

    if ( isSupabaseConfigured && isUuid( userId ) && isUuid( sessionId ) ) {
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'update', 'focus_sessions', { id: sessionId, user_id: userId, ...updates } );
        return;
      }
      try {
        const { data, error } = await supabase
          .from( 'focus_sessions' )
          .update( updates )
          .eq( 'id', sessionId )
          .eq( 'user_id', userId )
          .select( 'id' )
          .maybeSingle();
        if ( error ) throw error;
        if ( data ) {
          await removeQueuedRecord( 'focus_sessions', userId, sessionId );
          await markLocalSessionSynced( userId, sessionId );
          return;
        }
        await enqueueSync( 'update', 'focus_sessions', { id: sessionId, user_id: userId, ...updates } );
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Sessions] Cloud note update failed; queued for sync:', error );
        }
        await enqueueSync( 'update', 'focus_sessions', {
          id: sessionId,
          user_id: userId,
          ...updates,
        } );
      }
    }
  },

  async delete( userId: string, sessionId: string, dailyGoalMinutes: number = 120 ): Promise<void> {
    const deletedSession = await deleteLocalSession( userId, sessionId, dailyGoalMinutes );

    if ( isSupabaseConfigured && isUuid( userId ) && isUuid( sessionId ) ) {
      if ( isPublicSchemaMissing() ) {
        await enqueueSync( 'delete', 'focus_sessions', {
          id: sessionId,
          user_id: userId,
          stat_date: deletedSession?.start_time.slice( 0, 10 ),
        } );
        return;
      }
      try {
        const { error } = await supabase.from( 'focus_sessions' ).delete().eq( 'id', sessionId ).eq( 'user_id', userId );
        if ( error ) throw error;
        await removeQueuedRecord( 'focus_sessions', userId, sessionId );
      } catch ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Sessions] Cloud delete failed; queued for sync:', error );
        }
        await enqueueSync( 'delete', 'focus_sessions', {
          id: sessionId,
          user_id: userId,
          stat_date: deletedSession?.start_time.slice( 0, 10 ),
        } );
      }
    }
  },
};
