import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TimerState } from '../types';

const KEYS = {
  TIMER_STATE: '@focus_timer_state',
  ONBOARDING_DONE: '@onboarding_complete',
  ONBOARDING_STATE: '@onboarding_state_v2',
  GUEST_MODE: '@guest_mode',
  GUEST_DAILY_GOAL: '@guest_daily_goal_minutes',
  STRICT_FOCUS_ENABLED: '@strict_focus_enabled',
  PENDING_ONBOARDING_DAILY_GOAL: '@pending_onboarding_daily_goal_minutes',
  PENDING_SYNC: '@pending_sync_queue',
  LAST_STREAK_CHECK: '@last_streak_check',
} as const;

export const storage = {
  async saveTimerState( state: unknown ): Promise<void> {
    await AsyncStorage.setItem( KEYS.TIMER_STATE, JSON.stringify( state ) );
  },

  async getTimerState(): Promise<TimerState | null> {
    const raw = await AsyncStorage.getItem( KEYS.TIMER_STATE );
    return raw ? JSON.parse( raw ) : null;
  },

  async clearTimerState(): Promise<void> {
    await AsyncStorage.removeItem( KEYS.TIMER_STATE );
  },

  async setStrictFocusEnabled( enabled: boolean, owner = 'guest_user' ): Promise<void> {
    await AsyncStorage.setItem( `${ KEYS.STRICT_FOCUS_ENABLED }:${ owner }`, String( enabled ) );
  },

  async getStrictFocusEnabled( owner = 'guest_user' ): Promise<boolean> {
    return ( await AsyncStorage.getItem( `${ KEYS.STRICT_FOCUS_ENABLED }:${ owner }` ) ) === 'true';
  },

  async setOnboardingDone( done: boolean ): Promise<void> {
    await AsyncStorage.setItem( KEYS.ONBOARDING_DONE, String( done ) );
  },

  async isOnboardingDone(): Promise<boolean> {
    const v = await AsyncStorage.getItem( KEYS.ONBOARDING_DONE );
    return v === 'true';
  },

  async saveOnboardingState( state: unknown ): Promise<void> {
    await AsyncStorage.setItem( KEYS.ONBOARDING_STATE, JSON.stringify( state ) );
  },

  async getOnboardingState(): Promise<unknown | null> {
    const raw = await AsyncStorage.getItem( KEYS.ONBOARDING_STATE );
    return raw ? JSON.parse( raw ) : null;
  },

  async clearOnboardingState(): Promise<void> {
    await AsyncStorage.removeItem( KEYS.ONBOARDING_STATE );
  },

  async setGuestMode( isGuest: boolean ): Promise<void> {
    await AsyncStorage.setItem( KEYS.GUEST_MODE, String( isGuest ) );
  },

  async isGuestMode(): Promise<boolean> {
    const v = await AsyncStorage.getItem( KEYS.GUEST_MODE );
    return v === 'true';
  },

  async setGuestDailyGoal( minutes: number ): Promise<void> {
    await AsyncStorage.setItem( KEYS.GUEST_DAILY_GOAL, String( minutes ) );
  },

  async getGuestDailyGoal(): Promise<number | null> {
    const raw = await AsyncStorage.getItem( KEYS.GUEST_DAILY_GOAL );
    if ( raw === null ) return null;
    const minutes = Number( raw );
    return Number.isInteger( minutes ) && minutes > 0 ? minutes : null;
  },

  async setPendingOnboardingDailyGoal( minutes: number ): Promise<void> {
    await AsyncStorage.setItem( KEYS.PENDING_ONBOARDING_DAILY_GOAL, String( minutes ) );
  },

  async consumePendingOnboardingDailyGoal(): Promise<number | null> {
    const raw = await AsyncStorage.getItem( KEYS.PENDING_ONBOARDING_DAILY_GOAL );
    await AsyncStorage.removeItem( KEYS.PENDING_ONBOARDING_DAILY_GOAL );
    if ( raw === null ) return null;
    const minutes = Number( raw );
    return Number.isInteger( minutes ) && minutes > 0 ? minutes : null;
  },

  async getPendingSync(): Promise<unknown[]> {
    const raw = await AsyncStorage.getItem( KEYS.PENDING_SYNC );
    return raw ? JSON.parse( raw ) : [];
  },

  async setPendingSync( queue: unknown[] ): Promise<void> {
    await AsyncStorage.setItem( KEYS.PENDING_SYNC, JSON.stringify( queue ) );
  },

  async setLastStreakCheck( date: string ): Promise<void> {
    await AsyncStorage.setItem( KEYS.LAST_STREAK_CHECK, date );
  },

  async getLastStreakCheck(): Promise<string | null> {
    return AsyncStorage.getItem( KEYS.LAST_STREAK_CHECK );
  },
};
