BEGIN;

-- Fix "permission denied for table profiles" on self-editable columns after
-- 20261106090600_data_integrity_fixes.sql revoked broad UPDATE on public.profiles.
-- Keeps privileged columns (id, subscription_tier, username, username_changed_at)
-- locked to server-side RPCs / triggers.
DO $$
DECLARE
  col text;
  editable_cols text[] := ARRAY[
    'display_name',
    'avatar_url',
    'bio',
    'interests',
    'education',
    'city',
    'country',
    'cover_url',
    'is_private',
    'is_discoverable',
    'study_buddy_opt_in',
    'leaderboard_opt_in',
    'location_opt_in',
    'daily_goal_minutes',
    'study_preferences',
    'is_minor',
    'passport_milestone_ids',
    'passport_visibility',
    'updated_at'
  ];
BEGIN
  FOREACH col IN ARRAY editable_cols LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'profiles'
        AND column_name = col
    ) THEN
      EXECUTE format('GRANT UPDATE (%I) ON public.profiles TO authenticated;', col);
    END IF;
  END LOOP;
END $$;

-- Ensure users can always SELECT/UPDATE their own profile row under RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Ensure privacy & visibility settings tables remain writable by their owner
GRANT SELECT, INSERT, UPDATE
  ON public.profile_visibility_settings, public.user_privacy_settings
  TO authenticated;

COMMIT;
