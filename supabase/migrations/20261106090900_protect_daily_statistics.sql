BEGIN;

DROP POLICY IF EXISTS daily_statistics_insert_own ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_update_own ON public.daily_statistics;
DROP POLICY IF EXISTS daily_statistics_delete_own ON public.daily_statistics;
DROP POLICY IF EXISTS "User daily stats insert" ON public.daily_statistics;
DROP POLICY IF EXISTS "User daily stats update" ON public.daily_statistics;
DROP POLICY IF EXISTS "User daily stats delete" ON public.daily_statistics;

REVOKE INSERT, UPDATE, DELETE ON public.daily_statistics FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.daily_statistics TO authenticated;

COMMIT;
