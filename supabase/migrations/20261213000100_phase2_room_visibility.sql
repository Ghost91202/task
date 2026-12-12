-- Phase 2: privacy-safe room aggregates and regional discovery indexes.

CREATE INDEX IF NOT EXISTS idx_focus_rooms_discovery
  ON public.focus_rooms (is_active, visibility, country, city, ends_at);

CREATE INDEX IF NOT EXISTS idx_room_members_recent
  ON public.focus_room_members (room_id, last_seen_at);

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
  v_public_rooms_count INTEGER := 0;
  v_friends_studying_count INTEGER := 0;
  v_countries JSONB;
  v_cities JSONB;
BEGIN
  DELETE FROM public.active_study_presence WHERE expires_at < now();

  SELECT COUNT(DISTINCT p.user_id)::int INTO v_studying_now
  FROM public.active_study_presence p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.expires_at >= now()
    AND pr.location_opt_in = true
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id));

  SELECT COUNT(DISTINCT r.id)::int INTO v_active_rooms_count
  FROM public.focus_rooms r
  WHERE r.is_active = true
    AND (r.ends_at IS NULL OR r.ends_at > now())
    AND EXISTS (
      SELECT 1
      FROM public.focus_room_members m
      WHERE m.room_id = r.id
        AND m.last_seen_at > now() - interval '30 minutes'
    )
    AND (
      r.visibility = 'public'
      OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
      OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
      OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
    )
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by));

  SELECT COUNT(DISTINCT r.id)::int INTO v_public_rooms_count
  FROM public.focus_rooms r
  WHERE r.is_active = true
    AND (r.ends_at IS NULL OR r.ends_at > now())
    AND r.visibility = 'public'
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by));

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

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb) INTO v_countries
  FROM (
    SELECT
      p.country,
      COUNT(DISTINCT p.user_id)::int AS active_users,
      COUNT(DISTINCT CASE
        WHEN r.id IS NOT NULL
          AND r.is_active = true
          AND (r.ends_at IS NULL OR r.ends_at > now())
          AND r.visibility = 'public'
        THEN r.id ELSE NULL
      END)::int AS active_rooms
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    LEFT JOIN public.focus_rooms r
      ON lower(coalesce(r.country, '')) = lower(p.country)
      AND r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND r.visibility = 'public'
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND p.country IS NOT NULL
      AND trim(p.country) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY p.country
    ORDER BY active_users DESC
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM (
    SELECT p.country, p.city, COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND p.country IS NOT NULL
      AND p.city IS NOT NULL
      AND trim(p.country) <> ''
      AND trim(p.city) <> ''
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id))
    GROUP BY p.country, p.city
    HAVING COUNT(DISTINCT p.user_id) >= 3
    ORDER BY active_users DESC
    LIMIT 40
  ) ct;

  RETURN jsonb_build_object(
    'updated_at', now(),
    'studying_now', v_studying_now,
    'active_rooms_count', v_active_rooms_count,
    'public_rooms_count', v_public_rooms_count,
    'friends_studying_count', v_friends_studying_count,
    'countries', v_countries,
    'cities', v_cities
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_world_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_world_activity() TO anon, authenticated;
