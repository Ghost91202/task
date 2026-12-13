// Centralized Offline-First Synchronization Manager
// Orchestrates queue drainage, connectivity listeners, and state reporting.

import { connectivityService } from './connectivityService';
import { syncPendingChanges } from '../supabase/syncService';
import { getSyncQueueStatus } from '../../database/localDb';
import { useStudyStore } from '../../stores/studyStore';
import { isSupabaseConfigured } from '../supabase/client';
import { isUuid } from '../../utils/idUtils';

class SyncManager {
  private activeUserId: string | null = null;
  private isSyncing: boolean = false;
  private unsubscribeConnectivity: ( () => void ) | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;

  startAutoSync( userId: string ): void {
    this.activeUserId = userId;
    connectivityService.init();

    // 1. Listen for connectivity restoration
    if ( !this.unsubscribeConnectivity ) {
      let initial = true;
      this.unsubscribeConnectivity = connectivityService.subscribe( ( isOnline ) => {
        const forceInbox = !initial;
        initial = false;
        if ( !isOnline ) {
          useStudyStore.getState().setSyncState( 'offline' );
        } else if ( this.activeUserId ) {
          void this.syncNow( this.activeUserId );
          const reconnectUser = this.activeUserId;
          void import( '../../stores/messagingStore' )
            .then( ( { useMessagingStore } ) => {
              if (this.activeUserId === reconnectUser) {
                return useMessagingStore.getState().reconnectAndSync( reconnectUser, forceInbox );
              }
            } )
            .catch( () => { } );
        }
      } );
    }

    // 2. Periodic background drain every 30 seconds when online
    if ( !this.syncTimer ) {
      this.syncTimer = setInterval( () => {
        if ( this.activeUserId && connectivityService.isOnline() && !this.isSyncing ) {
          void this.syncNow( this.activeUserId );
        }
      }, 30000 );
    }

    // Initial sync attempt
    if ( connectivityService.isOnline() ) {
      void this.syncNow( userId );
    } else {
      useStudyStore.getState().setSyncState( 'offline' );
    }
  }

  async syncNow( userId: string, forceRetryBlocked: boolean = false ): Promise<void> {
    if ( this.isSyncing ) return;
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      const queueStatus = await getSyncQueueStatus( userId );
      useStudyStore.getState().setSyncState(
        queueStatus.blocked > 0 ? 'error' : queueStatus.pending > 0 ? 'pending' : 'synced',
        queueStatus.pending,
        queueStatus.blocked
      );
      return;
    }

    if ( !connectivityService.isOnline() ) {
      const queueStatus = await getSyncQueueStatus( userId );
      useStudyStore.getState().setSyncState( 'offline', queueStatus.pending, queueStatus.blocked );
      return;
    }

    this.isSyncing = true;
    useStudyStore.getState().setSyncState( 'syncing' );

    try {
      await syncPendingChanges( userId, forceRetryBlocked, forceRetryBlocked );
      const queueStatus = await getSyncQueueStatus( userId );
      const nextState = queueStatus.blocked > 0 ? 'error' : queueStatus.pending > 0 ? 'pending' : 'synced';
      useStudyStore.getState().setSyncState( nextState, queueStatus.pending, queueStatus.blocked );
    } catch ( error ) {
      console.warn( '[SyncManager] Sync attempt encountered an issue:', error );
      const queueStatus = await getSyncQueueStatus( userId );
      useStudyStore.getState().setSyncState( 'error', queueStatus.pending, queueStatus.blocked );
    } finally {
      this.isSyncing = false;
    }
  }

  stopAutoSync(): void {
    if ( this.unsubscribeConnectivity ) {
      this.unsubscribeConnectivity();
      this.unsubscribeConnectivity = null;
    }
    if ( this.syncTimer ) {
      clearInterval( this.syncTimer );
      this.syncTimer = null;
    }
    this.activeUserId = null;
  }
}

export const syncManager = new SyncManager();
