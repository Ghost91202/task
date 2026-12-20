BEGIN;
CREATE TABLE IF NOT EXISTS public.focus_metric_consent (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  metric text NOT NULL CHECK(metric IN ('today','week','month','sessions','presence')),
  audience text NOT NULL DEFAULT 'private' CHECK(audience IN ('private','friends','room','public')),
  PRIMARY KEY(user_id,metric)
);
ALTER TABLE public.focus_metric_consent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.focus_metric_consent FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.focus_metric_consent TO authenticated;
DROP POLICY IF EXISTS focus_owner ON public.focus_metric_consent;
CREATE POLICY focus_owner ON public.focus_metric_consent FOR ALL TO authenticated
USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());

-- Server-side filtering. Private events, application names and allowance reasons never leave Android.
CREATE OR REPLACE FUNCTION public.focus_profile_summary(target uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  viewer uuid := auth.uid();
  result jsonb := '{}'::jsonb;
  allowed text[];
  today timestamptz := date_trunc('day',now(),'UTC');
  monday timestamptz := date_trunc('week',now(),'UTC');
  month_start timestamptz := date_trunc('month',now(),'UTC');
  live jsonb;
  stats jsonb;
BEGIN
  IF viewer IS NULL OR target IS NULL OR public.is_blocked_either(viewer,target) THEN RETURN result; END IF;
  IF NOT EXISTS (SELECT FROM public.profiles p WHERE p.id=target AND
      (viewer=target OR (NOT p.is_minor AND (NOT p.is_private OR public.is_following(viewer,target))))) THEN RETURN result; END IF;
  SELECT array_agg(c.metric) INTO allowed FROM public.focus_metric_consent c
  WHERE c.user_id=target AND c.audience<>'private' AND
    (viewer=target OR c.audience='public' OR (c.audience='friends' AND public.are_friends(viewer,target))
     OR (c.audience='room' AND EXISTS (
        SELECT FROM public.focus_room_members a JOIN public.focus_room_members b ON a.room_id=b.room_id
        WHERE a.user_id=viewer AND b.user_id=target AND least(a.last_seen_at,b.last_seen_at)>now()-interval '2 minutes')));
  IF allowed IS NULL THEN RETURN result; END IF;
  IF 'presence'=ANY(allowed) THEN
    live := public.get_visible_study_status(target);
    IF live->>'preset' IN ('studying','deep_work','exam_prep') AND
       (live->>'expires_at')::timestamptz>now() THEN
      result:=jsonb_build_object('presence',least((live->>'expires_at')::timestamptz,now()+interval '90 seconds'));
    END IF;
  END IF;
  IF allowed && ARRAY['today','week','month','sessions'] THEN
    WITH valid AS (
      SELECT start_time,least(duration_seconds,extract(epoch from (end_time-start_time))::int) AS seconds
      FROM public.focus_sessions WHERE user_id=target AND start_time>=least(monday,month_start)
      AND status='completed' AND session_type<>'break' AND duration_seconds BETWEEN 60 AND 86400
      AND end_time<=now() AND end_time>=start_time+interval '1 minute' AND end_time<=start_time+interval '1 day'
    )
    SELECT jsonb_strip_nulls(jsonb_build_object(
      'today',CASE WHEN 'today'=ANY(allowed) THEN sum(seconds) FILTER (WHERE start_time>=today)/60 END,
      'week',CASE WHEN 'week'=ANY(allowed) THEN sum(seconds) FILTER (WHERE start_time>=monday)/60 END,
      'month',CASE WHEN 'month'=ANY(allowed) THEN sum(seconds) FILTER (WHERE start_time>=month_start)/60 END,
      'sessions',CASE WHEN 'sessions'=ANY(allowed) THEN nullif(count(*) FILTER (WHERE start_time>=month_start),0) END
    )) INTO stats FROM valid;
    result:=result || stats;
  END IF;
  RETURN result;
END
$$;
REVOKE ALL ON FUNCTION public.focus_profile_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.focus_profile_summary(uuid) TO authenticated;
COMMIT;
