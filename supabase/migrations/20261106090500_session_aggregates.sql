BEGIN;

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
  INSERT INTO public.daily_statistics (
    user_id, stat_date, total_seconds, sessions_completed, goal_achieved
  )
  SELECT p.id,
    target_date,
    COALESCE(SUM(s.duration_seconds), 0)::INT,
    COUNT(s.id)::INT,
    COALESCE(SUM(s.duration_seconds), 0) >= p.daily_goal_minutes * 60
  FROM public.profiles AS p
  LEFT JOIN public.focus_sessions AS s
    ON s.user_id = p.id
    AND s.status = 'completed'
    AND (s.start_time AT TIME ZONE 'UTC')::DATE = target_date
  WHERE p.id = target_user_id
  GROUP BY p.id, p.daily_goal_minutes
  ON CONFLICT (user_id, stat_date) DO UPDATE SET
    total_seconds = EXCLUDED.total_seconds,
    sessions_completed = EXCLUDED.sessions_completed,
    goal_achieved = EXCLUDED.goal_achieved;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_focus_session_aggregates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status = 'completed' THEN
    PERFORM public.recalculate_daily_statistics(
      OLD.user_id,
      (OLD.start_time AT TIME ZONE 'UTC')::DATE
    );
    IF OLD.subject_id IS NOT NULL THEN
      UPDATE public.subjects AS subject
      SET total_seconds = COALESCE((
        SELECT SUM(session.duration_seconds)::INT
        FROM public.focus_sessions AS session
        WHERE session.subject_id = OLD.subject_id
          AND session.status = 'completed'
      ), 0),
      updated_at = pg_catalog.now()
      WHERE subject.id = OLD.subject_id;
    END IF;
  END IF;

  IF TG_OP <> 'DELETE' AND NEW.status = 'completed' THEN
    PERFORM public.recalculate_daily_statistics(
      NEW.user_id,
      (NEW.start_time AT TIME ZONE 'UTC')::DATE
    );
    IF NEW.subject_id IS NOT NULL THEN
      UPDATE public.subjects AS subject
      SET total_seconds = COALESCE((
        SELECT SUM(session.duration_seconds)::INT
        FROM public.focus_sessions AS session
        WHERE session.subject_id = NEW.subject_id
          AND session.status = 'completed'
      ), 0),
      updated_at = pg_catalog.now()
      WHERE subject.id = NEW.subject_id;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.award_eligible_achievements()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id UUID := auth.uid();
  inserted_count INTEGER;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to award achievements';
  END IF;

  WITH active_dates AS (
    SELECT stat_date - ROW_NUMBER() OVER (ORDER BY stat_date)::INTEGER AS streak_group
    FROM public.daily_statistics
    WHERE user_id = caller_id AND total_seconds > 0
  ), streaks AS (
    SELECT COUNT(*)::INTEGER AS streak_length
    FROM active_dates
    GROUP BY streak_group
  ), metrics AS (
    SELECT
      (SELECT COUNT(*) FROM public.focus_sessions
       WHERE user_id = caller_id AND status = 'completed') AS session_count,
      (SELECT COALESCE(SUM(duration_seconds), 0) FROM public.focus_sessions
       WHERE user_id = caller_id AND status = 'completed') AS total_seconds,
      (SELECT COUNT(*) FROM public.daily_statistics
       WHERE user_id = caller_id AND total_seconds > 0) AS days_studied,
      (SELECT COALESCE(MAX(streak_length), 0) FROM streaks) AS longest_streak
  )
  INSERT INTO public.user_achievements (user_id, achievement_id)
  SELECT caller_id, achievement.id
  FROM public.achievements AS achievement
  CROSS JOIN metrics
  WHERE CASE achievement.achievement_type
    WHEN 'sessions' THEN metrics.session_count >= achievement.threshold
    WHEN 'hours' THEN metrics.total_seconds >= achievement.threshold::BIGINT * 3600
    WHEN 'days' THEN metrics.days_studied >= achievement.threshold
    WHEN 'streak' THEN metrics.longest_streak >= achievement.threshold
    ELSE false
  END
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_daily_statistics(UUID, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_focus_session_aggregates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.award_eligible_achievements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_eligible_achievements() TO authenticated;

DROP TRIGGER IF EXISTS focus_sessions_sync_aggregates ON public.focus_sessions;
CREATE TRIGGER focus_sessions_sync_aggregates
  AFTER INSERT OR UPDATE OR DELETE ON public.focus_sessions
  FOR EACH ROW EXECUTE FUNCTION public.sync_focus_session_aggregates();

COMMIT;
