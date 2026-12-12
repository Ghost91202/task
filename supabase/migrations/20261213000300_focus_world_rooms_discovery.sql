-- Fix Focus World country/city aggregation so available public/authorized rooms appear
-- immediately in 3D Earth, 2D Map, and Region List even when no presence heartbeat exists yet,
-- normalize country names/codes, distinguish available vs active rooms, and keep Global rooms global.

CREATE OR REPLACE FUNCTION public.normalize_country_label(p_raw TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(regexp_replace(trim(coalesce(p_raw, '')), '\s+', ' ', 'g'))
    WHEN '' THEN NULL
    WHEN 'global' THEN NULL
    WHEN 'none' THEN NULL
    WHEN 'world' THEN NULL
    WHEN 'in' THEN 'India'
    WHEN 'ind' THEN 'India'
    WHEN 'india' THEN 'India'
    WHEN 'indian' THEN 'India'
    WHEN 'us' THEN 'United States'
    WHEN 'usa' THEN 'United States'
    WHEN 'u.s.' THEN 'United States'
    WHEN 'u.s.a.' THEN 'United States'
    WHEN 'united states' THEN 'United States'
    WHEN 'united states of america' THEN 'United States'
    WHEN 'american' THEN 'United States'
    WHEN 'uk' THEN 'United Kingdom'
    WHEN 'gb' THEN 'United Kingdom'
    WHEN 'great britain' THEN 'United Kingdom'
    WHEN 'england' THEN 'United Kingdom'
    WHEN 'united kingdom' THEN 'United Kingdom'
    WHEN 'british' THEN 'United Kingdom'
    WHEN 'ca' THEN 'Canada'
    WHEN 'can' THEN 'Canada'
    WHEN 'canada' THEN 'Canada'
    WHEN 'canadian' THEN 'Canada'
    WHEN 'de' THEN 'Germany'
    WHEN 'deu' THEN 'Germany'
    WHEN 'germany' THEN 'Germany'
    WHEN 'german' THEN 'Germany'
    WHEN 'fr' THEN 'France'
    WHEN 'fra' THEN 'France'
    WHEN 'france' THEN 'France'
    WHEN 'french' THEN 'France'
    WHEN 'es' THEN 'Spain'
    WHEN 'spain' THEN 'Spain'
    WHEN 'it' THEN 'Italy'
    WHEN 'italy' THEN 'Italy'
    WHEN 'nl' THEN 'Netherlands'
    WHEN 'netherlands' THEN 'Netherlands'
    WHEN 'se' THEN 'Sweden'
    WHEN 'sweden' THEN 'Sweden'
    WHEN 'pl' THEN 'Poland'
    WHEN 'poland' THEN 'Poland'
    WHEN 'br' THEN 'Brazil'
    WHEN 'brazil' THEN 'Brazil'
    WHEN 'brazilian' THEN 'Brazil'
    WHEN 'mx' THEN 'Mexico'
    WHEN 'mexico' THEN 'Mexico'
    WHEN 'ar' THEN 'Argentina'
    WHEN 'argentina' THEN 'Argentina'
    WHEN 'jp' THEN 'Japan'
    WHEN 'jpn' THEN 'Japan'
    WHEN 'japan' THEN 'Japan'
    WHEN 'japanese' THEN 'Japan'
    WHEN 'kr' THEN 'South Korea'
    WHEN 'korea' THEN 'South Korea'
    WHEN 'south korea' THEN 'South Korea'
    WHEN 'korean' THEN 'South Korea'
    WHEN 'cn' THEN 'China'
    WHEN 'china' THEN 'China'
    WHEN 'chinese' THEN 'China'
    WHEN 'sg' THEN 'Singapore'
    WHEN 'singapore' THEN 'Singapore'
    WHEN 'au' THEN 'Australia'
    WHEN 'aus' THEN 'Australia'
    WHEN 'australia' THEN 'Australia'
    WHEN 'australian' THEN 'Australia'
    WHEN 'id' THEN 'Indonesia'
    WHEN 'indonesia' THEN 'Indonesia'
    WHEN 'ng' THEN 'Nigeria'
    WHEN 'nigeria' THEN 'Nigeria'
    WHEN 'za' THEN 'South Africa'
    WHEN 'south africa' THEN 'South Africa'
    WHEN 'eg' THEN 'Egypt'
    WHEN 'egypt' THEN 'Egypt'
    WHEN 'tr' THEN 'Turkey'
    WHEN 'turkey' THEN 'Turkey'
    WHEN 'turkiye' THEN 'Turkey'
    WHEN 'ae' THEN 'United Arab Emirates'
    WHEN 'uae' THEN 'United Arab Emirates'
    WHEN 'united arab emirates' THEN 'United Arab Emirates'
    WHEN 'pk' THEN 'Pakistan'
    WHEN 'pakistan' THEN 'Pakistan'
    WHEN 'pakistani' THEN 'Pakistan'
    WHEN 'bd' THEN 'Bangladesh'
    WHEN 'bangladesh' THEN 'Bangladesh'
    WHEN 'vn' THEN 'Vietnam'
    WHEN 'vietnam' THEN 'Vietnam'
    WHEN 'th' THEN 'Thailand'
    WHEN 'thailand' THEN 'Thailand'
    WHEN 'ph' THEN 'Philippines'
    WHEN 'philippines' THEN 'Philippines'
    ELSE initcap(regexp_replace(trim(p_raw), '\s+', ' ', 'g'))
  END;
$$;

CREATE INDEX IF NOT EXISTS idx_focus_rooms_created_at
  ON public.focus_rooms (created_at DESC) WHERE is_active = true;

CREATE OR REPLACE FUNCTION public.get_world_activity()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_studying_now INTEGER := 0;
  v_active_rooms_count INTEGER := 0;
  v_available_rooms_count INTEGER := 0;
  v_public_rooms_count INTEGER := 0;
  v_global_rooms_count INTEGER := 0;
  v_friends_studying_count INTEGER := 0;
  v_countries JSONB;
  v_cities JSONB;
BEGIN
  -- Keep get_world_activity strictly read-only (STABLE): filter by expires_at >= now() instead of mutating rows.
  SELECT COUNT(DISTINCT p.user_id)::int INTO v_studying_now
  FROM public.active_study_presence p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.expires_at >= now()
    AND pr.location_opt_in = true
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id));

  WITH eligible_rooms AS (
    SELECT
      r.id,
      r.created_by,
      r.visibility,
      public.normalize_country_label(r.country) AS norm_country,
      nullif(trim(coalesce(r.city, '')), '') AS clean_city,
      (
        r.timer_phase IN ('focus', 'break')
        OR r.session_started_at IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM public.focus_room_members m
          WHERE m.room_id = r.id
            AND m.last_seen_at > now() - interval '30 minutes'
            AND m.status IN ('focusing', 'on_break')
        )
      ) AS is_session_active
    FROM public.focus_rooms r
    WHERE r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by))
      AND (
        r.visibility = 'public'
        OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
      )
  )
  SELECT
    COUNT(DISTINCT id)::int,
    COUNT(DISTINCT CASE WHEN is_session_active THEN id END)::int,
    COUNT(DISTINCT CASE WHEN visibility = 'public' THEN id END)::int,
    COUNT(DISTINCT CASE WHEN norm_country IS NULL THEN id END)::int
  INTO
    v_available_rooms_count,
    v_active_rooms_count,
    v_public_rooms_count,
    v_global_rooms_count
  FROM eligible_rooms;

  IF v_uid IS NOT NULL THEN
    SELECT COUNT(DISTINCT p.user_id)::int INTO v_friends_studying_count
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND p.user_id <> v_uid
      AND public.are_friends(v_uid, p.user_id)
      AND NOT public.is_blocked_either(v_uid, p.user_id);
  END IF;

  WITH presence_by_country AS (
    SELECT
      public.normalize_country_label(p.country) AS country,
      COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND public.normalize_country_label(p.country) IS NOT NULL
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY public.normalize_country_label(p.country)
  ),
  rooms_by_country AS (
    SELECT
      public.normalize_country_label(r.country) AS country,
      COUNT(DISTINCT r.id)::int AS available_rooms,
      COUNT(DISTINCT CASE
        WHEN r.timer_phase IN ('focus', 'break')
          OR r.session_started_at IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM public.focus_room_members m
            WHERE m.room_id = r.id
              AND m.last_seen_at > now() - interval '30 minutes'
              AND m.status IN ('focusing', 'on_break')
          )
        THEN r.id ELSE NULL
      END)::int AS active_rooms
    FROM public.focus_rooms r
    WHERE r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND public.normalize_country_label(r.country) IS NOT NULL
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by))
      AND (
        r.visibility = 'public'
        OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
      )
    GROUP BY public.normalize_country_label(r.country)
  ),
  merged_countries AS (
    SELECT
      COALESCE(p.country, r.country) AS country,
      COALESCE(p.active_users, 0)::int AS active_users,
      COALESCE(r.active_rooms, 0)::int AS active_rooms,
      COALESCE(r.available_rooms, 0)::int AS available_rooms
    FROM presence_by_country p
    FULL OUTER JOIN rooms_by_country r ON r.country = p.country
    ORDER BY COALESCE(p.active_users, 0) DESC, COALESCE(r.available_rooms, 0) DESC, COALESCE(p.country, r.country) ASC
  )
  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb) INTO v_countries
  FROM merged_countries c;

  WITH presence_cities AS (
    SELECT
      public.normalize_country_label(p.country) AS country,
      initcap(trim(p.city)) AS city,
      COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND public.normalize_country_label(p.country) IS NOT NULL
      AND p.city IS NOT NULL
      AND trim(p.city) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY public.normalize_country_label(p.country), initcap(trim(p.city))
    HAVING COUNT(DISTINCT p.user_id) >= 3
  ),
  room_cities AS (
    SELECT
      public.normalize_country_label(r.country) AS country,
      initcap(trim(r.city)) AS city,
      COUNT(DISTINCT r.id)::int AS available_rooms,
      COUNT(DISTINCT CASE
        WHEN r.timer_phase IN ('focus', 'break')
          OR r.session_started_at IS NOT NULL
        THEN r.id ELSE NULL
      END)::int AS active_rooms
    FROM public.focus_rooms r
    WHERE r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND public.normalize_country_label(r.country) IS NOT NULL
      AND r.city IS NOT NULL
      AND trim(r.city) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by))
      AND (
        r.visibility = 'public'
        OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
      )
    GROUP BY public.normalize_country_label(r.country), initcap(trim(r.city))
  ),
  merged_cities AS (
    SELECT
      COALESCE(pc.country, rc.country) AS country,
      COALESCE(pc.city, rc.city) AS city,
      COALESCE(pc.active_users, 0)::int AS active_users,
      COALESCE(rc.available_rooms, 0)::int AS available_rooms,
      COALESCE(rc.active_rooms, 0)::int AS active_rooms
    FROM presence_cities pc
    FULL OUTER JOIN room_cities rc ON rc.country = pc.country AND rc.city = pc.city
    ORDER BY COALESCE(pc.active_users, 0) DESC, COALESCE(rc.available_rooms, 0) DESC
    LIMIT 60
  )
  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM merged_cities ct;

  RETURN jsonb_build_object(
    'updated_at', now(),
    'studying_now', v_studying_now,
    'active_rooms_count', v_active_rooms_count,
    'available_rooms_count', v_available_rooms_count,
    'public_rooms_count', v_public_rooms_count,
    'global_rooms_count', v_global_rooms_count,
    'friends_studying_count', v_friends_studying_count,
    'countries', v_countries,
    'cities', v_cities
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_country_study_details(p_country TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_norm TEXT := public.normalize_country_label(p_country);
  v_active_users INTEGER := 0;
  v_cities JSONB;
  v_subjects JSONB;
  v_rooms JSONB;
BEGIN
  IF v_norm IS NULL THEN
    RETURN jsonb_build_object(
      'country', '',
      'active_users', 0,
      'cities', '[]'::jsonb,
      'subjects', '[]'::jsonb,
      'rooms', '[]'::jsonb
    );
  END IF;

  SELECT COUNT(DISTINCT p.user_id)::int INTO v_active_users
  FROM public.active_study_presence p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.expires_at >= now()
    AND pr.location_opt_in = true
    AND public.normalize_country_label(p.country) = v_norm
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id));

  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM (
    SELECT initcap(trim(p.city)) AS city, COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND public.normalize_country_label(p.country) = v_norm
      AND p.city IS NOT NULL
      AND trim(p.city) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY initcap(trim(p.city))
    HAVING COUNT(DISTINCT p.user_id) >= 3
    ORDER BY active_users DESC
    LIMIT 20
  ) ct;

  SELECT COALESCE(jsonb_agg(row_to_json(sb)), '[]'::jsonb) INTO v_subjects
  FROM (
    SELECT p.subject_name AS subject, COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND public.normalize_country_label(p.country) = v_norm
      AND p.subject_name IS NOT NULL
      AND trim(p.subject_name) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY p.subject_name
    HAVING COUNT(DISTINCT p.user_id) >= 2
    ORDER BY active_users DESC
    LIMIT 8
  ) sb;

  -- Strictly filter by explicit room country (never fall back to owner's private profile country)
  SELECT COALESCE(jsonb_agg(row_to_json(rm)), '[]'::jsonb) INTO v_rooms
  FROM (
    SELECT
      r.id,
      r.name,
      r.subject_name,
      r.goal_minutes,
      r.visibility,
      r.max_participants,
      nullif(trim(coalesce(r.city, '')), '') AS city,
      r.timer_phase,
      r.session_started_at,
      COUNT(m.user_id)::int AS member_count,
      pr.username AS host_username
    FROM public.focus_rooms r
    JOIN public.profiles pr ON pr.id = r.created_by
    LEFT JOIN public.focus_room_members m ON m.room_id = r.id
    WHERE r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND public.normalize_country_label(r.country) = v_norm
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by))
      AND (
        r.visibility = 'public'
        OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
      )
    GROUP BY r.id, pr.username
    ORDER BY (r.session_started_at IS NOT NULL) DESC, member_count DESC, r.created_at DESC
    LIMIT 20
  ) rm;

  RETURN jsonb_build_object(
    'country', v_norm,
    'active_users', v_active_users,
    'cities', v_cities,
    'subjects', v_subjects,
    'rooms', v_rooms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_world_activity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_world_activity() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_country_study_details(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_country_study_details(TEXT) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.list_discoverable_focus_rooms(TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.list_discoverable_focus_rooms(
  p_visibility TEXT DEFAULT 'all',
  p_subject TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  created_by UUID,
  host_username TEXT,
  host_display_name TEXT,
  name TEXT,
  description TEXT,
  subject_name TEXT,
  visibility TEXT,
  goal_minutes INTEGER,
  max_participants INTEGER,
  member_count BIGINT,
  chat_enabled BOOLEAN,
  announcement TEXT,
  timer_phase TEXT,
  session_started_at TIMESTAMPTZ,
  country TEXT,
  city TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id,
    r.created_by,
    p.username AS host_username,
    p.display_name AS host_display_name,
    r.name,
    r.description,
    r.subject_name,
    r.visibility,
    r.goal_minutes,
    r.max_participants,
    COUNT(m.user_id) AS member_count,
    r.chat_enabled,
    r.announcement,
    r.timer_phase,
    r.session_started_at,
    public.normalize_country_label(r.country) AS country,
    nullif(trim(coalesce(r.city, '')), '') AS city,
    r.created_at
  FROM public.focus_rooms r
  JOIN public.profiles p ON p.id = r.created_by
  LEFT JOIN public.focus_room_members m ON m.room_id = r.id
  WHERE auth.uid() IS NOT NULL
    AND r.is_active = true
    AND (r.ends_at IS NULL OR r.ends_at > now())
    AND NOT public.is_blocked_either(auth.uid(), r.created_by)
    AND (
      r.visibility = 'public'
      OR (r.visibility = 'friends' AND public.are_friends(auth.uid(), r.created_by))
      OR (r.visibility = 'followers' AND public.is_following(auth.uid(), r.created_by))
      OR (r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, auth.uid()))
    )
    AND (p_visibility = 'all' OR r.visibility = p_visibility)
    AND (nullif(trim(coalesce(p_subject, '')), '') IS NULL OR lower(coalesce(r.subject_name, '')) LIKE '%' || lower(trim(p_subject)) || '%')
  GROUP BY r.id, p.username, p.display_name
  ORDER BY (r.session_started_at IS NOT NULL) DESC, r.created_at DESC
  LIMIT 40;
$$;
REVOKE ALL ON FUNCTION public.list_discoverable_focus_rooms(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_discoverable_focus_rooms(TEXT, TEXT) TO authenticated;
