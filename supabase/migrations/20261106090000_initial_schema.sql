BEGIN;

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  avatar_url TEXT,
  daily_goal_minutes INT NOT NULL DEFAULT 120 CHECK (daily_goal_minutes > 0),
  weekly_goal_minutes INT NOT NULL DEFAULT 600 CHECK (weekly_goal_minutes > 0),
  preferred_focus_duration INT NOT NULL DEFAULT 25 CHECK (preferred_focus_duration > 0),
  preferred_break_duration INT NOT NULL DEFAULT 5 CHECK (preferred_break_duration > 0),
  subscription_tier TEXT NOT NULL DEFAULT 'free' CHECK (subscription_tier IN ('free', 'premium')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4A7C59',
  icon TEXT,
  goal_minutes_per_week INT NOT NULL DEFAULT 0 CHECK (goal_minutes_per_week >= 0),
  total_seconds INT NOT NULL DEFAULT 0 CHECK (total_seconds >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.focus_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  duration_seconds INT NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('active', 'completed', 'cancelled', 'interrupted')),
  session_type TEXT NOT NULL DEFAULT 'focus'
    CHECK (session_type IN ('focus', 'break', 'deep_work', 'short_focus')),
  focus_mode TEXT NOT NULL DEFAULT 'pomodoro',
  productivity_rating INT CHECK (productivity_rating BETWEEN 1 AND 5),
  notes TEXT,
  accomplishment TEXT,
  distractions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  goal_type TEXT NOT NULL CHECK (goal_type IN ('daily', 'weekly', 'monthly', 'subject')),
  target_minutes INT NOT NULL CHECK (target_minutes > 0),
  period_start DATE,
  period_end DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (period_start IS NULL OR period_end IS NULL OR period_start <= period_end)
);

CREATE TABLE IF NOT EXISTS public.achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  threshold INT NOT NULL CHECK (threshold > 0),
  achievement_type TEXT NOT NULL CHECK (achievement_type IN ('sessions', 'hours', 'streak', 'days'))
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.achievements(id) ON DELETE RESTRICT,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.daily_statistics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  stat_date DATE NOT NULL,
  total_seconds INT NOT NULL DEFAULT 0 CHECK (total_seconds >= 0),
  sessions_completed INT NOT NULL DEFAULT 0 CHECK (sessions_completed >= 0),
  goal_achieved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, stat_date)
);

CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  haptics_enabled BOOLEAN NOT NULL DEFAULT true,
  notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  keep_screen_awake BOOLEAN NOT NULL DEFAULT true,
  sound_enabled BOOLEAN NOT NULL DEFAULT false,
  selected_sound TEXT NOT NULL DEFAULT 'rain'
    CHECK (selected_sound IN ('rain', 'forest', 'white_noise', 'brown_noise', 'fireplace', 'ocean')),
  sound_volume DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (sound_volume BETWEEN 0 AND 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
