-- Project Adaptive — Additive, Backward-Compatible PostgreSQL Migration
-- Preserves all existing tables and user records.
-- Authorization is strictly enforced by RLS (user_id = auth.uid()), never by persona selection.

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_persona_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_persona text NOT NULL DEFAULT 'student' CHECK (user_persona IN ('student', 'professional')),
  persona_subtype text NOT NULL DEFAULT 'college',
  active_focus_profile text NOT NULL DEFAULT 'study'
    CHECK (active_focus_profile IN ('study', 'exam_prep', 'work', 'deep_work', 'after_hours', 'night_lock', 'custom')),
  onboarding_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.adaptive_syllabus_nodes (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_id text NOT NULL,
  parent_id text,
  node_type text NOT NULL CHECK (node_type IN ('exam', 'subject', 'unit', 'chapter', 'topic', 'subtopic')),
  title text NOT NULL,
  order_index integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'not_started' CHECK (state IN ('not_started', 'learning', 'completed', 'revision_needed')),
  estimated_minutes integer NOT NULL DEFAULT 60,
  actual_minutes integer NOT NULL DEFAULT 0,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  confidence smallint NOT NULL DEFAULT 3 CHECK (confidence BETWEEN 1 AND 5),
  questions_solved integer NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  next_revision_due_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_adaptive_syllabus_user_exam
  ON public.adaptive_syllabus_nodes (user_id, exam_id);

CREATE TABLE IF NOT EXISTS public.adaptive_mock_exams (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_name text NOT NULL,
  taken_at date NOT NULL,
  total_marks numeric NOT NULL CHECK (total_marks >= 0),
  obtained_marks numeric NOT NULL,
  correct integer NOT NULL DEFAULT 0,
  incorrect integer NOT NULL DEFAULT 0,
  unattempted integer NOT NULL DEFAULT 0,
  time_taken_minutes integer NOT NULL DEFAULT 0,
  subject_scores jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_adaptive_mocks_user_date
  ON public.adaptive_mock_exams (user_id, taken_at DESC);

CREATE TABLE IF NOT EXISTS public.adaptive_mistakes (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_node_id text,
  subject_name text NOT NULL,
  category text NOT NULL CHECK (category IN ('conceptual', 'calculation', 'silly', 'time_pressure', 'interpretation', 'guessing', 'memory')),
  question_ref text NOT NULL DEFAULT '',
  summary text NOT NULL,
  correction_note text NOT NULL DEFAULT '',
  resolved boolean NOT NULL DEFAULT false,
  occurrences integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_adaptive_mistakes_user
  ON public.adaptive_mistakes (user_id, resolved);

CREATE TABLE IF NOT EXISTS public.adaptive_big_three (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  priority_date date NOT NULL,
  rank smallint NOT NULL CHECK (rank BETWEEN 1 AND 3),
  title text NOT NULL,
  linked_task_id text,
  project_id text,
  estimated_minutes integer NOT NULL DEFAULT 60,
  actual_minutes integer NOT NULL DEFAULT 0,
  completed boolean NOT NULL DEFAULT false,
  carried_forward_from date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, priority_date, rank)
);
CREATE INDEX IF NOT EXISTS idx_adaptive_big_three_user_date
  ON public.adaptive_big_three (user_id, priority_date DESC);

CREATE TABLE IF NOT EXISTS public.adaptive_clients (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  default_hourly_rate numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.adaptive_projects (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id text REFERENCES public.adaptive_clients(id) ON DELETE SET NULL,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#67CDB5',
  description text NOT NULL DEFAULT '',
  deadline date,
  estimated_hours numeric NOT NULL DEFAULT 0,
  billable_default boolean NOT NULL DEFAULT false,
  hourly_rate numeric,
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_adaptive_projects_user
  ON public.adaptive_projects (user_id, archived);

CREATE TABLE IF NOT EXISTS public.adaptive_time_entries (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id text REFERENCES public.adaptive_projects(id) ON DELETE SET NULL,
  client_id text REFERENCES public.adaptive_clients(id) ON DELETE SET NULL,
  task_title text NOT NULL,
  source_session_id text,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes >= 0),
  billable boolean NOT NULL DEFAULT false,
  hourly_rate numeric NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_adaptive_time_source_session
  ON public.adaptive_time_entries (user_id, source_session_id)
  WHERE source_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.adaptive_energy_checkins (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checkin_date date NOT NULL,
  hour_of_day smallint NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
  energy_level smallint NOT NULL CHECK (energy_level BETWEEN 1 AND 5),
  stress_level smallint CHECK (stress_level BETWEEN 1 AND 5),
  sleep_hours numeric CHECK (sleep_hours BETWEEN 0 AND 24),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.adaptive_report_sharing (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  recipient_label text NOT NULL DEFAULT '',
  share_focus_minutes boolean NOT NULL DEFAULT true,
  share_syllabus_progress boolean NOT NULL DEFAULT true,
  share_revision_count boolean NOT NULL DEFAULT true,
  share_mock_trends boolean NOT NULL DEFAULT false,
  -- Sensitive metrics strictly off by default
  share_sleep_checkins boolean NOT NULL DEFAULT false,
  share_stress_checkins boolean NOT NULL DEFAULT false,
  share_app_usage boolean NOT NULL DEFAULT false,
  share_private_notes boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS & strict owner-only policies
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_persona_preferences',
    'adaptive_syllabus_nodes',
    'adaptive_mock_exams',
    'adaptive_mistakes',
    'adaptive_big_three',
    'adaptive_clients',
    'adaptive_projects',
    'adaptive_time_entries',
    'adaptive_energy_checkins',
    'adaptive_report_sharing'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM public, anon', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
    EXECUTE format('DROP POLICY IF EXISTS adaptive_owner ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY adaptive_owner ON public.%I FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      tbl
    );
  END LOOP;
END $$;

COMMIT;
