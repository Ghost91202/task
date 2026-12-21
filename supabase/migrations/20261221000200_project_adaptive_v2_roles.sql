-- Project Adaptive 2.0 — Additive Role Intelligence & Hybrid Task Migration
-- Zero destructive DDL. Preserves all existing tables and user data.
-- Strict Row-Level Security (user_id = auth.uid()), independent of persona or job role.

BEGIN;

ALTER TABLE IF EXISTS public.user_persona_preferences
  ADD COLUMN IF NOT EXISTS job_role text NOT NULL DEFAULT 'software_developer',
  ADD COLUMN IF NOT EXISTS custom_role_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS work_style text NOT NULL DEFAULT 'deep_blocks'
    CHECK (work_style IN ('deep_blocks', 'balanced', 'collaborative')),
  ADD COLUMN IF NOT EXISTS secondary_interests jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.adaptive_work_tasks (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id text REFERENCES public.adaptive_projects(id) ON DELETE SET NULL,
  title text NOT NULL,
  task_type_id text NOT NULL DEFAULT 'task',
  kanban_status text NOT NULL DEFAULT 'todo'
    CHECK (kanban_status IN ('backlog', 'todo', 'in_progress', 'review', 'done', 'blocked', 'cancelled')),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  due_date date,
  due_time time,
  estimated_minutes integer NOT NULL DEFAULT 45 CHECK (estimated_minutes >= 0),
  actual_minutes integer NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
  notes text NOT NULL DEFAULT '',
  custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  labels jsonb NOT NULL DEFAULT '[]'::jsonb,
  recurrence text CHECK (recurrence IS NULL OR recurrence IN ('daily', 'weekly', 'monthly')),
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_adaptive_work_tasks_user_status
  ON public.adaptive_work_tasks (user_id, kanban_status, archived);

CREATE INDEX IF NOT EXISTS idx_adaptive_work_tasks_project
  ON public.adaptive_work_tasks (user_id, project_id);

ALTER TABLE public.adaptive_work_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.adaptive_work_tasks FROM public, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.adaptive_work_tasks TO authenticated;
DROP POLICY IF EXISTS adaptive_work_tasks_owner ON public.adaptive_work_tasks;
CREATE POLICY adaptive_work_tasks_owner ON public.adaptive_work_tasks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMIT;
