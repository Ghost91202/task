import {activity} from '../utils/companionEvents';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Platform, View } from 'react-native';
import { Stack, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '../stores/authStore';
import { useTimerStore } from '../stores/timerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useSubjectStore } from '../stores/subjectStore';
import { syncManager } from '../services/sync/syncManager';
import { realtimeSync } from '../services/supabase/realtimeSync';
import { supabase } from '../services/supabase/client';
import { ToastHost, useToastStore } from '../components/ui/Toast';
import { AppAlertHost } from '../components/ui/AppAlertHost';
import { AppErrorBoundary } from '../components/ui/AppErrorBoundary';
import { BlockedFeedbackModal } from '../components/wellbeing/BlockedFeedbackModal';
import { TasklingOverlay } from '../components/taskling/TasklingOverlay';
import { useTasklingStore } from '../stores/tasklingStore';
import {
  setShieldOwner,
  consumePendingBlockedFeedback,
  emergencyExitFocus,
  setTemporaryException,
  type BlockedFeedbackPayload,
} from '../modules/digital-wellbeing';
import {
  consumePendingNotificationTarget,
  resolveNotificationRoute,
  setPendingNotificationTarget,
} from '../utils/deepLinkRouter';
import {
  STUDY_STORAGE_TAB_CONFLICT_MESSAGE,
  subscribeToStudyStorageTabConflict,
} from '../utils/persistentDatabase';

export default function RootLayout() {
  const initializeAuth = useAuthStore( ( state ) => state.initializeAuth );
  const isLoading = useAuthStore( ( state ) => state.isLoading );
  const user = useAuthStore( ( state ) => state.user );
  const isGuest = useAuthStore( ( state ) => state.isGuest );
  const hasCompletedOnboarding = useAuthStore( ( state ) => state.hasCompletedOnboarding );
  const initTimer = useTimerStore( ( state ) => state.initTimer );
  const clearSubjects = useSubjectStore( ( state ) => state.clearSubjects );
  const loadPreferences = useSettingsStore( ( state ) => state.loadPreferences );
  const resolvedTheme = useSettingsStore( ( state ) => state.resolvedTheme );
  const colors = useSettingsStore( ( state ) => state.colors );
  const reducedMotion = useSettingsStore( ( state ) => state.reducedMotion );
  const systemReducedMotion = useSettingsStore( ( state ) => state.systemReducedMotion );
  const effectiveReducedMotion = reducedMotion || systemReducedMotion;
  const notificationsEnabled = useSettingsStore( state => state.notificationsEnabled );
  const router = useRouter();
  const segments = useSegments();
  const searchParams = useGlobalSearchParams<{ revisit?: string }>();
  const isRevisitingOnboarding = searchParams.revisit === '1';

  useEffect( () => {
    if ( Platform.OS === 'web' && typeof document !== 'undefined' ) {
      document.title = '7ask — Study & Digital Wellbeing';
      const styleId = 'sevenask-focus-visible-ring';
      let styleEl = document.getElementById( styleId ) as HTMLStyleElement | null;
      if ( !styleEl ) {
        styleEl = document.createElement( 'style' );
        styleEl.id = styleId;
        document.head.appendChild( styleEl );
      }
      styleEl.textContent = `
        [role="button"]:focus:not(:focus-visible),
        [role="tab"]:focus:not(:focus-visible),
        button:focus:not(:focus-visible),
        a:focus:not(:focus-visible) {
          outline: none !important;
        }
        [role="button"]:focus-visible,
        [role="tab"]:focus-visible,
        button:focus-visible,
        a:focus-visible {
          outline: 2px solid ${ colors.accent } !important;
          outline-offset: 2px;
        }
      `;
    }
  }, [ colors.accent ] );

  useEffect( () => {
    void import( '../utils/deviceNotifications' ).then( m => m.configureNotifications() ).catch( console.warn );
    void initializeAuth();
  }, [ initializeAuth ] );

  useEffect( () => {
    if ( Platform.OS !== 'web' ) return;
    const onUnhandledRejection = ( event: PromiseRejectionEvent ) => {
      const reason = event.reason;
      if ( reason instanceof Error && reason.name === 'StudyStorageTabConflictError' ) {
        event.preventDefault();
      }
    };
    window.addEventListener( 'unhandledrejection', onUnhandledRejection );
    const unsubscribe = subscribeToStudyStorageTabConflict( () => {
      useToastStore.getState().show(
        STUDY_STORAGE_TAB_CONFLICT_MESSAGE,
        'warning',
        6000,
        { label: 'Reload', onPress: () => window.location.reload() }
      );
    } );
    return () => {
      window.removeEventListener( 'unhandledrejection', onUnhandledRejection );
      unsubscribe();
    };
  }, [] );

  const onHomeTab = segments[ 0 ] === '(tabs)';
  const checkedUsername = React.useRef<string | null>( null );
  useEffect( () => {
    if ( !user || isGuest ) { checkedUsername.current = null; return; }
    if ( !onHomeTab || checkedUsername.current === user.id ) return;
    if ( user.username ) {
      checkedUsername.current = user.id;
      return;
    }
    let active = true;
    void supabase.from( 'profiles' ).select( 'username' ).eq( 'id', user.id ).maybeSingle().then( ( { data, error } ) => {
      if ( !active || error || !data ) return;
      checkedUsername.current = user.id;
      if ( !data.username ) router.push( '/(auth)/username-setup' );
    } );
    return () => { active = false; };
  }, [ isGuest, onHomeTab, router, user ] );

  const activeUserId = user?.id ?? ( isGuest ? 'guest_user' : null );

  useEffect( () => {
    if ( isLoading || Platform.OS === 'web' ) return;
    let active = true;
    void import( '../utils/learningNotifications' ).then( async reminders => {
      await reminders.cancelOtherLearningReminders( notificationsEnabled ? activeUserId : null );
      if ( active && activeUserId && notificationsEnabled ) await reminders.refreshLearningReminders( activeUserId );
    } ).catch( console.warn );
    return () => { active = false; };
  }, [ activeUserId, notificationsEnabled, isLoading ] );

  useEffect( () => {
    if ( !activeUserId || isLoading || Platform.OS === 'web' || isGuest ) return;
    void import( '../utils/pushNotifications' )
      .then( module => module.registerPushDevice( activeUserId ) )
      .catch( console.warn );
  }, [ activeUserId, isGuest, isLoading ] );

  useEffect( () => {
    if ( !activeUserId || isLoading || Platform.OS === 'web' ) return;
    let active = true;
    let remove: ( () => void ) | undefined;
    void import( 'expo-notifications' ).then( notifications => {
      if ( !active ) return;
      const navigate = ( response: import( 'expo-notifications' ).NotificationResponse | null ) => {
        if ( !response ) return;
        const actionId = response.actionIdentifier;
        if ( actionId === 'snooze_alarm' ) {
          const data = response.notification.request.content.data ?? {};
          const reminderId = typeof data.reminderId === 'string' ? data.reminderId : null;
          if ( reminderId ) {
            void import( '../utils/reminderEngine' )
              .then( engine => engine.snoozeLocalReminder(
                reminderId,
                typeof data.snoozeMinutes === 'number' ? data.snoozeMinutes : 10
              ) )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'dismiss_alarm' ) {
          const data = response.notification.request.content.data ?? {};
          const reminderId = typeof data.reminderId === 'string' ? data.reminderId : null;
          if ( reminderId ) {
            void import( '../utils/reminderEngine' )
              .then( engine => engine.dismissLocalReminder( reminderId ) )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'mark_task_complete' ) {
          const data = response.notification.request.content.data ?? {};
          const taskId = typeof data.sourceId === 'string' ? data.sourceId : null;
          const targetUser = typeof data.userId === 'string' ? data.userId : activeUserId;
          if ( taskId && targetUser === activeUserId ) {
            void import( '../repositories/learningRepository' )
              .then( async ( { learningRepository } ) => {
                const tasks = await learningRepository.getTasks( targetUser );
                const found = tasks.find( ( t ) => t.id === taskId );
                if ( found && !found.completed_at ) {
                  await learningRepository.toggleTask( targetUser, taskId, true );
                }
              } )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'mark_habit_complete' ) {
          const data = response.notification.request.content.data ?? {};
          const habitId = typeof data.sourceId === 'string' ? data.sourceId : null;
          const targetUser = typeof data.userId === 'string' ? data.userId : activeUserId;
          if ( habitId && targetUser === activeUserId ) {
            void Promise.all( [
              import( '../repositories/habitRepository' ),
              import( '../utils/dateUtils' ),
              import( '../utils/reminderEngine' ),
            ] )
              .then( async ( [ { habitRepository }, { getCurrentLocalDate }, { cancelLocalReminder } ] ) => {
                await habitRepository.toggleCompletion( targetUser, habitId, getCurrentLocalDate() );
                await cancelLocalReminder( `habit-${ habitId }` );
              } )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'start_focus_from_reminder' ) {
          const data = response.notification.request.content.data ?? {};
          if ( typeof data.taskId === 'string' ) useTimerStore.getState().selectTask( data.taskId );
          else if ( typeof data.sourceId === 'string' && data.kind === 'task' ) useTimerStore.getState().selectTask( data.sourceId );
          if ( typeof data.subjectId === 'string' ) useTimerStore.getState().selectSubject( data.subjectId );
          notifications.clearLastNotificationResponse();
          router.push( '/(tabs)/timer' );
          return;
        }
        if ( actionId === 'pause_focus' ) {
          void useTimerStore.getState().pauseTimer();
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'resume_focus' ) {
          void useTimerStore.getState().resumeTimer();
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'reply_message' ) {
          const data = response.notification.request.content.data ?? {};
          const convId = typeof data.entityId === 'string' ? data.entityId : null;
          const replyText = typeof response.userText === 'string' ? response.userText.trim() : '';
          const authState = useAuthStore.getState();
          if ( convId && replyText && activeUserId && !authState.isGuest ) {
            void Promise.all( [
              import( '../stores/messagingStore' ),
              import( '../repositories/messagingRepository' ),
            ] )
              .then( async ( [ { useMessagingStore }, { messagingRepository } ] ) => {
                await useMessagingStore.getState().sendMessage( {
                  userId: activeUserId,
                  senderName: authState.user?.display_name ?? null,
                  conversationId: convId,
                  content: replyText,
                  messageType: 'text',
                } );
                await messagingRepository.markConversationRead( convId, null );
              } )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'mark_message_read' ) {
          const data = response.notification.request.content.data ?? {};
          const convId = typeof data.entityId === 'string' ? data.entityId : null;
          if ( convId && activeUserId && !useAuthStore.getState().isGuest ) {
            void import( '../stores/messagingStore' )
              .then( ( { useMessagingStore } ) => useMessagingStore.getState().markRead( activeUserId, convId, null ) )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        if ( actionId === 'mute_conversation' ) {
          const data = response.notification.request.content.data ?? {};
          const convId = typeof data.entityId === 'string' ? data.entityId : null;
          if ( convId && activeUserId && !useAuthStore.getState().isGuest ) {
            void import( '../repositories/messagingRepository' )
              .then( ( { messagingRepository } ) =>
                messagingRepository.updateConversationPref( convId, activeUserId, { is_muted: true } )
              )
              .catch( console.warn );
          }
          notifications.clearLastNotificationResponse();
          return;
        }
        const data = response.notification.request.content.data ?? {};
        notifications.clearLastNotificationResponse();
        if ( !useAuthStore.getState().user && !useAuthStore.getState().isGuest ) {
          setPendingNotificationTarget( data );
          return;
        }
        const resolved = resolveNotificationRoute( data, activeUserId );
        if ( resolved ) {
          router.push( resolved as never );
          return;
        }
        const kind = typeof data.kind === 'string' ? data.kind : '';
        const entityId = typeof data.entityId === 'string' ? data.entityId : typeof data.sourceId === 'string' ? data.sourceId : null;
        if ( kind === 'exam' ) router.push( '/learn/exams' );
        else if ( kind === 'task' && entityId ) router.push( `/planner/task-editor?id=${ entityId }` as never );
        else if ( kind === 'task' ) router.push( '/planner' );
        else if ( kind === 'habit' ) router.push( '/(tabs)' as never );
        else if ( kind === 'alarm' ) router.push( '/notifications-settings' as never );
        else if ( kind === 'flashcard' || data.routine === 'review' ) router.push( '/learn/cards' );
        else if ( data.routine === 'report' || data.routine === 'challenge' ) router.push( '/insights' );
        else if ( kind === 'like' || kind === 'comment' || kind === 'reply' || kind === 'mention' ) router.push( '/notifications' );
        else router.push( '/(tabs)/timer' );
      };
      const subscription = notifications.addNotificationResponseReceivedListener( navigate );
      remove = () => subscription.remove();
      navigate( notifications.getLastNotificationResponse() );
    } ).catch( console.warn );
    return () => { active = false; remove?.(); };
  }, [ activeUserId, isLoading, router ] );
  useEffect( () => {
    if (!isLoading && Platform.OS === 'android') void import('../repositories/shieldProfiles')
      .then(m => m.refreshShieldReminders(activeUserId, notificationsEnabled)).catch(() => {});
    if ( !isLoading ) void import( '../components/learning/StudyReminders' )
      .then( m => m.restoreStudyReminders( activeUserId, notificationsEnabled ) ).catch( console.warn );
  }, [ activeUserId, notificationsEnabled, isLoading ] );

  useEffect( () => {
    if (!isLoading) setShieldOwner(activeUserId ?? '');
    if ( !isLoading && activeUserId ) {
      void initTimer( activeUserId ).catch( ( error: unknown ) => {
        if ( error instanceof Error && error.name === 'StudyStorageTabConflictError' ) return;
        console.warn( '[Timer] Init failed:', error );
      } );
    }
  }, [ activeUserId, initTimer, isLoading ] );

  useEffect( () => {
    clearSubjects();
  }, [ activeUserId, clearSubjects ] );


  useEffect( () => {
    if ( isLoading || isGuest || !user?.id ) {
      syncManager.stopAutoSync();
      realtimeSync.unsubscribe();
      return;
    }

    syncManager.startAutoSync( user.id );
    realtimeSync.subscribe( user.id );
    return () => {
      syncManager.stopAutoSync();
      realtimeSync.unsubscribe();
    };
  }, [ isGuest, isLoading, user?.id ] );
  useEffect( () => {
    if ( isLoading ) return;

    const activeGroup = segments[ 0 ];
    const isAuthRoute = activeGroup === '(auth)';
    const isPasswordResetRoute = segments.join( '/' ) === '(auth)/reset-password';
    const isOnboardingRoute = activeGroup === '(onboarding)';

    if ( !user && !isGuest ) {
      if ( !isAuthRoute && !isOnboardingRoute ) {
        router.replace( hasCompletedOnboarding ? '/(auth)/login' : '/(onboarding)' );
      }
      return;
    }

    if (
      ( user && !isGuest && isAuthRoute && !isPasswordResetRoute && segments.join( '/' ) !== '(auth)/username-setup' ) ||
      ( ( user || isGuest ) && isOnboardingRoute && !isRevisitingOnboarding )
    ) {
      const pending = consumePendingNotificationTarget();
      const pendingRoute = pending ? resolveNotificationRoute( pending, user?.id ) : null;
      if ( pendingRoute ) {
        router.replace( pendingRoute as never );
      } else {
        router.replace( '/(tabs)' );
      }
    }
  }, [ hasCompletedOnboarding, isGuest, isLoading, isRevisitingOnboarding, router, segments, user ] );

  useEffect( () => {
    if ( !isLoading ) {
      void loadPreferences( activeUserId ?? 'guest_user' ).catch( ( error: unknown ) => {
        if ( error instanceof Error && error.name === 'StudyStorageTabConflictError' ) return;
        console.warn( '[Settings] Load preferences failed:', error );
      } );
      void useTasklingStore.getState().hydrate( activeUserId ?? 'guest_user' ).catch( ( error: unknown ) => {
        if ( error instanceof Error && error.name === 'StudyStorageTabConflictError' ) return;
        console.warn( '[Taskling] Hydrate failed:', error );
      } );
    }
  }, [ activeUserId, isLoading, loadPreferences ] );

  const [ blockedFeedback, setBlockedFeedback ] = useState<BlockedFeedbackPayload | null>( null );

  useEffect( () => {
    if ( Platform.OS !== 'android' ) return;
    const checkBlocked = () => {
      const pending = consumePendingBlockedFeedback();
      if (pending) {
        setBlockedFeedback(pending);
        const owner=useTasklingStore.getState().activeUserId;
        if (owner) activity(owner,'RESTRICTION_ACTIVATED');
      }
    };
    checkBlocked();
    const sub = AppState.addEventListener( 'change', ( nextState ) => {
      if ( nextState === 'active' ) checkBlocked();
    } );
    return () => sub.remove();
  }, [] );

  if ( isLoading ) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
        <AppErrorBoundary scope="7ask">
          <Stack
            key={activeUserId ?? 'signed-out'}
            screenOptions={{
              headerShown: false,
              animation: effectiveReducedMotion ? 'none' : 'fade',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(onboarding)/index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)/register" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)/forgot-password" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)/reset-password" options={{ headerShown: false }} />
          </Stack>
        </AppErrorBoundary>
        {activeUserId && <TasklingOverlay key={activeUserId} owner={activeUserId} />}
        <ToastHost />
        <AppAlertHost />
        <BlockedFeedbackModal
          feedback={blockedFeedback}
          onDismiss={() => setBlockedFeedback(null)}
          onDetails={() => {
            setBlockedFeedback(null);
            router.push({ pathname: '/(tabs)/timer', params: { view: 'wellbeing' } });
          }}
          onReturnToFocus={() => {
            setBlockedFeedback( null );
            router.push({ pathname: '/(tabs)/timer', params: { view: 'timer' } });
          }}
          onAllowTemporaryException={( pkg ) => {
            setTemporaryException( pkg, Date.now() + 5 * 60_000 );
            setBlockedFeedback( null );
          }}
          onEmergencyExit={() => {
            emergencyExitFocus();
            setBlockedFeedback( null );
          }}
        />
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
