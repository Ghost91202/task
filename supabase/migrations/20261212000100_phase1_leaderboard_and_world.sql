-- Align leaderboard duration rounding and session threshold with Profile/Analytics
-- Uses FLOOR(total_secs / 60.0) and requires duration_seconds >= 60 so weekly focus never exceeds all-time.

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
      AND (p_scope <> 'country' OR (v_viewer_country IS NOT NULL AND lower(trim(pr.country)) = lower(trim(v_viewer_country))))
      AND (p_scope <> 'city' OR (v_viewer_city IS NOT NULL AND lower(trim(pr.city)) = lower(trim(v_viewer_city)) AND lower(trim(pr.country)) = lower(trim(v_viewer_country))))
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
    -- Match MIN_SESSION_SECONDS = 60 and cap single sessions at 8h (28800s)
    SELECT fs.user_id,
           COALESCE(SUM(LEAST(28800, COALESCE(fs.duration_seconds, 0))), 0)::bigint AS total_secs
    FROM public.focus_sessions fs
    WHERE fs.status = 'completed'
      AND fs.session_type <> 'break'
      AND fs.start_time >= v_cutoff
      AND fs.end_time <= now() AND fs.duration_seconds BETWEEN 60 AND 28800
      AND fs.duration_seconds <= extract(epoch FROM fs.end_time - fs.start_time) + 2
      AND NOT EXISTS (
        SELECT 1 FROM public.focus_sessions overlap
        WHERE overlap.user_id = fs.user_id
          AND overlap.id <> fs.id
          AND overlap.status = 'completed'
          AND overlap.session_type <> 'break'
          AND overlap.start_time < fs.end_time
          AND overlap.end_time > fs.start_time
      )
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
        ELSE FLOOR(COALESCE(ft.total_secs, 0) / 60.0)::bigint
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
  ORDER BY s.computed_score DESC, s.lvl DESC, s.u_id ASC
  LIMIT 100;
END;
$$;
