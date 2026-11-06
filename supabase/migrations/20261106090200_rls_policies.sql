BEGIN;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "User subjects select" ON public.subjects;
DROP POLICY IF EXISTS "User subjects insert" ON public.subjects;
DROP POLICY IF EXISTS "User subjects update" ON public.subjects;
DROP POLICY IF EXISTS "User subjects delete" ON public.subjects;
DROP POLICY IF EXISTS subjects_select_own ON public.subjects;
DROP POLICY IF EXISTS subjects_insert_own ON public.subjects;
DROP POLICY IF EXISTS subjects_update_own ON public.subjects;
DROP POLICY IF EXISTS subjects_delete_own ON public.subjects;
CREATE POLICY subjects_select_own ON public.subjects
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY subjects_insert_own ON public.subjects
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY subjects_update_own ON public.subjects
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY subjects_delete_own ON public.subjects
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "User sessions select" ON public.focus_sessions;
DROP POLICY IF EXISTS "User sessions insert" ON public.focus_sessions;
DROP POLICY IF EXISTS "User sessions update" ON public.focus_sessions;
DROP POLICY IF EXISTS "User sessions delete" ON public.focus_sessions;
DROP POLICY IF EXISTS focus_sessions_select_own ON public.focus_sessions;
DROP POLICY IF EXISTS focus_sessions_insert_own ON public.focus_sessions;
DROP POLICY IF EXISTS focus_sessions_update_own ON public.focus_sessions;
DROP POLICY IF EXISTS focus_sessions_delete_own ON public.focus_sessions;
CREATE POLICY focus_sessions_select_own ON public.focus_sessions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY focus_sessions_insert_own ON public.focus_sessions
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (subject_id IS NULL OR EXISTS (
      SELECT 1 FROM public.subjects AS s
      WHERE s.id = focus_sessions.subject_id AND s.user_id = (SELECT auth.uid())
    ))
  );
CREATE POLICY focus_sessions_update_own ON public.focus_sessions
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (subject_id IS NULL OR EXISTS (
      SELECT 1 FROM public.subjects AS s
      WHERE s.id = focus_sessions.subject_id AND s.user_id = (SELECT auth.uid())
    ))
  );
CREATE POLICY focus_sessions_delete_own ON public.focus_sessions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "User goals select" ON public.study_goals;
DROP POLICY IF EXISTS "User goals insert" ON public.study_goals;
DROP POLICY IF EXISTS "User goals update" ON public.study_goals;
DROP POLICY IF EXISTS "User goals delete" ON public.study_goals;
DROP POLICY IF EXISTS study_goals_select_own ON public.study_goals;
DROP POLICY IF EXISTS study_goals_insert_own ON public.study_goals;
DROP POLICY IF EXISTS study_goals_update_own ON public.study_goals;
DROP POLICY IF EXISTS study_goals_delete_own ON public.study_goals;
CREATE POLICY study_goals_select_own ON public.study_goals
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY study_goals_insert_own ON public.study_goals
  FOR INSERT TO authenticated WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (subject_id IS NULL OR EXISTS (
      SELECT 1 FROM public.subjects AS s
      WHERE s.id = study_goals.subject_id AND s.user_id = (SELECT auth.uid())
    ))
  );
CREATE POLICY study_goals_update_own ON public.study_goals
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (subject_id IS NULL OR EXISTS (
      SELECT 1 FROM public.subjects AS s
      WHERE s.id = study_goals.subject_id AND s.user_id = (SELECT auth.uid())
    ))
  );
CREATE POLICY study_goals_delete_own ON public.study_goals
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Achievements are viewable by everyone" ON public.achievements;
DROP POLICY IF EXISTS achievements_read_authenticated ON public.achievements;
CREATE POLICY achievements_read_authenticated ON public.achievements
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "User achievements select" ON public.user_achievements;
DROP POLICY IF EXISTS "User achievements insert" ON public.user_achievements;
DROP POLICY IF EXISTS user_achievements_select_own ON public.user_achievements;
DROP POLICY IF EXISTS user_achievements_insert_own ON public.user_achievements;
CREATE POLICY user_achievements_select_own ON public.user_achievements
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "User daily stats select" ON public.daily_statistics;
DROP POLICY IF EXISTS "User daily stats insert" ON public.daily_statistics;
DROP POLICY IF EXISTS "User daily stats update" ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_select_own ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_insert_own ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_update_own ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_delete_own ON public.daily_statistics;
CREATE POLICY daily_statistics_select_own ON public.daily_statistics
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY daily_statistics_insert_own ON public.daily_statistics
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY daily_statistics_update_own ON public.daily_statistics
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY daily_statistics_delete_own ON public.daily_statistics
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "User preferences select" ON public.user_preferences;
DROP POLICY IF EXISTS "User preferences insert" ON public.user_preferences;
DROP POLICY IF EXISTS "User preferences update" ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_select_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_insert_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_update_own ON public.user_preferences;
DROP POLICY IF EXISTS user_preferences_delete_own ON public.user_preferences;
CREATE POLICY user_preferences_select_own ON public.user_preferences
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY user_preferences_insert_own ON public.user_preferences
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY user_preferences_update_own ON public.user_preferences
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY user_preferences_delete_own ON public.user_preferences
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subjects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.focus_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_goals TO authenticated;
GRANT SELECT ON public.achievements TO authenticated;
GRANT SELECT ON public.user_achievements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_statistics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_preferences TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.achievements FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_achievements FROM anon, authenticated;

COMMIT;
