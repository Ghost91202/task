BEGIN;
CREATE OR REPLACE FUNCTION public.check_username_availability(p_username TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := lower(trim(coalesce(p_username, '')));
  v_reserved TEXT[] := ARRAY[
    'admin','administrator','root','support','system','focus','moderator','official','help','api','app',
    'guest','null','undefined','settings','profile','community','learn','insights','home'
  ];
BEGIN
  IF char_length(v_clean) < 3 OR char_length(v_clean) > 24 THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'Username must be 3 to 24 characters.');
  END IF;
  IF v_clean !~ '^[a-z0-9._]+$' OR v_clean LIKE '.%' OR v_clean LIKE '%.' OR strpos(v_clean,'..')>0 THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'Use only letters, numbers, periods, or underscores.');
  END IF;
  IF v_clean = ANY(v_reserved) THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'That username is reserved.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = v_clean AND id IS DISTINCT FROM auth.uid()
  ) THEN
    RETURN jsonb_build_object('valid', true, 'available', false, 'reason', 'Username is already taken.');
  END IF;
  RETURN jsonb_build_object('valid', true, 'available', true, 'reason', 'Available');
END;
$$;
CREATE OR REPLACE FUNCTION public.claim_username(p_username TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := lower(trim(coalesce(p_username, '')));
  v_check JSONB;
  v_current_username TEXT;
  v_last_changed TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_check := public.check_username_availability(v_clean);
  IF NOT COALESCE((v_check ->> 'valid')::boolean, false) OR NOT COALESCE((v_check ->> 'available')::boolean, false) THEN
    RAISE EXCEPTION '%', COALESCE(v_check ->> 'reason', 'Invalid username');
  END IF;
  SELECT username, username_changed_at INTO v_current_username, v_last_changed
  FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF v_current_username = v_clean THEN RETURN v_clean; END IF;
  IF v_current_username IS NOT NULL AND lower(v_current_username) <> v_clean
     AND v_last_changed IS NOT NULL AND v_last_changed > now() - interval '14 days' THEN
    RAISE EXCEPTION 'Usernames can only be changed once every 14 days.';
  END IF;
  UPDATE public.profiles
  SET username = v_clean, username_changed_at = now(), updated_at = now()
  WHERE id = v_uid;
  RETURN v_clean;
END;
$$;
CREATE OR REPLACE FUNCTION public.profile_projection(p_target_id uuid,p_username text,p_preview boolean)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := CASE WHEN p_preview THEN NULL ELSE auth.uid() END;
  v_target public.profiles%ROWTYPE;
  v_vis public.profile_visibility_settings%ROWTYPE;
  v_is_self BOOLEAN := false;
  v_is_follower BOOLEAN := false;
  v_is_friend BOOLEAN := false;
  v_total_seconds BIGINT := 0;
  v_total_xp BIGINT := 0;
  v_follower_count INT := 0;
  v_following_count INT := 0;
  v_achievements JSONB := '[]'::jsonb;
  v_subjects JSONB := '[]'::jsonb;
BEGIN
  IF p_target_id IS NOT NULL THEN
    SELECT * INTO v_target FROM public.profiles WHERE id = p_target_id;
  ELSIF p_username IS NOT NULL THEN
    SELECT * INTO v_target FROM public.profiles WHERE lower(username) = lower(trim(p_username));
  END IF;

  IF v_target.id IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_uid IS NOT NULL AND v_uid <> v_target.id AND public.is_blocked_either(v_uid, v_target.id) THEN
    RETURN NULL;
  END IF;

  v_is_self := (v_uid IS NOT NULL AND v_uid = v_target.id);
  IF v_uid IS NOT NULL AND NOT v_is_self THEN
    v_is_follower := public.is_following(v_uid, v_target.id);
    v_is_friend := public.are_friends(v_uid, v_target.id);
  END IF;

  IF p_preview AND v_target.id IS DISTINCT FROM auth.uid() THEN RETURN NULL; END IF;
  IF v_target.is_private AND NOT(v_is_self OR v_is_friend OR v_is_follower) THEN
    RETURN jsonb_build_object('id',v_target.id,'username',v_target.username,'display_name',v_target.display_name,
      'avatar_url',v_target.avatar_url,'is_private',true,'is_self',false,'is_following',false,'is_friend',false,
      'interests','[]'::jsonb,'subjects','[]'::jsonb,'achievements','[]'::jsonb,'total_focus_minutes',null,
      'total_xp',null,'level',null,'following_count',null,'followers_count',null);
  END IF;
  SELECT * INTO v_vis FROM public.profile_visibility_settings WHERE user_id = v_target.id;

  -- Helper checks inlined via CASE expressions below
  SELECT COALESCE(SUM(duration_seconds), 0)::bigint INTO v_total_seconds
  FROM public.focus_sessions
  WHERE user_id = v_target.id AND status = 'completed' AND session_type <> 'break';

  SELECT COALESCE(SUM(GREATEST(0, amount)), 0)::bigint INTO v_total_xp
  FROM public.xp_events WHERE user_id = v_target.id;

  SELECT COUNT(*)::int INTO v_follower_count FROM public.follows WHERE following_id = v_target.id;
  SELECT COUNT(*)::int INTO v_following_count FROM public.follows WHERE follower_id = v_target.id;

  IF v_is_self OR COALESCE(v_vis.achievements_visibility, 'everyone') = 'everyone'
     OR (v_vis.achievements_visibility = 'followers' AND v_is_follower)
     OR (v_vis.achievements_visibility = 'friends' AND v_is_friend) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('achievement_id', ua.achievement_id, 'earned_at', ua.earned_at)), '[]'::jsonb)
    INTO v_achievements
    FROM public.user_achievements ua
    WHERE ua.user_id = v_target.id;
  END IF;

  IF v_is_self OR COALESCE(v_vis.subjects_visibility, 'followers') = 'everyone'
     OR (v_vis.subjects_visibility = 'followers' AND v_is_follower)
     OR (v_vis.subjects_visibility = 'friends' AND v_is_friend) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'icon', s.icon, 'color', s.color)), '[]'::jsonb)
    INTO v_subjects
    FROM public.subjects s
    WHERE s.user_id = v_target.id AND COALESCE(s.is_archived, false) = false;
  END IF;

  RETURN jsonb_build_object(
    'id', v_target.id,
    'username', v_target.username,
    'display_name', v_target.display_name,
    'avatar_url', v_target.avatar_url,
    'cover_url', v_target.cover_url,
    'is_private', v_target.is_private,
    'interests', v_target.interests,
    'is_self', v_is_self,
    'is_following', v_is_follower,
    'is_friend', v_is_friend,
    'bio', CASE
      WHEN v_is_self OR COALESCE(v_vis.bio_visibility, 'everyone') = 'everyone'
        OR (v_vis.bio_visibility = 'followers' AND v_is_follower)
        OR (v_vis.bio_visibility = 'friends' AND v_is_friend)
      THEN v_target.bio ELSE NULL END,
    'city', CASE
      WHEN v_is_self OR COALESCE(v_vis.location_visibility, 'only_me') = 'everyone'
        OR (v_vis.location_visibility = 'followers' AND v_is_follower)
        OR (v_vis.location_visibility = 'friends' AND v_is_friend)
      THEN v_target.city ELSE NULL END,
    'country', CASE
      WHEN v_is_self OR COALESCE(v_vis.location_visibility, 'only_me') = 'everyone'
        OR (v_vis.location_visibility = 'followers' AND v_is_follower)
        OR (v_vis.location_visibility = 'friends' AND v_is_friend)
      THEN v_target.country ELSE NULL END,
    'education', CASE
      WHEN v_is_self OR COALESCE(v_vis.education_visibility, 'followers') = 'everyone'
        OR (v_vis.education_visibility = 'followers' AND v_is_follower)
        OR (v_vis.education_visibility = 'friends' AND v_is_friend)
      THEN v_target.education ELSE NULL END,
    'total_focus_minutes', CASE
      WHEN v_is_self OR COALESCE(v_vis.focus_duration_visibility, 'followers') = 'everyone'
        OR (v_vis.focus_duration_visibility = 'followers' AND v_is_follower)
        OR (v_vis.focus_duration_visibility = 'friends' AND v_is_friend)
      THEN ROUND(v_total_seconds / 60.0) ELSE NULL END,
    'level', CASE
      WHEN v_is_self OR COALESCE(v_vis.level_xp_visibility, 'everyone') = 'everyone'
        OR (v_vis.level_xp_visibility = 'followers' AND v_is_follower)
        OR (v_vis.level_xp_visibility = 'friends' AND v_is_friend)
      THEN (FLOOR(v_total_xp / 500.0)::int + 1) ELSE NULL END,
    'total_xp', CASE
      WHEN v_is_self OR COALESCE(v_vis.level_xp_visibility, 'everyone') = 'everyone'
        OR (v_vis.level_xp_visibility = 'followers' AND v_is_follower)
        OR (v_vis.level_xp_visibility = 'friends' AND v_is_friend)
      THEN v_total_xp ELSE NULL END,
    'followers_count', CASE
      WHEN v_is_self OR COALESCE(v_vis.followers_visibility, 'followers') = 'everyone'
        OR (v_vis.followers_visibility = 'followers' AND v_is_follower)
        OR (v_vis.followers_visibility = 'friends' AND v_is_friend)
      THEN v_follower_count ELSE NULL END,
    'following_count', CASE
      WHEN v_is_self OR COALESCE(v_vis.following_visibility, 'followers') = 'everyone'
        OR (v_vis.following_visibility = 'followers' AND v_is_follower)
        OR (v_vis.following_visibility = 'friends' AND v_is_friend)
      THEN v_following_count ELSE NULL END,
    'current_activity', CASE
      WHEN v_is_self OR COALESCE(v_vis.activity_visibility, 'friends') = 'everyone'
        OR (v_vis.activity_visibility = 'followers' AND v_is_follower)
        OR (v_vis.activity_visibility = 'friends' AND v_is_friend)
      THEN v_target.current_activity ELSE NULL END,
    'achievements', v_achievements,
    'subjects', v_subjects
  );
END;
$$;

REVOKE ALL ON FUNCTION public.profile_projection(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.get_public_profile(p_target_id uuid DEFAULT NULL,p_username text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.profile_projection(p_target_id,p_username,false);
$$;
CREATE FUNCTION public.preview_my_profile() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.profile_projection(auth.uid(),null,true);
$$;
REVOKE ALL ON FUNCTION public.get_public_profile(uuid,text),public.preview_my_profile() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_public_profile(uuid,text),public.preview_my_profile() TO authenticated;

CREATE TABLE public.discovery_quota (
  user_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
  started timestamptz NOT NULL, requests integer NOT NULL
);
ALTER TABLE public.discovery_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.discovery_quota FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.search_discoverable_users(p_query TEXT, p_limit INT DEFAULT 20)
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  is_private BOOLEAN,
  is_following BOOLEAN,
  is_friend BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_q TEXT := lower(trim(coalesce(p_query, '')));
  v_safe_limit INT := LEAST(25, GREATEST(1, COALESCE(p_limit, 20)));
BEGIN
  IF v_uid IS NULL OR char_length(v_q) NOT BETWEEN 2 AND 80 THEN
    RETURN;
  END IF;

  INSERT INTO public.discovery_quota AS q VALUES(v_uid,now(),1)
    ON CONFLICT(user_id) DO UPDATE SET
      started=CASE WHEN q.started < now()-interval '1 minute' THEN now() ELSE q.started END,
      requests=CASE WHEN q.started < now()-interval '1 minute' THEN 1 ELSE q.requests+1 END
      WHERE q.requests<30 OR q.started<now()-interval '1 minute';
  IF NOT FOUND THEN RAISE EXCEPTION 'Search limit reached. Try again in a minute.'; END IF;
  RETURN QUERY
  SELECT
    pr.id,
    pr.username,
    pr.display_name,
    pr.avatar_url,
    CASE
      WHEN pr.is_private AND NOT(public.is_following(v_uid,pr.id) OR public.are_friends(v_uid,pr.id)) THEN NULL
      WHEN COALESCE(pvs.bio_visibility, 'everyone') = 'everyone'
        OR (pvs.bio_visibility = 'followers' AND v_uid IS NOT NULL AND public.is_following(v_uid, pr.id))
        OR (pvs.bio_visibility = 'friends' AND v_uid IS NOT NULL AND public.are_friends(v_uid, pr.id))
      THEN pr.bio
      ELSE NULL
    END AS bio,
    pr.is_private,
    COALESCE(v_uid IS NOT NULL AND public.is_following(v_uid, pr.id), false) AS is_following,
    COALESCE(v_uid IS NOT NULL AND public.are_friends(v_uid, pr.id), false) AS is_friend
  FROM public.profiles pr
  LEFT JOIN public.profile_visibility_settings pvs ON pvs.user_id = pr.id
  LEFT JOIN public.user_privacy_settings ups ON ups.user_id = pr.id
  WHERE pr.id IS DISTINCT FROM v_uid
    AND pr.username IS NOT NULL
    AND pr.is_discoverable = true
    AND COALESCE(ups.show_in_search, true) = true
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, pr.id))
    AND (strpos(lower(pr.username),v_q)>0 OR strpos(lower(COALESCE(pr.display_name,'')),v_q)>0)
  ORDER BY (lower(pr.username) = v_q) DESC, (lower(pr.username) LIKE v_q || '%') DESC, pr.username ASC
  LIMIT v_safe_limit;
END;
$$;
CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_metric TEXT DEFAULT 'weekly_focus',
  p_scope TEXT DEFAULT 'global',
  p_timeframe TEXT DEFAULT 'week',
  p_group_id UUID DEFAULT NULL
)
RETURNS TABLE (
  rank_position INT,
  user_id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  score BIGINT,
  level_num INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cutoff TIMESTAMPTZ := CASE
    WHEN p_timeframe = 'today' THEN date_trunc('day', now())
    WHEN p_timeframe = 'week' THEN date_trunc('week', now())
    WHEN p_timeframe = 'month' THEN date_trunc('month', now())
    ELSE '1970-01-01'::timestamPTZ
  END;
  v_viewer_country TEXT;
  v_viewer_city TEXT;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT country, city INTO v_viewer_country, v_viewer_city FROM public.profiles WHERE id = v_uid;
  END IF;

  RETURN QUERY
  WITH eligible_users AS (
    SELECT pr.id, pr.username, pr.display_name, pr.avatar_url
    FROM public.profiles pr
    WHERE pr.leaderboard_opt_in AND ((
      p_scope = 'friends' AND (pr.id = v_uid OR public.are_friends(v_uid, pr.id))
    ) OR (
      p_scope = 'group' AND p_group_id IS NOT NULL AND public.is_group_member(p_group_id, v_uid) AND public.is_group_member(p_group_id, pr.id)
    ) OR (
      p_scope IN ('global', 'country', 'city')
      AND pr.leaderboard_opt_in = true
      AND (p_scope <> 'country' OR (v_viewer_country IS NOT NULL AND lower(pr.country) = lower(v_viewer_country)))
      AND (p_scope <> 'city' OR (v_viewer_city IS NOT NULL AND lower(pr.city) = lower(v_viewer_city) AND lower(pr.country) = lower(v_viewer_country)))
    ))
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, pr.id))
  ),
  xp_totals AS (
    SELECT xe.user_id, COALESCE(SUM(GREATEST(0, xe.amount)), 0)::bigint AS total_xp,
           COALESCE(SUM(CASE WHEN xe.created_at >= v_cutoff THEN GREATEST(0, xe.amount) ELSE 0 END), 0)::bigint AS period_xp
    FROM public.xp_events xe
    GROUP BY xe.user_id
  ),
  focus_totals AS (
    -- Cap each single session at 8h (28800s) server-side to ignore runaway timer anomalies
    SELECT fs.user_id,
           COALESCE(SUM(LEAST(28800, COALESCE(fs.duration_seconds, 0))), 0)::bigint AS total_secs
    FROM public.focus_sessions fs
    WHERE fs.status = 'completed'
      AND fs.session_type <> 'break'
      AND fs.start_time >= v_cutoff
      AND fs.end_time <= now() AND fs.duration_seconds BETWEEN 1 AND 28800
      AND fs.duration_seconds <= extract(epoch FROM fs.end_time-fs.start_time)+2
      AND NOT EXISTS (SELECT FROM public.focus_sessions overlap WHERE overlap.user_id=fs.user_id
        AND overlap.id<>fs.id AND overlap.status='completed' AND overlap.session_type<>'break'
        AND overlap.start_time<fs.end_time AND overlap.end_time>fs.start_time)
    GROUP BY fs.user_id
  ),
  scored AS (
    SELECT
      eu.id AS u_id,
      eu.username AS u_name,
      eu.display_name AS d_name,
      eu.avatar_url AS a_url,
      CASE
        WHEN p_metric = 'xp' THEN COALESCE(xp.period_xp, 0)
        ELSE ROUND(COALESCE(ft.total_secs, 0) / 60.0)::bigint
      END AS computed_score,
      (FLOOR(COALESCE(xp.total_xp, 0) / 500.0)::int + 1) AS lvl
    FROM eligible_users eu
    LEFT JOIN xp_totals xp ON xp.user_id = eu.id
    LEFT JOIN focus_totals ft ON ft.user_id = eu.id
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY s.computed_score DESC, s.lvl DESC, s.u_id ASC)::int AS rank_position,
    s.u_id,
    s.u_name,
    s.d_name,
    s.a_url,
    s.computed_score,
    s.lvl
  FROM scored s
  WHERE s.computed_score > 0
  ORDER BY rank_position ASC
  LIMIT 100;
END;
$$;

COMMIT;
