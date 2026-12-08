import { create } from 'zustand';
import * as Crypto from 'expo-crypto';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { storage } from '../utils/storage';
import { FOCUS_MODES } from '../constants/focusModes';
import type { FocusMode, FocusSession, TimerState } from '../types';
import { sessionRepository } from '../repositories/sessionRepository';
import { useAuthStore } from './authStore';
import { useStudyStore } from './studyStore';
import { calculateElapsedSeconds } from '../utils/timeUtils';
import { setBlockingRules, setStrictFocusUntil } from '../modules/digital-wellbeing';

type PersistedTimerState = TimerState & {
  selectedSubjectId: string | null;
  keepAwakeEnabled: boolean;
  hapticsEnabled: boolean;
  notes: string;
  strictFocusEnabled: boolean;
};

interface TimerStoreState extends PersistedTimerState {
  reflectionModalVisible: boolean;
  completedSessionData: FocusSession | null;

  // Actions
  initTimer: ( ownerId?: string ) => Promise<void>;
  selectMode: ( mode: FocusMode, customDurationMinutes?: number ) => void;
  selectSubject: ( subjectId: string | null ) => void;
  selectTask: ( taskId: string | null ) => void;
  setNotes: ( notes: string ) => void;
  setStrictFocusEnabled: ( enabled: boolean ) => Promise<void>;
  startTimer: ( userId: string ) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  resetTimer: () => Promise<void>;
  endSessionEarly: ( userId: string ) => Promise<void>;
  startBreak: ( durationMinutes: number ) => Promise<void>;
  skipBreak: () => Promise<void>;
  dismissReflectionModal: () => void;
  submitReflection: ( rating: number, accomplishment: string, distractions: string ) => Promise<void>;
  tick: () => void;
  handleAppStateChange: ( nextState: AppStateStatus ) => void;
}

let intervalRef: ReturnType<typeof setInterval> | null = null;
let notificationId: string | null = null;
let sessionCompletionInFlight = false;
let resetInFlight = false;
let interruptionRecordedForBackground = false;
let activeSessionPersistence: Promise<void> = Promise.resolve();
const MIN_SESSION_SECONDS = 60;

async function scheduleSessionNotification( seconds: number, isBreak = false ): Promise<string | null> {
  if ( Platform.OS === 'web' ) return null;

  try {
    const Notifications = await import( 'expo-notifications' );
    return await Notifications.scheduleNotificationAsync( {
      content: isBreak
        ? {
          title: 'Break is over!',
          body: 'Ready to start another focus session?',
          sound: true,
        }
        : {
          title: 'Focus Session Complete!',
          body: 'Great work! Take a well-deserved break.',
          sound: true,
        },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
      },
    } );
  } catch {
    return null;
  }
}

function cancelSessionNotification() {
  const currentNotificationId = notificationId;
  notificationId = null;
  if ( !currentNotificationId || Platform.OS === 'web' ) return;

  import( 'expo-notifications' )
    .then( ( { cancelScheduledNotificationAsync } ) =>
      cancelScheduledNotificationAsync( currentNotificationId )
    )
    .catch( () => { } );
}

export const useTimerStore = create<TimerStoreState>( ( set, get ) => ( {
  userId: null,
  status: 'idle',
  mode: 'pomodoro',
  durationSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  sessionStartedAt: null,
  accumulatedSeconds: 0,
  startTimestamp: null,
  pausedAt: null,
  sessionId: null,
  subjectId: null,
  selectedSubjectId: null,
  selectedTaskId: null,
  isBreak: false,
  breakDurationSeconds: 5 * 60,
  keepAwakeEnabled: true,
  hapticsEnabled: true,
  notes: '',
  strictFocusEnabled: false,
  reflectionModalVisible: false,
  completedSessionData: null,

  initTimer: async ( ownerId?: string ) => {
    try {
      const saved = await storage.getTimerState();
      const strictFocusEnabled = await storage.getStrictFocusEnabled();
      if ( !saved ) {
        set( { userId: ownerId ?? null, strictFocusEnabled } );
        setStrictFocusUntil( 0 );
        return;
      }

      const restored = {
        ...saved,
        userId: saved.userId ?? 'guest_user',
        sessionStartedAt: saved.sessionStartedAt ?? saved.startTimestamp,
        accumulatedSeconds: saved.accumulatedSeconds ?? 0,
        selectedTaskId: saved.selectedTaskId ?? null,
      };
      if ( ownerId && restored.userId !== ownerId ) {
        await storage.clearTimerState();
        setStrictFocusUntil( 0 );
        set( {
          userId: ownerId,
          status: 'idle',
          mode: 'pomodoro',
          durationSeconds: 25 * 60,
          remainingSeconds: 25 * 60,
          sessionStartedAt: null,
          accumulatedSeconds: 0,
          startTimestamp: null,
          pausedAt: null,
          sessionId: null,
          subjectId: null,
          selectedSubjectId: null,
          selectedTaskId: null,
          isBreak: false,
          notes: '',
          strictFocusEnabled,
        } );
        return;
      }

      if ( saved ) {
        if ( ( restored.status === 'running' || restored.status === 'break' ) && restored.startTimestamp ) {
          // Re-calculate remaining from true system clock
          const elapsed = calculateElapsedSeconds( restored.startTimestamp );
          const trueRemaining = Math.max( 0, restored.durationSeconds - elapsed );

          if ( trueRemaining === 0 ) {
            setStrictFocusUntil( 0 );
            set( {
              ...restored,
              strictFocusEnabled,
              remainingSeconds: 0,
              status: restored.isBreak ? 'break' : 'running',
            } );
            get().tick();
          } else {
            setStrictFocusUntil( !restored.isBreak && strictFocusEnabled
              ? restored.startTimestamp + restored.durationSeconds * 1000
              : 0 );
            set( {
              ...restored,
              strictFocusEnabled,
              remainingSeconds: trueRemaining,
              status: 'running',
            } );
            // Resume heartbeat interval
            startHeartbeat();
          }
        } else {
          setStrictFocusUntil( 0 );
          set( {
            ...restored,
            strictFocusEnabled,
          } );
        }
      }
    } catch ( error ) {
      console.error( '[Timer] Could not restore saved timer state:', error );
    }
  },

  selectMode: ( mode: FocusMode, customDurationMinutes?: number ) => {
    if ( get().status === 'running' ) return;
    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const duration = customDurationMinutes
      ? customDurationMinutes * 60
      : ( cfg?.durationMinutes || 25 ) * 60;
    const breakDuration = ( cfg?.breakMinutes || 5 ) * 60;

    set( {
      mode,
      durationSeconds: duration,
      remainingSeconds: duration,
      breakDurationSeconds: breakDuration,
      status: 'idle',
      isBreak: false,
    } );
  },

  selectSubject: ( subjectId: string | null ) => {
    set( { selectedSubjectId: subjectId, subjectId } );
  },

  selectTask: ( taskId: string | null ) => {
    set( { selectedTaskId: taskId } );
  },

  setNotes: ( notes: string ) => {
    set( { notes } );
  },

  setStrictFocusEnabled: async ( enabled: boolean ) => {
    if ( get().status !== 'idle' ) return;
    set( { strictFocusEnabled: enabled } );
    await storage.setStrictFocusEnabled( enabled );
  },

  startTimer: async ( userId: string ) => {
    if ( resetInFlight || get().status !== 'idle' || sessionCompletionInFlight ) return;
    const { durationSeconds, mode, selectedSubjectId, selectedTaskId, keepAwakeEnabled, hapticsEnabled, notes, strictFocusEnabled } = get();

    if ( hapticsEnabled ) {
      Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => { } );
    }

    if ( keepAwakeEnabled ) {
      activateKeepAwakeAsync().catch( () => { } );
    }

    const sessionId = Crypto.randomUUID();
    const nowMs = Date.now();
    setStrictFocusUntil( strictFocusEnabled ? nowMs + durationSeconds * 1000 : 0 );
    if ( strictFocusEnabled && Platform.OS === 'android' ) {
      import( '../repositories/wellbeingRepository' ).then( ({ wellbeingRepository }) => {
        wellbeingRepository.getBlockedApps( userId ).then( ( blocked ) => {
          const activePackages = blocked.filter( ( a ) => a.is_active ).map( ( a ) => a.package_name );
          setBlockingRules( activePackages, [] );
        } ).catch( () => {} );
      } ).catch( () => {} );
    }

    const newState: TimerState = {
      userId,
      status: 'running',
      mode,
      durationSeconds,
      remainingSeconds: durationSeconds,
      sessionStartedAt: nowMs,
      accumulatedSeconds: 0,
      startTimestamp: nowMs,
      pausedAt: null,
      sessionId,
      subjectId: selectedSubjectId,
      selectedTaskId,
      isBreak: false,
      breakDurationSeconds: get().breakDurationSeconds,
    };

    set( {
      ...newState,
    } );
    startHeartbeat();
    void scheduleSessionNotification( durationSeconds ).then( ( scheduledId ) => {
      if ( get().sessionId === sessionId && get().status === 'running' ) {
        notificationId = scheduledId;
      } else if ( scheduledId ) {
        import( 'expo-notifications' ).then( ( Notifications ) =>
          Notifications.cancelScheduledNotificationAsync( scheduledId )
        ).catch( ( error: unknown ) => {
          console.warn( '[Timer] Could not cancel stale notification:', error );
        } );
      }
    } );
    activeSessionPersistence = ( async () => {
      try {
      await storage.saveTimerState( {
        ...newState,
        selectedSubjectId,
        selectedTaskId,
        notes,
        keepAwakeEnabled,
        hapticsEnabled,
        strictFocusEnabled,
      } satisfies PersistedTimerState );
      } catch ( error ) {
        console.error( '[Timer] Could not persist timer state:', error );
      }
      try {
        await sessionRepository.createActiveSession( {
        id: sessionId,
        user_id: userId,
        subject_id: selectedSubjectId,
        task_id: selectedTaskId,
        start_time: new Date( nowMs ).toISOString(),
        end_time: null,
        duration_seconds: 0,
        status: 'active',
        session_type: 'focus',
        focus_mode: mode,
        productivity_rating: null,
        notes: notes || null,
        created_at: new Date( nowMs ).toISOString(),
        } );
      } catch ( error: unknown ) {
        console.error( '[Timer] Could not persist active session:', error );
      }
    } )();
    await activeSessionPersistence;
  },

  pauseTimer: async () => {
    const { status, hapticsEnabled, startTimestamp, durationSeconds, accumulatedSeconds } = get();
    if ( status !== 'running' ) return;

    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Light ).catch( () => { } );
    }

    stopHeartbeat();
    cancelSessionNotification();
    setStrictFocusUntil( 0 );

    const nowMs = Date.now();
    const elapsedSoFar = startTimestamp ? calculateElapsedSeconds( startTimestamp, nowMs ) : 0;
    const newRemaining = Math.max( 0, durationSeconds - elapsedSoFar );

    set( {
      status: 'paused',
      remainingSeconds: newRemaining,
      durationSeconds: newRemaining, // Adjusted duration for resume
      accumulatedSeconds: accumulatedSeconds + elapsedSoFar,
      startTimestamp: null,
      pausedAt: nowMs,
    } );

    await storage.saveTimerState( get() );
  },

  resumeTimer: async () => {
    const { remainingSeconds, hapticsEnabled, strictFocusEnabled } = get();
    if ( get().status !== 'paused' ) return;

    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Medium ).catch( () => { } );
    }

    const nowMs = Date.now();
    setStrictFocusUntil( strictFocusEnabled ? nowMs + remainingSeconds * 1000 : 0 );

    set( {
      status: 'running',
      startTimestamp: nowMs,
      pausedAt: null,
      durationSeconds: remainingSeconds,
    } );

    await storage.saveTimerState( get() );
    void scheduleSessionNotification( remainingSeconds ).then( ( scheduledId ) => {
      if ( get().status === 'running' && get().startTimestamp === nowMs ) {
        notificationId = scheduledId;
      } else if ( scheduledId ) {
        import( 'expo-notifications' ).then( ( Notifications ) =>
          Notifications.cancelScheduledNotificationAsync( scheduledId )
        ).catch( ( error: unknown ) => {
          console.warn( '[Timer] Could not cancel stale notification:', error );
        } );
      }
    } );
    startHeartbeat();
  },

  resetTimer: async () => {
    if ( resetInFlight ) return;
    resetInFlight = true;
    sessionCompletionInFlight = false;
    const { hapticsEnabled, mode, sessionId, userId, status } = get();
    setStrictFocusUntil( 0 );
    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Heavy ).catch( () => { } );
    }

    stopHeartbeat();
    deactivateKeepAwake().catch( () => { } );
    cancelSessionNotification();

    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const duration = ( cfg?.durationMinutes || 25 ) * 60;

    set( {
      status: 'idle',
      userId: null,
      remainingSeconds: duration,
      durationSeconds: duration,
      sessionStartedAt: null,
      accumulatedSeconds: 0,
      startTimestamp: null,
      pausedAt: null,
      sessionId: null,
      subjectId: null,
      selectedSubjectId: null,
      selectedTaskId: null,
      isBreak: false,
      notes: '',
      completedSessionData: null,
      reflectionModalVisible: false,
    } );

    await activeSessionPersistence;
    try {
      await storage.clearTimerState();
    } finally {
      resetInFlight = false;
    }
    if ( sessionId && userId && ( status === 'running' || status === 'paused' ) ) {
      void sessionRepository.delete( userId, sessionId ).catch( ( error: unknown ) => {
        console.error( '[Timer] Could not delete cancelled session:', error );
      } );
    }
  },

  endSessionEarly: async ( userId: string ) => {
    const { startTimestamp, sessionStartedAt, accumulatedSeconds, sessionId, selectedSubjectId, selectedTaskId, mode, notes, status } = get();
    if ( sessionCompletionInFlight || ( status !== 'running' && status !== 'paused' ) ) return;
    sessionCompletionInFlight = true;
    setStrictFocusUntil( 0 );

    try {
      set( { status: 'completed' } );
      stopHeartbeat();
      deactivateKeepAwake().catch( () => { } );

      cancelSessionNotification();

      const nowMs = Date.now();
      const elapsedThisRun = startTimestamp ? calculateElapsedSeconds( startTimestamp, nowMs ) : 0;
      const elapsedSeconds = accumulatedSeconds + elapsedThisRun;

      if ( elapsedSeconds >= MIN_SESSION_SECONDS ) {
        // Preserve short sessions as well as full-length sessions.
        const sessionData: FocusSession = {
          id: sessionId || Crypto.randomUUID(),
          user_id: userId,
          subject_id: selectedSubjectId,
          task_id: selectedTaskId,
          start_time: new Date( sessionStartedAt || startTimestamp || nowMs - elapsedSeconds * 1000 ).toISOString(),
          end_time: new Date( nowMs ).toISOString(),
          duration_seconds: elapsedSeconds,
          status: 'completed',
          session_type: 'focus',
          focus_mode: mode,
          productivity_rating: 4,
          notes: notes || null,
          created_at: new Date().toISOString(),
        };

        set( {
          userId: null,
          completedSessionData: sessionData,
          reflectionModalVisible: true,
        } );
        await activeSessionPersistence;
        void useStudyStore.getState().onSessionCompleted( sessionData, useAuthStore.getState().user?.daily_goal_minutes ?? 120 );
        await sessionRepository.saveCompletedSession(
          sessionData,
          useAuthStore.getState().user?.daily_goal_minutes ?? 120
        ).catch( ( error: unknown ) => {
          console.error( '[Timer] Could not save completed session:', error );
        } );
      }

      const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
      const defaultDur = ( cfg?.durationMinutes || 25 ) * 60;

      set( {
        status: 'idle',
        remainingSeconds: defaultDur,
        durationSeconds: defaultDur,
        sessionStartedAt: null,
        accumulatedSeconds: 0,
        startTimestamp: null,
        sessionId: null,
        isBreak: false,
        notes: '',
      } );

      await storage.clearTimerState();
      if ( elapsedSeconds < MIN_SESSION_SECONDS && sessionId ) {
        await sessionRepository.delete( userId, sessionId );
      }
    } finally {
      sessionCompletionInFlight = false;
    }
  },

  startBreak: async ( durationMinutes: number ) => {
    if ( get().status === 'running' || get().status === 'paused' || get().status === 'break' ) return;
    setStrictFocusUntil( 0 );
    const breakSecs = durationMinutes * 60;
    const nowMs = Date.now();

    set( {
      status: 'break',
      isBreak: true,
      durationSeconds: breakSecs,
      remainingSeconds: breakSecs,
      breakDurationSeconds: breakSecs,
      sessionStartedAt: null,
      accumulatedSeconds: 0,
      startTimestamp: nowMs,
    } );

    await storage.saveTimerState( get() );
    void scheduleSessionNotification( breakSecs, true ).then( ( scheduledId ) => {
      if ( get().status === 'break' && get().startTimestamp === nowMs ) {
        notificationId = scheduledId;
      } else if ( scheduledId ) {
        import( 'expo-notifications' ).then( ( Notifications ) =>
          Notifications.cancelScheduledNotificationAsync( scheduledId )
        ).catch( ( error: unknown ) => {
          console.warn( '[Timer] Could not cancel stale break notification:', error );
        } );
      }
    } );
    startHeartbeat();
  },

  skipBreak: async () => {
    stopHeartbeat();
    setStrictFocusUntil( 0 );
    const { mode } = get();
    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const duration = ( cfg?.durationMinutes || 25 ) * 60;

    set( {
      status: 'idle',
      isBreak: false,
      durationSeconds: duration,
      remainingSeconds: duration,
      sessionStartedAt: null,
      accumulatedSeconds: 0,
      startTimestamp: null,
    } );

    await storage.clearTimerState();
  },

  dismissReflectionModal: () => {
    set( { reflectionModalVisible: false, completedSessionData: null } );
  },

  submitReflection: async ( rating: number, accomplishment: string, distractions: string ) => {
    const { completedSessionData } = get();
    if ( completedSessionData ) {
      await sessionRepository.updateNotes(
        completedSessionData.user_id,
        completedSessionData.id,
        completedSessionData.notes ?? '',
        rating,
        accomplishment,
        distractions
      );
    }
    set( { reflectionModalVisible: false, completedSessionData: null } );
  },

  tick: () => {
    const { status, startTimestamp, sessionStartedAt, accumulatedSeconds, durationSeconds, hapticsEnabled, isBreak, userId, mode } = get();
    if ( status !== 'running' && status !== 'break' ) return;
    if ( !startTimestamp ) return;

    const activeElapsedSeconds = calculateElapsedSeconds( startTimestamp );
    const totalElapsedSeconds = getCurrentSessionElapsedSeconds( { accumulatedSeconds, startTimestamp } );
    const remaining = Math.max( 0, durationSeconds - activeElapsedSeconds );

    if ( remaining === 0 ) {
      if ( !isBreak && sessionCompletionInFlight ) return;
      if ( !isBreak ) sessionCompletionInFlight = true;
      setStrictFocusUntil( 0 );
      stopHeartbeat();
      deactivateKeepAwake().catch( () => { } );

      if ( hapticsEnabled ) {
        Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => { } );
      }

      if ( !isBreak ) {
        // Complete the focus session
        const { sessionId, selectedSubjectId, selectedTaskId, mode, notes } = get();
        const sessionData: FocusSession = {
          id: sessionId || Crypto.randomUUID(),
          user_id: userId || 'guest_user',
          subject_id: selectedSubjectId,
          task_id: selectedTaskId,
          start_time: new Date( sessionStartedAt || startTimestamp ).toISOString(),
          end_time: new Date().toISOString(),
          duration_seconds: totalElapsedSeconds,
          status: 'completed',
          session_type: 'focus',
          focus_mode: mode,
          productivity_rating: 5,
          notes: notes || null,
          created_at: new Date().toISOString(),
        };

        set( {
          status: 'completed',
          remainingSeconds: 0,
          completedSessionData: sessionData,
          reflectionModalVisible: true,
        } );
        void activeSessionPersistence.then( () => sessionRepository.saveCompletedSession(
          sessionData,
          useAuthStore.getState().user?.daily_goal_minutes ?? 120
        ) )
          .catch( ( error: unknown ) => {
            console.error( '[Timer] Could not save completed session:', error );
          } )
          .finally( () => {
            sessionCompletionInFlight = false;
          } );
      } else {
        const cfg = FOCUS_MODES.find( ( focusMode ) => focusMode.id === mode );
        const nextDuration = ( cfg?.durationMinutes || 25 ) * 60;
        set( {
          status: 'idle',
          isBreak: false,
          remainingSeconds: nextDuration,
          durationSeconds: nextDuration,
          startTimestamp: null,
        } );
      }

      storage.clearTimerState().catch( ( error: unknown ) => {
        console.error( '[Timer] Could not clear completed timer state:', error );
      } );
    } else {
      set( { remainingSeconds: remaining } );
    }
  },

  handleAppStateChange: ( nextState: AppStateStatus ) => {
    if ( nextState === 'active' ) {
      interruptionRecordedForBackground = false;
      const { status, startTimestamp, durationSeconds } = get();
      if ( ( status === 'running' || status === 'break' ) && startTimestamp ) {
        const elapsed = calculateElapsedSeconds( startTimestamp );
        const remaining = Math.max( 0, durationSeconds - elapsed );
        if ( remaining <= 0 ) {
          get().tick();
        } else {
          set( { remainingSeconds: remaining } );
        }
      }
      return;
    }

    const { status, userId, sessionId } = get();
    if (
      !interruptionRecordedForBackground &&
      status === 'running' &&
      userId &&
      sessionId
    ) {
      interruptionRecordedForBackground = true;
      void sessionRepository.recordInterruption( userId, sessionId, 'app_backgrounded' ).catch( ( error: unknown ) => {
        console.error( '[Timer] Could not record focus interruption:', error );
      } );
    }
  },
} ) );

function getCurrentSessionElapsedSeconds( state: Pick< TimerState, 'accumulatedSeconds' | 'startTimestamp' > ): number {
  if ( !state.startTimestamp ) return state.accumulatedSeconds;
  return state.accumulatedSeconds + calculateElapsedSeconds( state.startTimestamp );
}

function startHeartbeat(): void {
  if ( intervalRef ) clearInterval( intervalRef );
  intervalRef = setInterval( () => {
    useTimerStore.getState().tick();
  }, 500 ); // 500ms heartbeat ensuring precise UI updates without CPU hogging
}

function stopHeartbeat(): void {
  if ( intervalRef ) {
    clearInterval( intervalRef );
    intervalRef = null;
  }
}

// Global AppState listener ensuring background timestamp accuracy
AppState.addEventListener( 'change', ( nextState ) => {
  useTimerStore.getState().handleAppStateChange( nextState );
} );
