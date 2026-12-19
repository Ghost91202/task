BEGIN;

CREATE OR REPLACE FUNCTION public.set_unified_post_reaction(
  p_post_id UUID,
  p_reaction_type TEXT,
  p_emoji TEXT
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

  IF p_reaction_type IS NOT NULL AND (
    p_reaction_type NOT IN ('like', 'excited', 'super_support', 'mind_blown', 'appreciate')
    OR (p_reaction_type = 'like' AND p_emoji IS DISTINCT FROM '❤️')
    OR (p_reaction_type = 'excited' AND p_emoji IS DISTINCT FROM '🔥')
    OR (p_reaction_type = 'super_support' AND p_emoji IS DISTINCT FROM '⚡')
    OR (p_reaction_type = 'mind_blown' AND (p_emoji IS NULL OR p_emoji NOT IN ('✨', '🤯')))
    OR (p_reaction_type = 'appreciate' AND p_emoji IS DISTINCT FROM '👏')
  ) THEN
    RAISE EXCEPTION 'Unsupported reaction';
  END IF;

  IF p_reaction_type IS NULL THEN
    DELETE FROM public.post_reaction_levels WHERE post_id = p_post_id AND user_id = v_uid;
    DELETE FROM public.post_likes WHERE post_id = p_post_id AND user_id = v_uid;
    DELETE FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_uid;
  ELSE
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
      SET level = EXCLUDED.level,
          reaction_type = EXCLUDED.reaction_type,
          updated_at = now();

    IF p_reaction_type = 'like' THEN
      DELETE FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_uid;
      INSERT INTO public.post_likes (post_id, user_id)
      VALUES (p_post_id, v_uid)
      ON CONFLICT (post_id, user_id) DO NOTHING;
    ELSE
      DELETE FROM public.post_likes WHERE post_id = p_post_id AND user_id = v_uid;
      DELETE FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_uid;
      INSERT INTO public.post_reactions (post_id, user_id, emoji)
      VALUES (p_post_id, v_uid, p_emoji);
    END IF;
  END IF;

  SELECT COUNT(*)::INT
  INTO v_total
  FROM public.post_reaction_levels
  WHERE post_id = p_post_id;

  RETURN jsonb_build_object(
    'post_id', p_post_id,
    'my_reaction', p_reaction_type,
    'total_count', v_total
  );
END;
$$;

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
  v_emoji TEXT;
BEGIN
  v_emoji := CASE p_reaction_type
    WHEN 'like' THEN '❤️'
    WHEN 'excited' THEN '🔥'
    WHEN 'super_support' THEN '⚡'
    WHEN 'mind_blown' THEN '🤯'
    WHEN 'appreciate' THEN '👏'
    ELSE NULL
  END;

  RETURN public.set_unified_post_reaction(p_post_id, p_reaction_type, v_emoji);
END;
$$;

REVOKE ALL ON FUNCTION public.set_unified_post_reaction(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unified_post_reaction(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.set_unified_post_reaction(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_unified_post_reaction(UUID, TEXT) TO authenticated;

COMMIT;
