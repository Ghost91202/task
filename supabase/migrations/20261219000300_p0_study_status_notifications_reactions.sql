BEGIN;

-- 1. Study Status: expand presets, grant column UPDATE, and expose secure RPC
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS study_status_preset TEXT,
  ADD COLUMN IF NOT EXISTS study_status_text TEXT,
  ADD COLUMN IF NOT EXISTS study_status_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS study_status_visibility TEXT NOT NULL DEFAULT 'friends';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_study_status_preset_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_study_status_preset_check
  CHECK (
    study_status_preset IS NULL
    OR study_status_preset IN (
      'studying', 'deep_work', 'available', 'on_break',
      'in_room', 'exam_prep', 'dnd', 'offline', 'custom'
    )
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_study_status_visibility_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_study_status_visibility_check
  CHECK (study_status_visibility IN ('everyone', 'followers', 'friends', 'nobody'));

DO $$
DECLARE
  col text;
  status_cols text[] := ARRAY[
    'study_status_preset',
    'study_status_text',
    'study_status_expires_at',
    'study_status_visibility',
    'updated_at'
  ];
BEGIN
  FOREACH col IN ARRAY status_cols LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = col
    ) THEN
      EXECUTE format('GRANT UPDATE (%I) ON public.profiles TO authenticated;', col);
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.set_my_study_status(
  p_preset TEXT DEFAULT NULL,
  p_text TEXT DEFAULT NULL,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_visibility TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_text TEXT := NULLIF(left(trim(COALESCE(p_text, '')), 80), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_preset IS NOT NULL AND p_preset NOT IN (
    'studying', 'deep_work', 'available', 'on_break',
    'in_room', 'exam_prep', 'dnd', 'offline', 'custom'
  ) THEN
    RAISE EXCEPTION 'Invalid study status preset';
  END IF;

  IF p_visibility IS NOT NULL AND p_visibility NOT IN ('everyone', 'followers', 'friends', 'nobody') THEN
    RAISE EXCEPTION 'Invalid study status visibility';
  END IF;

  UPDATE public.profiles
  SET
    study_status_preset = p_preset,
    study_status_text = CASE WHEN p_preset IS NULL THEN NULL ELSE v_clean_text END,
    study_status_expires_at = CASE WHEN p_preset IS NULL THEN NULL ELSE p_expires_at END,
    study_status_visibility = COALESCE(p_visibility, study_status_visibility, 'friends'),
    updated_at = now()
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile row not found for user';
  END IF;

  RETURN jsonb_build_object(
    'preset', p_preset,
    'text', CASE WHEN p_preset IS NULL THEN NULL ELSE v_clean_text END,
    'expires_at', CASE WHEN p_preset IS NULL THEN NULL ELSE p_expires_at END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_study_status(TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_study_status(TEXT, TEXT, TIMESTAMPTZ, TEXT) TO authenticated;

-- 2. Social Notifications: explicit SELECT / UPDATE / DELETE privileges & RLS policies
ALTER TABLE public.social_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS social_notifications_own ON public.social_notifications;
DROP POLICY IF EXISTS social_notifications_select_own ON public.social_notifications;
DROP POLICY IF EXISTS social_notifications_update_own ON public.social_notifications;
DROP POLICY IF EXISTS social_notifications_delete_own ON public.social_notifications;

CREATE POLICY social_notifications_select_own ON public.social_notifications
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY social_notifications_update_own ON public.social_notifications
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY social_notifications_delete_own ON public.social_notifications
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, UPDATE (is_read), DELETE ON public.social_notifications TO authenticated;

-- 3. Unified Post Reactions (one active reaction per user per post)
CREATE TABLE IF NOT EXISTS public.post_reaction_levels (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL CHECK (level BETWEEN 2 AND 5),
  reaction_type TEXT NOT NULL DEFAULT 'like' CHECK (reaction_type IN ('like', 'excited', 'super_support', 'mind_blown', 'appreciate')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE public.post_reaction_levels
  ADD COLUMN IF NOT EXISTS reaction_type TEXT NOT NULL DEFAULT 'like';

ALTER TABLE public.post_reaction_levels DROP CONSTRAINT IF EXISTS post_reaction_levels_reaction_type_check;
ALTER TABLE public.post_reaction_levels ADD CONSTRAINT post_reaction_levels_reaction_type_check
  CHECK (reaction_type IN ('like', 'excited', 'super_support', 'mind_blown', 'appreciate'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_reaction_levels TO authenticated;

CREATE OR REPLACE FUNCTION public.set_unified_post_reaction(
  p_post_id UUID,
  p_reaction_type TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_level SMALLINT;
  v_total INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_reaction_type IS NULL THEN
    DELETE FROM public.post_reaction_levels WHERE post_id = p_post_id AND user_id = v_uid;
  ELSE
    IF p_reaction_type NOT IN ('like', 'excited', 'super_support', 'mind_blown', 'appreciate') THEN
      RAISE EXCEPTION 'Unsupported reaction type';
    END IF;
    v_level := CASE p_reaction_type
      WHEN 'like' THEN 2
      WHEN 'excited' THEN 3
      WHEN 'super_support' THEN 4
      WHEN 'mind_blown' THEN 5
      ELSE 2
    END;
    INSERT INTO public.post_reaction_levels (post_id, user_id, level, reaction_type, updated_at)
    VALUES (p_post_id, v_uid, v_level, p_reaction_type, now())
    ON CONFLICT (post_id, user_id) DO UPDATE
      SET level = EXCLUDED.level, reaction_type = EXCLUDED.reaction_type, updated_at = now();
  END IF;

  SELECT COUNT(*)::INT INTO v_total FROM public.post_reaction_levels WHERE post_id = p_post_id;
  RETURN jsonb_build_object('post_id', p_post_id, 'my_reaction', p_reaction_type, 'total_count', v_total);
END;
$$;

REVOKE ALL ON FUNCTION public.set_unified_post_reaction(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unified_post_reaction(UUID, TEXT) TO authenticated;

COMMIT;
