import {activity} from '../utils/companionEvents';
import * as Crypto from 'expo-crypto';
import type { SQLiteVariadicBindParams } from 'expo-sqlite';
import { accountTransaction, enqueueSync, getDb, getLocalExamAttempts, getLocalExamQuestions, getQueuedRecordActions, removeQueuedRecord, saveLocalExamAttempt, saveLocalExamQuestion, deleteLocalExamQuestion } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import { fetchWithCache } from '../utils/queryCache';
import { isUuid } from '../utils/idUtils';
import { getCurrentLocalDate, getLocalDayBoundsUTC } from '../utils/dateUtils';
import {
  cancelLearningReminder,refreshBlockReminders,
  scheduleLearningReminder,
} from '../utils/learningNotifications';
import { calculateSM2, type SM2Rating } from '../utils/spacedRepetition';
import type {
  ExamAttempt,
  ExamQuestion,
  ExamTopic,
  Flashcard,
  FlashcardDeck,
  JournalMood,
  LearningNote,
  QuestionType,
  StudyExam,
  StudyPlan,
  StudyPriority,
  StudyTask,
} from '../types';

function now(): string {
  return new Date().toISOString();
}

function bindParams( ...values: unknown[] ): SQLiteVariadicBindParams {
  return values.map( ( value ) => {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value instanceof Uint8Array
    ) return value;
    throw new Error( 'Unsupported local database value.' );
  } );
}

type LearningTable =
  | 'study_plans'
  | 'study_plan_tasks'
  | 'long_term_goals'
  | 'exams'
  | 'exam_topics'
  | 'flashcards'
  | 'learning_notes';

async function queueCloudChange(
  action: 'insert' | 'update' | 'delete',
  tableName: string,
  payload: object
): Promise<void> {
  const userId = ( payload as { user_id?: unknown } ).user_id;
  if ( isSupabaseConfigured && typeof userId === 'string' && isUuid( userId ) ) {
    await enqueueSync( action, tableName, payload );
  }
}

async function cacheRemoteRow( table: LearningTable, row: Record<string, unknown> ): Promise<void> {
  const db = await getDb();
  switch ( table ) {
    case 'study_plans':
      await db.runAsync(
        'INSERT OR REPLACE INTO local_study_plans (id, user_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        bindParams( row.id, row.user_id, row.title, row.description, row.status, row.created_at, row.updated_at )
      );
      break;
    case 'study_plan_tasks':
      await db.runAsync(
        `INSERT OR REPLACE INTO local_study_tasks
         (id, user_id, plan_id, parent_task_id, subject_id, title, details, due_at, priority,
          estimated_minutes, completed_at, sort_order, goal_id, scheduled_start, scheduled_end, recurrence_rule, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id, row.user_id, row.plan_id ?? null, row.parent_task_id ?? null, row.subject_id ?? null, row.title,
          row.details ?? null, row.due_at ?? null, row.priority ?? 2, row.estimated_minutes ?? 30, row.completed_at ?? null,
          row.sort_order ?? 0, row.goal_id ?? null, row.scheduled_start ?? null, row.scheduled_end ?? null,
          row.recurrence_rule ?? null, row.created_at, row.updated_at,
        )
      );
      break;
    case 'long_term_goals':
      await db.runAsync(
        `INSERT OR REPLACE INTO local_long_term_goals
         (id, user_id, parent_goal_id, level, title, description, category, subject_id, period_key, target_minutes, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id, row.user_id, row.parent_goal_id ?? null, row.level, row.title,
          row.description ?? null, row.category ?? 'study', row.subject_id ?? null,
          row.period_key, row.target_minutes ?? 0, row.status ?? 'active', row.created_at, row.updated_at
        )
      );
      break;
    case 'exams':
      await db.runAsync(
        `INSERT OR REPLACE INTO local_study_exams
         (id, user_id, subject_id, title, exam_date, start_time, end_time, reminder_at, prep_start_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id,
          row.user_id,
          row.subject_id,
          row.title,
          row.exam_date,
          row.start_time ?? null,
          row.end_time ?? null,
          row.reminder_at ?? null,
          row.prep_start_date ?? null,
          row.created_at,
          row.updated_at
        )
      );
      break;
    case 'exam_topics':
      await db.runAsync(
        'INSERT OR REPLACE INTO local_exam_topics (id, user_id, exam_id, title, is_completed, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        bindParams( row.id, row.user_id, row.exam_id, row.title, row.is_completed ? 1 : 0, row.created_at )
      );
      break;
    case 'flashcards':
      await db.runAsync(
        `INSERT OR REPLACE INTO local_flashcards
         (id, user_id, subject_id, topic, question, answer, due_at, interval_days, correct_count,
          incorrect_count, is_difficult, created_at, updated_at, repetitions, ease_factor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id, row.user_id, row.subject_id, row.topic, row.question, row.answer, row.due_at,
          row.interval_days, row.correct_count, row.incorrect_count, row.is_difficult ? 1 : 0,
          row.created_at, row.updated_at, row.repetitions ?? null, row.ease_factor ?? null,
        )
      );
      break;
    case 'learning_notes':
      await db.runAsync(
        `INSERT OR REPLACE INTO local_learning_notes
         (id, user_id, subject_id, title, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        bindParams( row.id, row.user_id, row.subject_id, row.title, row.content, row.created_at, row.updated_at )
      );
      break;
  }
}

export const cacheRemoteLearningRow = cacheRemoteRow;

export async function deleteCachedLearningRow(
  table: LearningTable,
  userId: string,
  recordId: string
): Promise<void> {
  const db = await getDb();
  const tableMap: Record<LearningTable, string> = {
    study_plans: 'local_study_plans',
    study_plan_tasks: 'local_study_tasks',
    long_term_goals: 'local_long_term_goals',
    exams: 'local_study_exams',
    exam_topics: 'local_exam_topics',
    flashcards: 'local_flashcards',
    learning_notes: 'local_learning_notes',
  };
  await db.runAsync(
    `DELETE FROM ${ tableMap[ table ] } WHERE id = ? AND user_id = ?`,
    [ recordId, userId ]
  );
}

const LEARNING_CLOUD_COOLDOWN_MS = 45_000;

async function syncTableFromCloud<T extends { id: string; updated_at?: string | null }>(
  table: LearningTable,
  userId: string,
  localRows: T[]
): Promise<T[]> {
  const { data, error } = await supabase.from( table ).select( '*' ).eq( 'user_id', userId );
  if ( error ) {
    if ( !reportPublicSchemaError( error ) ) {
      console.error( `[Learn] Cloud ${ table } load failed; showing local records:`, error.message );
    }
    return localRows;
  }

  const queuedActions = await getQueuedRecordActions( table, userId );
  const queuedById = new Map( queuedActions.map( ( action ) => [ action.recordId, action.action ] ) );
  const localById = new Map( localRows.map( ( row ) => [ row.id, row ] ) );
  const merged = new Map<string, T>();
  for ( const row of ( data ?? [] ) as T[] ) {
    const queuedAction = queuedById.get( row.id );
    if ( queuedAction === 'delete' || queuedAction ) continue;
    const localRow = localById.get( row.id );
    if (
      localRow?.updated_at &&
      row.updated_at &&
      ( localRow.updated_at === row.updated_at || Date.parse( localRow.updated_at ) > Date.parse( row.updated_at ) )
    ) {
      merged.set( row.id, localRow );
      continue;
    }
    merged.set( row.id, row );
    await cacheRemoteRow( table, row as Record<string, unknown> );
  }
  for ( const row of localRows ) {
    const queuedAction = queuedById.get( row.id );
    if ( queuedAction === 'delete' ) merged.delete( row.id );
    else if ( queuedAction ) merged.set( row.id, row );
  }
  return Array.from( merged.values() );
}

async function loadCloudRows<T extends { id: string }>(
  table: LearningTable,
  userId: string,
  localRows: T[]
): Promise<T[]> {
  if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return localRows;

  // Local-first: return SQLite rows immediately when present, and refresh cloud at most every 45s in background.
  if ( localRows.length > 0 ) {
    void fetchWithCache( {
      userId,
      namespace: `learn_sync:${ table }`,
      staleTimeMs: LEARNING_CLOUD_COOLDOWN_MS,
      fetcher: () => syncTableFromCloud( table, userId, localRows ),
    } ).catch( () => {} );
    return localRows;
  }

  const { data, fromCache } = await fetchWithCache( {
    userId,
    namespace: `learn_sync:${ table }`,
    staleTimeMs: LEARNING_CLOUD_COOLDOWN_MS,
    fetcher: () => syncTableFromCloud( table, userId, localRows ),
  } );
  return fromCache ? localRows : data;
}

export const learningRepository = {
  async getPlans( userId: string ): Promise<StudyPlan[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<StudyPlan>(
      'SELECT * FROM local_study_plans WHERE user_id = ? ORDER BY updated_at DESC',
      [ userId ]
    );
    return loadCloudRows( 'study_plans', userId, rows );
  },

  async createPlan( userId: string, title: string, description: string ): Promise<StudyPlan> {
    const plan: StudyPlan = {
      id: Crypto.randomUUID(),
      user_id: userId,
      title: title.trim(),
      description: description.trim() || null,
      status: 'active',
      created_at: now(),
      updated_at: now(),
    };
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO local_study_plans (id, user_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [ plan.id, plan.user_id, plan.title, plan.description, plan.status, plan.created_at, plan.updated_at ]
    );
    await queueCloudChange( 'insert', 'study_plans', plan );
    activity(userId,'PLAN_CREATED',plan.id);
    return plan;
  },

  async getTasks( userId: string ): Promise<StudyTask[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<StudyTask>(
      `SELECT * FROM local_study_tasks WHERE user_id = ?
       ORDER BY CASE WHEN completed_at IS NULL THEN 0 ELSE 1 END,
         CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, priority DESC, created_at ASC`,
      [ userId ]
    );
    return loadCloudRows( 'study_plan_tasks', userId, rows );
  },

  async getTodayRecommendation( userId: string, now = new Date() ): Promise<StudyTask | null> {
    return this.recommendTask( await this.getTasks( userId ), now );
  },

  recommendTask( tasks: StudyTask[], now = new Date() ): StudyTask | null {
    const nowTime = now.getTime();
    return tasks
      .filter( ( task ) => !task.completed_at )
      .sort( ( first, second ) => {
        const firstDue = first.due_at ? new Date( first.due_at ).getTime() : Number.POSITIVE_INFINITY;
        const secondDue = second.due_at ? new Date( second.due_at ).getTime() : Number.POSITIVE_INFINITY;
        const firstOverdue = firstDue < nowTime ? 1 : 0;
        const secondOverdue = secondDue < nowTime ? 1 : 0;
        return secondOverdue - firstOverdue ||
          second.priority - first.priority ||
          firstDue - secondDue ||
          first.estimated_minutes - second.estimated_minutes;
      } )[ 0 ] ?? null;
  },

  async createTask(
    userId: string,
    input: {
      title: string;
      planId?: string | null;
      parentTaskId?: string | null;
      subjectId?: string | null;
      goalId?: string | null;
      details?: string;
      dueAt?: string | null;
      scheduledStart?: string | null;
      scheduledEnd?: string | null;
      recurrenceRule?: string | null;
      priority: StudyPriority;
      estimatedMinutes: number;
    }
  ): Promise<StudyTask> {
    const timestamp = now();
    const task: StudyTask = {
      id: Crypto.randomUUID(),
      user_id: userId,
      plan_id: input.planId ?? null,
      parent_task_id: input.parentTaskId ?? null,
      subject_id: input.subjectId ?? null,
      goal_id: input.goalId ?? null,
      title: input.title.trim(),
      details: input.details?.trim() || null,
      due_at: input.dueAt ?? null,
      scheduled_start: input.scheduledStart ?? null,
      scheduled_end: input.scheduledEnd ?? null,
      recurrence_rule: input.recurrenceRule ?? null,
      priority: input.priority,
      estimated_minutes: input.estimatedMinutes,
      completed_at: null,
      sort_order: 0,
      created_at: timestamp,
      updated_at: timestamp,
    };
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO local_study_tasks
       (id, user_id, plan_id, parent_task_id, subject_id, goal_id, title, details, due_at,
        scheduled_start, scheduled_end, recurrence_rule, priority, estimated_minutes, completed_at, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.id, task.user_id, task.plan_id, task.parent_task_id, task.subject_id, task.goal_id ?? null,
        task.title, task.details, task.due_at, task.scheduled_start ?? null, task.scheduled_end ?? null,
        task.recurrence_rule ?? null, task.priority, task.estimated_minutes, task.completed_at,
        task.sort_order, task.created_at, task.updated_at,
      ]
    );
    await queueCloudChange( 'insert', 'study_plan_tasks', task );
    await scheduleLearningReminder( 'task', task.id, userId, task.title, task.due_at );
    activity(userId,'TASK_CREATED',task.id);
    return task;
  },

  async toggleTask( userId: string, taskId: string, completed: boolean ): Promise<void> {
    const db = await getDb();
    const task = await db.getFirstAsync<StudyTask>(
      'SELECT * FROM local_study_tasks WHERE id = ? AND user_id = ?',
      [ taskId, userId ]
    );
    if ( !task ) throw new Error( 'Study task not found.' );
    const completedAt = completed ? now() : null;
    await db.runAsync(
      'UPDATE local_study_tasks SET completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [ completedAt, now(), taskId, userId ]
    );
    await queueCloudChange( 'update', 'study_plan_tasks', {
      ...task,
      completed_at: completedAt,
      updated_at: now(),
    } );
    void refreshBlockReminders(userId).catch(()=>{});
    if ( completed ) {
      if (!task.completed_at) activity(userId,'TASK_COMPLETED',taskId);
      await cancelLearningReminder( 'task', taskId );
      void ( async () => {
        try {
          const { startUTC, endUTC } = getLocalDayBoundsUTC( getCurrentLocalDate() );
          const row = await db.getFirstAsync<{ c: number }>(
            'SELECT COUNT(*) AS c FROM local_study_tasks WHERE user_id = ? AND completed_at >= ? AND completed_at <= ?',
            [ userId, startUTC, endUTC ]
          );
          const { habitRepository } = await import( './habitRepository' );
          await habitRepository.markCompletedIfEligible( userId, { tasksCompletedToday: row?.c ?? 1 } );
        } catch { }
      } )();
    } else {
      await scheduleLearningReminder( 'task', taskId, userId, task.title, task.due_at );
    }
  },

  async updateTask(
    userId: string,
    taskId: string,
    updates: Partial<
      Pick<
        StudyTask,
        | 'title'
        | 'details'
        | 'due_at'
        | 'priority'
        | 'estimated_minutes'
        | 'subject_id'
        | 'plan_id'
        | 'goal_id'
        | 'scheduled_start'
        | 'scheduled_end'
        | 'recurrence_rule'
      >
    >
  ): Promise<void> {
    const db = await getDb();
    const task = await db.getFirstAsync<StudyTask>(
      'SELECT * FROM local_study_tasks WHERE id = ? AND user_id = ?',
      [ taskId, userId ]
    );
    if ( !task ) throw new Error( 'Study task not found.' );
    const updatedTask: StudyTask = {
      ...task,
      ...updates,
      title: ( updates.title ?? task.title ).trim(),
      details: updates.details !== undefined ? ( updates.details?.trim() || null ) : task.details,
      updated_at: now(),
    };
    await db.runAsync(
      `UPDATE local_study_tasks
       SET plan_id = ?, subject_id = ?, goal_id = ?, title = ?, details = ?, due_at = ?,
           scheduled_start = ?, scheduled_end = ?, recurrence_rule = ?,
           priority = ?, estimated_minutes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updatedTask.plan_id, updatedTask.subject_id, updatedTask.goal_id ?? null,
        updatedTask.title, updatedTask.details, updatedTask.due_at,
        updatedTask.scheduled_start ?? null, updatedTask.scheduled_end ?? null,
        updatedTask.recurrence_rule ?? null, updatedTask.priority,
        updatedTask.estimated_minutes, updatedTask.updated_at, taskId, userId,
      ]
    );
    await queueCloudChange( 'update', 'study_plan_tasks', updatedTask );
    void refreshBlockReminders(userId).catch(()=>{});
    await scheduleLearningReminder( 'task', taskId, userId, updatedTask.title, updatedTask.due_at );
  },

  async deleteTask( userId: string, taskId: string ): Promise<void> {
    const db = await getDb();
    const pending: string[] = [ taskId ];
    const taskIds: string[] = [];
    while ( pending.length ) {
      const currentId = pending.pop();
      if ( !currentId || taskIds.includes( currentId ) ) continue;
      const children = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM local_study_tasks WHERE parent_task_id = ? AND user_id = ?',
        [ currentId, userId ]
      );
      taskIds.push( currentId );
      pending.push( ...children.map( ( child ) => child.id ) );
    }

    await accountTransaction( async ( tx ) => {
      for ( const id of taskIds ) {
        await tx.runAsync( 'DELETE FROM local_study_tasks WHERE id = ? AND user_id = ?', [ id, userId ] );
      }
    } );
    for ( const id of taskIds ) {
      await cancelLearningReminder( 'task', id );
      void refreshBlockReminders(userId).catch(()=>{});
      await queueCloudChange( 'delete', 'study_plan_tasks', { id, user_id: userId } );
    }
  },

  async getExams( userId: string ): Promise<StudyExam[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<StudyExam>(
      'SELECT * FROM local_study_exams WHERE user_id = ? ORDER BY exam_date ASC',
      [ userId ]
    );
    return loadCloudRows( 'exams', userId, rows );
  },

  async createExam(
    userId: string,
    title: string,
    examDate: string,
    subjectId: string | null,
    extras?: {
      start_time?: string | null;
      end_time?: string | null;
      reminder_at?: string | null;
      prep_start_date?: string | null;
    }
  ): Promise<StudyExam> {
    const timestamp = now();
    const exam: StudyExam = {
      id: Crypto.randomUUID(),
      user_id: userId,
      subject_id: subjectId,
      title: title.trim(),
      exam_date: examDate,
      start_time: extras?.start_time ?? null,
      end_time: extras?.end_time ?? null,
      reminder_at: extras?.reminder_at ?? null,
      prep_start_date: extras?.prep_start_date ?? null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO local_study_exams
       (id, user_id, subject_id, title, exam_date, start_time, end_time, reminder_at, prep_start_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        exam.id,
        exam.user_id,
        exam.subject_id,
        exam.title,
        exam.exam_date,
        exam.start_time ?? null,
        exam.end_time ?? null,
        exam.reminder_at ?? null,
        exam.prep_start_date ?? null,
        exam.created_at,
        exam.updated_at,
      ]
    );
    await queueCloudChange( 'insert', 'exams', {
      id: exam.id,
      user_id: exam.user_id,
      subject_id: exam.subject_id,
      title: exam.title,
      exam_date: exam.exam_date,
      created_at: exam.created_at,
      updated_at: exam.updated_at,
    } );
    await scheduleLearningReminder( 'exam', exam.id, userId, exam.title, exam.reminder_at || exam.exam_date );
    return exam;
  },

  async updateExam(
    userId: string,
    examId: string,
    updates: {
      title?: string;
      exam_date?: string;
      subject_id?: string | null;
      start_time?: string | null;
      end_time?: string | null;
      reminder_at?: string | null;
      prep_start_date?: string | null;
    }
  ): Promise<StudyExam> {
    const db = await getDb();
    const existing = await db.getFirstAsync<StudyExam>(
      'SELECT * FROM local_study_exams WHERE id = ? AND user_id = ?',
      [ examId, userId ]
    );
    if ( !existing ) throw new Error( 'Exam not found.' );
    const updated: StudyExam = {
      ...existing,
      title: updates.title !== undefined ? updates.title.trim() : existing.title,
      exam_date: updates.exam_date !== undefined ? updates.exam_date : existing.exam_date,
      subject_id: updates.subject_id !== undefined ? updates.subject_id : existing.subject_id,
      start_time: updates.start_time !== undefined ? updates.start_time : ( existing.start_time ?? null ),
      end_time: updates.end_time !== undefined ? updates.end_time : ( existing.end_time ?? null ),
      reminder_at: updates.reminder_at !== undefined ? updates.reminder_at : ( existing.reminder_at ?? null ),
      prep_start_date: updates.prep_start_date !== undefined ? updates.prep_start_date : ( existing.prep_start_date ?? null ),
      updated_at: now(),
    };
    await db.runAsync(
      `UPDATE local_study_exams
       SET subject_id = ?, title = ?, exam_date = ?, start_time = ?, end_time = ?, reminder_at = ?, prep_start_date = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updated.subject_id,
        updated.title,
        updated.exam_date,
        updated.start_time ?? null,
        updated.end_time ?? null,
        updated.reminder_at ?? null,
        updated.prep_start_date ?? null,
        updated.updated_at,
        examId,
        userId,
      ]
    );
    await queueCloudChange( 'update', 'exams', {
      id: updated.id,
      user_id: updated.user_id,
      subject_id: updated.subject_id,
      title: updated.title,
      exam_date: updated.exam_date,
      created_at: updated.created_at,
      updated_at: updated.updated_at,
    } );
    await scheduleLearningReminder( 'exam', updated.id, userId, updated.title, updated.reminder_at || updated.exam_date );
    return updated;
  },

  async deleteExam( userId: string, examId: string ): Promise<void> {
    const db = await getDb();
    const topics = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM local_exam_topics WHERE exam_id = ? AND user_id = ?',
      [ examId, userId ]
    );
    await accountTransaction( async ( tx ) => {
      await tx.runAsync(
        'DELETE FROM local_exam_topics WHERE exam_id = ? AND user_id = ?',
        [ examId, userId ]
      );
      await tx.runAsync(
        'DELETE FROM local_study_exams WHERE id = ? AND user_id = ?',
        [ examId, userId ]
      );
    } );
    await Promise.all(
      topics.map( ( topic ) => removeQueuedRecord( 'exam_topics', userId, topic.id ) )
    );
    await cancelLearningReminder( 'exam', examId );
    await queueCloudChange( 'delete', 'exams', { id: examId, user_id: userId } );
  },

  async getExamTopics( userId: string, examId: string ): Promise<ExamTopic[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Omit<ExamTopic, 'is_completed'> & { is_completed: number }>(
      'SELECT * FROM local_exam_topics WHERE user_id = ? AND exam_id = ? ORDER BY created_at ASC',
      [ userId, examId ]
    );
    const normalized = rows.map( ( row ) => ( { ...row, is_completed: Boolean( row.is_completed ) } ) );
    return ( await loadCloudRows( 'exam_topics', userId, normalized ) )
      .filter( ( topic ) => topic.exam_id === examId );
  },

  async addExamTopic( userId: string, examId: string, title: string ): Promise<ExamTopic> {
    const topic: ExamTopic = {
      id: Crypto.randomUUID(),
      user_id: userId,
      exam_id: examId,
      title: title.trim(),
      is_completed: false,
      created_at: now(),
    };
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO local_exam_topics (id, user_id, exam_id, title, is_completed, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      [ topic.id, topic.user_id, topic.exam_id, topic.title, topic.created_at ]
    );
    await queueCloudChange( 'insert', 'exam_topics', topic );
    return topic;
  },

  async toggleExamTopic( userId: string, topicId: string, completed: boolean ): Promise<void> {
    const db = await getDb();
    const topic = await db.getFirstAsync<ExamTopic>(
      'SELECT * FROM local_exam_topics WHERE id = ? AND user_id = ?',
      [ topicId, userId ]
    );
    if ( !topic ) throw new Error( 'Exam topic not found.' );
    await db.runAsync(
      'UPDATE local_exam_topics SET is_completed = ? WHERE id = ? AND user_id = ?',
      [ completed ? 1 : 0, topicId, userId ]
    );
    await queueCloudChange( 'update', 'exam_topics', {
      ...topic,
      is_completed: completed,
    } );
  },

  async getDecks( userId: string ): Promise<FlashcardDeck[]> {
    const db = await getDb();
    return db.getAllAsync<FlashcardDeck>(
      'SELECT * FROM local_flashcard_decks WHERE user_id = ? ORDER BY created_at DESC',
      [ userId ]
    );
  },

  async createDeck(
    userId: string,
    input: { title: string; subjectId?: string | null; description?: string | null; color?: string }
  ): Promise<FlashcardDeck> {
    const db = await getDb();
    const timestamp = now();
    const deck: FlashcardDeck = {
      id: Crypto.randomUUID(),
      user_id: userId,
      subject_id: input.subjectId ?? null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      color: input.color || '#176B58',
      created_at: timestamp,
      updated_at: timestamp,
    };
    await db.runAsync(
      `INSERT INTO local_flashcard_decks (id, user_id, subject_id, title, description, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [ deck.id, deck.user_id, deck.subject_id, deck.title, deck.description ?? null, deck.color ?? null, deck.created_at, deck.updated_at ?? timestamp ]
    );
    return deck;
  },

  async deleteDeck( userId: string, deckId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'UPDATE local_flashcards SET deck_id = NULL WHERE deck_id = ? AND user_id = ?', [ deckId, userId ] );
    await db.runAsync( 'DELETE FROM local_flashcard_decks WHERE id = ? AND user_id = ?', [ deckId, userId ] );
  },

  async getFlashcards( userId: string ): Promise<Flashcard[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Omit<Flashcard, 'is_difficult'> & { is_difficult: number }>(
      'SELECT * FROM local_flashcards WHERE user_id = ? ORDER BY due_at ASC',
      [ userId ]
    );
    const normalized = rows.map( ( row ) => ( { ...row, is_difficult: Boolean( row.is_difficult ) } ) );
    return loadCloudRows( 'flashcards', userId, normalized );
  },

  async createFlashcard(
    userId: string,
    input: { question: string; answer: string; subjectId?: string | null; deckId?: string | null; topic?: string }
  ): Promise<Flashcard> {
    const timestamp = now();
    const card: Flashcard = {
      id: Crypto.randomUUID(),
      user_id: userId,
      deck_id: input.deckId ?? null,
      subject_id: input.subjectId ?? null,
      topic: input.topic?.trim() || null,
      question: input.question.trim(),
      answer: input.answer.trim(),
      due_at: timestamp,
      interval_days: 1,
      correct_count: 0,
      incorrect_count: 0,
      is_difficult: false,
      created_at: timestamp,
      updated_at: timestamp,
    };
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO local_flashcards
       (id, user_id, deck_id, subject_id, topic, question, answer, due_at, interval_days, correct_count,
        incorrect_count, is_difficult, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        card.id, card.user_id, card.deck_id ?? null, card.subject_id, card.topic, card.question, card.answer,
        card.due_at, card.interval_days, card.correct_count, card.incorrect_count,
        0, card.created_at, card.updated_at,
      ]
    );
    await queueCloudChange( 'insert', 'flashcards', card );
    return card;
  },

  async reviewFlashcardWithRating( userId: string, cardId: string, rating: SM2Rating ): Promise<void> {
    const db = await getDb();
    const card = await db.getFirstAsync<Flashcard>(
      'SELECT * FROM local_flashcards WHERE id = ? AND user_id = ?',
      [ cardId, userId ]
    );
    if ( !card ) throw new Error( 'Flashcard not found.' );
    const sm2Result = calculateSM2( {
      rating,
      repetitions: card.repetitions ?? ( card.is_difficult ? 0 : card.correct_count ),
      intervalDays: card.interval_days || 1,
      easeFactor: card.ease_factor ?? ( card.is_difficult ? 1.7 : 2.5 ),
    } );
    const isSuccess = rating !== 'again';
    await db.runAsync(
      `UPDATE local_flashcards SET interval_days = ?, due_at = ?, repetitions = ?, ease_factor = ?,
       correct_count = correct_count + ?, incorrect_count = incorrect_count + ?,
       is_difficult = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [
        sm2Result.intervalDays, sm2Result.nextReviewAt, sm2Result.repetitions, sm2Result.easeFactor,
        isSuccess ? 1 : 0, isSuccess ? 0 : 1,
        rating === 'again' ? 1 : 0, now(), cardId, userId,
      ]
    );
    const updatedCard = await db.getFirstAsync<Omit<Flashcard, 'is_difficult'> & { is_difficult: number }>(
      'SELECT * FROM local_flashcards WHERE id = ? AND user_id = ?',
      [ cardId, userId ]
    );
    if ( updatedCard ) {
      await queueCloudChange( 'update', 'flashcards', {
        ...updatedCard,
        is_difficult: Boolean( updatedCard.is_difficult ),
      } );
    }
    void ( async () => {
      try {
        const { habitRepository } = await import( './habitRepository' );
        const todayKey = getCurrentLocalDate();
        const reviewedToday = await db.getFirstAsync<{ c: number }>(
          'SELECT COUNT(*) AS c FROM local_flashcards WHERE user_id = ? AND updated_at >= ?',
          [ userId, `${ todayKey }T00:00:00` ]
        );
        await habitRepository.markCompletedIfEligible( userId, { flashcardsReviewedToday: reviewedToday?.c ?? 1 } );
      } catch { }
    } )();
  },

  async reviewFlashcard( userId: string, cardId: string, correct: boolean ): Promise<void> {
    await this.reviewFlashcardWithRating(userId, cardId, correct ? 'good' : 'again');
  },

  async updateFlashcard(
    userId: string,
    cardId: string,
    input: { question: string; answer: string; subjectId: string | null; deckId?: string | null; topic: string }
  ): Promise<void> {
    const db = await getDb();
    const card = await db.getFirstAsync<Omit<Flashcard, 'is_difficult'> & { is_difficult: number }>(
      'SELECT * FROM local_flashcards WHERE id = ? AND user_id = ?',
      [ cardId, userId ]
    );
    if ( !card ) throw new Error( 'Flashcard not found.' );
    const updatedCard = {
      ...card,
      question: input.question.trim(),
      answer: input.answer.trim(),
      topic: input.topic.trim() || null,
      subject_id: input.subjectId,
      deck_id: input.deckId !== undefined ? input.deckId : ( card.deck_id ?? null ),
      updated_at: now(),
      is_difficult: Boolean( card.is_difficult ),
    };
    await db.runAsync(
      `UPDATE local_flashcards
       SET question = ?, answer = ?, topic = ?, subject_id = ?, deck_id = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updatedCard.question, updatedCard.answer, updatedCard.topic, updatedCard.subject_id,
        updatedCard.deck_id ?? null, updatedCard.updated_at, cardId, userId,
      ]
    );
    await queueCloudChange( 'update', 'flashcards', updatedCard );
  },

  async deleteFlashcard( userId: string, cardId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'DELETE FROM local_flashcards WHERE id = ? AND user_id = ?', [ cardId, userId ] );
    await queueCloudChange( 'delete', 'flashcards', { id: cardId, user_id: userId } );
  },

  async getExamQuestions( examId: string ): Promise<ExamQuestion[]> {
    return getLocalExamQuestions( examId );
  },

  async saveExamQuestion( question: {
    id?: string;
    exam_id: string;
    question_text: string;
    question_type: QuestionType;
    options?: string[];
    correct_answers: string[];
    explanation?: string | null;
    sort_order?: number;
  } ): Promise<ExamQuestion> {
    const next: ExamQuestion = {
      id: question.id ?? Crypto.randomUUID(),
      exam_id: question.exam_id,
      question_text: question.question_text.trim(),
      question_type: question.question_type,
      options: question.options ?? [],
      correct_answers: question.correct_answers,
      explanation: question.explanation ?? null,
      sort_order: question.sort_order ?? 0,
    };
    await saveLocalExamQuestion( next );
    return next;
  },

  async deleteExamQuestion( questionId: string ): Promise<void> {
    await deleteLocalExamQuestion( questionId );
  },

  async getExamAttempts( userId: string, examId?: string ): Promise<ExamAttempt[]> {
    return getLocalExamAttempts( userId, examId );
  },

  async saveExamAttempt( attempt: Omit<ExamAttempt, 'id' | 'created_at'> ): Promise<ExamAttempt> {
    const record: ExamAttempt = {
      ...attempt,
      id: Crypto.randomUUID(),
      created_at: now(),
    };
    await saveLocalExamAttempt( record );
    return record;
  },

  buildSuggestedExamPlan( exam: StudyExam, topics: ExamTopic[] ): Array<{
    title: string;
    details: string;
    dueDate: string;
    estimatedMinutes: number;
    priority: StudyPriority;
  }> {
    const pendingTopics = topics.filter( ( t ) => !t.is_completed );
    const targetList = pendingTopics.length > 0
      ? pendingTopics.map( ( t ) => t.title )
      : [ `${ exam.title } core review`, `${ exam.title } practice questions` ];

    const today = new Date();
    today.setHours( 12, 0, 0, 0 );
    const examDay = new Date( `${ exam.exam_date.slice( 0, 10 ) }T12:00:00` );
    const daysLeft = Math.max( 1, Math.ceil( ( examDay.getTime() - today.getTime() ) / 86400000 ) );
    const spreadDays = Math.max( 1, daysLeft - 1 );

    return targetList.map( ( topicTitle, index ) => {
      const offsetDays = Math.min( spreadDays, Math.floor( ( index * spreadDays ) / targetList.length ) );
      const due = new Date( today );
      due.setDate( due.getDate() + offsetDays );
      const dueDate = [
        due.getFullYear(),
        String( due.getMonth() + 1 ).padStart( 2, '0' ),
        String( due.getDate() ).padStart( 2, '0' ),
      ].join( '-' );
      return {
        title: `Revise: ${ topicTitle }`,
        details: `Exam prep for ${ exam.title } (${ exam.exam_date.slice( 0, 10 ) })`,
        dueDate,
        estimatedMinutes: 45,
        priority: ( daysLeft <= 7 ? 4 : daysLeft <= 14 ? 3 : 2 ) as StudyPriority,
      };
    } );
  },

  async getNotes( userId: string ): Promise<LearningNote[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Omit<LearningNote, 'tags'> & { tags?: string | null }>(
      'SELECT * FROM local_learning_notes WHERE user_id = ? ORDER BY updated_at DESC',
      [ userId ]
    );
    const normalized: LearningNote[] = rows.map( ( row ) => {
      let tags: string[] = [];
      if ( row.tags ) {
        try {
          const parsed = JSON.parse( row.tags );
          if ( Array.isArray( parsed ) ) tags = parsed.map( String );
        } catch { }
      }
      return {
        ...row,
        tags,
        mood: row.mood ?? null,
        entry_date: row.entry_date ?? row.created_at.slice( 0, 10 ),
      };
    } );
    return loadCloudRows( 'learning_notes', userId, normalized );
  },

  async saveNote(
    userId: string,
    input: { id?: string; title: string; content: string; subjectId?: string | null; mood?: JournalMood | null; tags?: string[]; entryDate?: string | null }
  ): Promise<LearningNote> {
    const db = await getDb();
    const timestamp = now();
    const existing = input.id
      ? await db.getFirstAsync<{ created_at: string }>(
        'SELECT created_at FROM local_learning_notes WHERE id = ? AND user_id = ?',
        [ input.id, userId ]
      )
      : null;

    const note: LearningNote = {
      id: input.id ?? Crypto.randomUUID(),
      user_id: userId,
      subject_id: input.subjectId ?? null,
      title: input.title.trim(),
      content: input.content.trim(),
      mood: input.mood ?? null,
      tags: input.tags ?? [],
      entry_date: input.entryDate ?? timestamp.slice( 0, 10 ),
      created_at: existing?.created_at ?? timestamp,
      updated_at: timestamp,
    };
    await db.runAsync(
      `INSERT INTO local_learning_notes (id, user_id, subject_id, title, content, mood, tags, entry_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subject_id = excluded.subject_id, title = excluded.title,
       content = excluded.content, mood = excluded.mood, tags = excluded.tags, entry_date = excluded.entry_date, updated_at = excluded.updated_at
       WHERE local_learning_notes.user_id = excluded.user_id`,
      [
        note.id, note.user_id, note.subject_id, note.title, note.content,
        note.mood ?? null, JSON.stringify( note.tags ?? [] ), note.entry_date ?? null,
        note.created_at, note.updated_at,
      ]
    );
    await queueCloudChange( input.id ? 'update' : 'insert', 'learning_notes', {
      id: note.id,
      user_id: note.user_id,
      subject_id: note.subject_id,
      title: note.title,
      content: note.content,
      created_at: note.created_at,
      updated_at: note.updated_at,
    } );
    activity(userId,'JOURNAL_SAVED',note.id);
    return note;
  },

  async deleteNote( userId: string, noteId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'DELETE FROM local_learning_notes WHERE id = ? AND user_id = ?', [ noteId, userId ] );
    await queueCloudChange( 'delete', 'learning_notes', { id: noteId, user_id: userId } );
  },
};
