-- Run in an isolated PostgreSQL test project after applying migrations.
-- Requires two non-minor public fixture profiles that have no blocks between them.
-- No writes survive the transaction.
BEGIN;
DO $$
DECLARE
  a uuid;
  b uuid;
BEGIN
  SELECT x.id, y.id INTO a,b FROM public.profiles x CROSS JOIN public.profiles y
    WHERE x.id<>y.id AND NOT x.is_private AND NOT y.is_private AND NOT x.is_minor AND NOT y.is_minor
    AND NOT public.is_blocked_either(x.id,y.id) LIMIT 1;
  IF a IS NULL THEN RAISE EXCEPTION 'Two test profiles required'; END IF;
  PERFORM set_config('fixture.owner', a::text,true);
  PERFORM set_config('fixture.viewer', b::text,true);
  IF has_table_privilege('anon','public.focus_metric_consent','SELECT')
     OR has_function_privilege('anon','public.focus_profile_summary(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Anonymous privileges'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  a uuid := current_setting('fixture.owner')::uuid;
  b uuid := current_setting('fixture.viewer')::uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  DELETE FROM public.focus_metric_consent WHERE user_id=a;
  INSERT INTO public.focus_metric_consent(user_id,metric) VALUES(a,'today');
  IF NOT EXISTS (SELECT FROM public.focus_metric_consent WHERE user_id=a AND audience='private')
    THEN RAISE EXCEPTION 'Owner or default error'; END IF;
  BEGIN
    UPDATE public.focus_metric_consent SET user_id=b WHERE user_id=a;
    RAISE EXCEPTION 'Owner reassignment allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claim.sub',b::text,true);
  IF EXISTS(SELECT FROM public.focus_metric_consent WHERE user_id=a)
     OR public.focus_profile_summary(a) IS DISTINCT FROM '{}'::jsonb
  THEN RAISE EXCEPTION 'Private fields visible'; END IF;
  DELETE FROM public.focus_metric_consent WHERE user_id=a;
  IF FOUND THEN RAISE EXCEPTION 'Unauthorized delete'; END IF;
  BEGIN
    INSERT INTO public.focus_metric_consent(user_id,metric,audience) VALUES(a,'week','public');
    RAISE EXCEPTION 'Unauthorized grant';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
