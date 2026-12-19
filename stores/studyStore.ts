import {activity} from '../utils/companionEvents';
// Centralized Reactive Study & Productivity Store
// Coordinates cross-screen data updates, midnight rollovers, and offline-first cache invalidation.

import { create } from 'zustand';
import { AppState, type AppStateStatus } from 'react-native';
import { getCurrentLocalDate, isSameLocalDay } from '../utils/dateUtils';
import { toWholeFocusMinutes } from '../utils/timeUtils';
import { statsRepository } from '../repositories/statsRepository';
import { learningRepository } from '../repositories/learningRepository';
import { getLocalSessionsForDate, getSyncQueueStatus } from '../database/localDb';
import { StudyStorageTabConflictError } from '../utils/persistentDatabase';
import type { AnalyticsSummary, FocusSession, StudyTask, WeeklyData } from '../types';

export type SyncState = 'synced' | 'syncing' | 'offline' | 'pending' | 'error';

interface StudyState {
  activeDateKey: string;
  todayFocusSeconds: number;
  todaySessions: FocusSession[];
  todayCompletedCount: number;
  todayMinutes: number;
  progressRatio: number;
  currentStreak: number;
  longestStreak: number;
  weeklyData: WeeklyData[];
  analyticsSummary: AnalyticsSummary | null;
  recommendedTask: StudyTask | null;
  pendingTasksCount: number;
  dueFlashcardsCount: number;
  upcomingExamsCount: number;
  lastUpdated: number;
  syncState: SyncState;
  pendingQueueCount: number;
  blockedQueueCount: number;

  // Actions
  init: ( userId: string, dailyGoalMinutes?: number ) => Promise<void>;
  refreshDashboard: ( userId: string, dailyGoalMinutes?: number ) => Promise<void>;
  onSessionCompleted: ( session: FocusSession, dailyGoalMinutes?: number ) => Promise<void>;
  onTaskToggled: ( taskId: string, completed: boolean, userId: string ) => Promise<void>;
  checkDateRollover: ( userId: string, dailyGoalMinutes?: number ) => Promise<boolean>;
  setSyncState: ( state: SyncState, pendingCount?: number, blockedCount?: number ) => void;
  reset: () => void;
}

let appStateSubscription: { remove: () => void } | null = null;
let rolloverCheckInterval: ReturnType<typeof setInterval> | null = null;
let refreshVersion = 0;
let activeGoal = 120;
let activeInitOwner: string | null = null;

export const useStudyStore = create<StudyState>( ( set, get ) => ( {
  activeDateKey: getCurrentLocalDate(),
  todayFocusSeconds: 0,
  todaySessions: [],
  todayCompletedCount: 0,
  todayMinutes: 0,
  progressRatio: 0,
  currentStreak: 0,
  longestStreak: 0,
  weeklyData: [],
  analyticsSummary: null,
  recommendedTask: null,
  pendingTasksCount: 0,
  dueFlashcardsCount: 0,
  upcomingExamsCount: 0,
  lastUpdated: Date.now(),
  syncState: 'synced',
  pendingQueueCount: 0,
  blockedQueueCount: 0,

  setSyncState: ( syncState, pendingCount, blockedCount ) => {
    set( ( state ) => ( {
      syncState,
      pendingQueueCount: pendingCount !== undefined ? pendingCount : state.pendingQueueCount,
      blockedQueueCount: blockedCount !== undefined ? blockedCount : state.blockedQueueCount,
    } ) );
  },

  init: async ( userId: string, dailyGoalMinutes: number = 120 ) => {
    activeGoal = dailyGoalMinutes;
    if ( activeInitOwner !== userId ) {
      appStateSubscription?.remove();
      appStateSubscription = null;
      if ( rolloverCheckInterval ) {
        clearInterval( rolloverCheckInterval );
        rolloverCheckInterval = null;
      }
      activeInitOwner = userId;
    }

    // 1. Initial quick load from local SQLite
    await get().refreshDashboard( userId, dailyGoalMinutes );

    if ( activeInitOwner !== userId ) return;
    // 2. Setup AppState listener to detect foregrounding and date rollover
    if ( !appStateSubscription ) {
      appStateSubscription = AppState.addEventListener( 'change', ( nextState: AppStateStatus ) => {
        if ( nextState === 'active' ) {
          void get().refreshDashboard( userId, activeGoal );
        }
      } );
    }

    // 3. Periodic midnight rollover check every 60 seconds
    if ( !rolloverCheckInterval ) {
      rolloverCheckInterval = setInterval( () => {
        void get().checkDateRollover( userId, activeGoal );
      }, 60000 );
    }
  },

  reset: () => {
    refreshVersion++;
    appStateSubscription?.remove();
    appStateSubscription = null;
    if ( rolloverCheckInterval ) {
      clearInterval( rolloverCheckInterval );
      rolloverCheckInterval = null;
    }
    activeInitOwner = null;
    set( {
      activeDateKey: getCurrentLocalDate(),
      todayFocusSeconds: 0,
      todaySessions: [],
      todayCompletedCount: 0,
      todayMinutes: 0,
      progressRatio: 0,
      currentStreak: 0,
      longestStreak: 0,
      weeklyData: [],
      analyticsSummary: null,
      recommendedTask: null,
      pendingTasksCount: 0,
      dueFlashcardsCount: 0,
      upcomingExamsCount: 0,
      pendingQueueCount: 0,
      blockedQueueCount: 0,
      syncState: 'synced',
      lastUpdated: Date.now(),
    } );
  },

  checkDateRollover: async ( userId: string, dailyGoalMinutes: number = 120 ): Promise<boolean> => {
    const currentToday = getCurrentLocalDate();
    if ( currentToday !== get().activeDateKey ) {
      console.log( `[StudyStore] Midnight rollover detected: ${ get().activeDateKey } -> ${ currentToday }` );
      set( {
        activeDateKey: currentToday,
        todayFocusSeconds: 0,
        todaySessions: [],
        todayCompletedCount: 0,
        todayMinutes: 0,
        progressRatio: 0,
      } );
      await get().refreshDashboard( userId, dailyGoalMinutes );
      return true;
    }
    return false;
  },

  refreshDashboard: async ( userId: string, dailyGoalMinutes: number = activeGoal ) => {
    const todayKey = getCurrentLocalDate();
    try {
      if ( activeInitOwner && activeInitOwner !== userId ) return;
      const version = ++refreshVersion;
      const [ todaySessions, analyticsSummary, allTasks, allCards, allExams, queueStatus ] = await Promise.all( [
        getLocalSessionsForDate( userId, todayKey ),
        statsRepository.getAnalytics( userId ),
        learningRepository.getTasks( userId ),
        learningRepository.getFlashcards( userId ),
        learningRepository.getExams( userId ),
        getSyncQueueStatus( userId ),
      ] );
      if ( version !== refreshVersion ) return;
      const todayFocusSeconds = todaySessions.reduce(
        ( sum, s ) => sum + ( s.duration_seconds || 0 ),
        0
      );
      const todayMinutes = toWholeFocusMinutes( todayFocusSeconds );
      const progressRatio = Math.min( 1, todayMinutes / Math.max( 1, dailyGoalMinutes ) );

      const recommendedTask = learningRepository.recommendTask( allTasks );
      const pendingTasksCount = allTasks.filter( ( t ) => !t.completed_at ).length;
      const nowTime = Date.now();
      const dueFlashcardsCount = allCards.filter(
        ( c ) => !c.due_at || new Date( c.due_at ).getTime() <= nowTime
      ).length;

      set( {
        activeDateKey: todayKey,
        todayFocusSeconds,
        todaySessions,
        todayCompletedCount: todaySessions.length,
        todayMinutes,
        progressRatio,
        currentStreak: analyticsSummary.currentStreakDays,
        longestStreak: analyticsSummary.longestStreakDays,
        weeklyData: analyticsSummary.weeklyData,
        analyticsSummary,
        recommendedTask,
        pendingTasksCount,
        dueFlashcardsCount,
        upcomingExamsCount: allExams.length,
        lastUpdated: Date.now(),
        pendingQueueCount: queueStatus.pending,
        blockedQueueCount: queueStatus.blocked,
        syncState: queueStatus.blocked > 0 ? 'error' : queueStatus.pending > 0 ? 'pending' : 'synced',
      } );
    } catch ( error ) {
      if ( error instanceof StudyStorageTabConflictError ) return;
      console.error( '[StudyStore] Error refreshing local dashboard:', error );
    }
  },

  onSessionCompleted: async ( session: FocusSession, dailyGoalMinutes: number = 120 ) => {
    const todayKey = getCurrentLocalDate();
    const isToday = isSameLocalDay( session.start_time, new Date() );

    // If session happened today, update immediately
    if ( isToday && ( session.duration_seconds || 0 ) >= 60 ) {
      if (session.status === 'completed' && session.session_type !== 'break')
        activity(session.user_id,'FOCUS_COMPLETED',session.id,(session.duration_seconds ?? 0)/60);
      const currentList = get().todaySessions;
      const updatedList = [ session, ...currentList.filter( ( s ) => s.id !== session.id ) ];
      const todayFocusSeconds = updatedList.reduce(
        ( sum, s ) => sum + ( s.duration_seconds || 0 ),
        0
      );
      const todayMinutes = toWholeFocusMinutes( todayFocusSeconds );
      const progressRatio = Math.min( 1, todayMinutes / Math.max( 1, dailyGoalMinutes ) );
      if (progressRatio >= 1 && get().progressRatio < 1) activity(session.user_id,'GOAL_ACHIEVED',todayKey);

      set( {
        activeDateKey: todayKey,
        todaySessions: updatedList,
        todayCompletedCount: updatedList.length,
        todayFocusSeconds,
        todayMinutes,
        progressRatio,
        lastUpdated: Date.now(),
      } );
    }

    // Refresh full analytics in background so streaks and weekly bars update immediately
    void get().refreshDashboard( session.user_id, dailyGoalMinutes );
  },

  onTaskToggled: async ( taskId: string, completed: boolean, userId: string ) => {
    set( ( state ) => {
      const wasRecommended = state.recommendedTask?.id === taskId;
      const nextPending = Math.max( 0, state.pendingTasksCount + ( completed ? -1 : 1 ) );
      return {
        recommendedTask: wasRecommended && completed ? null : state.recommendedTask,
        pendingTasksCount: nextPending,
        lastUpdated: Date.now(),
      };
    } );
    // Recalculate recommendation in background
    learningRepository.getTodayRecommendation( userId ).then( ( rec ) => {
      set( { recommendedTask: rec } );
    } ).catch( () => {} );
  },
} ) );
