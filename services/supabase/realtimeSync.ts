// Supabase Realtime Cross-Device Synchronization
// Maintains a single subscription channel per user for incoming cloud changes.

import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './client';
import { isUuid } from '../../utils/idUtils';
import {
  insertLocalSession,
  deleteLocalSession,
  insertLocalSubject,
  getQueuedRecordActions,
} from '../../database/localDb';
import {
  cacheRemoteLearningRow,
  deleteCachedLearningRow,
} from '../../repositories/learningRepository';
import { invalidateCachePrefix } from '../../utils/queryCache';
import { useStudyStore } from '../../stores/studyStore';
import type { FocusSession, Subject } from '../../types';

type RealtimeLearningTable =
  | 'study_plans'
  | 'study_plan_tasks'
  | 'long_term_goals'
  | 'exams'
  | 'flashcards'
  | 'learning_notes';

async function applyLearningRealtimeChange(
  table: RealtimeLearningTable,
  userId: string,
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>
): Promise<void> {
  const rowNew = payload.new as Record<string, unknown> | undefined;
  const rowOld = payload.old as Record<string, unknown> | undefined;
  const recordId = typeof rowNew?.id === 'string'
    ? rowNew.id
    : typeof rowOld?.id === 'string'
      ? rowOld.id
      : null;

  if ( recordId ) {
    const queued = await getQueuedRecordActions( table, userId );
    if ( queued.some( ( item ) => item.recordId === recordId ) ) {
      return;
    }
    if ( payload.eventType === 'DELETE' ) {
      await deleteCachedLearningRow( table, userId, recordId );
    } else if ( rowNew && typeof rowNew.id === 'string' ) {
      await cacheRemoteLearningRow( table, rowNew );
    }
  }
  invalidateCachePrefix( `learn_sync:${ table }`, userId );
  void useStudyStore.getState().refreshDashboard( userId );
}

class RealtimeSyncManager {
  private releaseSubscription: ( () => void ) | null = null;
  private currentUserId: string | null = null;
  private seq = 1;

  subscribe( userId: string ): void {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
    if ( this.currentUserId === userId && this.releaseSubscription ) return;

    this.unsubscribe();
    this.currentUserId = userId;

    const channelName = `study_user_changes_${ userId }_g${ this.seq++ }`;
    const channel = supabase.channel( channelName );

    const learningTables: RealtimeLearningTable[] = [
      'study_plans',
      'study_plan_tasks',
      'long_term_goals',
      'exams',
      'flashcards',
      'learning_notes',
    ];

    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'focus_sessions', filter: `user_id=eq.${ userId }` },
        async ( payload ) => {
          try {
            const sessionNew = payload.new as FocusSession | undefined;
            const sessionOld = payload.old as { id?: string } | undefined;
            const queued = await getQueuedRecordActions( 'focus_sessions', userId );
            const recordId = sessionNew?.id ?? sessionOld?.id;
            if ( recordId && queued.some( ( item ) => item.recordId === recordId ) ) return;

            if ( ( payload.eventType === 'INSERT' || payload.eventType === 'UPDATE' ) && sessionNew?.id ) {
              await insertLocalSession( sessionNew, true );
            } else if ( payload.eventType === 'DELETE' && sessionOld?.id ) {
              await deleteLocalSession( userId, sessionOld.id );
            }
            void useStudyStore.getState().refreshDashboard( userId );
          } catch ( err ) {
            console.warn( '[RealtimeSync] Could not apply session update:', err );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'subjects', filter: `user_id=eq.${ userId }` },
        async ( payload ) => {
          try {
            if ( payload.eventType === 'INSERT' || payload.eventType === 'UPDATE' ) {
              await insertLocalSubject( payload.new as Subject );
            }
            void useStudyStore.getState().refreshDashboard( userId );
          } catch ( err ) {
            console.warn( '[RealtimeSync] Could not apply subject update:', err );
          }
        }
      );

    for ( const table of learningTables ) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `user_id=eq.${ userId }` },
        async ( payload ) => {
          try {
            await applyLearningRealtimeChange( table, userId, payload as RealtimePostgresChangesPayload<Record<string, unknown>> );
          } catch ( err ) {
            console.warn( `[RealtimeSync] Could not apply ${ table } update:`, err );
          }
        }
      );
    }

    channel.subscribe( ( status ) => {
      if ( status === 'SUBSCRIBED' ) {
        console.log( `[RealtimeSync] Subscribed to cloud changes for user ${ userId }` );
      } else if ( status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ) {
        console.warn( `[RealtimeSync] Channel status: ${ status }` );
      }
    } );

    this.releaseSubscription = () => {
      void supabase.removeChannel( channel ).catch( () => { } );
    };
  }

  unsubscribe(): void {
    if ( this.releaseSubscription ) {
      this.releaseSubscription();
      this.releaseSubscription = null;
    }
    this.currentUserId = null;
  }
}

export const realtimeSync = new RealtimeSyncManager();
