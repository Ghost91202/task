BEGIN;

ALTER TABLE IF EXISTS public.focus_sessions
  ADD COLUMN IF NOT EXISTS accomplishment TEXT,
  ADD COLUMN IF NOT EXISTS distractions TEXT;

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (
    id = (SELECT auth.uid()) AND subscription_tier = 'free'
  );

REVOKE UPDATE ON public.profiles FROM authenticated;
REVOKE UPDATE (subscription_tier) ON public.profiles FROM authenticated;
GRANT UPDATE (
  display_name,
  avatar_url,
  daily_goal_minutes,
  weekly_goal_minutes,
  preferred_focus_duration,
  preferred_break_duration,
  updated_at
) ON public.profiles TO authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS idx_subjects_user_id_id
  ON public.subjects (user_id, id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.focus_sessions'::regclass
      AND conname = 'focus_sessions_user_subject_owner_fkey'
  ) THEN
    ALTER TABLE public.focus_sessions
      ADD CONSTRAINT focus_sessions_user_subject_owner_fkey
      FOREIGN KEY (user_id, subject_id)
      REFERENCES public.subjects (user_id, id)
      NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.study_goals'::regclass
      AND conname = 'study_goals_user_subject_owner_fkey'
  ) THEN
    ALTER TABLE public.study_goals
      DROP CONSTRAINT IF EXISTS study_goals_subject_id_fkey;
    ALTER TABLE public.study_goals
      ADD CONSTRAINT study_goals_user_subject_owner_fkey
      FOREIGN KEY (user_id, subject_id)
      REFERENCES public.subjects (user_id, id)
      ON DELETE CASCADE
      NOT VALID;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_subject
  ON public.focus_sessions (user_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_study_goals_user_subject
  ON public.study_goals (user_id, subject_id);

CREATE OR REPLACE FUNCTION public.recalculate_daily_statistics(
  target_user_id UUID,
  target_date DATE
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.daily_statistics AS statistic
  WHERE statistic.user_id = target_user_id
    AND statistic.stat_date = target_date
    AND NOT EXISTS (
      SELECT 1
      FROM public.focus_sessions AS session
      WHERE session.user_id = target_user_id
        AND session.status = 'completed'
        AND (session.start_time AT TIME ZONE 'UTC')::DATE = target_date
    );

  INSERT INTO public.daily_statistics (
    user_id, stat_date, total_seconds, sessions_completed, goal_achieved
  )
  SELECT profile.id,
    target_date,
    COALESCE(SUM(session.duration_seconds), 0)::INT,
    COUNT(session.id)::INT,
    COALESCE(SUM(session.duration_seconds), 0) >= profile.daily_goal_minutes * 60
  FROM public.profiles AS profile
  LEFT JOIN public.focus_sessions AS session
    ON session.user_id = profile.id
    AND session.status = 'completed'
    AND (session.start_time AT TIME ZONE 'UTC')::DATE = target_date
  WHERE profile.id = target_user_id
  GROUP BY profile.id, profile.daily_goal_minutes
  HAVING COUNT(session.id) > 0
  ON CONFLICT (user_id, stat_date) DO UPDATE SET
    total_seconds = EXCLUDED.total_seconds,
    sessions_completed = EXCLUDED.sessions_completed,
    goal_achieved = EXCLUDED.goal_achieved;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_daily_statistics(UUID, DATE)
  FROM PUBLIC, anon, authenticated;

COMMIT;
