BEGIN;

ALTER TABLE public.focus_sessions
  ADD COLUMN IF NOT EXISTS task_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'focus_sessions_user_task_fkey'
      AND conrelid = 'public.focus_sessions'::pg_catalog.regclass
  ) THEN
    ALTER TABLE public.focus_sessions
      ADD CONSTRAINT focus_sessions_user_task_fkey
      FOREIGN KEY (user_id, task_id)
      REFERENCES public.study_plan_tasks(user_id, id)
      ON DELETE SET NULL (task_id);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_task
  ON public.focus_sessions(user_id, task_id);

CREATE OR REPLACE FUNCTION public.recalculate_challenge_progress(
  target_user_id UUID,
  target_challenge_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  challenge_row RECORD;
  focused_seconds INTEGER;
BEGIN
  SELECT challenge.id, challenge.target_seconds, challenge.starts_at, challenge.ends_at
  INTO challenge_row
  FROM public.challenges AS challenge
  WHERE challenge.id = target_challenge_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(session.duration_seconds), 0)::INTEGER
  INTO focused_seconds
  FROM public.focus_sessions AS session
  WHERE session.user_id = target_user_id
    AND session.status = 'completed'
    AND session.session_type <> 'break'
    AND session.start_time >= challenge_row.starts_at
    AND session.start_time < challenge_row.ends_at;

  IF focused_seconds = 0 THEN
    DELETE FROM public.challenge_progress
    WHERE user_id = target_user_id AND challenge_id = target_challenge_id;
    RETURN;
  END IF;

  INSERT INTO public.challenge_progress (
    user_id, challenge_id, progress_seconds, completed_at, updated_at
  )
  VALUES (
    target_user_id,
    target_challenge_id,
    focused_seconds,
    CASE WHEN focused_seconds >= challenge_row.target_seconds THEN pg_catalog.now() ELSE NULL END,
    pg_catalog.now()
  )
  ON CONFLICT (user_id, challenge_id) DO UPDATE
  SET progress_seconds = EXCLUDED.progress_seconds,
      completed_at = CASE
        WHEN EXCLUDED.progress_seconds >= challenge_row.target_seconds
          THEN COALESCE(public.challenge_progress.completed_at, pg_catalog.now())
        ELSE NULL
      END,
      updated_at = pg_catalog.now();
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_challenge_progress_for_session()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  changed_user_id UUID;
  challenge_record RECORD;
BEGIN
  changed_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  FOR challenge_record IN
    SELECT challenge.id
    FROM public.challenges AS challenge
    WHERE EXISTS (
      SELECT 1
      FROM public.focus_sessions AS session
      WHERE session.user_id = changed_user_id
        AND session.status = 'completed'
        AND session.session_type <> 'break'
        AND session.start_time >= challenge.starts_at
        AND session.start_time < challenge.ends_at
    )
    OR EXISTS (
      SELECT 1
      FROM public.challenge_progress AS progress
      WHERE progress.user_id = changed_user_id
        AND progress.challenge_id = challenge.id
    )
  LOOP
    PERFORM public.recalculate_challenge_progress(changed_user_id, challenge_record.id);
  END LOOP;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_challenge_progress(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_challenge_progress_for_session()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS focus_sessions_refresh_challenge_progress ON public.focus_sessions;
CREATE TRIGGER focus_sessions_refresh_challenge_progress
  AFTER INSERT OR UPDATE OF status, duration_seconds, start_time, session_type OR DELETE
  ON public.focus_sessions
  FOR EACH ROW EXECUTE FUNCTION public.refresh_challenge_progress_for_session();

DO $$
DECLARE
  challenge_record RECORD;
BEGIN
  FOR challenge_record IN SELECT id FROM public.challenges
  LOOP
    INSERT INTO public.challenge_progress (
      user_id, challenge_id, progress_seconds, completed_at, updated_at
    )
    SELECT
      session.user_id,
      challenge_record.id,
      SUM(session.duration_seconds)::INTEGER,
      CASE
        WHEN SUM(session.duration_seconds) >= challenge.target_seconds THEN pg_catalog.now()
        ELSE NULL
      END,
      pg_catalog.now()
    FROM public.focus_sessions AS session
    JOIN public.challenges AS challenge ON challenge.id = challenge_record.id
    WHERE session.status = 'completed'
      AND session.session_type <> 'break'
      AND session.start_time >= challenge.starts_at
      AND session.start_time < challenge.ends_at
    GROUP BY session.user_id, challenge.target_seconds
    ON CONFLICT (user_id, challenge_id) DO UPDATE
    SET progress_seconds = EXCLUDED.progress_seconds,
        completed_at = EXCLUDED.completed_at,
        updated_at = pg_catalog.now();
  END LOOP;
END;
$$;

COMMIT;
