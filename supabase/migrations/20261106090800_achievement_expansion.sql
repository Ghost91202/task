BEGIN;

ALTER TABLE public.achievements
  DROP CONSTRAINT IF EXISTS achievements_achievement_type_check;
ALTER TABLE public.achievements
  ADD CONSTRAINT achievements_achievement_type_check
  CHECK (achievement_type IN (
    'sessions',
    'hours',
    'streak',
    'days',
    'deep_work',
    'daily_goal',
    'weekly_goal'
  ));

INSERT INTO public.achievements (id, title, description, icon, threshold, achievement_type)
VALUES
  ('first_session', 'First Focus Session', 'Complete your first focus session', '🌱', 1, 'sessions'),
  ('hours_1', 'First Hour of Focus', 'Accumulate your first hour of focus time', '⏳', 1, 'hours'),
  ('sessions_5', 'Five Sessions Completed', 'Complete five focus sessions', '🎖️', 5, 'sessions'),
  ('sessions_10', 'Getting Started', 'Complete 10 focus sessions', '🎯', 10, 'sessions'),
  ('deep_work_10', 'Deep Work Master', 'Complete ten deep work sessions', '🧘', 10, 'deep_work'),
  ('daily_goal_1', 'Daily Goal Achiever', 'Reach your daily focus goal', '☀️', 1, 'daily_goal'),
  ('weekly_goal_1', 'Weekly Goal Achiever', 'Reach your weekly focus goal', '📈', 1, 'weekly_goal'),
  ('sessions_50', 'Focused Mind', 'Complete 50 focus sessions', '🧠', 50, 'sessions'),
  ('sessions_100', 'Century Focus', 'Complete 100 focus sessions', '💯', 100, 'sessions'),
  ('hours_5', '5 Hours Deep', 'Accumulate 5 hours of focus time', '⏰', 5, 'hours'),
  ('hours_10', 'Dedicated Learner', 'Accumulate 10 hours of focus time', '📚', 10, 'hours'),
  ('hours_50', 'Scholar', 'Accumulate 50 hours of focus time', '🎓', 50, 'hours'),
  ('hours_100', 'Hundred Hours Focused', 'Accumulate 100 hours of focus time', '🏆', 100, 'hours'),
  ('streak_7', 'Week Warrior', 'Maintain a 7-day study streak', '🔥', 7, 'streak'),
  ('streak_30', 'Thirty-Day Streak', 'Maintain a 30-day study streak', '⚡', 30, 'streak'),
  ('streak_100', 'Unstoppable', 'Maintain a 100-day study streak', '🌟', 100, 'streak'),
  ('days_7', 'Weekly Habit', 'Study on 7 different days', '📅', 7, 'days'),
  ('days_30', 'Monthly Regular', 'Study on 30 different days', '📆', 30, 'days')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  threshold = EXCLUDED.threshold,
  achievement_type = EXCLUDED.achievement_type;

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
      (SELECT COALESCE(MAX(streak_length), 0) FROM streaks) AS longest_streak,
      (SELECT COUNT(*) FROM public.focus_sessions
       WHERE user_id = caller_id AND status = 'completed' AND focus_mode = 'deep_work') AS deep_work_count,
      (SELECT COUNT(*) FROM public.daily_statistics
       WHERE user_id = caller_id AND goal_achieved) AS daily_goal_count,
      (SELECT COUNT(*)
       FROM (
         SELECT DATE_TRUNC('week', session.start_time AT TIME ZONE 'UTC') AS week_start
         FROM public.focus_sessions AS session
         WHERE session.user_id = caller_id AND session.status = 'completed'
         GROUP BY DATE_TRUNC('week', session.start_time AT TIME ZONE 'UTC')
         HAVING SUM(session.duration_seconds) >= COALESCE((
           SELECT profile.weekly_goal_minutes * 60
           FROM public.profiles AS profile
           WHERE profile.id = caller_id
         ), 600 * 60)
       ) AS completed_goal_weeks
      ) AS weekly_goal_count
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
    WHEN 'deep_work' THEN metrics.deep_work_count >= achievement.threshold
    WHEN 'daily_goal' THEN metrics.daily_goal_count >= achievement.threshold
    WHEN 'weekly_goal' THEN metrics.weekly_goal_count >= achievement.threshold
    ELSE false
  END
  ON CONFLICT (user_id, achievement_id) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.award_eligible_achievements() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_eligible_achievements() TO authenticated;

COMMIT;
