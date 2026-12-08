// Supabase Realtime Cross-Device Synchronization
// Maintains a single subscription channel per user for incoming cloud changes.

import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './client';
import { isUuid } from '../../utils/idUtils';
import { insertLocalSession, deleteLocalSession, insertLocalSubject } from '../../database/localDb';
import { useStudyStore } from '../../stores/studyStore';
import type { FocusSession, Subject } from '../../types';

class RealtimeSyncManager {
  private activeChannel: RealtimeChannel | null = null;
  private currentUserId: string | null = null;

  subscribe( userId: string ): void {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
    if ( this.currentUserId === userId && this.activeChannel ) return;

    this.unsubscribe();
    this.currentUserId = userId;

    const channelName = `study_user_changes_${ userId }`;
    const channel = supabase.channel( channelName );

    channel
      // 1. Focus Sessions
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'focus_sessions', filter: `user_id=eq.${ userId }` },
        async ( payload ) => {
          try {
            if ( payload.eventType === 'INSERT' || payload.eventType === 'UPDATE' ) {
              await insertLocalSession( payload.new as FocusSession, true );
            } else if ( payload.eventType === 'DELETE' && payload.old?.id ) {
              await deleteLocalSession( userId, payload.old.id );
            }
            void useStudyStore.getState().refreshDashboard( userId );
          } catch ( err ) {
            console.warn( '[RealtimeSync] Could not apply session update:', err );
          }
        }
      )
      // 2. Study Plan Tasks
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'study_plan_tasks', filter: `user_id=eq.${ userId }` },
        async () => {
          void useStudyStore.getState().refreshDashboard( userId );
        }
      )
      // 3. Subjects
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
      )
      // 4. Flashcards
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'flashcards', filter: `user_id=eq.${ userId }` },
        async () => {
          void useStudyStore.getState().refreshDashboard( userId );
        }
      )
      .subscribe( ( status ) => {
        if ( status === 'SUBSCRIBED' ) {
          console.log( `[RealtimeSync] Subscribed to cloud changes for user ${ userId }` );
        } else if ( status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ) {
          console.warn( `[RealtimeSync] Channel status: ${ status }` );
        }
      } );

    this.activeChannel = channel;
  }

  unsubscribe(): void {
    if ( this.activeChannel ) {
      void supabase.removeChannel( this.activeChannel );
      this.activeChannel = null;
    }
    this.currentUserId = null;
  }
}

export const realtimeSync = new RealtimeSyncManager();
