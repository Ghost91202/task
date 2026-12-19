BEGIN;

-- 0. Ensure helper function exists on databases where 20261213000500 was skipped or partial
CREATE OR REPLACE FUNCTION public.is_challenge_participant(p_challenge_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_challenge_participants
    WHERE challenge_id = p_challenge_id AND user_id = p_user_id
  );
$$;

-- 1. Fix missing table GRANTs for Study Challenges & Accountability Partners
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.accountability_partners, public.study_challenges
  TO authenticated;
GRANT SELECT, INSERT
  ON public.study_encouragements
  TO authenticated;
GRANT SELECT, INSERT, DELETE
  ON public.study_challenge_participants
  TO authenticated;

-- Prevent clients from directly spoofing progress_* columns on challenge leaderboard
REVOKE UPDATE ON public.study_challenge_participants FROM PUBLIC, anon, authenticated;

-- 2. Additive columns for Study Duels, Team Missions & completion tracking
ALTER TABLE public.study_challenges
  ADD COLUMN IF NOT EXISTS challenge_mode TEXT NOT NULL DEFAULT 'standard'
    CHECK (challenge_mode IN ('standard', 'duel', 'team_mission')),
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.study_challenge_participants
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- 3. Tighten RLS policies for Study Challenges (add creator DELETE & participant LEAVE)
DROP POLICY IF EXISTS study_challenges_update ON public.study_challenges;
CREATE POLICY study_challenges_update ON public.study_challenges
  FOR UPDATE TO authenticated
  USING (creator_id = auth.uid())
  WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS study_challenges_delete ON public.study_challenges;
CREATE POLICY study_challenges_delete ON public.study_challenges
  FOR DELETE TO authenticated
  USING (creator_id = auth.uid());

DROP POLICY IF EXISTS study_challenge_participants_rw ON public.study_challenge_participants;
CREATE POLICY study_challenge_participants_select ON public.study_challenge_participants
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.study_challenges sc
      WHERE sc.id = challenge_id
        AND (
          sc.creator_id = auth.uid()
          OR (sc.scope = 'friends' AND public.are_friends(auth.uid(), sc.creator_id))
          OR (sc.group_id IS NOT NULL AND public.is_group_member(sc.group_id, auth.uid()))
          OR public.is_challenge_participant(sc.id, auth.uid())
        )
    )
  );

CREATE POLICY study_challenge_participants_insert ON public.study_challenge_participants
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.study_challenges sc
      WHERE sc.id = challenge_id
        AND (
          sc.creator_id = auth.uid()
          OR (sc.scope = 'friends' AND public.are_friends(auth.uid(), sc.creator_id))
          OR (sc.group_id IS NOT NULL AND public.is_group_member(sc.group_id, auth.uid()))
          OR sc.scope IN ('subject', 'personal')
        )
    )
  );

CREATE POLICY study_challenge_participants_delete ON public.study_challenge_participants
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.study_challenges sc
      WHERE sc.id = challenge_id AND sc.creator_id = auth.uid()
    )
  );

-- 4. Server-side validated Study Challenge progress calculation
CREATE OR REPLACE FUNCTION public.recalculate_study_challenge_progress(
  p_challenge_id UUID,
  p_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_challenge public.study_challenges%ROWTYPE;
  v_minutes INT := 0;
  v_sessions INT := 0;
  v_days INT := 0;
BEGIN
  SELECT * INTO v_challenge FROM public.study_challenges WHERE id = p_challenge_id;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT
    COALESCE(FLOOR(SUM(fs.duration_seconds) / 60.0), 0)::INT,
    COUNT(*)::INT,
    COUNT(DISTINCT (fs.start_time AT TIME ZONE 'UTC')::date)::INT
  INTO v_minutes, v_sessions, v_days
  FROM public.focus_sessions fs
  LEFT JOIN public.subjects s ON s.id = fs.subject_id
  WHERE fs.user_id = p_user_id
    AND fs.status = 'completed'
    AND fs.session_type <> 'break'
    AND fs.duration_seconds >= 60
    AND fs.start_time >= v_challenge.starts_at
    AND fs.start_time <= v_challenge.ends_at
    AND (
      v_challenge.subject_name IS NULL
      OR lower(trim(COALESCE(s.name, ''))) = lower(trim(v_challenge.subject_name))
    );

  UPDATE public.study_challenge_participants scp
  SET
    progress_minutes = v_minutes,
    progress_sessions = v_sessions,
    progress_days = v_days,
    completed_at = CASE
      WHEN v_minutes >= v_challenge.target_minutes
        THEN COALESCE(scp.completed_at, now())
      ELSE NULL
    END,
    updated_at = now()
  WHERE scp.challenge_id = p_challenge_id
    AND scp.user_id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_study_challenge_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := COALESCE(NEW.user_id, OLD.user_id);
  v_ch RECORD;
BEGIN
  FOR v_ch IN
    SELECT scp.challenge_id
    FROM public.study_challenge_participants scp
    JOIN public.study_challenges sc ON sc.id = scp.challenge_id
    WHERE scp.user_id = v_user_id
      AND sc.ends_at >= now() - interval '2 days'
  LOOP
    PERFORM public.recalculate_study_challenge_progress(v_ch.challenge_id, v_user_id);
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS focus_sessions_sync_study_challenges ON public.focus_sessions;
CREATE TRIGGER focus_sessions_sync_study_challenges
  AFTER INSERT OR UPDATE OF status, duration_seconds, start_time, subject_id OR DELETE
  ON public.focus_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_study_challenge_progress();

CREATE OR REPLACE FUNCTION public.refresh_my_study_challenges()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_count INT := 0;
  v_ch RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  FOR v_ch IN
    SELECT challenge_id FROM public.study_challenge_participants WHERE user_id = v_uid
  LOOP
    PERFORM public.recalculate_study_challenge_progress(v_ch.challenge_id, v_uid);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_study_challenge_progress(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_sync_study_challenge_progress() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_my_study_challenges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_my_study_challenges() TO authenticated;

-- 5. Reaction Levels (one active reaction level per user per post)
CREATE TABLE IF NOT EXISTS public.post_reaction_levels (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL CHECK (level BETWEEN 2 AND 5),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_reaction_levels_post
  ON public.post_reaction_levels(post_id, level);

ALTER TABLE public.post_reaction_levels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS post_reaction_levels_select ON public.post_reaction_levels;
CREATE POLICY post_reaction_levels_select ON public.post_reaction_levels
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id)
    AND NOT public.is_blocked_either(auth.uid(), user_id)
  );

DROP POLICY IF EXISTS post_reaction_levels_upsert ON public.post_reaction_levels;
CREATE POLICY post_reaction_levels_upsert ON public.post_reaction_levels
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id)
  );

DROP POLICY IF EXISTS post_reaction_levels_update ON public.post_reaction_levels;
CREATE POLICY post_reaction_levels_update ON public.post_reaction_levels
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS post_reaction_levels_delete ON public.post_reaction_levels;
CREATE POLICY post_reaction_levels_delete ON public.post_reaction_levels
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_reaction_levels TO authenticated;

-- 6. Threaded Comments: Pinned & Helpful Answer flags
ALTER TABLE public.post_comments
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_helpful_answer BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_post_comments_post_pinned
  ON public.post_comments(post_id, is_pinned DESC, created_at ASC);

CREATE OR REPLACE FUNCTION public.set_comment_badge(
  p_comment_id UUID,
  p_pinned BOOLEAN DEFAULT NULL,
  p_helpful BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_post_id UUID;
  v_post_author UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT c.post_id, p.user_id INTO v_post_id, v_post_author
  FROM public.post_comments c
  JOIN public.posts p ON p.id = c.post_id
  WHERE c.id = p_comment_id;
  IF v_post_id IS NULL THEN RAISE EXCEPTION 'Comment not found'; END IF;
  IF v_post_author <> v_uid THEN RAISE EXCEPTION 'Only the post author can pin or mark helpful answers'; END IF;

  UPDATE public.post_comments
  SET
    is_pinned = COALESCE(p_pinned, is_pinned),
    is_helpful_answer = COALESCE(p_helpful, is_helpful_answer),
    updated_at = now()
  WHERE id = p_comment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_comment_badge(UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_comment_badge(UUID, BOOLEAN, BOOLEAN) TO authenticated;

-- 7. Realtime publications for Reaction Levels & Challenges
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'post_reaction_levels') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.post_reaction_levels;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_challenge_participants') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.study_challenge_participants;
    END IF;
  END IF;
END $$;

COMMIT;
