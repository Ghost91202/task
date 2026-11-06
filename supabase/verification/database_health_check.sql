WITH required_tables(table_name, required_columns) AS (
  VALUES
    ('profiles', ARRAY['id', 'display_name', 'avatar_url', 'daily_goal_minutes', 'weekly_goal_minutes', 'preferred_focus_duration', 'preferred_break_duration', 'subscription_tier', 'created_at', 'updated_at']),
    ('subjects', ARRAY['id', 'user_id', 'name', 'color', 'icon', 'goal_minutes_per_week', 'total_seconds', 'created_at', 'updated_at']),
    ('focus_sessions', ARRAY['id', 'user_id', 'subject_id', 'start_time', 'end_time', 'duration_seconds', 'status', 'session_type', 'focus_mode', 'productivity_rating', 'notes', 'accomplishment', 'distractions', 'created_at']),
    ('study_goals', ARRAY['id', 'user_id', 'subject_id', 'goal_type', 'target_minutes', 'period_start', 'period_end', 'created_at']),
    ('achievements', ARRAY['id', 'title', 'description', 'icon', 'threshold', 'achievement_type']),
    ('user_achievements', ARRAY['id', 'user_id', 'achievement_id', 'earned_at']),
    ('daily_statistics', ARRAY['id', 'user_id', 'stat_date', 'total_seconds', 'sessions_completed', 'goal_achieved', 'created_at']),
    ('user_preferences', ARRAY['user_id', 'theme', 'haptics_enabled', 'notifications_enabled', 'keep_screen_awake', 'sound_enabled', 'selected_sound', 'sound_volume', 'updated_at'])
)
SELECT
  required.table_name,
  pg_catalog.to_regclass('public.' || required.table_name) IS NOT NULL AS table_exists,
  ARRAY(
    SELECT required_column.column_name
    FROM unnest(required.required_columns) AS required_column(column_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.columns AS actual
      WHERE actual.table_schema = 'public'
        AND actual.table_name = required.table_name
        AND actual.column_name = required_column.column_name
    )
  ) AS missing_columns
FROM required_tables AS required
ORDER BY required.table_name;

SELECT
  has_table_privilege('authenticated', 'public.daily_statistics', 'SELECT') AS authenticated_can_read_stats,
  has_table_privilege('authenticated', 'public.daily_statistics', 'INSERT') AS authenticated_can_insert_stats,
  has_table_privilege('authenticated', 'public.daily_statistics', 'UPDATE') AS authenticated_can_update_stats,
  has_table_privilege('authenticated', 'public.daily_statistics', 'DELETE') AS authenticated_can_delete_stats;

SELECT
  required.table_name,
  COALESCE(pg_class.relrowsecurity, false) AS rls_enabled,
  COUNT(DISTINCT pg_policy.oid) AS policy_count,
  COUNT(DISTINCT pg_constraint.oid) FILTER (WHERE pg_constraint.contype = 'p') AS primary_key_count,
  COUNT(DISTINCT pg_constraint.oid) FILTER (WHERE pg_constraint.contype = 'f') AS foreign_key_count,
  COUNT(DISTINCT pg_index.indexrelid) AS index_count
FROM (VALUES
  ('profiles'), ('subjects'), ('focus_sessions'), ('study_goals'),
  ('achievements'), ('user_achievements'), ('daily_statistics'), ('user_preferences')
) AS required(table_name)
LEFT JOIN pg_namespace ON pg_namespace.nspname = 'public'
LEFT JOIN pg_class ON pg_class.relnamespace = pg_namespace.oid
  AND pg_class.relname = required.table_name
LEFT JOIN pg_policy ON pg_policy.polrelid = pg_class.oid
LEFT JOIN pg_constraint ON pg_constraint.conrelid = pg_class.oid
LEFT JOIN pg_index ON pg_index.indrelid = pg_class.oid
GROUP BY required.table_name, pg_class.relrowsecurity
ORDER BY required.table_name;

SELECT
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger
    JOIN pg_catalog.pg_class AS table_class ON table_class.oid = trigger.tgrelid
    JOIN pg_catalog.pg_namespace AS table_schema ON table_schema.oid = table_class.relnamespace
    WHERE table_schema.nspname = 'auth'
      AND table_class.relname = 'users'
      AND trigger.tgname = 'on_auth_user_created'
      AND NOT trigger.tgisinternal
  ) AS auth_trigger_exists,
  pg_catalog.to_regprocedure('public.handle_new_user()') IS NOT NULL AS trigger_function_exists;

SELECT
  COUNT(*) AS achievement_seed_count
FROM public.achievements;

WITH required_achievements(id) AS (
  VALUES
    ('first_session'), ('hours_1'), ('sessions_5'), ('sessions_10'),
    ('deep_work_10'), ('daily_goal_1'), ('weekly_goal_1'),
    ('sessions_50'), ('sessions_100'), ('hours_5'), ('hours_10'),
    ('hours_50'), ('hours_100'), ('streak_7'), ('streak_30'),
    ('streak_100'), ('days_7'), ('days_30')
)
SELECT required.id AS missing_achievement_id
FROM required_achievements AS required
LEFT JOIN public.achievements AS achievement ON achievement.id = required.id
WHERE achievement.id IS NULL
ORDER BY required.id;

SELECT
  COUNT(*) FILTER (WHERE profile.id IS NULL) AS users_missing_profiles,
  COUNT(*) FILTER (WHERE preference.user_id IS NULL) AS profiles_missing_preferences
FROM auth.users AS auth_user
LEFT JOIN public.profiles AS profile ON profile.id = auth_user.id
LEFT JOIN public.user_preferences AS preference ON preference.user_id = auth_user.id;

WITH starters(name) AS (
  VALUES ('Mathematics'), ('Computer Science'), ('Reading'), ('Deep Work')
)
SELECT
  COUNT(*) FILTER (WHERE subject_count = 0) AS missing_default_subjects,
  COUNT(*) FILTER (WHERE subject_count > 1) AS duplicate_default_subjects
FROM (
  SELECT profile.id, starter.name, COUNT(subject.id) AS subject_count
  FROM public.profiles AS profile
  CROSS JOIN starters AS starter
  LEFT JOIN public.subjects AS subject
    ON subject.user_id = profile.id
    AND pg_catalog.lower(subject.name) = pg_catalog.lower(starter.name)
  GROUP BY profile.id, starter.name
) AS initialized_subjects;

NOTIFY pgrst, 'reload schema';
