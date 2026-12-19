import {activity} from '../utils/companionEvents';
import * as Crypto from 'expo-crypto';
import { getDb } from '../database/localDb';
import { getCurrentLocalDate } from '../utils/dateUtils';
import type { Habit, HabitAutoMetric, HabitCompletion, HabitFrequency } from '../types';

export interface CreateHabitInput {
  title: string;
  icon?: string;
  frequency?: HabitFrequency;
  days?: number[];
  auto_metric?: HabitAutoMetric;
  target_value?: number;
  reminder_time?: string | null;
}

interface RawHabitRow {
  id: string;
  user_id: string;
  title: string;
  icon: string;
  frequency: HabitFrequency;
  days: string;
  auto_metric: HabitAutoMetric;
  target_value: number;
  reminder_time: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

function mapHabitRow( row: RawHabitRow ): Habit {
  let days: number[] = [ 0, 1, 2, 3, 4, 5, 6 ];
  try {
    const parsed = JSON.parse( row.days );
    if ( Array.isArray( parsed ) ) days = parsed.map( Number ).filter( ( d ) => d >= 0 && d <= 6 );
  } catch { }
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    icon: row.icon || '🌱',
    frequency: row.frequency,
    days,
    auto_metric: row.auto_metric,
    target_value: row.target_value || 1,
    reminder_time: row.reminder_time,
    is_archived: Boolean( row.is_archived ),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

import { isHabitDueOnDate, computeHabitStreak } from '../utils/habitUtils';
export { isHabitDueOnDate, computeHabitStreak };

export const habitRepository = {
  async getHabits( userId: string ): Promise<Habit[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<RawHabitRow>(
      'SELECT * FROM local_habits WHERE user_id = ? AND is_archived = 0 ORDER BY created_at ASC',
      [ userId ]
    );
    return rows.map( mapHabitRow );
  },

  async createHabit( userId: string, input: CreateHabitInput ): Promise<Habit> {
    const db = await getDb();
    const now = new Date().toISOString();
    const habit: Habit = {
      id: Crypto.randomUUID(),
      user_id: userId,
      title: input.title.trim(),
      icon: input.icon || '🌱',
      frequency: input.frequency ?? 'daily',
      days: input.days?.length ? input.days : [ 0, 1, 2, 3, 4, 5, 6 ],
      auto_metric: input.auto_metric ?? 'manual',
      target_value: Math.max( 1, Math.round( input.target_value ?? 1 ) ),
      reminder_time: input.reminder_time ?? null,
      is_archived: false,
      created_at: now,
      updated_at: now,
    };
    await db.runAsync(
      `INSERT INTO local_habits
        (id, user_id, title, icon, frequency, days, auto_metric, target_value, reminder_time, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        habit.id,
        habit.user_id,
        habit.title,
        habit.icon,
        habit.frequency,
        JSON.stringify( habit.days ),
        habit.auto_metric,
        habit.target_value,
        habit.reminder_time,
        habit.created_at,
        habit.updated_at,
      ]
    );
    return habit;
  },

  async deleteHabit( userId: string, habitId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'DELETE FROM local_habit_completions WHERE habit_id = ? AND user_id = ?', [ habitId, userId ] );
    await db.runAsync( 'DELETE FROM local_habits WHERE id = ? AND user_id = ?', [ habitId, userId ] );
  },

  async getCompletions( userId: string ): Promise<HabitCompletion[]> {
    const db = await getDb();
    return db.getAllAsync<HabitCompletion>(
      'SELECT * FROM local_habit_completions WHERE user_id = ? ORDER BY completed_date DESC',
      [ userId ]
    );
  },

  async toggleCompletion( userId: string, habitId: string, completedDate: string = getCurrentLocalDate() ): Promise<boolean> {
    const db = await getDb();
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM local_habit_completions WHERE user_id = ? AND habit_id = ? AND completed_date = ?',
      [ userId, habitId, completedDate ]
    );
    if ( existing ) {
      await db.runAsync( 'DELETE FROM local_habit_completions WHERE id = ?', [ existing.id ] );
      if ( completedDate === getCurrentLocalDate() ) {
        void import( '../utils/learningNotifications' )
          .then( ( m ) => m.refreshLearningReminders( userId ) )
          .catch( () => { } );
      }
      return false;
    }
    const id = Crypto.randomUUID();
    await db.runAsync(
      `INSERT OR IGNORE INTO local_habit_completions (id, user_id, habit_id, completed_date, completed_at)
       VALUES (?, ?, ?, ?, ?)`,
      [ id, userId, habitId, completedDate, new Date().toISOString() ]
    );
    if ( completedDate === getCurrentLocalDate() ) {
      activity(userId,'HABIT_COMPLETED',habitId+'_'+completedDate);
      void import( '../utils/reminderEngine' )
        .then( ( m ) => m.cancelLocalReminder( `habit-${ habitId }` ) )
        .catch( () => { } );
    }
    return true;
  },

  async markCompletedIfEligible( userId: string, metrics: {
    focusMinutesToday?: number;
    tasksCompletedToday?: number;
    flashcardsReviewedToday?: number;
    detoxCompletedToday?: number;
  } ): Promise<string[]> {
    const db = await getDb();
    const todayKey = getCurrentLocalDate();
    const habits = await this.getHabits( userId );
    const newlyCompleted: string[] = [];

    for ( const habit of habits ) {
      if ( habit.auto_metric === 'manual' ) continue;
      let currentVal = 0;
      if ( habit.auto_metric === 'focus_minutes' ) currentVal = metrics.focusMinutesToday ?? 0;
      else if ( habit.auto_metric === 'tasks' ) currentVal = metrics.tasksCompletedToday ?? 0;
      else if ( habit.auto_metric === 'flashcards' ) currentVal = metrics.flashcardsReviewedToday ?? 0;
      else if ( habit.auto_metric === 'detox' ) currentVal = metrics.detoxCompletedToday ?? 0;

      if ( currentVal >= habit.target_value ) {
        const existing = await db.getFirstAsync<{ id: string }>(
          'SELECT id FROM local_habit_completions WHERE user_id = ? AND habit_id = ? AND completed_date = ?',
          [ userId, habit.id, todayKey ]
        );
        if ( !existing ) {
          await db.runAsync(
            `INSERT OR IGNORE INTO local_habit_completions (id, user_id, habit_id, completed_date, completed_at)
             VALUES (?, ?, ?, ?, ?)`,
            [ Crypto.randomUUID(), userId, habit.id, todayKey, new Date().toISOString() ]
          );
          newlyCompleted.push( habit.title );
        }
      }
    }
    return newlyCompleted;
  },
};
