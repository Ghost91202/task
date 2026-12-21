-- Project Horizon 1.0 — Additive Multi-Horizon Planning Schema
-- Separates:
--   - horizon_objectives (annual -> quarterly -> monthly -> weekly)
--   - horizon_tasks (single canonical record even for multi-day/long-term/recurring tasks)
--   - horizon_focus_blocks (planned execution blocks; completing a block never completes the task)
-- Strict Row-Level Security (user_id = auth.uid()).

BEGIN;

CREATE TABLE IF NOT EXISTS public.horizon_objectives (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  horizon text NOT NULL CHECK (horizon IN ('year', 'quarter', 'month', 'week')),
  parent_id text REFERENCES public.horizon_objectives(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date),
  target_focus_minutes integer NOT NULL DEFAULT 0 CHECK (target_focus_minutes >= 0),
  manual_progress_percent smallint CHECK (manual_progress_percent IS NULL OR manual_progress_percent BETWEEN 0 AND 100),
  persona text NOT NULL DEFAULT 'student' CHECK (persona IN ('student', 'professional')),
  project_or_subject_id text,
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_horizon_objectives_user_dates
  ON public.horizon_objectives (user_id, start_date, end_date);

CREATE TABLE IF NOT EXISTS public.horizon_tasks (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  persona text NOT NULL DEFAULT 'student' CHECK (persona IN ('student', 'professional')),
  project_or_subject_id text,
  parent_objective_id text REFERENCES public.horizon_objectives(id) ON DELETE SET NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  schedule_type text NOT NULL DEFAULT 'single_day'
    CHECK (schedule_type IN ('single_day', 'multi_day', 'specific_dates', 'recurring', 'long_term', 'flexible')),
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date),
  specific_dates jsonb NOT NULL DEFAULT '[]'::jsonb,
  recurrence jsonb,
  recurrence_exceptions jsonb NOT NULL DEFAULT '[]'::jsonb,
  scheduling_strategy text NOT NULL DEFAULT 'balanced'
    CHECK (scheduling_strategy IN ('balanced', 'deadline_first', 'front_loaded', 'availability_aware', 'manual')),
  working_days jsonb NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
  estimated_minutes integer NOT NULL DEFAULT 60 CHECK (estimated_minutes >= 0),
  actual_minutes integer NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
  min_session_minutes integer NOT NULL DEFAULT 25 CHECK (min_session_minutes >= 5),
  max_session_minutes integer NOT NULL DEFAULT 120 CHECK (max_session_minutes >= min_session_minutes),
  completion_mode text NOT NULL DEFAULT 'manual'
    CHECK (completion_mode IN ('manual', 'checklist', 'milestones', 'quantity', 'time_target')),
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  labels jsonb NOT NULL DEFAULT '[]'::jsonb,
  shield_profile_id text,
  completed boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_horizon_tasks_user_range
  ON public.horizon_tasks (user_id, start_date, end_date)
  WHERE archived = false;

CREATE TABLE IF NOT EXISTS public.horizon_focus_blocks (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  task_id text NOT NULL REFERENCES public.horizon_tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  block_date date NOT NULL,
  start_time time,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  locked boolean NOT NULL DEFAULT false,
  completed boolean NOT NULL DEFAULT false,
  missed boolean NOT NULL DEFAULT false,
  skipped boolean NOT NULL DEFAULT false,
  actual_minutes_logged integer NOT NULL DEFAULT 0 CHECK (actual_minutes_logged >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_horizon_blocks_user_date
  ON public.horizon_focus_blocks (user_id, block_date);

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['horizon_objectives', 'horizon_tasks', 'horizon_focus_blocks']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM public, anon', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
    EXECUTE format('DROP POLICY IF EXISTS horizon_owner ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY horizon_owner ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      tbl
    );
  END LOOP;
END $$;

COMMIT;
