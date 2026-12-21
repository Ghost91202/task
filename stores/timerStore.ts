import { creditSession, type WorkLink } from '../utils/workLedger';
import { updateAdaptiveData } from '../repositories/adaptiveRepository';
import {activity} from '../utils/companionEvents';
import { tagSession } from '../repositories/studySpaces';
import { create } from 'zustand';
import * as Crypto from 'expo-crypto';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useSettingsStore } from './settingsStore';
import { storage } from '../utils/storage';
import { FOCUS_MODES } from '../constants/focusModes';
import type { FocusMode, FocusSession, TimerState } from '../types';
import { sessionRepository } from '../repositories/sessionRepository';
import { useAuthStore } from './authStore';
import { useStudyStore } from './studyStore';
import { useAvatarStore } from './avatarStore';
import { calculateElapsedSeconds } from '../utils/timeUtils';
import { setStrictFocusUntil } from '../modules/digital-wellbeing';
import { isStudyStorageTabConflictError } from '../utils/persistentDatabase';

type PersistedTimerState = TimerState & {
  selectedSubjectId: string | null;
  keepAwakeEnabled: boolean;
  hapticsEnabled: boolean;
  notes: string;
  strictFocusEnabled: boolean;
};

interface TimerStoreState extends PersistedTimerState {
  elapsedSeconds: number;
  completedCycles: number;
  recommendedBreakMinutes: number;
  studyEnvironment: 'offline' | 'online';
  reflectionModalVisible: boolean;
  completedSessionData: FocusSession | null;

  // Actions
  initTimer: ( ownerId?: string ) => Promise<void>;
  setStudyEnvironment: ( environment: 'offline' | 'online' ) => void;
  selectMode: ( mode: FocusMode, customDurationMinutes?: number ) => void;
  selectSubject: ( subjectId: string | null ) => void;
  selectTask: ( taskId: string | null ) => void;
  setNotes: ( notes: string ) => void;
  setStrictFocusEnabled: ( enabled: boolean, owner: string ) => Promise<void>;
  startTimer: ( userId: string, workLink?: WorkLink ) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  extendSession: ( extraMinutes?: number ) => Promise<void>;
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
let activeSessionPersistence: Promise<void> = Promise.resolve();
const MIN_SESSION_SAVE_SECONDS = 1;

async function scheduleSessionNotification( seconds: number, isBreak = false ): Promise<string | null> {
  const settings = useSettingsStore.getState();
  if ( Platform.OS === 'web' || !settings.notificationsEnabled ) return null;
  const categoryAllowed = isBreak ? settings.notificationCategories.breaks : settings.notificationCategories.focus;
  if ( !categoryAllowed ) return null;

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
  elapsedSeconds: 0,
  completedCycles: 0,
  recommendedBreakMinutes: 5,
  keepAwakeEnabled: true,
  hapticsEnabled: true,
  notes: '',
  strictFocusEnabled: false,
  studyEnvironment: 'offline',
  reflectionModalVisible: false,
  completedSessionData: null,

  setStudyEnvironment: ( environment ) => set( { studyEnvironment: environment } ),

  initTimer: async ( ownerId?: string ) => {
    try {
      const saved = await storage.getTimerState();
      const strictFocusEnabled = await storage.getStrictFocusEnabled(ownerId);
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
        if ( restored.sessionId && ( restored.status === 'running' || restored.status === 'paused' ) ) {
          void sessionRepository.delete( restored.userId, restored.sessionId ).catch( () => {} );
        }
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
          const isStopwatch = restored.mode === 'stopwatch' && !restored.isBreak;
          const elapsed = calculateElapsedSeconds( restored.startTimestamp );
          const totalElapsed = restored.accumulatedSeconds + elapsed;

          if ( isStopwatch ) {
            setStrictFocusUntil( strictFocusEnabled ? restored.startTimestamp + 2 * 60 * 60 * 1000 : 0, restored.subjectId );
            set( {
              ...restored,
              strictFocusEnabled,
              elapsedSeconds: totalElapsed,
              remainingSeconds: 0,
              status: 'running',
            } );
            startHeartbeat();
            return;
          }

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
            setStrictFocusUntil( strictFocusEnabled
              ? restored.startTimestamp + restored.durationSeconds * 1000
              : 0, restored.subjectId, restored.isBreak );
            set( {
              ...restored,
              strictFocusEnabled,
              remainingSeconds: trueRemaining,
              elapsedSeconds: totalElapsed,
              status: restored.isBreak ? 'break' : 'running',
            } );
            startHeartbeat();
          }
        } else {
          setStrictFocusUntil( 0 );
          set( {
            ...restored,
            elapsedSeconds: restored.accumulatedSeconds ?? 0,
            strictFocusEnabled,
          } );
        }
      }
    } catch ( error ) {
      if ( isStudyStorageTabConflictError( error ) ) return;
      console.error( '[Timer] Could not restore saved timer state:', error );
    }
  },

  selectMode: ( mode: FocusMode, customDurationMinutes?: number ) => {
    if ( get().status === 'running' ) return;
    const settings = useSettingsStore.getState();
    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const baseMinutes = mode === 'pomodoro'
      ? settings.defaultFocusMinutes
      : ( cfg?.durationMinutes ?? 25 );
    const duration = mode === 'stopwatch'
      ? 0
      : customDurationMinutes
        ? customDurationMinutes * 60
        : baseMinutes * 60;
    const breakDuration = ( mode === 'pomodoro'
      ? settings.defaultShortBreakMinutes
      : ( cfg?.breakMinutes || settings.defaultShortBreakMinutes ) ) * 60;

    set( {
      mode,
      durationSeconds: duration,
      remainingSeconds: duration,
      elapsedSeconds: 0,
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

  setStrictFocusEnabled: async ( enabled, owner ) => {
    if ( get().status !== 'idle' ) return;
    set( { strictFocusEnabled: enabled } );
    await storage.setStrictFocusEnabled( enabled, owner );
  },

  startTimer: async ( userId: string, workLink?: WorkLink ) => {
    if ( resetInFlight || get().status !== 'idle' || sessionCompletionInFlight ) return;
    if (workLink && workLink.owner !== userId) return;
    const professional = useSettingsStore.getState().userPersona === 'professional';
    if (workLink && !professional) return;
    const selectedSubjectId = professional ? null : get().selectedSubjectId;
    const selectedTaskId = professional ? null : get().selectedTaskId;
    const { durationSeconds, mode, keepAwakeEnabled, hapticsEnabled, notes, strictFocusEnabled } = get();

    if ( hapticsEnabled ) {
      Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => { } );
    }

    if ( keepAwakeEnabled ) {
      activateKeepAwakeAsync().catch( () => { } );
    }

    const sessionId = Crypto.randomUUID();
    const nowMs = Date.now();
    const isStopwatch = mode === 'stopwatch';
    setStrictFocusUntil( strictFocusEnabled
      ? ( isStopwatch ? nowMs + 2 * 60 * 60 * 1000 : nowMs + durationSeconds * 1000 )
      : 0, selectedSubjectId );


    activity(userId,'FOCUS_STARTED',sessionId,durationSeconds / 60);
    void tagSession(userId, sessionId, nowMs).catch(() => {});
    const newState: TimerState = {
      workLink: workLink ?? null,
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
      completedCycles: get().completedCycles,
    };

    set( {
      ...newState,
      selectedSubjectId,
      elapsedSeconds: 0,
    } );
    useAvatarStore.getState().dispatch( { type: 'focus_started' }, true );
    startHeartbeat();
    if ( !isStopwatch && durationSeconds > 0 ) {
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
    }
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
    const { status, hapticsEnabled, startTimestamp, durationSeconds, accumulatedSeconds, userId, sessionId } = get();
    if ( status !== 'running' ) return;

    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Light ).catch( () => { } );
    }

    stopHeartbeat();
    cancelSessionNotification();
    setStrictFocusUntil( 0 );
    if ( userId && sessionId ) {
      void sessionRepository.recordInterruption( userId, sessionId, 'paused_session' ).catch( () => {} );
    }

    const nowMs = Date.now();
    const elapsedSoFar = startTimestamp ? calculateElapsedSeconds( startTimestamp, nowMs ) : 0;
    const isStopwatch = get().mode === 'stopwatch' && !get().isBreak;
    const newRemaining = isStopwatch ? 0 : Math.max( 0, durationSeconds - elapsedSoFar );
    const totalElapsed = accumulatedSeconds + elapsedSoFar;

    set( {
      status: 'paused',
      remainingSeconds: newRemaining,
      durationSeconds: isStopwatch ? 0 : newRemaining,
      accumulatedSeconds: totalElapsed,
      elapsedSeconds: totalElapsed,
      startTimestamp: null,
      pausedAt: nowMs,
    } );
    activity(userId ?? 'guest_user','FOCUS_PAUSED');
    useAvatarStore.getState().dispatch( { type: 'focus_paused' }, false );

    await storage.saveTimerState( get() );
  },

  resumeTimer: async () => {
    const { remainingSeconds, hapticsEnabled, strictFocusEnabled, mode, isBreak } = get();
    if ( get().status !== 'paused' ) return;

    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Medium ).catch( () => { } );
    }

    const nowMs = Date.now();
    const isStopwatch = mode === 'stopwatch' && !isBreak;
    setStrictFocusUntil( strictFocusEnabled
      ? ( isStopwatch ? nowMs + 2 * 60 * 60 * 1000 : nowMs + remainingSeconds * 1000 )
      : 0, get().subjectId, isBreak );


    set( {
      status: 'running',
      startTimestamp: nowMs,
      pausedAt: null,
      durationSeconds: isStopwatch ? 0 : remainingSeconds,
    } );
    useAvatarStore.getState().dispatch( { type: isBreak ? 'break_started' : 'focus_started' }, !isBreak );

    await storage.saveTimerState( get() );
    if ( !isStopwatch && remainingSeconds > 0 ) {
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
    }
    startHeartbeat();
  },

  extendSession: async ( extraMinutes: number = 5 ) => {
    const { status, mode, isBreak, durationSeconds, remainingSeconds, startTimestamp, strictFocusEnabled } = get();
    if ( ( status !== 'running' && status !== 'paused' ) || isBreak || mode === 'stopwatch' ) return;
    const extraSecs = Math.max( 60, Math.round( extraMinutes * 60 ) );
    const nextDuration = durationSeconds + extraSecs;
    const nextRemaining = remainingSeconds + extraSecs;
    set( {
      durationSeconds: nextDuration,
      remainingSeconds: nextRemaining,
    } );
    if ( status === 'running' && startTimestamp ) {
      cancelSessionNotification();
      const remainingFromStart = Math.max( 1, nextDuration - calculateElapsedSeconds( startTimestamp ) );
      if ( strictFocusEnabled ) {
        setStrictFocusUntil( startTimestamp + nextDuration * 1000, get().subjectId );
      }
      void scheduleSessionNotification( remainingFromStart ).then( ( scheduledId ) => {
        if ( get().status === 'running' ) notificationId = scheduledId;
      } );
    }
    await storage.saveTimerState( get() );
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

    const settings = useSettingsStore.getState();
    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const duration = mode === 'stopwatch'
      ? 0
      : mode === 'pomodoro'
        ? settings.defaultFocusMinutes * 60
        : ( cfg?.durationMinutes || 25 ) * 60;

    set( {
      status: 'idle',
      userId: null,
      remainingSeconds: duration,
      durationSeconds: duration,
      elapsedSeconds: 0,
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

      if ( elapsedSeconds >= MIN_SESSION_SAVE_SECONDS ) {
        if ( sessionId && mode !== 'stopwatch' ) {
          void sessionRepository.recordInterruption( userId, sessionId, 'ended_early' ).catch( () => {} );
        }
        // Preserve short sessions (>= 1s) as well as full-length sessions.
        const sessionType = mode === 'deep_work' ? 'deep_work' : mode === 'short_focus' ? 'short_focus' : 'focus';
        const sessionData: FocusSession = {
          id: sessionId || Crypto.randomUUID(),
          user_id: userId,
          subject_id: selectedSubjectId,
          task_id: selectedTaskId,
          start_time: new Date( sessionStartedAt || startTimestamp || nowMs - elapsedSeconds * 1000 ).toISOString(),
          end_time: new Date( nowMs ).toISOString(),
          duration_seconds: elapsedSeconds,
          status: 'completed',
          session_type: sessionType,
          focus_mode: mode,
          productivity_rating: 4,
          notes: notes || null,
          created_at: new Date().toISOString(),
        };

        const settings = useSettingsStore.getState();
        const nextCycles = elapsedSeconds >= 60 ? get().completedCycles + 1 : get().completedCycles;
        const nextBreakMinutes = nextCycles > 0 && nextCycles % settings.longBreakInterval === 0
          ? settings.defaultLongBreakMinutes
          : settings.defaultShortBreakMinutes;

        set( {
          userId: null,
          completedCycles: nextCycles,
          recommendedBreakMinutes: nextBreakMinutes,
          completedSessionData: sessionData,
          reflectionModalVisible: true,
        } );
        await activeSessionPersistence;
        void useStudyStore.getState().onSessionCompleted( sessionData, useAuthStore.getState().user?.daily_goal_minutes ?? 120 );
        const link = get().workLink;
        await sessionRepository.saveCompletedSession(
          sessionData,
          useAuthStore.getState().user?.daily_goal_minutes ?? 120
        ).then(() => link && updateAdaptiveData(link.owner, d => creditSession(d,link,sessionData))).catch( ( error: unknown ) => {
          console.error( '[Timer] Could not save completed session:', error );
        } );
        void checkAutoHabits( userId );
      }

      const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
      const defaultDur = mode === 'stopwatch' ? 0 : ( cfg?.durationMinutes || 25 ) * 60;

      set( {
        status: 'idle',
        remainingSeconds: defaultDur,
        durationSeconds: defaultDur,
        elapsedSeconds: 0,
        sessionStartedAt: null,
        accumulatedSeconds: 0,
        startTimestamp: null,
        sessionId: null,
        isBreak: false,
        notes: '',
      } );
      useAvatarStore.getState().dispatch( { type: elapsedSeconds >= MIN_SESSION_SAVE_SECONDS ? 'focus_completed' : 'reset_idle' }, false );

      await storage.clearTimerState();
      if ( elapsedSeconds < MIN_SESSION_SAVE_SECONDS && sessionId ) {
        await sessionRepository.delete( userId, sessionId );
      }
    } finally {
      sessionCompletionInFlight = false;
    }
  },

  startBreak: async ( durationMinutes: number ) => {
    if ( get().status === 'running' || get().status === 'paused' || get().status === 'break' ) return;
    useAvatarStore.getState().dispatch({ type: 'break_started' });
    activity(get().userId ?? 'guest_user','BREAK_STARTED',undefined,durationMinutes);
    const breakSecs = durationMinutes * 60;
    const nowMs = Date.now();
    setStrictFocusUntil( get().strictFocusEnabled ? nowMs + breakSecs * 1000 : 0, get().subjectId, true );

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
    useAvatarStore.getState().dispatch({ type: 'reset_idle' });
    stopHeartbeat();
    cancelSessionNotification();
    setStrictFocusUntil( 0 );
    const { mode } = get();
    const settings = useSettingsStore.getState();
    const cfg = FOCUS_MODES.find( ( m ) => m.id === mode );
    const duration = mode === 'stopwatch'
      ? 0
      : mode === 'pomodoro'
        ? settings.defaultFocusMinutes * 60
        : ( cfg?.durationMinutes || 25 ) * 60;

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
    set( ( state ) => ( {
      reflectionModalVisible: false,
      completedSessionData: null,
      status: state.status === 'completed' ? 'idle' : state.status,
    } ) );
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
    set( ( state ) => ( {
      reflectionModalVisible: false,
      completedSessionData: null,
      status: state.status === 'completed' ? 'idle' : state.status,
    } ) );
  },

  tick: () => {
    const { status, startTimestamp, sessionStartedAt, accumulatedSeconds, durationSeconds, hapticsEnabled, isBreak, userId, mode } = get();
    if ( status !== 'running' && status !== 'break' ) return;
    if ( !startTimestamp ) return;

    const activeElapsedSeconds = calculateElapsedSeconds( startTimestamp );
    const totalElapsedSeconds = getCurrentSessionElapsedSeconds( { accumulatedSeconds, startTimestamp } );
    if ( mode === 'stopwatch' && !isBreak ) {
      set( { elapsedSeconds: totalElapsedSeconds } );
      return;
    }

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
        const sessionType = mode === 'deep_work' ? 'deep_work' : mode === 'short_focus' ? 'short_focus' : 'focus';
        const completedAtMs = mode === 'stopwatch'
          ? Date.now()
          : Math.min( Date.now(), startTimestamp + durationSeconds * 1000 );
        const recordedDurationSeconds = mode === 'stopwatch'
          ? totalElapsedSeconds
          : Math.min( totalElapsedSeconds, accumulatedSeconds + durationSeconds );
        const sessionData: FocusSession = {
          id: sessionId || Crypto.randomUUID(),
          user_id: userId || 'guest_user',
          subject_id: selectedSubjectId,
          task_id: selectedTaskId,
          start_time: new Date( sessionStartedAt || startTimestamp ).toISOString(),
          end_time: new Date( completedAtMs ).toISOString(),
          duration_seconds: recordedDurationSeconds,
          status: 'completed',
          session_type: sessionType,
          focus_mode: mode,
          productivity_rating: 5,
          notes: notes || null,
          created_at: new Date().toISOString(),
        };

        const settings = useSettingsStore.getState();
        const nextCycles = get().completedCycles + 1;
        const nextBreakMinutes = nextCycles % settings.longBreakInterval === 0
          ? settings.defaultLongBreakMinutes
          : settings.defaultShortBreakMinutes;

        const cfg = FOCUS_MODES.find( ( focusMode ) => focusMode.id === mode );
        const nextDefaultDuration = mode === 'pomodoro'
          ? settings.defaultFocusMinutes * 60
          : ( cfg?.durationMinutes || 25 ) * 60;
        const dailyGoalMinutes = useAuthStore.getState().user?.daily_goal_minutes ?? 120;

        set( {
          status: 'idle',
          remainingSeconds: nextDefaultDuration,
          durationSeconds: nextDefaultDuration,
          elapsedSeconds: 0,
          sessionStartedAt: null,
          accumulatedSeconds: 0,
          startTimestamp: null,
          sessionId: null,
          isBreak: false,
          notes: '',
          completedCycles: nextCycles,
          recommendedBreakMinutes: nextBreakMinutes,
          completedSessionData: sessionData,
          reflectionModalVisible: true,
        } );
        useAvatarStore.getState().dispatch({ type: 'focus_completed' });
        void useStudyStore.getState().onSessionCompleted( sessionData, dailyGoalMinutes );
        const link = get().workLink;
        void activeSessionPersistence.then( () => sessionRepository.saveCompletedSession(
          sessionData,
          dailyGoalMinutes
        ) )
          .then(() => link && updateAdaptiveData(link.owner, d => creditSession(d,link,sessionData)))
          .then( () => checkAutoHabits( sessionData.user_id ) )
          .catch( ( error: unknown ) => {
            console.error( '[Timer] Could not save completed session:', error );
          } )
          .finally( () => {
            sessionCompletionInFlight = false;
          } );
      } else {
        const settings = useSettingsStore.getState();
        const cfg = FOCUS_MODES.find( ( focusMode ) => focusMode.id === mode );
        useAvatarStore.getState().dispatch({ type: 'reset_idle' });
        const nextDuration = mode === 'stopwatch'
          ? 0
          : mode === 'pomodoro'
            ? settings.defaultFocusMinutes * 60
            : ( cfg?.durationMinutes || 25 ) * 60;
        set( {
          status: 'idle',
          isBreak: false,
          remainingSeconds: nextDuration,
          durationSeconds: nextDuration,
          elapsedSeconds: 0,
          startTimestamp: null,
        } );
      }

      storage.clearTimerState().catch( ( error: unknown ) => {
        console.error( '[Timer] Could not clear completed timer state:', error );
      } );
    } else {
      set( { remainingSeconds: remaining, elapsedSeconds: totalElapsedSeconds } );
    }
  },

  handleAppStateChange: ( nextState: AppStateStatus ) => {
    if ( nextState === 'active' ) {
      const { status, startTimestamp, accumulatedSeconds, durationSeconds, mode, isBreak } = get();
      if ( ( status === 'running' || status === 'break' ) && startTimestamp ) {
        const elapsed = calculateElapsedSeconds( startTimestamp );
        const totalElapsed = accumulatedSeconds + elapsed;
        if ( mode === 'stopwatch' && !isBreak ) {
          set( { elapsedSeconds: totalElapsed, remainingSeconds: 0 } );
          return;
        }
        const remaining = Math.max( 0, durationSeconds - elapsed );
        if ( remaining <= 0 ) {
          get().tick();
        } else {
          set( { remainingSeconds: remaining, elapsedSeconds: totalElapsed } );
        }
      }
      return;
    }
  },
} ) );

async function checkAutoHabits( userId: string ): Promise<void> {
  try {
    const [ { habitRepository }, { getCurrentLocalDate }, { getLocalSessionsForDate } ] = await Promise.all( [
      import( '../repositories/habitRepository' ),
      import( '../utils/dateUtils' ),
      import( '../database/localDb' ),
    ] );
    const todaySessions = await getLocalSessionsForDate( userId, getCurrentLocalDate() );
    const focusMinutesToday = Math.round( todaySessions.reduce( ( s, x ) => s + ( x.duration_seconds || 0 ), 0 ) / 60 );
    await habitRepository.markCompletedIfEligible( userId, { focusMinutesToday } );
  } catch { }
}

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
