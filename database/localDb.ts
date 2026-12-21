import { transferGuestProgress } from './guestProgress';
import {
  createSerializedWriteQueue,
  runWithSqliteRetry,
} from './sqliteQueue';
import { openPersistentWebDatabase } from '../utils/persistentDatabase';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { getLocalDayBoundsUTC, toLocalDateKey } from '../utils/dateUtils';
import type {
  FocusSession,
  FocusInterruption,
  Subject,
  SubjectAssociations,
  SubjectDeleteStrategy,
  StudyGoal,
  DailyStatistic,
  UserPreferences,
  StudyPlan,
  StudyTask,
  StudyExam,
  ExamTopic,
  ExamQuestion,
  ExamAttempt,
  QuestionType,
  Flashcard,
  LearningNote,
  Habit,
  HabitCompletion,
  FlashcardDeck,
} from '../types';

export interface PendingCloudChange {
  id: string;
  action: 'insert' | 'update' | 'delete';
  table_name: string;
  payload: unknown;
  created_at: number;
  retry_count: number;
  user_id: string | null;
  record_id: string | null;
  operation_type: 'insert' | 'update' | 'delete';
  last_error: string | null;
  sync_status: 'pending' | 'blocked';
  next_attempt_at: number;
}

export interface SyncQueueStatus {
  pending: number;
  blocked: number;
  nextRetryAt: number | null;
}

export interface QueuedRecordAction {
  recordId: string;
  action: 'insert' | 'update' | 'delete';
  statDate?: string;
}

interface LocalPreferencesRow {
  user_id: string;
  theme: UserPreferences[ 'theme' ];
  haptics_enabled: number;
  notifications_enabled: number;
  keep_screen_awake: number;
  sound_enabled: number;
  selected_sound: UserPreferences[ 'selected_sound' ];
  sound_volume: number;
  updated_at: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
const writeQueue = createSerializedWriteQueue();

/**
 * Serializes a single SQLite write or multi-statement write onto the shared
 * FIFO queue with bounded retry on transient SQLITE_BUSY contention.
 */
export function runDbWrite<T>( work: ( db: SQLite.SQLiteDatabase ) => Promise<T> ): Promise<T> {
  return writeQueue.enqueue( async () => {
    const db = await getDb();
    return runWithSqliteRetry( () => work( db ) );
  } );
}

/**
 * Serializes a short-lived exclusive SQLite transaction onto the shared FIFO
 * queue. Never await network requests inside `work`.
 */
export function runDbTransaction<T>( work: ( tx: SQLite.SQLiteDatabase ) => Promise<T> ): Promise<T> {
  return writeQueue.enqueue( async () => {
    const db = await getDb();
    return runWithSqliteRetry( async () => {
      let result!: T;
      if ( Platform.OS === 'web' ) {
        await db.withTransactionAsync( async () => {
          result = await work( db );
        } );
      } else {
        await db.withExclusiveTransactionAsync( async ( tx ) => {
          result = await work( tx );
        } );
      }
      return result;
    } );
  } );
}

export function getDbWriteQueueDepth(): number {
  return writeQueue.getPendingCount();
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if ( dbInstance ) return dbInstance;

  if ( !dbPromise ) {
    dbPromise = ( async () => {
      const open = () => SQLite.openDatabaseAsync( 'focus_minimalist.db' );
      const db = Platform.OS === 'web'
        ? await openPersistentWebDatabase(
          open,
          initTables,
          async database => {
            if ( dbInstance === database ) {
              dbInstance = null;
              dbPromise = null;
            }
            await database.closeAsync();
          }
        )
        : await open();
      if ( Platform.OS !== 'web' ) await initTables( db );
      dbInstance = db;
      return db;
    } )().catch( ( error: unknown ) => {
      dbPromise = null;
      throw error;
    } );
  }

  return dbPromise;
}

async function initTables( db: SQLite.SQLiteDatabase ): Promise<void> {
  if ( Platform.OS !== 'web' ) {
    await runWithSqliteRetry( async () => {
      await db.execAsync( 'PRAGMA busy_timeout = 5000;' );
      await db.execAsync( 'PRAGMA journal_mode = WAL;' );
      await db.execAsync( 'PRAGMA foreign_keys = ON;' );
    } );
  }
  await db.execAsync( `
    CREATE TABLE IF NOT EXISTS local_subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      color TEXT NOT NULL,
      icon TEXT,
      goal_minutes_per_week INTEGER DEFAULT 0,
      total_seconds INTEGER DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subject_seed_history (user_id TEXT PRIMARY KEY);
    INSERT OR IGNORE INTO subject_seed_history SELECT DISTINCT user_id FROM local_subjects;

    CREATE TABLE IF NOT EXISTS local_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      task_id TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT,
      duration_seconds INTEGER DEFAULT 0,
      status TEXT NOT NULL,
      session_type TEXT NOT NULL,
      focus_mode TEXT NOT NULL,
      productivity_rating INTEGER,
      notes TEXT,
      accomplishment TEXT,
      distractions TEXT,
      created_at TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS local_focus_interruptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      interrupted_at TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      goal_type TEXT NOT NULL,
      target_minutes INTEGER NOT NULL,
      period_start TEXT,
      period_end TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_daily_stats (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      stat_date TEXT NOT NULL,
      total_seconds INTEGER DEFAULT 0,
      sessions_completed INTEGER DEFAULT 0,
      goal_achieved INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, stat_date)
    );

    CREATE TABLE IF NOT EXISTS local_preferences (
      user_id TEXT PRIMARY KEY,
      theme TEXT DEFAULT 'system',
      haptics_enabled INTEGER DEFAULT 1,
      notifications_enabled INTEGER DEFAULT 1,
      keep_screen_awake INTEGER DEFAULT 1,
      sound_enabled INTEGER DEFAULT 0,
      selected_sound TEXT DEFAULT 'rain',
      sound_volume REAL DEFAULT 0.5,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_blocked_apps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      package_name TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'custom',
      is_active INTEGER NOT NULL DEFAULT 1,
      daily_limit_minutes INTEGER,
      temporary_until INTEGER,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, package_name)
    );

    CREATE TABLE IF NOT EXISTS local_restriction_schedules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      days TEXT NOT NULL,
      package_names TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_app_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      package_name TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'custom',
      usage_minutes INTEGER NOT NULL DEFAULT 0,
      launches INTEGER NOT NULL DEFAULT 0,
      usage_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, package_name, usage_date)
    );

    CREATE TABLE IF NOT EXISTS local_detox_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_study_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_study_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_id TEXT,
      parent_task_id TEXT,
      subject_id TEXT,
      title TEXT NOT NULL,
      details TEXT,
      due_at TEXT,
      priority INTEGER NOT NULL DEFAULT 2,
      estimated_minutes INTEGER NOT NULL DEFAULT 25,
      completed_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_study_exams (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT,
      end_time TEXT,
      reminder_at TEXT,
      prep_start_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_exam_topics (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      exam_id TEXT NOT NULL,
      title TEXT NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_exam_questions (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL,
      question_text TEXT NOT NULL,
      question_type TEXT NOT NULL,
      options TEXT,
      correct_answers TEXT NOT NULL,
      explanation TEXT,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS local_exam_attempts (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      score_percentage REAL NOT NULL,
      total_questions INTEGER NOT NULL,
      correct_answers_count INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_flashcards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      topic TEXT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      due_at TEXT NOT NULL,
      interval_days INTEGER NOT NULL DEFAULT 1,
      correct_count INTEGER NOT NULL DEFAULT 0,
      incorrect_count INTEGER NOT NULL DEFAULT 0,
      is_difficult INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_learning_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      mood TEXT,
      tags TEXT DEFAULT '[]',
      entry_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_flashcard_decks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      subject_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      color TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_habits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🌱',
      frequency TEXT NOT NULL DEFAULT 'daily',
      days TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
      auto_metric TEXT NOT NULL DEFAULT 'manual',
      target_value INTEGER NOT NULL DEFAULT 1,
      reminder_time TEXT,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_habit_completions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      completed_date TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      UNIQUE(user_id, habit_id, completed_date)
    );

    CREATE TABLE IF NOT EXISTS local_xp_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      source_key TEXT NOT NULL,
      amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, source_key)
    );

    CREATE TABLE IF NOT EXISTS local_user_achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      earned_at TEXT NOT NULL,
      UNIQUE(user_id, achievement_id)
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      table_name TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      retry_count INTEGER DEFAULT 0,
      user_id TEXT,
      record_id TEXT,
      operation_type TEXT,
      last_error TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending',
      next_attempt_at INTEGER NOT NULL DEFAULT 0
    );
  `);

  const subjectColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_subjects)' );
  if ( !subjectColumns.some( ( column ) => column.name === 'description' ) ) {
    await db.execAsync( 'ALTER TABLE local_subjects ADD COLUMN description TEXT' );
  }
  if ( !subjectColumns.some( ( column ) => column.name === 'is_archived' ) ) {
    await db.execAsync( 'ALTER TABLE local_subjects ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0' );
  }
  if ( !subjectColumns.some( ( column ) => column.name === 'archived_at' ) ) {
    await db.execAsync( 'ALTER TABLE local_subjects ADD COLUMN archived_at TEXT' );
  }

  const examColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_study_exams)' );
  if ( !examColumns.some( ( column ) => column.name === 'start_time' ) ) {
    await db.execAsync( 'ALTER TABLE local_study_exams ADD COLUMN start_time TEXT' );
  }
  if ( !examColumns.some( ( column ) => column.name === 'end_time' ) ) {
    await db.execAsync( 'ALTER TABLE local_study_exams ADD COLUMN end_time TEXT' );
  }
  if ( !examColumns.some( ( column ) => column.name === 'reminder_at' ) ) {
    await db.execAsync( 'ALTER TABLE local_study_exams ADD COLUMN reminder_at TEXT' );
  }
  if ( !examColumns.some( ( column ) => column.name === 'prep_start_date' ) ) {
    await db.execAsync( 'ALTER TABLE local_study_exams ADD COLUMN prep_start_date TEXT' );
  }

  const cardColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_flashcards)' );
  if ( !cardColumns.some( column => column.name === 'repetitions' ) ) await db.execAsync( 'ALTER TABLE local_flashcards ADD COLUMN repetitions INTEGER' );
  if ( !cardColumns.some( column => column.name === 'ease_factor' ) ) await db.execAsync( 'ALTER TABLE local_flashcards ADD COLUMN ease_factor REAL' );
  if ( !cardColumns.some( column => column.name === 'deck_id' ) ) await db.execAsync( 'ALTER TABLE local_flashcards ADD COLUMN deck_id TEXT' );

  const noteColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_learning_notes)' );
  if ( !noteColumns.some( column => column.name === 'mood' ) ) await db.execAsync( 'ALTER TABLE local_learning_notes ADD COLUMN mood TEXT' );
  if ( !noteColumns.some( column => column.name === 'tags' ) ) await db.execAsync( "ALTER TABLE local_learning_notes ADD COLUMN tags TEXT DEFAULT '[]'" );
  if ( !noteColumns.some( column => column.name === 'entry_date' ) ) await db.execAsync( 'ALTER TABLE local_learning_notes ADD COLUMN entry_date TEXT' );

  const sessionColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_sessions)' );
  if ( !sessionColumns.some( ( column ) => column.name === 'task_id' ) ) {
    await db.execAsync( 'ALTER TABLE local_sessions ADD COLUMN task_id TEXT' );
  }

  const blockedAppColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_blocked_apps)' );
  if ( !blockedAppColumns.some( ( column ) => column.name === 'daily_limit_minutes' ) ) {
    await db.execAsync( 'ALTER TABLE local_blocked_apps ADD COLUMN daily_limit_minutes INTEGER' );
  }
  if ( !blockedAppColumns.some( ( column ) => column.name === 'temporary_until' ) ) {
    await db.execAsync( 'ALTER TABLE local_blocked_apps ADD COLUMN temporary_until INTEGER' );
  }
  if ( !blockedAppColumns.some( ( column ) => column.name === 'is_deleted' ) ) {
    await db.execAsync( 'ALTER TABLE local_blocked_apps ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0' );
  }

  const restrictionScheduleColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_restriction_schedules)' );
  if ( !restrictionScheduleColumns.some( ( column ) => column.name === 'package_names' ) ) {
    await db.execAsync( "ALTER TABLE local_restriction_schedules ADD COLUMN package_names TEXT NOT NULL DEFAULT '[]'" );
  }
  if ( !restrictionScheduleColumns.some( ( column ) => column.name === 'is_deleted' ) ) {
    await db.execAsync( 'ALTER TABLE local_restriction_schedules ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0' );
  }

  const queueColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(sync_queue)' );
  const existingColumns = new Set( queueColumns.map( ( column ) => column.name ) );
  const additiveColumns: [ string, string ][] = [
    [ 'user_id', 'TEXT' ],
    [ 'record_id', 'TEXT' ],
    [ 'operation_type', 'TEXT' ],
    [ 'last_error', 'TEXT' ],
    [ 'sync_status', "TEXT NOT NULL DEFAULT 'pending'" ],
    [ 'next_attempt_at', 'INTEGER NOT NULL DEFAULT 0' ],
  ];
  for ( const [ column, definition ] of additiveColumns ) {
    if ( !existingColumns.has( column ) ) {
      await db.execAsync( `ALTER TABLE sync_queue ADD COLUMN ${ column } ${ definition }` );
    }
  }
  await db.execAsync(
    'CREATE INDEX IF NOT EXISTS idx_sync_queue_ready ON sync_queue(user_id, sync_status, next_attempt_at, created_at)'
  );
  await db.execAsync( `
    CREATE TABLE IF NOT EXISTS local_long_term_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      parent_goal_id TEXT,
      level TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL DEFAULT 'study',
      subject_id TEXT,
      period_key TEXT NOT NULL,
      target_minutes INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_lt_goals_user_level
      ON local_long_term_goals(user_id, level, period_key);
    CREATE INDEX IF NOT EXISTS idx_local_tasks_user_due
      ON local_study_tasks(user_id, completed_at, due_at, priority);
    CREATE INDEX IF NOT EXISTS idx_local_cards_user_due
      ON local_flashcards(user_id, due_at);
    CREATE INDEX IF NOT EXISTS idx_local_exams_user_date
      ON local_study_exams(user_id, exam_date);
    CREATE INDEX IF NOT EXISTS idx_local_notes_user_updated
      ON local_learning_notes(user_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_local_sessions_user_start
      ON local_sessions(user_id, start_time DESC);
    CREATE INDEX IF NOT EXISTS idx_local_sessions_user_status
      ON local_sessions(user_id, status, session_type);
    CREATE INDEX IF NOT EXISTS idx_local_habits_user
      ON local_habits(user_id, is_archived);
    CREATE INDEX IF NOT EXISTS idx_local_habit_completions_user_date
      ON local_habit_completions(user_id, completed_date);
    CREATE INDEX IF NOT EXISTS idx_local_xp_events_user_created
      ON local_xp_events(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS local_reminders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      timezone TEXT,
      recurrence_rule TEXT,
      notification_mode TEXT NOT NULL DEFAULT 'reminder',
      sound TEXT NOT NULL DEFAULT 'default',
      vibrate INTEGER NOT NULL DEFAULT 1,
      snooze_minutes INTEGER NOT NULL DEFAULT 10,
      enabled INTEGER NOT NULL DEFAULT 1,
      os_identifier TEXT,
      next_occurrence TEXT,
      last_occurrence TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_reminders_user_next
      ON local_reminders(user_id, enabled, next_occurrence);
    CREATE TABLE IF NOT EXISTS local_reminder_occurrences (
      id TEXT PRIMARY KEY,
      reminder_id TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      delivered_at TEXT,
      dismissed_at TEXT,
      snoozed_until TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_local_reminder_occurrences_due
      ON local_reminder_occurrences(reminder_id, scheduled_at, status);
    CREATE TABLE IF NOT EXISTS local_inbox_conversations (
      user_id TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, conversation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_inbox_sort
      ON local_inbox_conversations(user_id, is_pinned DESC, last_message_at DESC);
    CREATE TABLE IF NOT EXISTS local_messages (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      client_message_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_messages_conv
      ON local_messages(user_id, conversation_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS local_message_drafts (
      user_id TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      draft_text TEXT NOT NULL,
      reply_to_json TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, conversation_id)
    );
    CREATE TABLE IF NOT EXISTS local_pending_messages (
      user_id TEXT NOT NULL,
      client_message_id TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, client_message_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_pending_msgs_conv
      ON local_pending_messages(user_id, conversation_id, created_at ASC);
    CREATE TABLE IF NOT EXISTS local_taskling_snapshots (
      user_id TEXT PRIMARY KEY,
      snapshot_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_taskling_intel_state (
      user_id TEXT PRIMARY KEY,
      distributions_json TEXT NOT NULL,
      bandit_json TEXT NOT NULL,
      classifier_json TEXT NOT NULL,
      vocabulary_json TEXT NOT NULL,
      controls_json TEXT NOT NULL,
      tombstones_json TEXT NOT NULL,
      extra_json TEXT NOT NULL,
      checkpoint_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_taskling_knowledge_nodes (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      node_type TEXT NOT NULL,
      label TEXT NOT NULL,
      value TEXT,
      source TEXT NOT NULL,
      importance REAL NOT NULL DEFAULT 0.5,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_taskling_nodes_search
      ON local_taskling_knowledge_nodes(user_id, label, node_type);
    CREATE TABLE IF NOT EXISTS local_taskling_decisions (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      suggestion_key TEXT,
      context_bucket TEXT NOT NULL,
      arm TEXT NOT NULL,
      rewarded INTEGER NOT NULL DEFAULT 0,
      reward_value REAL,
      explored INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_taskling_decisions_time
      ON local_taskling_decisions(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS local_taskling_chat (
      user_id TEXT NOT NULL,
      id TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      intent TEXT,
      confidence REAL,
      can_teach INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS idx_taskling_chat_time
      ON local_taskling_chat(user_id, created_at ASC);
  ` );

  const taskColumns = await db.getAllAsync<{ name: string }>( 'PRAGMA table_info(local_study_tasks)' );
  const taskCols = new Set( taskColumns.map( ( c ) => c.name ) );
  if ( !taskCols.has( 'goal_id' ) ) await db.execAsync( 'ALTER TABLE local_study_tasks ADD COLUMN goal_id TEXT' );
  if ( !taskCols.has( 'scheduled_start' ) ) await db.execAsync( 'ALTER TABLE local_study_tasks ADD COLUMN scheduled_start TEXT' );
  if ( !taskCols.has( 'scheduled_end' ) ) await db.execAsync( 'ALTER TABLE local_study_tasks ADD COLUMN scheduled_end TEXT' );
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_horizon_period ON local_long_term_goals(user_id, category, period_key);
    CREATE INDEX IF NOT EXISTS idx_horizon_parent ON local_long_term_goals(user_id, parent_goal_id);
    CREATE INDEX IF NOT EXISTS idx_horizon_goal ON local_study_tasks(user_id, goal_id);
  `);
  if ( !taskCols.has( 'recurrence_rule' ) ) await db.execAsync( 'ALTER TABLE local_study_tasks ADD COLUMN recurrence_rule TEXT' );

  const legacyChanges = await db.getAllAsync<{
    id: string;
    action: 'insert' | 'update' | 'delete';
    payload: string;
  }>( 'SELECT id, action, payload FROM sync_queue WHERE user_id IS NULL OR record_id IS NULL OR operation_type IS NULL' );
  for ( const change of legacyChanges ) {
    try {
      const payload: unknown = JSON.parse( change.payload );
      if ( typeof payload !== 'object' || payload === null || Array.isArray( payload ) ) continue;
      const record = payload as Record<string, unknown>;
      await db.runAsync(
        `UPDATE sync_queue SET user_id = ?, record_id = ?, operation_type = ?
         WHERE id = ?`,
        [
          typeof record.user_id === 'string' ? record.user_id : null,
          typeof record.id === 'string' ? record.id : null,
          change.action,
          change.id,
        ]
      );
    } catch ( error ) {
      await db.runAsync(
        "UPDATE sync_queue SET sync_status = 'blocked', last_error = ? WHERE id = ?",
        [ `Invalid saved sync payload: ${ String( error ) }`, change.id ]
      );
    }
  }
}

// ─── Local Subjects ──────────────────────────────────────────────────────────
export async function getLocalSubjects( userId: string, includeArchived: boolean = false ): Promise<Subject[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Omit<Subject, 'is_archived'> & { is_archived?: number | boolean }>(
    includeArchived
      ? 'SELECT * FROM local_subjects WHERE user_id = ? ORDER BY COALESCE(is_archived, 0) ASC, created_at ASC'
      : 'SELECT * FROM local_subjects WHERE user_id = ? AND COALESCE(is_archived, 0) = 0 ORDER BY created_at ASC',
    [ userId ]
  );
  return rows.map( ( row ) => ( {
    ...row,
    is_archived: Boolean( row.is_archived ),
  } ) );
}

export async function seedGuestSubjects( userId: string, starters: Subject[] ): Promise<void> {
  await accountTransaction( async tx => {
    const claimed = await tx.runAsync(
      'INSERT OR IGNORE INTO subject_seed_history(user_id) VALUES (?)', [ userId ]
    );
    if ( claimed.changes ) {
      for ( const subject of starters ) await insertLocalSubject( subject, tx );
    }
  } );
}

export async function insertLocalSubject( subject: Subject, connection?: SQLite.SQLiteDatabase ): Promise<void> {
  const exec = async ( db: SQLite.SQLiteDatabase ) => {
    await db.runAsync(
      `INSERT OR REPLACE INTO local_subjects
       (id, user_id, name, description, color, icon, goal_minutes_per_week, total_seconds, is_archived, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        subject.id,
        subject.user_id,
        subject.name,
        subject.description ?? null,
        subject.color,
        subject.icon ?? null,
        subject.goal_minutes_per_week,
        subject.total_seconds,
        subject.is_archived ? 1 : 0,
        subject.archived_at ?? null,
        subject.created_at,
        subject.updated_at,
      ]
    );
  };
  if ( connection ) await exec( connection );
  else await runDbWrite( exec );
}

export async function updateLocalSubjectTotalSeconds(
  userId: string,
  subjectId: string,
  connection?: SQLite.SQLiteDatabase
): Promise<void> {
  const exec = async ( db: SQLite.SQLiteDatabase ) => {
    const total = await db.getFirstAsync<{ total_seconds: number }>(
      `SELECT COALESCE(SUM(duration_seconds), 0) AS total_seconds
       FROM local_sessions
       WHERE user_id = ? AND subject_id = ? AND status = 'completed'`,
      [ userId, subjectId ]
    );
    await db.runAsync(
      'UPDATE local_subjects SET total_seconds = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [ total?.total_seconds ?? 0, new Date().toISOString(), subjectId, userId ]
    );
  };
  if ( connection ) await exec( connection );
  else await runDbWrite( exec );
}

export async function getLocalSubjectAssociations(
  userId: string,
  subjectId: string
): Promise<SubjectAssociations> {
  const db = await getDb();
  const [ sessionsRow, tasksRow, examsRow, flashcardsRow, notesRow, goalsRow, decksRow ] = await Promise.all( [
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_sessions WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_study_tasks WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_study_exams WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_flashcards WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_learning_notes WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_goals WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
    db.getFirstAsync<{ cnt: number }>( 'SELECT COUNT(*) AS cnt FROM local_flashcard_decks WHERE user_id = ? AND subject_id = ?', [ userId, subjectId ] ),
  ] );
  return {
    decksCount: decksRow?.cnt ?? 0,
    sessionsCount: sessionsRow?.cnt ?? 0,
    tasksCount: tasksRow?.cnt ?? 0,
    examsCount: examsRow?.cnt ?? 0,
    flashcardsCount: flashcardsRow?.cnt ?? 0,
    notesCount: notesRow?.cnt ?? 0,
    goalsCount: goalsRow?.cnt ?? 0,
  };
}

export async function deleteLocalSubject(
  id: string,
  userId: string,
  strategy: SubjectDeleteStrategy = 'unlink',
  reassignSubjectId: string | null = null
): Promise<void> {
  const targetId = strategy === 'reassign' ? reassignSubjectId : null;
  await accountTransaction( async tx => {
    if ( strategy === 'reassign' && ( !targetId || targetId === id || !await tx.getFirstAsync(
      'SELECT id FROM local_subjects WHERE id = ? AND user_id = ? AND is_archived = 0', [ targetId, userId ]
    ) ) ) throw new Error( 'Select an active destination subject.' );

    if ( strategy === 'delete_tasks' ) {
      await tx.runAsync(
        'UPDATE local_study_tasks SET parent_task_id = NULL WHERE user_id = ? AND parent_task_id IN (SELECT id FROM local_study_tasks WHERE user_id = ? AND subject_id = ? AND completed_at IS NULL)', [ userId, userId, id ]
      );
      await tx.runAsync( 'DELETE FROM local_study_tasks WHERE subject_id = ? AND user_id = ? AND completed_at IS NULL', [ id, userId ] );
    }
    for ( const table of [ 'local_sessions', 'local_goals', 'local_study_tasks', 'local_study_exams',
      'local_flashcards', 'local_flashcard_decks', 'local_learning_notes' ] ) {
      await tx.runAsync( `UPDATE ${ table } SET subject_id = ? WHERE subject_id = ? AND user_id = ?`, [ targetId, id, userId ] );
    }
    await tx.runAsync( 'DELETE FROM local_subjects WHERE id = ? AND user_id = ?', [ id, userId ] );
    if ( userId !== 'guest_user' ) {
      await enqueueSync( 'delete', 'subjects', { id, user_id: userId, strategy, target_id: targetId }, tx );
    }
  } );

  if ( targetId ) {
    await updateLocalSubjectTotalSeconds( userId, targetId );
  }
}

export async function getLocalGoals( userId: string ): Promise<StudyGoal[]> {
  const db = await getDb();
  return db.getAllAsync<StudyGoal>(
    'SELECT * FROM local_goals WHERE user_id = ? ORDER BY created_at DESC',
    [ userId ]
  );
}

export async function insertLocalGoal( goal: StudyGoal ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      `INSERT OR REPLACE INTO local_goals
       (id, user_id, subject_id, goal_type, target_minutes, period_start, period_end, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [ goal.id, goal.user_id, goal.subject_id ?? null, goal.goal_type, goal.target_minutes, goal.period_start ?? null, goal.period_end ?? null, goal.created_at ]
    );
  } );
}

export async function updateLocalGoal(
  id: string,
  userId: string,
  updates: Partial<StudyGoal>
): Promise<void> {
  const fields: string[] = [];
  const values: ( string | number | null )[] = [];
  if ( 'subject_id' in updates ) { fields.push( 'subject_id = ?' ); values.push( updates.subject_id ?? null ); }
  if ( updates.goal_type !== undefined ) { fields.push( 'goal_type = ?' ); values.push( updates.goal_type ); }
  if ( updates.target_minutes !== undefined ) { fields.push( 'target_minutes = ?' ); values.push( updates.target_minutes ); }
  if ( 'period_start' in updates ) { fields.push( 'period_start = ?' ); values.push( updates.period_start ?? null ); }
  if ( 'period_end' in updates ) { fields.push( 'period_end = ?' ); values.push( updates.period_end ?? null ); }
  if ( fields.length === 0 ) return;
  values.push( id, userId );
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      `UPDATE local_goals SET ${ fields.join( ', ' ) } WHERE id = ? AND user_id = ?`,
      values
    );
  } );
}

export async function deleteLocalGoal( id: string, userId: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync( 'DELETE FROM local_goals WHERE id = ? AND user_id = ?', [ id, userId ] );
  } );
}

// ─── Local Sessions ──────────────────────────────────────────────────────────
export async function isLocalSessionActive( userId: string, sessionId: string ): Promise<boolean> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ status: string }>(
    'SELECT status FROM local_sessions WHERE id = ? AND user_id = ?',
    [ sessionId, userId ]
  );
  return row?.status === 'active';
}

export async function getLocalSessionStatus(
  userId: string,
  sessionId: string
): Promise<FocusSession[ 'status' ] | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ status: FocusSession[ 'status' ] }>(
    'SELECT status FROM local_sessions WHERE id = ? AND user_id = ?',
    [ sessionId, userId ]
  );
  return row?.status ?? null;
}

export async function pruneOrphanedInterruptionSyncItems( userId: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    const rows = await db.getAllAsync<{ id: string; payload: string }>(
      `SELECT id, payload FROM sync_queue WHERE user_id = ? AND table_name = 'focus_interruptions'`,
      [ userId ]
    );
    if ( rows.length === 0 ) return;
    const sessions = await db.getAllAsync<{ id: string; status: string }>(
      'SELECT id, status FROM local_sessions WHERE user_id = ?',
      [ userId ]
    );
    const validSessionIds = new Set(
      sessions.filter( ( s ) => s.status !== 'cancelled' ).map( ( s ) => s.id )
    );
    for ( const row of rows ) {
      try {
        const parsed = JSON.parse( row.payload ) as { session_id?: string };
        if ( !parsed.session_id || !validSessionIds.has( parsed.session_id ) ) {
          await db.runAsync( 'DELETE FROM sync_queue WHERE id = ?', [ row.id ] );
        }
      } catch {
        await db.runAsync( 'DELETE FROM sync_queue WHERE id = ?', [ row.id ] );
      }
    }
  } );
}

export async function getLocalSessions( userId: string ): Promise<FocusSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<FocusSession>(
    'SELECT * FROM local_sessions WHERE user_id = ? ORDER BY start_time DESC',
    [ userId ]
  );
  return rows;
}

export async function getUnsyncedLocalSessions( userId: string ): Promise<FocusSession[]> {
  const db = await getDb();
  return db.getAllAsync<FocusSession>(
    'SELECT * FROM local_sessions WHERE user_id = ? AND synced = 0 ORDER BY start_time DESC',
    [ userId ]
  );
}

export async function insertLocalSession(
  session: FocusSession,
  synced: boolean = false,
  connection?: SQLite.SQLiteDatabase
): Promise<void> {
  const exec = async ( db: SQLite.SQLiteDatabase ) => {
    if ( synced ) {
      const cached = await db.getFirstAsync<{ synced: number }>(
        'SELECT synced FROM local_sessions WHERE id = ? AND user_id = ?',
        [ session.id, session.user_id ]
      );
      if ( cached && !cached.synced ) return;
    }
    await db.runAsync(
      `INSERT OR REPLACE INTO local_sessions
       (id, user_id, subject_id, task_id, start_time, end_time, duration_seconds, status, session_type, focus_mode, productivity_rating, notes, accomplishment, distractions, created_at, synced)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.user_id,
        session.subject_id ?? null,
        session.task_id ?? null,
        session.start_time,
        session.end_time ?? null,
        session.duration_seconds ?? 0,
        session.status,
        session.session_type,
        session.focus_mode,
        session.productivity_rating ?? null,
        session.notes ?? null,
        session.accomplishment ?? null,
        session.distractions ?? null,
        session.created_at,
        synced ? 1 : 0,
      ]
    );
  };
  if ( connection ) await exec( connection );
  else await runDbWrite( exec );
}

/**
 * Atomically caches a batch of remote focus sessions in one short serialized
 * transaction while preserving any locally modified (unsynced or queued) rows.
 */
export async function batchCacheRemoteSessions(
  userId: string,
  sessions: FocusSession[],
  pendingIds: ReadonlySet<string>
): Promise<number> {
  if ( sessions.length === 0 ) return 0;
  return runDbTransaction( async ( tx ) => {
    const unsyncedRows = await tx.getAllAsync<{ id: string }>(
      'SELECT id FROM local_sessions WHERE user_id = ? AND synced = 0',
      [ userId ]
    );
    const unsyncedIds = new Set( unsyncedRows.map( ( row ) => row.id ) );
    let written = 0;
    for ( const session of sessions ) {
      if ( pendingIds.has( session.id ) || unsyncedIds.has( session.id ) ) continue;
      await tx.runAsync(
        `INSERT OR REPLACE INTO local_sessions
         (id, user_id, subject_id, task_id, start_time, end_time, duration_seconds, status, session_type, focus_mode, productivity_rating, notes, accomplishment, distractions, created_at, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          session.id,
          session.user_id,
          session.subject_id ?? null,
          session.task_id ?? null,
          session.start_time,
          session.end_time ?? null,
          session.duration_seconds ?? 0,
          session.status,
          session.session_type,
          session.focus_mode,
          session.productivity_rating ?? null,
          session.notes ?? null,
          session.accomplishment ?? null,
          session.distractions ?? null,
          session.created_at,
        ]
      );
      written++;
    }
    return written;
  } );
}

export async function insertLocalInterruption( interruption: FocusInterruption ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      `INSERT OR IGNORE INTO local_focus_interruptions
        (id, user_id, session_id, interrupted_at, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        interruption.id,
        interruption.user_id,
        interruption.session_id,
        interruption.interrupted_at,
        interruption.reason,
        interruption.created_at,
      ]
    );
  } );
}

export async function getLocalFocusInterruptions( userId: string ): Promise<FocusInterruption[]> {
  const db = await getDb();
  return db.getAllAsync<FocusInterruption>(
    'SELECT * FROM local_focus_interruptions WHERE user_id = ? ORDER BY interrupted_at DESC',
    [ userId ]
  );
}

export async function updateLocalSession(
  userId: string,
  sessionId: string,
  updates: Partial<FocusSession>
): Promise<void> {
  const db = await getDb();
  const fields: string[] = [];
  const values: ( string | number | null )[] = [];

  if ( updates.notes !== undefined ) {
    fields.push( 'notes = ?' );
    values.push( updates.notes );
  }
  if ( updates.task_id !== undefined ) {
    fields.push( 'task_id = ?' );
    values.push( updates.task_id );
  }
  if ( updates.productivity_rating !== undefined ) {
    fields.push( 'productivity_rating = ?' );
    values.push( updates.productivity_rating );
  }
  if ( updates.accomplishment !== undefined ) {
    fields.push( 'accomplishment = ?' );
    values.push( updates.accomplishment );
  }
  if ( updates.distractions !== undefined ) {
    fields.push( 'distractions = ?' );
    values.push( updates.distractions );
  }

  if ( fields.length > 0 ) {
    fields.push( 'synced = 0' );
    values.push( sessionId, userId );
    await runDbWrite( async ( db ) => {
      await db.runAsync(
        `UPDATE local_sessions SET ${ fields.join( ', ' ) } WHERE id = ? AND user_id = ?`,
        values
      );
    } );
  }
}

export async function markLocalSessionSynced( userId: string, sessionId: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      'UPDATE local_sessions SET synced = 1 WHERE id = ? AND user_id = ?',
      [ sessionId, userId ]
    );
  } );
}


export async function getLocalSessionsForDate( userId: string, dateStr: string ): Promise<FocusSession[]> {
  const db = await getDb();
  const { startUTC, endUTC } = getLocalDayBoundsUTC( dateStr );
  return db.getAllAsync<FocusSession>(
    `SELECT * FROM local_sessions
     WHERE user_id = ? AND status = 'completed' AND duration_seconds >= 60
       AND start_time >= ? AND start_time <= ?
     ORDER BY start_time DESC`,
    [ userId, startUTC, endUTC ]
  );
}

export async function deleteLocalSession(
  userId: string,
  sessionId: string,
  dailyGoalMinutes: number = 120
): Promise<FocusSession | null> {
  return runDbTransaction( async ( tx ) => {
    const session = await tx.getFirstAsync<FocusSession>(
      'SELECT * FROM local_sessions WHERE id = ? AND user_id = ?',
      [ sessionId, userId ]
    );
    if ( !session ) return null;
    await tx.runAsync(
      'DELETE FROM local_focus_interruptions WHERE user_id = ? AND session_id = ?',
      [ userId, sessionId ]
    );
    await removeQueuedRecord( 'focus_sessions', userId, sessionId, tx );
    const interruptionRows = await tx.getAllAsync<{ id: string; payload: string }>(
      `SELECT id, payload FROM sync_queue WHERE user_id = ? AND table_name = 'focus_interruptions'`,
      [ userId ]
    );
    for ( const row of interruptionRows ) {
      try {
        const parsed = JSON.parse( row.payload ) as { session_id?: string };
        if ( parsed.session_id === sessionId ) {
          await tx.runAsync( 'DELETE FROM sync_queue WHERE id = ?', [ row.id ] );
        }
      } catch { }
    }
    await tx.runAsync(
      'DELETE FROM local_sessions WHERE id = ? AND user_id = ?',
      [ sessionId, userId ]
    );
    if ( session.status !== 'completed' ) return session;

    const statDate = toLocalDateKey( session.start_time );
    await recalculateLocalDailyStat( session.user_id, statDate, dailyGoalMinutes, tx );

    if ( session.subject_id ) {
      await updateLocalSubjectTotalSeconds( session.user_id, session.subject_id, tx );
    }
    return session;
  } );
}

// ─── Local Daily Stats ───────────────────────────────────────────────────────
export async function getLocalDailyStats( userId: string ): Promise<DailyStatistic[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Omit<DailyStatistic, 'goal_achieved'> & { goal_achieved: number }>(
    'SELECT * FROM local_daily_stats WHERE user_id = ? ORDER BY stat_date DESC',
    [ userId ]
  );
  return rows.map( ( r ) => ( {
    ...r,
    goal_achieved: Boolean( r.goal_achieved ),
  } ) );
}

export async function recordLocalDailyStat(
  userId: string,
  date: string,
  dailyGoalMinutes: number = 120
): Promise<void> {
  await runDbWrite( async ( db ) => {
    await recalculateLocalDailyStat( userId, date, dailyGoalMinutes, db );
  } );
}

async function recalculateLocalDailyStat(
  userId: string,
  date: string,
  dailyGoalMinutes: number,
  connection?: SQLite.SQLiteDatabase
): Promise<void> {
  const db = connection ?? await getDb();
  const { startUTC, endUTC } = getLocalDayBoundsUTC( date );
  const aggregate = await db.getFirstAsync<{
    total_seconds: number;
    sessions_completed: number;
  }>(
    `SELECT COALESCE(SUM(duration_seconds), 0) AS total_seconds, COUNT(*) AS sessions_completed
     FROM local_sessions
     WHERE user_id = ? AND status = 'completed' AND duration_seconds >= 60
       AND start_time >= ? AND start_time <= ?`,
    [ userId, startUTC, endUTC ]
  );
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM local_daily_stats WHERE user_id = ? AND stat_date = ?',
    [ userId, date ]
  );
  const totalSeconds = aggregate?.total_seconds ?? 0;
  const sessionsCompleted = aggregate?.sessions_completed ?? 0;
  if ( sessionsCompleted === 0 ) {
    await db.runAsync( 'DELETE FROM local_daily_stats WHERE user_id = ? AND stat_date = ?', [ userId, date ] );
    return;
  }

  const id = existing?.id ?? `stat_${ Date.now() }_${ Math.random().toString( 36 ).slice( 2, 8 ) }`;
  await db.runAsync(
    `INSERT INTO local_daily_stats
      (id, user_id, stat_date, total_seconds, sessions_completed, goal_achieved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, stat_date) DO UPDATE SET
       total_seconds = excluded.total_seconds,
       sessions_completed = excluded.sessions_completed,
       goal_achieved = excluded.goal_achieved`,
    [
      id,
      userId,
      date,
      totalSeconds,
      sessionsCompleted,
      totalSeconds >= dailyGoalMinutes * 60 ? 1 : 0,
      new Date().toISOString(),
    ]
  );
}

// ─── Local Preferences ───────────────────────────────────────────────────────
export async function getLocalPreferences( userId: string ): Promise<UserPreferences | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<LocalPreferencesRow>(
    'SELECT * FROM local_preferences WHERE user_id = ?',
    [ userId ]
  );
  if ( !row ) return null;
  return {
    user_id: row.user_id,
    theme: row.theme,
    haptics_enabled: Boolean( row.haptics_enabled ),
    notifications_enabled: Boolean( row.notifications_enabled ),
    keep_screen_awake: Boolean( row.keep_screen_awake ),
    sound_enabled: Boolean( row.sound_enabled ),
    selected_sound: row.selected_sound,
    sound_volume: row.sound_volume,
    updated_at: row.updated_at,
  };
}

export async function saveLocalPreferences( pref: UserPreferences ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      `INSERT OR REPLACE INTO local_preferences
       (user_id, theme, haptics_enabled, notifications_enabled, keep_screen_awake, sound_enabled, selected_sound, sound_volume, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pref.user_id,
        pref.theme,
        pref.haptics_enabled ? 1 : 0,
        pref.notifications_enabled ? 1 : 0,
        pref.keep_screen_awake ? 1 : 0,
        pref.sound_enabled ? 1 : 0,
        pref.selected_sound,
        pref.sound_volume,
        pref.updated_at,
      ]
    );
  } );
}

// ─── Sync Queue ──────────────────────────────────────────────────────────────
export async function enqueueSync(
  action: 'insert' | 'update' | 'delete',
  tableName: string,
  payload: unknown,
  connection?: SQLite.SQLiteDatabase
): Promise<void> {
  const exec = async ( db: SQLite.SQLiteDatabase ) => {
  const record = typeof payload === 'object' && payload !== null && !Array.isArray( payload )
    ? payload as Record<string, unknown>
    : {};
  const userId = typeof record.user_id === 'string' ? record.user_id : null;
  const recordId = typeof record.id === 'string'
    ? record.id
    : typeof record.user_id === 'string'
      ? record.user_id
      : null;
  const existing = userId && recordId
    ? await db.getFirstAsync<{
      id: string;
      action: 'insert' | 'update' | 'delete';
      payload: string;
    }>(
      `SELECT id, action, payload FROM sync_queue
       WHERE table_name = ? AND user_id = ? AND record_id = ?
         AND sync_status IN ('pending', 'blocked')
       ORDER BY created_at DESC LIMIT 1`,
      [ tableName, userId, recordId ]
    )
    : null;

  if ( existing ) {
    const previousPayload: unknown = JSON.parse( existing.payload );
    const previousRecord = typeof previousPayload === 'object' && previousPayload !== null && !Array.isArray( previousPayload )
      ? previousPayload as Record<string, unknown>
      : null;
    const nextRecord = typeof payload === 'object' && payload !== null && !Array.isArray( payload )
      ? payload as Record<string, unknown>
      : null;
    let mergedPayload = previousRecord && nextRecord
      ? { ...previousRecord, ...nextRecord }
      : payload;
    let nextAction = action;
    if ( existing.action === 'insert' && action === 'delete' ) {
      await db.runAsync(
        'DELETE FROM sync_queue WHERE table_name = ? AND user_id = ? AND record_id = ?',
        [ tableName, userId, recordId ]
      );
      return;
    }
    if ( existing.action === 'insert' && action === 'update' ) {
      nextAction = 'insert';
    } else if ( existing.action === 'delete' && action === 'insert' ) {
      nextAction = 'insert';
    } else if ( existing.action === 'delete' && action === 'update' ) {
      nextAction = 'delete';
    }
    await db.runAsync(
      `UPDATE sync_queue
       SET action = ?, operation_type = ?, payload = ?, retry_count = 0,
           last_error = NULL, next_attempt_at = 0
       WHERE id = ?`,
      [ nextAction, nextAction, JSON.stringify( mergedPayload ), existing.id ]
    );
    await db.runAsync(
      'DELETE FROM sync_queue WHERE table_name = ? AND user_id = ? AND record_id = ? AND id <> ?',
      [ tableName, userId, recordId, existing.id ]
    );
    return;
  }

  const id = `sync_${ Date.now() }_${ Math.random().toString( 36 ).substr( 2, 6 ) }`;
  await db.runAsync(
    `INSERT INTO sync_queue
      (id, action, table_name, payload, created_at, retry_count, user_id, record_id,
       operation_type, sync_status, next_attempt_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 'pending', 0)`,
    [
      id,
      action,
      tableName,
      JSON.stringify( payload ),
      Date.now(),
      userId,
      recordId,
      action,
    ]
  );
  };
  if ( connection ) await exec( connection );
  else await runDbWrite( exec );
}

export async function removeQueuedRecord(
  tableName: string,
  userId: string,
  recordId: string,
  connection?: SQLite.SQLiteDatabase
): Promise<void> {
  const exec = async ( db: SQLite.SQLiteDatabase ) => {
    await db.runAsync(
      'DELETE FROM sync_queue WHERE table_name = ? AND user_id = ? AND record_id = ?',
      [ tableName, userId, recordId ]
    );
  };
  if ( connection ) await exec( connection );
  else await runDbWrite( exec );
}

export async function getQueuedRecordActions(
  tableName: string,
  userId: string
): Promise<QueuedRecordAction[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    record_id: string;
    action: QueuedRecordAction[ 'action' ];
    payload: string;
    created_at: number;
  }>(
    `SELECT record_id, action, payload, created_at FROM sync_queue
     WHERE table_name = ? AND user_id = ? AND record_id IS NOT NULL
     ORDER BY created_at DESC`,
    [ tableName, userId ]
  );
  const latest = new Map<string, QueuedRecordAction>();
  for ( const row of rows ) {
    if ( latest.has( row.record_id ) ) continue;
    let statDate: string | undefined;
    if ( tableName === 'focus_sessions' ) {
      const payload: unknown = JSON.parse( row.payload );
      if ( typeof payload === 'object' && payload !== null && 'stat_date' in payload &&
        typeof payload.stat_date === 'string' ) {
        statDate = payload.stat_date;
      }
    }
    latest.set( row.record_id, { recordId: row.record_id, action: row.action, statDate } );
  }
  return Array.from( latest.values() );
}

export async function getPendingSyncQueue(
  userId: string,
  includeDelayed = false
): Promise<PendingCloudChange[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Omit<PendingCloudChange, 'payload'> & { payload: string }>(
    `SELECT * FROM sync_queue
     WHERE user_id = ? AND sync_status = 'pending'
       AND table_name NOT IN ('app_restrictions','restriction_schedules')
       AND (next_attempt_at <= ? OR ? = 1)
     ORDER BY created_at ASC, rowid ASC`,
    [ userId, Date.now(), includeDelayed ? 1 : 0 ]
  );
  const pending: PendingCloudChange[] = [];
  for ( const row of rows ) {
    try {
      pending.push( { ...row, payload: JSON.parse( row.payload ) as unknown } );
    } catch ( error ) {
      await recordSyncFailure( row.id, `Invalid saved sync payload: ${ String( error ) }`, false );
    }
  }
  return pending;
}

export async function removeSyncQueueItem( id: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync( 'DELETE FROM sync_queue WHERE id = ?', [ id ] );
  } );
}

export async function recordSyncFailure(
  id: string,
  message: string,
  isTransient: boolean
): Promise<void> {
  await runDbWrite( async ( db ) => {
    const change = await db.getFirstAsync<{ retry_count: number }>(
      'SELECT retry_count FROM sync_queue WHERE id = ?',
      [ id ]
    );
    const retryCount = ( change?.retry_count ?? 0 ) + 1;
    const delayMs = Math.min( 6 * 60 * 60 * 1000, 1000 * 2 ** Math.min( retryCount, 14 ) );
    await db.runAsync(
      `UPDATE sync_queue
       SET retry_count = ?, last_error = ?, sync_status = ?, next_attempt_at = ?
       WHERE id = ?`,
      [
        retryCount,
        message.slice( 0, 1000 ),
        isTransient ? 'pending' : 'blocked',
        isTransient ? Date.now() + delayMs : 0,
        id,
      ]
    );
  } );
}

export async function retryBlockedSyncChanges( userId: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      `UPDATE sync_queue
       SET sync_status = 'pending', next_attempt_at = 0, last_error = NULL
       WHERE user_id = ? AND sync_status = 'blocked'`,
      [ userId ]
    );
  } );
}

export async function getSyncQueueStatus( userId: string ): Promise<SyncQueueStatus> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    pending: number;
    blocked: number;
    next_retry_at: number | null;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN sync_status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
       COALESCE(SUM(CASE WHEN sync_status = 'blocked' THEN 1 ELSE 0 END), 0) AS blocked,
       MIN(CASE WHEN sync_status = 'pending' THEN next_attempt_at END) AS next_retry_at
     FROM sync_queue
     WHERE user_id = ? AND table_name NOT IN ('app_restrictions','restriction_schedules')`,
    [ userId ]
  );
  return {
    pending: row?.pending ?? 0,
    blocked: row?.blocked ?? 0,
    nextRetryAt: row?.next_retry_at ?? null,
  };
}

export async function getLocalExamQuestions( examId: string ): Promise<ExamQuestion[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    exam_id: string;
    question_text: string;
    question_type: QuestionType;
    options: string | null;
    correct_answers: string;
    explanation: string | null;
    sort_order: number;
  }>(
    'SELECT * FROM local_exam_questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC',
    [ examId ]
  );
  return rows.map( ( row ) => ( {
    ...row,
    options: row.options ? JSON.parse( row.options ) : [],
    correct_answers: row.correct_answers ? JSON.parse( row.correct_answers ) : [],
  } ) );
}

export async function saveLocalExamQuestion( question: ExamQuestion ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      'INSERT OR REPLACE INTO local_exam_questions (id, exam_id, question_text, question_type, options, correct_answers, explanation, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        question.id,
        question.exam_id,
        question.question_text,
        question.question_type,
        question.options ? JSON.stringify( question.options ) : null,
        JSON.stringify( question.correct_answers ),
        question.explanation || null,
        question.sort_order || 0,
      ]
    );
  } );
}

export async function deleteLocalExamQuestion( questionId: string ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync( 'DELETE FROM local_exam_questions WHERE id = ?', [ questionId ] );
  } );
}

export async function saveLocalExamAttempt( attempt: ExamAttempt ): Promise<void> {
  await runDbWrite( async ( db ) => {
    await db.runAsync(
      'INSERT OR REPLACE INTO local_exam_attempts (id, exam_id, user_id, score_percentage, total_questions, correct_answers_count, passed, time_spent_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        attempt.id,
        attempt.exam_id,
        attempt.user_id,
        attempt.score_percentage,
        attempt.total_questions,
        attempt.correct_answers_count,
        attempt.passed ? 1 : 0,
        attempt.time_spent_seconds,
        attempt.created_at,
      ]
    );
  } );
}

export async function getLocalExamAttempts( userId: string, examId?: string ): Promise<ExamAttempt[]> {
  const db = await getDb();
  const query = examId
    ? 'SELECT * FROM local_exam_attempts WHERE user_id = ? AND exam_id = ? ORDER BY created_at DESC'
    : 'SELECT * FROM local_exam_attempts WHERE user_id = ? ORDER BY created_at DESC';
  const params = examId ? [ userId, examId ] : [ userId ];
  const rows = await db.getAllAsync<{
    id: string;
    exam_id: string;
    user_id: string;
    score_percentage: number;
    total_questions: number;
    correct_answers_count: number;
    passed: number;
    time_spent_seconds: number;
    created_at: string;
  }>( query, params );
  return rows.map( ( row ) => ( {
    ...row,
    passed: Boolean( row.passed ),
  } ) );
}

export function accountTransaction( work: ( tx: SQLite.SQLiteDatabase ) => Promise<void> ): Promise<void> {
  return runDbTransaction( work );
}

export async function hasGuestData(): Promise<boolean> {
  const db = await getDb();
  const checks = await Promise.all( [
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_sessions WHERE user_id = 'guest_user' AND status <> 'active'" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_study_tasks WHERE user_id = 'guest_user'" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_flashcards WHERE user_id = 'guest_user'" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_study_exams WHERE user_id = 'guest_user'" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_learning_notes WHERE user_id = 'guest_user'" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_blocked_apps WHERE user_id = 'guest_user' AND is_deleted = 0" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_restriction_schedules WHERE user_id = 'guest_user' AND is_deleted = 0" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_xp_events WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_user_achievements WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_habits WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_habit_completions WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_flashcard_decks WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_study_plans WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_long_term_goals WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT 1 AS c FROM local_goals WHERE user_id = 'guest_user' LIMIT 1" ),
    db.getFirstAsync<{ c: number }>( "SELECT COUNT(*) AS c FROM local_detox_sessions WHERE user_id = 'guest_user'" ),
  ] );
  return checks.some( ( r ) => ( r?.c ?? 0 ) > 0 );
}

export async function importGuestHistory( userId: string, dailyGoalMinutes: number ) {
  if ( !userId || userId === 'guest_user' ) throw new Error( 'Sign in to import guest history.' );
  let count = 0;
  await accountTransaction( async tx => {
    const subjectIds = new Map<string, string>();
    const guestSubjects = await tx.getAllAsync<Subject>(
      "SELECT * FROM local_subjects WHERE user_id = 'guest_user'"
    );
    for ( const subject of guestSubjects ) {
      const match = await tx.getFirstAsync<{ id: string }>(
        'SELECT id FROM local_subjects WHERE user_id = ? AND name = ? COLLATE NOCASE LIMIT 1',
        userId,
        subject.name
      );
      if ( match ) {
        subjectIds.set( subject.id, match.id );
      } else {
        const destination = randomUUID();
        const copy: Subject = { ...subject, id: destination, user_id: userId, total_seconds: 0 };
        await tx.runAsync(
          'INSERT INTO local_subjects (id,user_id,name,color,icon,goal_minutes_per_week,total_seconds,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?)',
          destination, userId, copy.name, copy.color, copy.icon ?? null, copy.goal_minutes_per_week, copy.created_at, copy.updated_at
        );
        await enqueueSync( 'insert', 'subjects', copy, tx );
        subjectIds.set( subject.id, destination );
      }
    }

    const planIds = new Map<string, string>();
    const guestPlans = await tx.getAllAsync<StudyPlan>( "SELECT * FROM local_study_plans WHERE user_id = 'guest_user'" );
    for ( const plan of guestPlans ) {
      await tx.runAsync( 'UPDATE local_study_plans SET user_id = ? WHERE id = ?', userId, plan.id );
      await enqueueSync( 'insert', 'study_plans', { ...plan, user_id: userId }, tx );
      planIds.set( plan.id, plan.id );
    }

    const guestTasks = await tx.getAllAsync<StudyTask>( "SELECT * FROM local_study_tasks WHERE user_id = 'guest_user'" );
    for ( const task of guestTasks ) {
      const nextSub = task.subject_id ? ( subjectIds.get( task.subject_id ) ?? null ) : null;
      const nextPlan = task.plan_id ? ( planIds.get( task.plan_id ) ?? task.plan_id ) : null;
      await tx.runAsync(
        'UPDATE local_study_tasks SET user_id = ?, subject_id = ?, plan_id = ? WHERE id = ?',
        userId, nextSub, nextPlan, task.id
      );
      await enqueueSync( 'insert', 'study_plan_tasks', { ...task, user_id: userId, subject_id: nextSub, plan_id: nextPlan }, tx );
      count++;
    }

    const guestGoals = await tx.getAllAsync<StudyGoal>( "SELECT * FROM local_goals WHERE user_id = 'guest_user'" );
    for ( const goal of guestGoals ) {
      const nextSub = goal.subject_id ? ( subjectIds.get( goal.subject_id ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_goals SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, goal.id );
      await enqueueSync( 'insert', 'study_goals', { ...goal, user_id: userId, subject_id: nextSub }, tx );
    }

    const guestLongTermGoals = await tx.getAllAsync<Record<string, unknown>>( "SELECT * FROM local_long_term_goals WHERE user_id = 'guest_user'" );
    for ( const ltGoal of guestLongTermGoals ) {
      const rawSub = ltGoal.subject_id ? String( ltGoal.subject_id ) : null;
      const nextSub = rawSub ? ( subjectIds.get( rawSub ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_long_term_goals SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, String( ltGoal.id ) );
      await enqueueSync( 'insert', 'long_term_goals', {
        ...ltGoal,
        user_id: userId,
        subject_id: nextSub,
      }, tx );
    }

    const sessions = await tx.getAllAsync<FocusSession>(
      "SELECT * FROM local_sessions WHERE user_id = 'guest_user' AND status <> 'active'"
    );
    const dates = new Set<string>();
    for ( const session of sessions ) {
      const subjectId = session.subject_id ? ( subjectIds.get( session.subject_id ) ?? null ) : null;
      await tx.runAsync(
        'UPDATE local_sessions SET user_id = ?, subject_id = ?, synced = 0 WHERE id = ?',
        userId, subjectId, session.id
      );
      await enqueueSync( 'insert', 'focus_sessions', { ...session, user_id: userId, subject_id: subjectId }, tx );
      const interruptions = await tx.getAllAsync<FocusInterruption>(
        "SELECT * FROM local_focus_interruptions WHERE session_id = ? AND user_id = 'guest_user'",
        session.id
      );
      for ( const entry of interruptions ) {
        await tx.runAsync( 'UPDATE local_focus_interruptions SET user_id = ? WHERE id = ?', userId, entry.id );
        await enqueueSync( 'insert', 'focus_interruptions', { ...entry, user_id: userId }, tx );
      }
      dates.add( toLocalDateKey( new Date( session.start_time ) ) );
      count++;
    }

    const guestExams = await tx.getAllAsync<StudyExam>( "SELECT * FROM local_study_exams WHERE user_id = 'guest_user'" );
    for ( const exam of guestExams ) {
      const nextSub = exam.subject_id ? ( subjectIds.get( exam.subject_id ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_study_exams SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, exam.id );
      await enqueueSync( 'insert', 'exams', { ...exam, user_id: userId, subject_id: nextSub }, tx );
      count++;
    }
    const guestTopics = await tx.getAllAsync<ExamTopic>( "SELECT * FROM local_exam_topics WHERE user_id = 'guest_user'" );
    for ( const topic of guestTopics ) {
      await tx.runAsync( 'UPDATE local_exam_topics SET user_id = ? WHERE id = ?', userId, topic.id );
      await enqueueSync( 'insert', 'exam_topics', { ...topic, user_id: userId, is_completed: Boolean( topic.is_completed ) }, tx );
    }
    await tx.runAsync( "UPDATE local_exam_attempts SET user_id = ? WHERE user_id = 'guest_user'", userId );

    const guestCards = await tx.getAllAsync<Flashcard>( "SELECT * FROM local_flashcards WHERE user_id = 'guest_user'" );
    for ( const card of guestCards ) {
      const nextSub = card.subject_id ? ( subjectIds.get( card.subject_id ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_flashcards SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, card.id );
      await enqueueSync( 'insert', 'flashcards', {
        ...card,
        user_id: userId,
        subject_id: nextSub,
        is_difficult: Boolean( card.is_difficult ),
      }, tx );
      count++;
    }

    const guestNotes = await tx.getAllAsync<LearningNote>( "SELECT * FROM local_learning_notes WHERE user_id = 'guest_user'" );
    for ( const note of guestNotes ) {
      const nextSub = note.subject_id ? ( subjectIds.get( note.subject_id ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_learning_notes SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, note.id );
      await enqueueSync( 'insert', 'learning_notes', { ...note, user_id: userId, subject_id: nextSub }, tx );
      count++;
    }

    const guestBlocked = await tx.getAllAsync<Record<string, unknown>>(
      "SELECT * FROM local_blocked_apps WHERE user_id = 'guest_user'"
    );
    for ( const row of guestBlocked ) {
      const pkg = String( row.package_name );
      const existing = await tx.getFirstAsync<{ id: string }>(
        'SELECT id FROM local_blocked_apps WHERE user_id = ? AND package_name = ?',
        userId, pkg
      );
      if ( !existing ) {
        await tx.runAsync( 'UPDATE local_blocked_apps SET user_id = ? WHERE id = ?', userId, String( row.id ) );
      } else {
        await tx.runAsync( 'DELETE FROM local_blocked_apps WHERE id = ?', String( row.id ) );
      }
    }

    const guestSchedules = await tx.getAllAsync<Record<string, unknown>>(
      "SELECT * FROM local_restriction_schedules WHERE user_id = 'guest_user'"
    );
    for ( const row of guestSchedules ) {
      await tx.runAsync( 'UPDATE local_restriction_schedules SET user_id = ? WHERE id = ?', userId, String( row.id ) );
    }

    await tx.runAsync( "DELETE FROM local_subjects WHERE user_id = 'guest_user'" );
    await tx.runAsync( "UPDATE local_detox_sessions SET user_id = ? WHERE user_id = 'guest_user'", userId );

    const guestHabits = await tx.getAllAsync<Record<string, unknown>>( "SELECT * FROM local_habits WHERE user_id = 'guest_user'" );
    for ( const h of guestHabits ) {
      await tx.runAsync( 'UPDATE local_habits SET user_id = ? WHERE id = ?', userId, String( h.id ) );
    }
    const guestDecks = await tx.getAllAsync<Record<string, unknown>>( "SELECT * FROM local_flashcard_decks WHERE user_id = 'guest_user'" );
    for ( const d of guestDecks ) {
      const nextSub = d.subject_id ? ( subjectIds.get( String( d.subject_id ) ) ?? null ) : null;
      await tx.runAsync( 'UPDATE local_flashcard_decks SET user_id = ?, subject_id = ? WHERE id = ?', userId, nextSub, String( d.id ) );
    }
    await transferGuestProgress( tx, userId );

    for ( const id of new Set( subjectIds.values() ) ) {
      await tx.runAsync(
        `UPDATE local_subjects SET total_seconds = (
          SELECT COALESCE(SUM(duration_seconds), 0)
          FROM local_sessions WHERE subject_id = ? AND status = 'completed'
        ) WHERE id = ?`,
        id, id
      );
    }
    for ( const date of dates ) {
      await recalculateLocalDailyStat( userId, date, dailyGoalMinutes, tx );
      await recalculateLocalDailyStat( 'guest_user', date, dailyGoalMinutes, tx );
    }
  } );
  return count;
}

export async function clearAccountRecords( userId: string ) {
  await accountTransaction( async tx => {
    await tx.runAsync( 'DELETE FROM local_exam_questions WHERE exam_id IN (SELECT id FROM local_study_exams WHERE user_id=?)', userId );
    const tables = [ 'local_exam_attempts', 'local_exam_topics', 'local_study_exams', 'local_flashcards', 'local_flashcard_decks', 'local_learning_notes',
      'local_study_tasks', 'local_study_plans', 'local_long_term_goals', 'local_focus_interruptions', 'local_sessions', 'local_goals', 'local_subjects',
      'local_daily_stats', 'local_preferences', 'local_blocked_apps', 'local_restriction_schedules', 'local_app_usage_logs',
      'local_detox_sessions', 'local_habits', 'local_habit_completions', 'local_xp_events', 'local_user_achievements', 'local_inbox_conversations',
      'local_messages', 'local_message_drafts', 'local_pending_messages', 'sync_queue' ];
    for ( const table of tables ) await tx.runAsync( `DELETE FROM ${ table } WHERE user_id=?`, userId );
  } );
}
