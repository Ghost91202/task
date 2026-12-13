import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { storage } from '../utils/storage';
import type { UserProfile } from '../types';
import { profileRepository } from '../repositories/profileRepository';
import { hasGuestData, importGuestHistory } from '../database/localDb';
import { syncPendingChanges } from '../services/supabase/syncService';
import { syncManager } from '../services/sync/syncManager';
import { realtimeSync } from '../services/supabase/realtimeSync';
import { clearAccountCache } from '../utils/queryCache';

let authSubscription: { unsubscribe: () => void } | null = null;
let authLoadVersion = 0;

function makeGuestProfile( dailyGoalMinutes = 120 ): UserProfile {
  const now = new Date().toISOString();
  return {
    id: 'guest_user',
    display_name: 'Guest Scholar',
    avatar_url: null,
    daily_goal_minutes: dailyGoalMinutes,
    weekly_goal_minutes: 600,
    preferred_focus_duration: 25,
    preferred_break_duration: 5,
    subscription_tier: 'free',
    created_at: now,
    updated_at: now,
  };
}

interface AuthState {
  status: 'INITIALIZING' | 'UNAUTHENTICATED' | 'GUEST' | 'AUTHENTICATED' | 'ERROR';
  authError: string | null;
  user: UserProfile | null;
  isGuest: boolean;
  isLoading: boolean;
  hasCompletedOnboarding: boolean;
  setGuestMode: ( isGuest: boolean ) => Promise<void>;
  setOnboardingCompleted: () => Promise<void>;
  setAuthenticatedUser: ( user: User ) => Promise<void>;
  initializeAuth: () => Promise<void>;
  signOut: () => Promise<void>;
  updateDailyGoal: ( minutes: number ) => Promise<void>;
}

export const useAuthStore = create<AuthState>( ( set, get ) => ( {
  status: 'INITIALIZING',
  authError: null,
  user: null,
  isGuest: false,
  isLoading: true,
  hasCompletedOnboarding: false,

  initializeAuth: async () => {
    const loadVersion = ++authLoadVersion;
    set( { status: 'INITIALIZING', authError: null, isLoading: true } );
    let onboarded = false;
    let guest = false;
    let guestDailyGoal = 120;

    try {
      [ onboarded, guest, guestDailyGoal ] = await Promise.all( [
        storage.isOnboardingDone(),
        storage.isGuestMode(),
        storage.getGuestDailyGoal().then( ( value ) => value ?? 120 ),
      ] );

      let user: UserProfile | null = guest ? makeGuestProfile( guestDailyGoal ) : null;
      let isGuest = guest;
      if ( isSupabaseConfigured ) {
        const { data: { session }, error } = await supabase.auth.getSession();
        if ( error ) throw error;
        if ( !guest && session?.user ) {
          user = await profileRepository.getOrCreate( session.user );
          isGuest = false;
        }

        if ( !authSubscription ) {
          const { data: { subscription } } = supabase.auth.onAuthStateChange( ( event, session ) => {
            // initializeAuth restores the initial session. Explicit sign-in leaves guest mode.
            if ( event === 'INITIAL_SESSION' || get().isGuest ) return;
            const loadVersion = ++authLoadVersion;
            if ( !session?.user ) {
              set( { status: 'UNAUTHENTICATED', authError: null, user: null, isGuest: false, isLoading: false } );
              return;
            }
            const shouldShowLoading = get().status === 'INITIALIZING';
            if ( shouldShowLoading ) {
              set( { status: 'INITIALIZING', authError: null, user: null, isGuest: false, isLoading: true } );
            }
            setTimeout( () => {
              void profileRepository.getOrCreate( session.user ).then( ( profile ) => {
                if ( loadVersion === authLoadVersion ) {
                  set( { status: 'AUTHENTICATED', authError: null, user: profile, isGuest: false, isLoading: false } );
                }
              } ).catch( ( error: unknown ) => {
                console.error( '[Auth] Could not hydrate authenticated profile:', error );
                if ( loadVersion === authLoadVersion ) {
                  set( {
                    status: 'ERROR',
                    authError: error instanceof Error ? error.message : 'Could not load the signed-in profile.',
                    user: null,
                    isGuest: false,
                    isLoading: false,
                  } );
                }
              } );
            }, 0 );
          } );
          authSubscription = subscription;
        }
      }

      if ( loadVersion === authLoadVersion ) {
        set( {
          user,
          isGuest,
          hasCompletedOnboarding: onboarded,
          status: user ? ( isGuest ? 'GUEST' : 'AUTHENTICATED' ) : 'UNAUTHENTICATED',
          authError: null,
          isLoading: false,
        } );
      }
    } catch ( error ) {
      console.error( '[Auth] Session initialization failed:', error );
      if ( loadVersion === authLoadVersion ) {
        set( {
          user: guest ? makeGuestProfile() : null,
          isGuest: guest,
          hasCompletedOnboarding: onboarded,
          status: guest ? 'GUEST' : 'ERROR',
          authError: error instanceof Error ? error.message : 'Could not restore the application session.',
          isLoading: false,
        } );
      }
    }
  },

  setGuestMode: async ( isGuest: boolean ) => {
    authLoadVersion++;
    await storage.setGuestMode( isGuest );
    const dailyGoalMinutes = isGuest ? ( await storage.getGuestDailyGoal() ?? 120 ) : 120;
    set( {
      isGuest,
      user: isGuest ? makeGuestProfile( dailyGoalMinutes ) : null,
      status: isGuest ? 'GUEST' : 'UNAUTHENTICATED',
      authError: null,
      isLoading: false,
    } );
  },

  setOnboardingCompleted: async () => {
    await storage.setOnboardingDone( true );
    set( { hasCompletedOnboarding: true } );
  },

  setAuthenticatedUser: async ( authUser ) => {
    const loadVersion = ++authLoadVersion;
    set( { status: 'INITIALIZING', authError: null, isLoading: true } );
    try {
      await storage.setGuestMode( false );
      const profile = await profileRepository.getOrCreate( authUser );
      const pendingGoal = await storage.consumePendingOnboardingDailyGoal();
      if ( pendingGoal !== null ) {
        await profileRepository.updateDailyGoal( profile, pendingGoal );
      }
      const user = pendingGoal === null
        ? profile
        : { ...profile, daily_goal_minutes: pendingGoal };
      try {
        if ( await hasGuestData() ) {
          const migratedCount = await importGuestHistory( user.id, user.daily_goal_minutes );
          if ( migratedCount > 0 ) {
            void syncPendingChanges( user.id ).catch( () => {} );
          }
        }
      } catch ( migrationErr ) {
        console.warn( '[Auth] Guest data migration skipped or partial:', migrationErr );
      }
      if ( loadVersion === authLoadVersion ) {
        set( { status: 'AUTHENTICATED', authError: null, user, isGuest: false, isLoading: false } );
      }
    } catch ( error ) {
      if ( loadVersion === authLoadVersion ) {
        set( {
          status: 'ERROR',
          authError: error instanceof Error ? error.message : 'Could not load the signed-in profile.',
          user: null,
          isGuest: false,
          isLoading: false,
        } );
      }
      throw error;
    }
  },

  signOut: async () => {
    const currentUserId = get().user?.id;
    if (currentUserId) {
      void import('../utils/pushNotifications')
        .then( module => module.deactivatePushDevice(currentUserId))
        .catch(() => {});
    }
    realtimeSync.unsubscribe();
    syncManager.stopAutoSync();
    clearAccountCache();
    if ( isSupabaseConfigured ) {
      const { error } = await supabase.auth.signOut();
      if ( error ) throw error;
    }
    await storage.setGuestMode( false );
    const [ { useStudyStore }, { useSubjectStore }, { useTimerStore }, { useNotificationStore }, { useMessagingStore } ] = await Promise.all( [
      import( './studyStore' ),
      import( './subjectStore' ),
      import( './timerStore' ),
      import( './notificationStore' ),
      import( './messagingStore' ),
    ] );
    useStudyStore.getState().reset();
    useSubjectStore.getState().clearSubjects();
    useNotificationStore.getState().reset();
    useMessagingStore.getState().reset();
    await useTimerStore.getState().resetTimer();
    authLoadVersion++;
    set( { status: 'UNAUTHENTICATED', authError: null, user: null, isGuest: false, isLoading: false } );
  },

  updateDailyGoal: async ( minutes: number ) => {
    if ( !Number.isInteger( minutes ) || minutes < 1 ) return;
    await storage.setGuestDailyGoal( minutes );
    const current = get().user;
    if ( !current ) return;
    const updated = { ...current, daily_goal_minutes: minutes };
    set( { user: updated } );

    if ( !get().isGuest ) await profileRepository.updateDailyGoal( current, minutes );
  },
} ) );
