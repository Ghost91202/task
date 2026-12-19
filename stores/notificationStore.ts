import { create } from 'zustand';
import { isSupabaseConfigured } from '../services/supabase/client';
import { subscribeManagedPostgresChannel } from '../services/supabase/managedChannel';
import { communityRepository } from '../repositories/communityRepository';
import { socialProfileRepository } from '../repositories/socialProfileRepository';
import { isUuid } from '../utils/idUtils';
import type { PendingSocialRequest, SocialNotification } from '../types/social';

interface NotificationState {
  notifications: SocialNotification[];
  followRequests: PendingSocialRequest[];
  unreadCount: number;
  loading: boolean;
  lastLoadedUserId: string | null;
  lastLoadedAt: number;
  refresh: ( userId: string, force?: boolean ) => Promise<void>;
  markAllRead: ( userId: string ) => Promise<void>;
  setRead: ( userId: string, notificationId: string, isRead: boolean ) => Promise<void>;
  deleteOne: ( userId: string, notificationId: string ) => Promise<void>;
  clearAll: ( userId: string ) => Promise<void>;
  respondFollowRequest: ( userId: string, requestId: string, accept: boolean ) => Promise<void>;
  reset: () => void;
}

let releaseNotifChannel: ( () => void ) | null = null;
let subscribedUserId: string | null = null;

export const useNotificationStore = create<NotificationState>( ( set, get ) => ( {
  notifications: [],
  followRequests: [],
  unreadCount: 0,
  loading: false,
  lastLoadedUserId: null,
  lastLoadedAt: 0,

  refresh: async ( userId: string, force = false ) => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      set( { notifications: [], followRequests: [], unreadCount: 0, loading: false } );
      return;
    }

    const now = Date.now();
    if (
      !force &&
      get().lastLoadedUserId === userId &&
      now - get().lastLoadedAt < 25_000
    ) {
      return;
    }

    if ( get().notifications.length === 0 ) {
      set( { loading: true } );
    }

    try {
      const [ list, overview ] = await Promise.all( [
        communityRepository.getNotifications( userId, force ),
        socialProfileRepository.getConnectionsOverview( userId, force ),
      ] );
      const unreadNotifications = list.filter( ( n ) => !n.is_read ).length;
      const pendingRequests = overview.followRequests.length + overview.friendRequests.length;
      set( {
        notifications: list,
        followRequests: overview.followRequests,
        unreadCount: unreadNotifications + pendingRequests,
        lastLoadedUserId: userId,
        lastLoadedAt: Date.now(),
      } );

      if ( subscribedUserId !== userId ) {
        if ( releaseNotifChannel ) {
          releaseNotifChannel();
          releaseNotifChannel = null;
        }
        subscribedUserId = userId;
        releaseNotifChannel = subscribeManagedPostgresChannel( {
          baseTopic: `notif-${ userId }`,
          bindings: [
            {
              event: '*',
              schema: 'public',
              table: 'social_notifications',
              filter: `user_id=eq.${ userId }`,
              onChange: () => void get().refresh( userId, true ),
            },
            {
              event: '*',
              schema: 'public',
              table: 'follow_requests',
              filter: `target_id=eq.${ userId }`,
              onChange: () => void get().refresh( userId, true ),
            },
          ],
        } );
      }
    } catch {
      // Keep cached items if transient offline failure
    } finally {
      set( { loading: false } );
    }
  },

  markAllRead: async ( userId: string ) => {
    const prev = get().notifications;
    const reqCount = get().followRequests.length;
    set( {
      notifications: prev.map( ( n ) => ( { ...n, is_read: true } ) ),
      unreadCount: reqCount,
    } );
    try {
      await communityRepository.markNotificationsRead( userId );
    } catch ( err ) {
      set( {
        notifications: prev,
        unreadCount: prev.filter( ( n ) => !n.is_read ).length + reqCount,
      } );
      throw err;
    }
  },

  setRead: async ( userId: string, notificationId: string, isRead: boolean ) => {
    const prev = get().notifications;
    const reqCount = get().followRequests.length;
    const next = prev.map( ( n ) => ( n.id === notificationId ? { ...n, is_read: isRead } : n ) );
    set( {
      notifications: next,
      unreadCount: next.filter( ( n ) => !n.is_read ).length + reqCount,
    } );
    try {
      await communityRepository.setNotificationRead( userId, notificationId, isRead );
    } catch ( err ) {
      set( {
        notifications: prev,
        unreadCount: prev.filter( ( n ) => !n.is_read ).length + reqCount,
      } );
      throw err;
    }
  },

  deleteOne: async ( userId: string, notificationId: string ) => {
    const prev = get().notifications;
    const reqCount = get().followRequests.length;
    const next = prev.filter( ( n ) => n.id !== notificationId );
    set( {
      notifications: next,
      unreadCount: next.filter( ( n ) => !n.is_read ).length + reqCount,
    } );
    try {
      await communityRepository.deleteNotification( userId, notificationId );
    } catch ( err ) {
      set( {
        notifications: prev,
        unreadCount: prev.filter( ( n ) => !n.is_read ).length + reqCount,
      } );
      throw err;
    }
  },

  clearAll: async ( userId: string ) => {
    const prev = get().notifications;
    const reqCount = get().followRequests.length;
    set( {
      notifications: [],
      unreadCount: reqCount,
    } );
    try {
      await communityRepository.clearAllNotifications( userId );
    } catch ( err ) {
      set( {
        notifications: prev,
        unreadCount: prev.filter( ( n ) => !n.is_read ).length + reqCount,
      } );
      throw err;
    }
  },

  respondFollowRequest: async ( userId: string, requestId: string, accept: boolean ) => {
    const prevReqs = get().followRequests;
    set( {
      followRequests: prevReqs.filter( ( r ) => r.id !== requestId ),
      unreadCount: Math.max( 0, get().unreadCount - 1 ),
    } );
    try {
      await socialProfileRepository.respondFollowRequest( requestId, accept, userId );
      void get().refresh( userId, true );
    } catch ( err ) {
      set( {
        followRequests: prevReqs,
        unreadCount: get().notifications.filter( ( n ) => !n.is_read ).length + prevReqs.length,
      } );
      throw err;
    }
  },

  reset: () => {
    if ( releaseNotifChannel ) {
      releaseNotifChannel();
      releaseNotifChannel = null;
    }
    subscribedUserId = null;
    set( {
      notifications: [],
      followRequests: [],
      unreadCount: 0,
      loading: false,
      lastLoadedUserId: null,
      lastLoadedAt: 0,
    } );
  },
} ) );
