BEGIN;

-- ============================================================================
-- 7ASK PLANNER HIERARCHY, SOCIAL NOTIFICATION COUNTS & COMPLETE FOCUS WORLD
-- ============================================================================

-- 1. Long-term Planning Hierarchy (Annual -> Quarterly -> Monthly -> Weekly)
CREATE TABLE IF NOT EXISTS public.long_term_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_goal_id UUID REFERENCES public.long_term_goals(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('annual', 'quarterly', 'monthly', 'weekly')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  description TEXT,
  category TEXT NOT NULL DEFAULT 'study',
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  period_key TEXT NOT NULL, -- e.g. '2026', '2026-Q4', '2026-12', '2026-W50'
  target_minutes INTEGER NOT NULL DEFAULT 0 CHECK (target_minutes >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_long_term_goals_user_period
  ON public.long_term_goals (user_id, level, period_key);

ALTER TABLE public.long_term_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS long_term_goals_own ON public.long_term_goals;
CREATE POLICY long_term_goals_own ON public.long_term_goals
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Connect tasks cleanly into goal hierarchy & time blocking
ALTER TABLE public.study_plan_tasks
  ADD COLUMN IF NOT EXISTS goal_id UUID REFERENCES public.long_term_goals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_start TEXT,
  ADD COLUMN IF NOT EXISTS scheduled_end TEXT,
  ADD COLUMN IF NOT EXISTS recurrence_rule TEXT;

CREATE INDEX IF NOT EXISTS idx_study_plan_tasks_goal
  ON public.study_plan_tasks (user_id, goal_id)
  WHERE goal_id IS NOT NULL;

-- 2. Enhance active_study_presence with optional subject & auto-cleanup
ALTER TABLE public.active_study_presence
  ADD COLUMN IF NOT EXISTS subject_name TEXT;

CREATE OR REPLACE FUNCTION public.upsert_study_presence(
  p_country TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_mode TEXT DEFAULT 'solo',
  p_subject TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.profiles%ROWTYPE;
  v_country TEXT;
  v_city TEXT;
  v_mode TEXT;
  v_subject TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR NOT COALESCE(v_prof.location_opt_in, false) THEN
    DELETE FROM public.active_study_presence WHERE user_id = v_uid;
    RETURN;
  END IF;

  v_country := NULLIF(trim(coalesce(p_country, v_prof.country, '')), '');
  v_city := NULLIF(trim(coalesce(p_city, v_prof.city, '')), '');
  v_subject := NULLIF(left(trim(coalesce(p_subject, '')), 60), '');

  IF v_country IS NULL THEN
    RETURN;
  END IF;

  v_mode := CASE WHEN p_mode IN ('solo', 'room') THEN p_mode ELSE 'solo' END;

  INSERT INTO public.active_study_presence (user_id, country, city, mode, subject_name, expires_at, updated_at)
  VALUES (v_uid, v_country, v_city, v_mode, v_subject, now() + interval '3 minutes', now())
  ON CONFLICT (user_id) DO UPDATE SET
    country = EXCLUDED.country,
    city = EXCLUDED.city,
    mode = EXCLUDED.mode,
    subject_name = COALESCE(EXCLUDED.subject_name, public.active_study_presence.subject_name),
    expires_at = EXCLUDED.expires_at,
    updated_at = now();
END;
$$;

-- 3. Complete Focus World Global + Regional Aggregation (real presence + rooms, zero fake data)
CREATE OR REPLACE FUNCTION public.get_world_activity()
RETURNS JSONB
LANGUAGE plpgsql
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
  -- Purge expired presence entries deterministically
  DELETE FROM public.active_study_presence WHERE expires_at < now();

  SELECT COUNT(DISTINCT p.user_id)::int INTO v_studying_now
  FROM public.active_study_presence p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.expires_at >= now()
    AND pr.location_opt_in = true
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, p.user_id));

  SELECT COUNT(*)::int INTO v_active_rooms_count
  FROM public.focus_rooms r
  WHERE r.is_active = true
    AND (r.ends_at IS NULL OR r.ends_at > now())
    AND EXISTS (
      SELECT 1 FROM public.focus_room_members m
      WHERE m.room_id = r.id
        AND m.last_seen_at > now() - interval '30 minutes'
    );

  SELECT COUNT(*)::int INTO v_public_rooms_count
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
        WHEN r.id IS NOT NULL AND r.is_active = true AND (r.ends_at IS NULL OR r.ends_at > now())
        THEN r.id ELSE NULL
      END)::int AS active_rooms
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    LEFT JOIN public.focus_rooms r ON lower(coalesce(r.country, '')) = lower(p.country)
      AND r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND r.visibility = 'public'
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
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
      AND p.city IS NOT NULL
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

-- Regional country detail drill-down (rooms + subjects + thresholded cities)
CREATE OR REPLACE FUNCTION public.get_country_study_details(p_country TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := lower(trim(coalesce(p_country, '')));
  v_active_users INTEGER := 0;
  v_cities JSONB;
  v_subjects JSONB;
  v_rooms JSONB;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('country', '', 'active_users', 0, 'cities', '[]'::jsonb, 'subjects', '[]'::jsonb, 'rooms', '[]'::jsonb);
  END IF;

  SELECT COUNT(DISTINCT p.user_id)::int INTO v_active_users
  FROM public.active_study_presence p
  JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.expires_at >= now()
    AND pr.location_opt_in = true
    AND lower(p.country) = v_clean;

  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM (
    SELECT p.city, COUNT(DISTINCT p.user_id)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND lower(p.country) = v_clean
      AND p.city IS NOT NULL
      AND trim(p.city) <> ''
    GROUP BY p.city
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
      AND lower(p.country) = v_clean
      AND p.subject_name IS NOT NULL
      AND trim(p.subject_name) <> ''
    GROUP BY p.subject_name
    HAVING COUNT(DISTINCT p.user_id) >= 2
    ORDER BY active_users DESC
    LIMIT 8
  ) sb;

  SELECT COALESCE(jsonb_agg(row_to_json(rm)), '[]'::jsonb) INTO v_rooms
  FROM (
    SELECT
      r.id,
      r.name,
      r.subject_name,
      r.goal_minutes,
      r.visibility,
      r.max_participants,
      COUNT(m.user_id)::int AS member_count,
      pr.username AS host_username
    FROM public.focus_rooms r
    JOIN public.profiles pr ON pr.id = r.created_by
    LEFT JOIN public.focus_room_members m ON m.room_id = r.id
    WHERE r.is_active = true
      AND (r.ends_at IS NULL OR r.ends_at > now())
      AND (lower(coalesce(r.country, '')) = v_clean OR lower(coalesce(pr.country, '')) = v_clean)
      AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, r.created_by))
      AND (
        r.visibility = 'public'
        OR (v_uid IS NOT NULL AND r.visibility = 'friends' AND public.are_friends(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'followers' AND public.is_following(v_uid, r.created_by))
        OR (v_uid IS NOT NULL AND r.visibility = 'group' AND r.group_id IS NOT NULL AND public.is_group_member(r.group_id, v_uid))
      )
    GROUP BY r.id, pr.username
    ORDER BY member_count DESC, r.created_at DESC
    LIMIT 15
  ) rm;

  RETURN jsonb_build_object(
    'country', p_country,
    'active_users', v_active_users,
    'cities', v_cities,
    'subjects', v_subjects,
    'rooms', v_rooms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_study_presence(TEXT, TEXT, TEXT, TEXT), public.get_country_study_details(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_study_presence(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_country_study_details(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_world_activity() TO anon, authenticated;

COMMIT;
