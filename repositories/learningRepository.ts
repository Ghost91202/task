import * as Crypto from 'expo-crypto';
import type { SQLiteVariadicBindParams } from 'expo-sqlite';
import { enqueueSync, getDb, getQueuedRecordActions, removeQueuedRecord } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import { isUuid } from '../utils/idUtils';
import {
  cancelLearningReminder,
  scheduleLearningReminder,
} from '../utils/learningNotifications';
import { calculateSM2, type SM2Rating } from '../utils/spacedRepetition';
import type {
  ExamTopic,
  Flashcard,
  LearningNote,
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
          estimated_minutes, completed_at, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id, row.user_id, row.plan_id, row.parent_task_id, row.subject_id, row.title,
          row.details, row.due_at, row.priority, row.estimated_minutes, row.completed_at,
          row.sort_order, row.created_at, row.updated_at,
        )
      );
      break;
    case 'exams':
      await db.runAsync(
        'INSERT OR REPLACE INTO local_study_exams (id, user_id, subject_id, title, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        bindParams( row.id, row.user_id, row.subject_id, row.title, row.exam_date, row.created_at, row.updated_at )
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
          incorrect_count, is_difficult, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bindParams(
          row.id, row.user_id, row.subject_id, row.topic, row.question, row.answer, row.due_at,
          row.interval_days, row.correct_count, row.incorrect_count, row.is_difficult ? 1 : 0,
          row.created_at, row.updated_at,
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

async function loadCloudRows<T extends { id: string }>(
  table: LearningTable,
  userId: string,
  localRows: T[]
): Promise<T[]> {
  if ( !isSupabaseConfigured || !isUuid( userId ) || isPublicSchemaMissing() ) return localRows;
  const { data, error } = await supabase.from( table ).select( '*' ).eq( 'user_id', userId );
  if ( error ) {
    if ( !reportPublicSchemaError( error ) ) {
      console.error( `[Learn] Cloud ${ table } load failed; showing local records:`, error.message );
    }
    return localRows;
  }

  const queuedActions = await getQueuedRecordActions( table, userId );
  const queuedById = new Map( queuedActions.map( ( action ) => [ action.recordId, action.action ] ) );
  const merged = new Map<string, T>();
  for ( const row of ( data ?? [] ) as T[] ) {
    const queuedAction = queuedById.get( row.id );
    if ( queuedAction === 'delete' ) continue;
    if ( queuedAction ) continue;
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
    const tasks = await this.getTasks( userId );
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
      details?: string;
      dueAt?: string | null;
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
      title: input.title.trim(),
      details: input.details?.trim() || null,
      due_at: input.dueAt ?? null,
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
       (id, user_id, plan_id, parent_task_id, subject_id, title, details, due_at, priority,
        estimated_minutes, completed_at, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        task.id, task.user_id, task.plan_id, task.parent_task_id, task.subject_id, task.title,
        task.details, task.due_at, task.priority, task.estimated_minutes, task.completed_at,
        task.sort_order, task.created_at, task.updated_at,
      ]
    );
    await queueCloudChange( 'insert', 'study_plan_tasks', task );
    await scheduleLearningReminder( 'task', task.id, userId, task.title, task.due_at );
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
    if ( completed ) {
      await cancelLearningReminder( 'task', taskId );
    } else {
      await scheduleLearningReminder( 'task', taskId, userId, task.title, task.due_at );
    }
  },

  async updateTask(
    userId: string,
    taskId: string,
    updates: Pick<StudyTask, 'title' | 'details' | 'due_at' | 'priority' | 'estimated_minutes' | 'subject_id' | 'plan_id'>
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
      title: updates.title.trim(),
      details: updates.details?.trim() || null,
      updated_at: now(),
    };
    await db.runAsync(
      `UPDATE local_study_tasks
       SET plan_id = ?, subject_id = ?, title = ?, details = ?, due_at = ?, priority = ?,
           estimated_minutes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updatedTask.plan_id, updatedTask.subject_id, updatedTask.title, updatedTask.details,
        updatedTask.due_at, updatedTask.priority, updatedTask.estimated_minutes,
        updatedTask.updated_at, taskId, userId,
      ]
    );
    await queueCloudChange( 'update', 'study_plan_tasks', updatedTask );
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

    await db.withTransactionAsync( async () => {
      for ( const id of taskIds ) {
        await db.runAsync( 'DELETE FROM local_study_tasks WHERE id = ? AND user_id = ?', [ id, userId ] );
      }
    } );
    for ( const id of taskIds ) {
      await cancelLearningReminder( 'task', id );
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
    subjectId: string | null
  ): Promise<StudyExam> {
    const timestamp = now();
    const exam: StudyExam = {
      id: Crypto.randomUUID(),
      user_id: userId,
      subject_id: subjectId,
      title: title.trim(),
      exam_date: examDate,
      created_at: timestamp,
      updated_at: timestamp,
    };
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO local_study_exams (id, user_id, subject_id, title, exam_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [ exam.id, exam.user_id, exam.subject_id, exam.title, exam.exam_date, exam.created_at, exam.updated_at ]
    );
    await queueCloudChange( 'insert', 'exams', exam );
    await scheduleLearningReminder( 'exam', exam.id, userId, exam.title, exam.exam_date );
    return exam;
  },

  async deleteExam( userId: string, examId: string ): Promise<void> {
    const db = await getDb();
    const topics = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM local_exam_topics WHERE exam_id = ? AND user_id = ?',
      [ examId, userId ]
    );
    await db.withTransactionAsync( async () => {
      await db.runAsync(
        'DELETE FROM local_exam_topics WHERE exam_id = ? AND user_id = ?',
        [ examId, userId ]
      );
      await db.runAsync(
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
    input: { question: string; answer: string; subjectId?: string | null; topic?: string }
  ): Promise<Flashcard> {
    const timestamp = now();
    const card: Flashcard = {
      id: Crypto.randomUUID(),
      user_id: userId,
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
       (id, user_id, subject_id, topic, question, answer, due_at, interval_days, correct_count,
        incorrect_count, is_difficult, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        card.id, card.user_id, card.subject_id, card.topic, card.question, card.answer,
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
      repetitions: card.correct_count ?? 0,
      intervalDays: card.interval_days || 1,
      easeFactor: card.is_difficult ? 1.7 : 2.5,
    } );
    const isSuccess = rating === 'good' || rating === 'easy';
    await db.runAsync(
      `UPDATE local_flashcards SET interval_days = ?, due_at = ?,
       correct_count = correct_count + ?, incorrect_count = incorrect_count + ?,
       is_difficult = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [
        sm2Result.intervalDays, sm2Result.nextReviewAt, isSuccess ? 1 : 0, isSuccess ? 0 : 1,
        rating === 'again' || rating === 'hard' ? 1 : 0, now(), cardId, userId,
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
  },

  async reviewFlashcard( userId: string, cardId: string, correct: boolean ): Promise<void> {
    const db = await getDb();
    const card = await db.getFirstAsync<Pick<Flashcard, 'interval_days'>>(
      'SELECT interval_days FROM local_flashcards WHERE id = ? AND user_id = ?',
      [ cardId, userId ]
    );
    if ( !card ) throw new Error( 'Flashcard not found.' );
    const intervals = [ 1, 3, 7, 14, 30 ];
    const currentIndex = intervals.findIndex( ( interval ) => interval >= card.interval_days );
    const nextInterval = correct
      ? intervals[ Math.min( currentIndex + 1, intervals.length - 1 ) ]
      : intervals[ 0 ];
    const dueAt = new Date();
    dueAt.setDate( dueAt.getDate() + nextInterval );
    await db.runAsync(
      `UPDATE local_flashcards SET interval_days = ?, due_at = ?,
       correct_count = correct_count + ?, incorrect_count = incorrect_count + ?,
       is_difficult = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [
        nextInterval, dueAt.toISOString(), correct ? 1 : 0, correct ? 0 : 1,
        correct ? 0 : 1, now(), cardId, userId,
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
  },

  async updateFlashcard(
    userId: string,
    cardId: string,
    input: { question: string; answer: string; subjectId: string | null; topic: string }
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
      updated_at: now(),
      is_difficult: Boolean( card.is_difficult ),
    };
    await db.runAsync(
      `UPDATE local_flashcards
       SET question = ?, answer = ?, topic = ?, subject_id = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updatedCard.question, updatedCard.answer, updatedCard.topic, updatedCard.subject_id,
        updatedCard.updated_at, cardId, userId,
      ]
    );
    await queueCloudChange( 'update', 'flashcards', updatedCard );
  },

  async deleteFlashcard( userId: string, cardId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'DELETE FROM local_flashcards WHERE id = ? AND user_id = ?', [ cardId, userId ] );
    await queueCloudChange( 'delete', 'flashcards', { id: cardId, user_id: userId } );
  },

  async getNotes( userId: string ): Promise<LearningNote[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<LearningNote>(
      'SELECT * FROM local_learning_notes WHERE user_id = ? ORDER BY updated_at DESC',
      [ userId ]
    );
    return loadCloudRows( 'learning_notes', userId, rows );
  },

  async saveNote(
    userId: string,
    input: { id?: string; title: string; content: string; subjectId?: string | null }
  ): Promise<LearningNote> {
    const timestamp = now();
    const note: LearningNote = {
      id: input.id ?? Crypto.randomUUID(),
      user_id: userId,
      subject_id: input.subjectId ?? null,
      title: input.title.trim(),
      content: input.content.trim(),
      created_at: timestamp,
      updated_at: timestamp,
    };
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO local_learning_notes (id, user_id, subject_id, title, content, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subject_id = excluded.subject_id, title = excluded.title,
       content = excluded.content, updated_at = excluded.updated_at
       WHERE local_learning_notes.user_id = excluded.user_id`,
      [
        note.id, note.user_id, note.subject_id, note.title, note.content,
        note.created_at, note.updated_at,
      ]
    );
    await queueCloudChange( input.id ? 'update' : 'insert', 'learning_notes', note );
    return note;
  },

  async deleteNote( userId: string, noteId: string ): Promise<void> {
    const db = await getDb();
    await db.runAsync( 'DELETE FROM local_learning_notes WHERE id = ? AND user_id = ?', [ noteId, userId ] );
    await queueCloudChange( 'delete', 'learning_notes', { id: noteId, user_id: userId } );
  },
};
