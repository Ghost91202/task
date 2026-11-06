BEGIN;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS subjects_set_updated_at ON public.subjects;
CREATE TRIGGER subjects_set_updated_at
  BEFORE UPDATE ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS user_preferences_set_updated_at ON public.user_preferences;
CREATE TRIGGER user_preferences_set_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  resolved_display_name TEXT;
BEGIN
  resolved_display_name := COALESCE(
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(pg_catalog.split_part(COALESCE(NEW.email, ''), '@', 1), '')
  );

  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, resolved_display_name)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.subjects (user_id, name, color, icon, goal_minutes_per_week)
  SELECT NEW.id, starter.name, starter.color, starter.icon, starter.goal_minutes_per_week
  FROM (VALUES
    ('Mathematics', '#3B82F6', '📐', 300),
    ('Computer Science', '#8B5CF6', '💻', 400),
    ('Reading', '#10B981', '📖', 300),
    ('Deep Work', '#4A7C59', '🔥', 500)
  ) AS starter(name, color, icon, goal_minutes_per_week)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.subjects AS existing
    WHERE existing.user_id = NEW.id
      AND pg_catalog.lower(existing.name) = pg_catalog.lower(starter.name)
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'on_auth_user_created failed for user %: %', NEW.id, SQLERRM;
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.profiles (id, display_name)
SELECT u.id,
  COALESCE(
    NULLIF(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(pg_catalog.btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(pg_catalog.split_part(COALESCE(u.email, ''), '@', 1), '')
  )
FROM auth.users AS u
LEFT JOIN public.profiles AS p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_preferences (user_id)
SELECT p.id
FROM public.profiles AS p
LEFT JOIN public.user_preferences AS pref ON pref.user_id = p.id
WHERE pref.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.subjects (user_id, name, color, icon, goal_minutes_per_week)
SELECT p.id, starter.name, starter.color, starter.icon, starter.goal_minutes_per_week
FROM public.profiles AS p
CROSS JOIN (VALUES
  ('Mathematics', '#3B82F6', '📐', 300),
  ('Computer Science', '#8B5CF6', '💻', 400),
  ('Reading', '#10B981', '📖', 300),
  ('Deep Work', '#4A7C59', '🔥', 500)
) AS starter(name, color, icon, goal_minutes_per_week)
WHERE NOT EXISTS (
  SELECT 1 FROM public.subjects AS existing
  WHERE existing.user_id = p.id
    AND pg_catalog.lower(existing.name) = pg_catalog.lower(starter.name)
);

COMMIT;
