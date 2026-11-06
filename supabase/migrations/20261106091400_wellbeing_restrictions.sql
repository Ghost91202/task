BEGIN;

CREATE TABLE IF NOT EXISTS public.app_restrictions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  package_name TEXT NOT NULL CHECK (length(package_name) BETWEEN 1 AND 255),
  label TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('social', 'games', 'entertainment', 'custom')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  daily_limit_minutes INTEGER CHECK (daily_limit_minutes IS NULL OR daily_limit_minutes > 0),
  temporary_until BIGINT,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, package_name)
);

CREATE TABLE IF NOT EXISTS public.restriction_schedules (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_time TEXT NOT NULL CHECK (start_time ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time TEXT NOT NULL CHECK (end_time ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'),
  days SMALLINT[] NOT NULL DEFAULT '{}',
  package_names TEXT[] NOT NULL DEFAULT '{}',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_restrictions_user_updated
  ON public.app_restrictions(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_restriction_schedules_user_updated
  ON public.restriction_schedules(user_id, updated_at DESC);

ALTER TABLE public.app_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restriction_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_restrictions_select_own ON public.app_restrictions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY app_restrictions_insert_own ON public.app_restrictions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY app_restrictions_update_own ON public.app_restrictions
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY app_restrictions_delete_own ON public.app_restrictions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY restriction_schedules_select_own ON public.restriction_schedules
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY restriction_schedules_insert_own ON public.restriction_schedules
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY restriction_schedules_update_own ON public.restriction_schedules
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY restriction_schedules_delete_own ON public.restriction_schedules
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_restrictions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restriction_schedules TO authenticated;
REVOKE ALL ON public.app_restrictions, public.restriction_schedules FROM anon;

COMMIT;
