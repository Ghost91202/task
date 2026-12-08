BEGIN;

GRANT UPDATE (
  bio,
  interests,
  education,
  city,
  country,
  cover_url,
  is_private,
  is_discoverable,
  leaderboard_opt_in,
  location_opt_in
) ON public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE
  ON public.profile_visibility_settings, public.user_privacy_settings
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_world_activity()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_countries JSONB;
  v_cities JSONB;
BEGIN
  DELETE FROM public.active_study_presence WHERE expires_at < now();

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb) INTO v_countries
  FROM (
    SELECT p.country, COUNT(*)::int AS active_users
    FROM public.active_study_presence AS p
    JOIN public.profiles AS pr ON pr.id = p.user_id
    WHERE p.expires_at >= now() AND pr.location_opt_in = true
    GROUP BY p.country
    ORDER BY active_users DESC
  ) AS c;

  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM (
    SELECT p.country, p.city, COUNT(*)::int AS active_users
    FROM public.active_study_presence AS p
    JOIN public.profiles AS pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND p.city IS NOT NULL
      AND trim(p.city) <> ''
    GROUP BY p.country, p.city
    HAVING COUNT(*) >= 3
    ORDER BY active_users DESC
    LIMIT 40
  ) AS ct;

  RETURN jsonb_build_object(
    'updated_at', now(),
    'countries', v_countries,
    'cities', v_cities
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_world_activity() TO anon, authenticated;

COMMIT;
