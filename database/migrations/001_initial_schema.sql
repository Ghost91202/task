-- Deprecated pre-Supabase-CLI migration retained for reference only.
-- Apply the ordered migrations in supabase/migrations/ instead.
-- ====================================================================
-- ====================================================================
-- Minimalist Focus Application - PostgreSQL / Supabase Initial Schema
-- ====================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  avatar_url TEXT,
  daily_goal_minutes INT NOT NULL DEFAULT 120,
  weekly_goal_minutes INT NOT NULL DEFAULT 600,
  preferred_focus_duration INT NOT NULL DEFAULT 25,
  preferred_break_duration INT NOT NULL DEFAULT 5,
  subscription_tier TEXT NOT NULL DEFAULT 'free' CHECK (subscription_tier IN ('free', 'premium')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. SUBJECTS TABLE
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4A7C59',
  icon TEXT,
  goal_minutes_per_week INT NOT NULL DEFAULT 0,
  total_seconds INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. FOCUS SESSIONS TABLE
CREATE TABLE IF NOT EXISTS public.focus_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  duration_seconds INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('active', 'completed', 'cancelled', 'interrupted')),
  session_type TEXT NOT NULL DEFAULT 'focus' CHECK (session_type IN ('focus', 'break', 'deep_work', 'short_focus')),
  focus_mode TEXT NOT NULL DEFAULT 'pomodoro',
  productivity_rating INT CHECK (productivity_rating BETWEEN 1 AND 5),
  notes TEXT,
  accomplishment TEXT,
  distractions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. STUDY GOALS TABLE
CREATE TABLE IF NOT EXISTS public.study_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  goal_type TEXT NOT NULL CHECK (goal_type IN ('daily', 'weekly', 'monthly', 'subject')),
  target_minutes INT NOT NULL,
  period_start DATE,
  period_end DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ACHIEVEMENTS TABLE (System Master)
CREATE TABLE IF NOT EXISTS public.achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  threshold INT NOT NULL,
  achievement_type TEXT NOT NULL
);

-- 6. USER ACHIEVEMENTS TABLE
CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, achievement_id)
);

-- 7. DAILY STATISTICS TABLE
CREATE TABLE IF NOT EXISTS public.daily_statistics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stat_date DATE NOT NULL,
  total_seconds INT NOT NULL DEFAULT 0,
  sessions_completed INT NOT NULL DEFAULT 0,
  goal_achieved BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, stat_date)
);

-- 8. USER PREFERENCES TABLE
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'system',
  haptics_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  keep_screen_awake BOOLEAN NOT NULL DEFAULT TRUE,
  sound_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  selected_sound TEXT NOT NULL DEFAULT 'rain',
  sound_volume FLOAT NOT NULL DEFAULT 0.5,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES FOR HIGH QUERY EFFICIENCY
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON public.focus_sessions(user_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_subject ON public.focus_sessions(subject_id);
CREATE INDEX IF NOT EXISTS idx_subjects_user ON public.subjects(user_id);
CREATE INDEX IF NOT EXISTS idx_stats_user_date ON public.daily_statistics(user_id, stat_date DESC);
CREATE INDEX IF NOT EXISTS idx_goals_user ON public.study_goals(user_id);
CREATE INDEX IF NOT EXISTS idx_user_achievements ON public.user_achievements(user_id);

-- ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can view and update their own profile
CREATE POLICY "Users can read own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- Subjects: User isolation
CREATE POLICY "User subjects select" ON public.subjects FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User subjects insert" ON public.subjects FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "User subjects update" ON public.subjects FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "User subjects delete" ON public.subjects FOR DELETE USING (auth.uid() = user_id);

-- Sessions: User isolation
CREATE POLICY "User sessions select" ON public.focus_sessions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User sessions insert" ON public.focus_sessions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "User sessions update" ON public.focus_sessions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "User sessions delete" ON public.focus_sessions FOR DELETE USING (auth.uid() = user_id);

-- Goals: User isolation
CREATE POLICY "User goals select" ON public.study_goals FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User goals insert" ON public.study_goals FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "User goals update" ON public.study_goals FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "User goals delete" ON public.study_goals FOR DELETE USING (auth.uid() = user_id);

-- Achievements: Public read for achievements catalog
CREATE POLICY "Achievements are viewable by everyone" ON public.achievements FOR SELECT USING (true);

-- User achievements: User isolation
CREATE POLICY "User achievements select" ON public.user_achievements FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User achievements insert" ON public.user_achievements FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Daily stats: User isolation
CREATE POLICY "User daily stats select" ON public.daily_statistics FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User daily stats insert" ON public.daily_statistics FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "User daily stats update" ON public.daily_statistics FOR UPDATE USING (auth.uid() = user_id);

-- Preferences: User isolation
CREATE POLICY "User preferences select" ON public.user_preferences FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "User preferences insert" ON public.user_preferences FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "User preferences update" ON public.user_preferences FOR UPDATE USING (auth.uid() = user_id);

-- Automatic Profile Creation Trigger on Sign-Up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, daily_goal_minutes, weekly_goal_minutes)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    120,
    600
  );

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id);

  -- Insert default starter subjects
  INSERT INTO public.subjects (user_id, name, color, icon) VALUES
    (NEW.id, 'Mathematics', '#3B82F6', '📐'),
    (NEW.id, 'Computer Science', '#8B5CF6', '💻'),
    (NEW.id, 'Reading', '#10B981', '📖'),
    (NEW.id, 'Deep Work', '#4A7C59', '🔥');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
