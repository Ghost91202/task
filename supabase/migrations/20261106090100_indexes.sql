BEGIN;

CREATE INDEX IF NOT EXISTS idx_subjects_user_created
  ON public.subjects (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user_start
  ON public.focus_sessions (user_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_subject
  ON public.focus_sessions (subject_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_status_start
  ON public.focus_sessions (user_id, status, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_goals_user_period
  ON public.study_goals (user_id, period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_user_achievements_user_earned
  ON public.user_achievements (user_id, earned_at DESC);
CREATE INDEX IF NOT EXISTS idx_daily_statistics_user_date
  ON public.daily_statistics (user_id, stat_date DESC);

COMMIT;
