// All TypeScript types for the application

export type UserId = string;
export type SubjectId = string;
export type SessionId = string;

// ─── Auth ────────────────────────────────────────────────────────────────────
export interface UserProfile {
  id: UserId;
  display_name: string | null;
  avatar_url: string | null;
  daily_goal_minutes: number;
  weekly_goal_minutes: number;
  preferred_focus_duration: number;
  preferred_break_duration: number;
  subscription_tier: 'free' | 'premium';
  created_at: string;
  updated_at: string;
}

// ─── Subject ─────────────────────────────────────────────────────────────────
export interface Subject {
  id: SubjectId;
  user_id: UserId;
  name: string;
  color: string;
  icon?: string;
  goal_minutes_per_week: number;
  total_seconds: number;
  created_at: string;
  updated_at: string;
}

export interface CreateSubjectPayload {
  name: string;
  color: string;
  icon?: string;
  goal_minutes_per_week?: number;
}

// ─── Session ─────────────────────────────────────────────────────────────────
export type SessionStatus = 'active' | 'completed' | 'cancelled' | 'interrupted';
export type SessionType = 'focus' | 'break' | 'deep_work' | 'short_focus';
export type FocusMode = 'pomodoro' | 'deep_work' | 'short_focus' | 'long_focus' | 'custom';

export interface FocusSession {
  id: SessionId;
  user_id: UserId;
  subject_id: SubjectId | null;
  task_id?: string | null;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  status: SessionStatus;
  session_type: SessionType;
  focus_mode: FocusMode;
  productivity_rating: number | null;
  notes: string | null;
  accomplishment?: string | null;
  distractions?: string | null;
  created_at: string;
}

export interface FocusInterruption {
  id: string;
  user_id: UserId;
  session_id: SessionId;
  interrupted_at: string;
  reason: string | null;
  created_at: string;
}

export interface CreateSessionPayload {
  subject_id?: SubjectId | null;
  start_time: string;
  session_type: SessionType;
  focus_mode: FocusMode;
}

export interface CompleteSessionPayload {
  end_time: string;
  productivity_rating?: number;
  notes?: string;
}

// ─── Timer ───────────────────────────────────────────────────────────────────
export interface TimerState {
  userId: string | null;
  status: 'idle' | 'running' | 'paused' | 'break' | 'completed';
  mode: FocusMode;
  durationSeconds: number;
  remainingSeconds: number;
  sessionStartedAt: number | null;
  accumulatedSeconds: number;
  startTimestamp: number | null;      // Unix ms when last started/resumed
  pausedAt: number | null;            // Unix ms when paused
  sessionId: string | null;
  subjectId: string | null;
  selectedTaskId: string | null;
  isBreak: boolean;
  breakDurationSeconds: number;
}

export interface FocusModeConfig {
  id: FocusMode;
  name: string;
  durationMinutes: number;
  breakMinutes: number;
  description: string;
  icon: string;
}

// ─── Goals ───────────────────────────────────────────────────────────────────
export type GoalType = 'daily' | 'weekly' | 'monthly' | 'subject';

export interface StudyGoal {
  id: string;
  user_id: UserId;
  subject_id: SubjectId | null;
  goal_type: GoalType;
  target_minutes: number;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

// ─── Analytics ───────────────────────────────────────────────────────────────
export interface DailyStatistic {
  id: string;
  user_id: UserId;
  stat_date: string;
  total_seconds: number;
  sessions_completed: number;
  goal_achieved: boolean;
  created_at: string;
}

export interface WeeklyData {
  day: string;        // 'Mon', 'Tue', etc.
  date: string;       // ISO date
  minutes: number;
  sessions: number;
}

export interface AnalyticsSummary {
  totalFocusSeconds: number;
  totalSessions: number;
  avgSessionSeconds: number;
  currentStreakDays: number;
  longestStreakDays: number;
  mostProductiveDay: string | null;
  mostProductiveHour: number | null;
  weeklyData: WeeklyData[];
  subjectData: SubjectAnalytics[];
  goalCompletionRate: number;
}

export interface SubjectAnalytics {
  subject: Subject;
  totalSeconds: number;
  sessions: number;
  percentage: number;
}

// ─── Achievements ─────────────────────────────────────────────────────────────
export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  threshold: number;
  achievement_type: 'sessions' | 'hours' | 'streak' | 'days' | 'deep_work' | 'daily_goal' | 'weekly_goal';
}

export interface UserAchievement {
  id: string;
  user_id: UserId;
  achievement_id: string;
  earned_at: string;
  achievement?: Achievement;
}

// ─── Settings / Preferences ───────────────────────────────────────────────────
export type ThemePreference = 'light' | 'dark' | 'system';
export type SoundTrack = 'rain' | 'forest' | 'white_noise' | 'brown_noise' | 'fireplace' | 'ocean';

export interface UserPreferences {
  user_id: UserId;
  theme: ThemePreference;
  haptics_enabled: boolean;
  notifications_enabled: boolean;
  keep_screen_awake: boolean;
  sound_enabled: boolean;
  selected_sound: SoundTrack;
  sound_volume: number;
  updated_at: string;
}

export type AppCategory = 'social' | 'games' | 'entertainment' | 'custom';

export interface AppBlockEntry {
  id: string;
  user_id: UserId;
  package_name: string;
  label: string;
  category: AppCategory;
  is_active: boolean;
  daily_limit_minutes: number | null;
  temporary_until: number | null;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface AppRestrictionSchedule {
  id: string;
  user_id: UserId;
  name: string;
  start_time: string;
  end_time: string;
  days: number[];
  package_names: string[];
  enabled: boolean;
  is_deleted: boolean;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface AppUsageLog {
  id: string;
  user_id: UserId;
  package_name: string;
  label: string;
  category: AppCategory;
  usage_minutes: number;
  launches: number;
  usage_date: string;
  created_at: string;
  updated_at: string;
}

export interface DetoxSession {
  id: string;
  user_id: UserId;
  duration_minutes: number;
  completed: boolean;
  started_at: string;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WellbeingSummary {
  blockedApps: number;
  activeSchedules: number;
  trackedMinutes: number;
  completedDetox: number;
}

export type StudyPriority = 1 | 2 | 3 | 4;
export type StudyPlanStatus = 'active' | 'completed' | 'archived';

export interface StudyPlan {
  id: string;
  user_id: UserId;
  title: string;
  description: string | null;
  status: StudyPlanStatus;
  created_at: string;
  updated_at: string;
}

export interface StudyTask {
  id: string;
  user_id: UserId;
  plan_id: string | null;
  parent_task_id: string | null;
  subject_id: SubjectId | null;
  title: string;
  details: string | null;
  due_at: string | null;
  priority: StudyPriority;
  estimated_minutes: number;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface StudyExam {
  id: string;
  user_id: UserId;
  subject_id: SubjectId | null;
  title: string;
  exam_date: string;
  created_at: string;
  updated_at: string;
}

export interface ExamTopic {
  id: string;
  user_id: UserId;
  exam_id: string;
  title: string;
  is_completed: boolean;
  created_at: string;
}

export interface Flashcard {
  id: string;
  user_id: UserId;
  subject_id: SubjectId | null;
  topic: string | null;
  question: string;
  answer: string;
  due_at: string;
  interval_days: number;
  correct_count: number;
  incorrect_count: number;
  is_difficult: boolean;
  created_at: string;
  updated_at: string;
}

export interface LearningNote {
  id: string;
  user_id: UserId;
  subject_id: SubjectId | null;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

// ─── Offline Sync ─────────────────────────────────────────────────────────────
export interface PendingSyncItem {
  id: string;
  type: 'session_complete' | 'session_create' | 'subject_update' | 'stats_update';
  payload: Record<string, unknown>;
  created_at: number;
  retry_count: number;
}
