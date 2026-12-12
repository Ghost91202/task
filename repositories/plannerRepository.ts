import * as Crypto from 'expo-crypto';
import { enqueueSync, getDb } from '../database/localDb';
import { learningRepository } from './learningRepository';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing } from '../services/supabase/schemaStatus';
import { fetchWithCache, invalidateCachePrefix } from '../utils/queryCache';
import { isUuid } from '../utils/idUtils';
import type { LongTermGoal, LongTermGoalLevel, StudyTask } from '../types';

export const plannerRepository = {
  async getGoals( userId: string ): Promise<LongTermGoal[]> {
    const db = await getDb();
    const localRows = await db.getAllAsync<LongTermGoal>(
      'SELECT * FROM local_long_term_goals WHERE user_id = ? ORDER BY period_key DESC, created_at ASC',
      [ userId ]
    );

    if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
      const fetchCloud = async () => {
        const { data, error } = await supabase
          .from( 'long_term_goals' )
          .select( '*' )
          .eq( 'user_id', userId );
        if ( error || !data ) return localRows;
        for ( const g of data as LongTermGoal[] ) {
          await db.runAsync(
            `INSERT OR REPLACE INTO local_long_term_goals
             (id, user_id, parent_goal_id, level, title, description, category, subject_id, period_key, target_minutes, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              g.id, g.user_id, g.parent_goal_id ?? null, g.level, g.title, g.description ?? null,
              g.category ?? 'study', g.subject_id ?? null, g.period_key, g.target_minutes ?? 0,
              g.status ?? 'active', g.created_at, g.updated_at,
            ]
          );
        }
        return data as LongTermGoal[];
      };

      if ( localRows.length > 0 ) {
        void fetchWithCache( {
          userId,
          namespace: 'long_term_goals',
          staleTimeMs: 60_000,
          fetcher: fetchCloud,
        } ).catch( () => {} );
        return localRows;
      }

      const { data } = await fetchWithCache( {
        userId,
        namespace: 'long_term_goals',
        staleTimeMs: 60_000,
        fetcher: fetchCloud,
      } ).catch( () => ( { data: localRows } ) );
      return data;
    }

    return localRows;
  },

  async createGoal(
    userId: string,
    input: {
      level: LongTermGoalLevel;
      title: string;
      description?: string;
      parentGoalId?: string | null;
      subjectId?: string | null;
      category?: string;
      periodKey: string;
      targetMinutes?: number;
    }
  ): Promise<LongTermGoal> {
    const timestamp = new Date().toISOString();
    const goal: LongTermGoal = {
      id: Crypto.randomUUID(),
      user_id: userId,
      parent_goal_id: input.parentGoalId ?? null,
      level: input.level,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      category: input.category ?? 'study',
      subject_id: input.subjectId ?? null,
      period_key: input.periodKey,
      target_minutes: Math.max( 0, Math.round( input.targetMinutes ?? 0 ) ),
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    };

    const db = await getDb();
    await db.runAsync(
      `INSERT INTO local_long_term_goals
       (id, user_id, parent_goal_id, level, title, description, category, subject_id, period_key, target_minutes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        goal.id, goal.user_id, goal.parent_goal_id, goal.level, goal.title, goal.description,
        goal.category, goal.subject_id, goal.period_key, goal.target_minutes, goal.status,
        goal.created_at, goal.updated_at,
      ]
    );

    if ( isSupabaseConfigured && isUuid( userId ) ) {
      await enqueueSync( 'insert', 'long_term_goals', goal );
    }
    invalidateCachePrefix( userId, 'long_term_goals' );
    return goal;
  },

  async toggleGoalStatus( userId: string, goalId: string, completed: boolean ): Promise<void> {
    const db = await getDb();
    const status = completed ? 'completed' : 'active';
    const updatedAt = new Date().toISOString();
    await db.runAsync(
      'UPDATE local_long_term_goals SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [ status, updatedAt, goalId, userId ]
    );
    const updated = await db.getFirstAsync<LongTermGoal>(
      'SELECT * FROM local_long_term_goals WHERE id = ? AND user_id = ?',
      [ goalId, userId ]
    );
    if ( updated && isSupabaseConfigured && isUuid( userId ) ) {
      await enqueueSync( 'update', 'long_term_goals', updated );
    }
    invalidateCachePrefix( userId, 'long_term_goals' );
  },

  async deleteGoal( userId: string, goalId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'UPDATE local_study_tasks SET goal_id = NULL WHERE goal_id = ? AND user_id = ?', [ goalId, userId ] );
    await db.runAsync( 'DELETE FROM local_long_term_goals WHERE id = ? AND user_id = ?', [ goalId, userId ] );
    if ( isSupabaseConfigured && isUuid( userId ) ) {
      await enqueueSync( 'delete', 'long_term_goals', { id: goalId, user_id: userId } );
    }
    invalidateCachePrefix( userId, 'long_term_goals' );
  },

  async linkTaskToGoal( userId: string, taskId: string, goalId: string | null ): Promise<void> {
    const db = await getDb();
    const updatedAt = new Date().toISOString();
    await db.runAsync(
      'UPDATE local_study_tasks SET goal_id = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [ goalId, updatedAt, taskId, userId ]
    );
    const updated = await db.getFirstAsync<StudyTask>(
      'SELECT * FROM local_study_tasks WHERE id = ? AND user_id = ?',
      [ taskId, userId ]
    );
    if ( updated && isSupabaseConfigured && isUuid( userId ) ) {
      await enqueueSync( 'update', 'study_plan_tasks', updated );
    }
  },

  /**
   * Copies all tasks due in the previous 7-day window (+7 days forward) into the target week locally in SQLite.
   */
  async copyPreviousWeek( userId: string, targetWeekStart: Date ): Promise<number> {
    const allTasks = await learningRepository.getTasks( userId );
    const prevStart = new Date( targetWeekStart );
    prevStart.setDate( prevStart.getDate() - 7 );
    prevStart.setHours( 0, 0, 0, 0 );
    const prevEnd = new Date( targetWeekStart );
    prevEnd.setMilliseconds( -1 );

    const candidates = allTasks.filter( ( t ) => {
      if ( !t.due_at || t.parent_task_id ) return false;
      const ms = new Date( t.due_at ).getTime();
      return ms >= prevStart.getTime() && ms <= prevEnd.getTime();
    } );

    for ( const task of candidates ) {
      const nextDue = new Date( task.due_at! );
      nextDue.setDate( nextDue.getDate() + 7 );
      await learningRepository.createTask( userId, {
        planId: task.plan_id,
        subjectId: task.subject_id,
        title: task.title,
        details: task.details ?? undefined,
        dueAt: nextDue.toISOString(),
        priority: task.priority,
        estimatedMinutes: task.estimated_minutes,
      } );
    }
    return candidates.length;
  },

  /**
   * Copies tasks from previous calendar month into the target month locally in SQLite.
   */
  async copyPreviousMonth( userId: string, targetYear: number, targetMonthZeroIdx: number ): Promise<number> {
    const allTasks = await learningRepository.getTasks( userId );
    const prevMonthDate = new Date( targetYear, targetMonthZeroIdx - 1, 1 );
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();
    const daysInTargetMonth = new Date( targetYear, targetMonthZeroIdx + 1, 0 ).getDate();

    const candidates = allTasks.filter( ( t ) => {
      if ( !t.due_at || t.parent_task_id ) return false;
      const d = new Date( t.due_at );
      return d.getFullYear() === prevYear && d.getMonth() === prevMonth;
    } );

    for ( const task of candidates ) {
      const orig = new Date( task.due_at! );
      const safeDay = Math.min( orig.getDate(), daysInTargetMonth );
      const nextDue = new Date( targetYear, targetMonthZeroIdx, safeDay, 12, 0, 0 );
      await learningRepository.createTask( userId, {
        planId: task.plan_id,
        subjectId: task.subject_id,
        title: task.title,
        details: task.details ?? undefined,
        dueAt: nextDue.toISOString(),
        priority: task.priority,
        estimatedMinutes: task.estimated_minutes,
      } );
    }
    return candidates.length;
  },
};
