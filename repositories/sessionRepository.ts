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
  batchCacheRemoteSessions,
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
import { classifyDataError, isSqliteBusyError } from '../database/sqliteQueue';
import type { FocusInterruption, FocusSession } from '../types';

const pendingCacheRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleDeferredSessionCacheWrite( userId: string, sessions: FocusSession[], attempt: number = 1 ): void {
  if ( attempt > 3 || pendingCacheRetryTimers.has( userId ) ) return;
  const delayMs = 250 * 2 ** ( attempt - 1 );
  const timer = setTimeout( () => {
    pendingCacheRetryTimers.delete( userId );
    void ( async () => {
      try {
        const pending = new Set( ( await getQueuedRecordActions( 'focus_sessions', userId ) ).map( q => q.recordId ) );
        await batchCacheRemoteSessions( userId, sessions, pending );
      } catch ( error ) {
        const classified = classifyDataError( 'local_write', error );
        if ( classified.kind === 'sqlite_busy' && attempt < 3 ) {
          scheduleDeferredSessionCacheWrite( userId, sessions, attempt + 1 );
        } else {
          console.error( `[Sessions] Deferred local cache write failed (${ classified.kind }):`, classified.message );
        }
      }
    } )();
  }, delayMs );
  pendingCacheRetryTimers.set( userId, timer );
}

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
    const sessions: FocusSession[] = [];
    // Stage 1: Remote Supabase fetch (never inside a SQLite transaction)
    try {
      const pageSize = 500;
      for ( let offset = 0; ; offset += pageSize ) {
        const { data, error } = await supabase
          .from( 'focus_sessions' )
          .select( 'id,user_id,subject_id,start_time,end_time,duration_seconds,status,session_type,focus_mode,productivity_rating,notes,accomplishment,distractions,created_at' )
          .eq( 'user_id', userId )
          .order( 'start_time', { ascending: false } )
          .range( offset, offset + pageSize - 1 );

        if ( error || !data ) {
          const classified = classifyDataError( 'remote', error ?? new Error( 'No data returned' ) );
          if ( !reportPublicSchemaError( error ) ) {
            console.error( `[Sessions] Remote fetch failed (${ classified.kind }):`, classified.message );
          }
          return null;
        }
        sessions.push( ...( data as FocusSession[] ) );
        if ( data.length < pageSize ) break;
      }
    } catch ( error ) {
      const classified = classifyDataError( 'remote', error );
      if ( !reportPublicSchemaError( error ) ) {
        console.error( `[Sessions] Remote fetch exception (${ classified.kind }):`, classified.message );
      }
      return null;
    }

    // Stage 2: Local SQLite batch cache write (serialized + retryable on SQLITE_BUSY).
    // Valid remote sessions are preserved and returned even if caching is temporarily busy.
    try {
      const pending = new Set( ( await getQueuedRecordActions( 'focus_sessions', userId ) ).map( q => q.recordId ) );
      await batchCacheRemoteSessions( userId, sessions, pending );
    } catch ( error ) {
      const classified = classifyDataError( 'local_write', error );
      if ( isSqliteBusyError( error ) ) {
        console.warn( '[Sessions] Local SQLite cache temporarily busy (SQLITE_BUSY); preserving remote data and scheduling retry:', classified.message );
        scheduleDeferredSessionCacheWrite( userId, sessions, 1 );
      } else {
        console.error( `[Sessions] Local cache write failed (${ classified.kind }):`, classified.message );
      }
    }
    return sessions;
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
