import * as SQLite from 'expo-sqlite';
import { getLocalDayBoundsUTC, toLocalDateKey } from '../utils/dateUtils';
import type {
  FocusSession,
  FocusInterruption,
  Subject,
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

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if ( dbInstance ) return dbInstance;

  if ( !dbPromise ) {
    dbPromise = ( async () => {
      const db = await SQLite.openDatabaseAsync( 'focus_minimalist.db' );
      await initTables( db );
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
  await db.execAsync( `
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS local_subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT,
      goal_minutes_per_week INTEGER DEFAULT 0,
      total_seconds INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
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
    CREATE INDEX IF NOT EXISTS idx_local_tasks_user_due
      ON local_study_tasks(user_id, completed_at, due_at, priority);
    CREATE INDEX IF NOT EXISTS idx_local_cards_user_due
      ON local_flashcards(user_id, due_at);
    CREATE INDEX IF NOT EXISTS idx_local_exams_user_date
      ON local_study_exams(user_id, exam_date);
    CREATE INDEX IF NOT EXISTS idx_local_notes_user_updated
      ON local_learning_notes(user_id, updated_at);
  ` );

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
export async function getLocalSubjects( userId: string ): Promise<Subject[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Subject>(
    'SELECT * FROM local_subjects WHERE user_id = ? ORDER BY created_at ASC',
    [ userId ]
  );
  return rows;
}

export async function insertLocalSubject( subject: Subject ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_subjects
     (id, user_id, name, color, icon, goal_minutes_per_week, total_seconds, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      subject.id,
      subject.user_id,
      subject.name,
      subject.color,
      subject.icon ?? null,
      subject.goal_minutes_per_week,
      subject.total_seconds,
      subject.created_at,
      subject.updated_at,
    ]
  );
}

export async function updateLocalSubjectTotalSeconds(
  userId: string,
  subjectId: string,
): Promise<void> {
  const db = await getDb();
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
}

export async function deleteLocalSubject( id: string, userId: string ): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync( async () => {
    await db.runAsync(
      'UPDATE local_sessions SET subject_id = NULL WHERE subject_id = ? AND user_id = ?',
      [ id, userId ]
    );
    await db.runAsync( 'DELETE FROM local_subjects WHERE id = ? AND user_id = ?', [ id, userId ] );
  } );
}

export async function getLocalGoals( userId: string ): Promise<StudyGoal[]> {
  const db = await getDb();
  return db.getAllAsync<StudyGoal>(
    'SELECT * FROM local_goals WHERE user_id = ? ORDER BY created_at DESC',
    [ userId ]
  );
}

export async function insertLocalGoal( goal: StudyGoal ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_goals
     (id, user_id, subject_id, goal_type, target_minutes, period_start, period_end, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [ goal.id, goal.user_id, goal.subject_id ?? null, goal.goal_type, goal.target_minutes, goal.period_start ?? null, goal.period_end ?? null, goal.created_at ]
  );
}

export async function updateLocalGoal(
  id: string,
  userId: string,
  updates: Partial<StudyGoal>
): Promise<void> {
  const db = await getDb();
  const fields: string[] = [];
  const values: ( string | number | null )[] = [];
  if ( 'subject_id' in updates ) { fields.push( 'subject_id = ?' ); values.push( updates.subject_id ?? null ); }
  if ( updates.goal_type !== undefined ) { fields.push( 'goal_type = ?' ); values.push( updates.goal_type ); }
  if ( updates.target_minutes !== undefined ) { fields.push( 'target_minutes = ?' ); values.push( updates.target_minutes ); }
  if ( 'period_start' in updates ) { fields.push( 'period_start = ?' ); values.push( updates.period_start ?? null ); }
  if ( 'period_end' in updates ) { fields.push( 'period_end = ?' ); values.push( updates.period_end ?? null ); }
  if ( fields.length === 0 ) return;
  values.push( id, userId );
  await db.runAsync(
    `UPDATE local_goals SET ${ fields.join( ', ' ) } WHERE id = ? AND user_id = ?`,
    values
  );
}

export async function deleteLocalGoal( id: string, userId: string ): Promise<void> {
  const db = await getDb();
  await db.runAsync( 'DELETE FROM local_goals WHERE id = ? AND user_id = ?', [ id, userId ] );
}

// ─── Local Sessions ──────────────────────────────────────────────────────────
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

export async function insertLocalSession( session: FocusSession, synced: boolean = false ): Promise<void> {
  const db = await getDb();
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
}

export async function insertLocalInterruption( interruption: FocusInterruption ): Promise<void> {
  const db = await getDb();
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
    await db.runAsync(
      `UPDATE local_sessions SET ${ fields.join( ', ' ) } WHERE id = ? AND user_id = ?`,
      values
    );
  }
}

export async function markLocalSessionSynced( userId: string, sessionId: string ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE local_sessions SET synced = 1 WHERE id = ? AND user_id = ?',
    [ sessionId, userId ]
  );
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
  const db = await getDb();
  const session = await db.getFirstAsync<FocusSession>(
    'SELECT * FROM local_sessions WHERE id = ? AND user_id = ?',
    [ sessionId, userId ]
  );
  if ( !session ) return null;
  await db.runAsync(
    'DELETE FROM local_sessions WHERE id = ? AND user_id = ?',
    [ sessionId, userId ]
  );
  if ( session.status !== 'completed' ) return session;

  const statDate = toLocalDateKey( session.start_time );
  await recalculateLocalDailyStat( session.user_id, statDate, dailyGoalMinutes );

  if ( session.subject_id ) {
    await updateLocalSubjectTotalSeconds( session.user_id, session.subject_id );
  }
  return session;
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
  await recalculateLocalDailyStat( userId, date, dailyGoalMinutes );
}

async function recalculateLocalDailyStat(
  userId: string,
  date: string,
  dailyGoalMinutes: number
): Promise<void> {
  const db = await getDb();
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
  const db = await getDb();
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
}

// ─── Sync Queue ──────────────────────────────────────────────────────────────
export async function enqueueSync(
  action: 'insert' | 'update' | 'delete',
  tableName: string,
  payload: unknown
): Promise<void> {
  const db = await getDb();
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
}

export async function removeQueuedRecord(
  tableName: string,
  userId: string,
  recordId: string
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'DELETE FROM sync_queue WHERE table_name = ? AND user_id = ? AND record_id = ?',
    [ tableName, userId, recordId ]
  );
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
       AND (next_attempt_at <= ? OR ? = 1)
     ORDER BY created_at ASC`,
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
  const db = await getDb();
  await db.runAsync( 'DELETE FROM sync_queue WHERE id = ?', [ id ] );
}

export async function recordSyncFailure(
  id: string,
  message: string,
  isTransient: boolean
): Promise<void> {
  const db = await getDb();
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
}

export async function retryBlockedSyncChanges( userId: string ): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE sync_queue
     SET sync_status = 'pending', next_attempt_at = 0, last_error = NULL
     WHERE user_id = ? AND sync_status = 'blocked'`,
    [ userId ]
  );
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
     WHERE user_id = ?`,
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
  return rows.map( ( row ) => ({
    ...row,
    options: row.options ? JSON.parse( row.options ) : [],
    correct_answers: row.correct_answers ? JSON.parse( row.correct_answers ) : [],
  }) );
}

export async function saveLocalExamQuestion( question: ExamQuestion ): Promise<void> {
  const db = await getDb();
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
}

export async function deleteLocalExamQuestion( questionId: string ): Promise<void> {
  const db = await getDb();
  await db.runAsync( 'DELETE FROM local_exam_questions WHERE id = ?', [ questionId ] );
}

export async function saveLocalExamAttempt( attempt: ExamAttempt ): Promise<void> {
  const db = await getDb();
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
  return rows.map( ( row ) => ({
    ...row,
    passed: Boolean( row.passed ),
  }) );
}
