BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS idx_focus_sessions_user_id_id
  ON public.focus_sessions(user_id, id);

CREATE TABLE IF NOT EXISTS public.focus_interruptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  interrupted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, id)
);

ALTER TABLE public.focus_interruptions
  DROP CONSTRAINT IF EXISTS focus_interruptions_user_session_fkey;
ALTER TABLE public.focus_interruptions
  ADD CONSTRAINT focus_interruptions_user_session_fkey
  FOREIGN KEY (user_id, session_id)
  REFERENCES public.focus_sessions(user_id, id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS public.xp_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.focus_sessions(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id)
);

CREATE TABLE IF NOT EXISTS public.challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL,
  target_seconds INTEGER NOT NULL CHECK (target_seconds > 0),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS public.challenge_progress (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  challenge_id UUID NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  progress_seconds INTEGER NOT NULL DEFAULT 0 CHECK (progress_seconds >= 0),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS public.focus_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  invite_code TEXT NOT NULL UNIQUE CHECK (invite_code ~ '^[A-Z0-9]{8}$'),
  goal_minutes INTEGER NOT NULL DEFAULT 25 CHECK (goal_minutes BETWEEN 1 AND 360),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.focus_room_members (
  room_id UUID NOT NULL REFERENCES public.focus_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'focusing', 'on_break')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.ai_study_coach_usage (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::DATE,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (user_id, usage_date)
);

CREATE OR REPLACE FUNCTION public.consume_study_coach_quota(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  allowed BOOLEAN := false;
BEGIN
  IF target_user_id IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.ai_study_coach_usage (user_id, usage_date, request_count)
  VALUES (target_user_id, (pg_catalog.now() AT TIME ZONE 'UTC')::DATE, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET request_count = public.ai_study_coach_usage.request_count + 1
    WHERE public.ai_study_coach_usage.request_count < 10
  RETURNING true INTO allowed;
  RETURN COALESCE(allowed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_study_coach_quota(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_study_coach_quota(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.award_focus_xp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'completed' AND NEW.duration_seconds > 0 THEN
    INSERT INTO public.xp_events (user_id, session_id, amount, reason)
    VALUES (
      NEW.user_id,
      NEW.id,
      GREATEST(1, pg_catalog.floor(NEW.duration_seconds::NUMERIC / 60)::INTEGER),
      'completed_focus_session'
    )
    ON CONFLICT (session_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.award_focus_xp() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS focus_sessions_award_xp ON public.focus_sessions;
CREATE TRIGGER focus_sessions_award_xp
  AFTER INSERT OR UPDATE OF status, duration_seconds ON public.focus_sessions
  FOR EACH ROW EXECUTE FUNCTION public.award_focus_xp();

CREATE OR REPLACE FUNCTION public.is_focus_room_member(target_room_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.focus_room_members AS member
    WHERE member.room_id = target_room_id
      AND member.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.join_focus_room(room_invite_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id UUID := auth.uid();
  target_room_id UUID;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to join a focus room';
  END IF;
  SELECT room.id INTO target_room_id
  FROM public.focus_rooms AS room
  WHERE room.invite_code = pg_catalog.upper(room_invite_code)
    AND room.is_active
    AND (room.ends_at IS NULL OR room.ends_at > pg_catalog.now());
  IF target_room_id IS NULL THEN
    RAISE EXCEPTION 'Focus room invitation is invalid or expired';
  END IF;
  INSERT INTO public.focus_room_members (room_id, user_id)
  VALUES (target_room_id, caller_id)
  ON CONFLICT (room_id, user_id) DO UPDATE
    SET last_seen_at = pg_catalog.now();
  RETURN target_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_focus_room_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.focus_room_members (room_id, user_id)
  VALUES (NEW.id, NEW.created_by)
  ON CONFLICT (room_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.is_focus_room_member(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_focus_room(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_focus_room_owner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_focus_room_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_focus_room(TEXT) TO authenticated;
DROP TRIGGER IF EXISTS focus_rooms_add_owner ON public.focus_rooms;
CREATE TRIGGER focus_rooms_add_owner
  AFTER INSERT ON public.focus_rooms
  FOR EACH ROW EXECUTE FUNCTION public.add_focus_room_owner();

CREATE INDEX IF NOT EXISTS idx_interruptions_user_session ON public.focus_interruptions(user_id, session_id, interrupted_at);
CREATE INDEX IF NOT EXISTS idx_challenges_window ON public.challenges(starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_room_members_user ON public.focus_room_members(user_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_coach_usage_date ON public.ai_study_coach_usage(usage_date);

ALTER TABLE public.focus_interruptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_study_coach_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS focus_interruptions_select_own ON public.focus_interruptions;
CREATE POLICY focus_interruptions_select_own ON public.focus_interruptions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS focus_interruptions_insert_own ON public.focus_interruptions;
CREATE POLICY focus_interruptions_insert_own ON public.focus_interruptions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS focus_interruptions_delete_own ON public.focus_interruptions;
CREATE POLICY focus_interruptions_delete_own ON public.focus_interruptions
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS xp_events_select_own ON public.xp_events;
CREATE POLICY xp_events_select_own ON public.xp_events
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS challenges_select_authenticated ON public.challenges;
CREATE POLICY challenges_select_authenticated ON public.challenges
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS challenge_progress_select_own ON public.challenge_progress;
CREATE POLICY challenge_progress_select_own ON public.challenge_progress
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS focus_rooms_select_member ON public.focus_rooms;
CREATE POLICY focus_rooms_select_member ON public.focus_rooms
  FOR SELECT TO authenticated USING (
    created_by = (SELECT auth.uid()) OR public.is_focus_room_member(id)
  );
DROP POLICY IF EXISTS focus_rooms_insert_owner ON public.focus_rooms;
CREATE POLICY focus_rooms_insert_owner ON public.focus_rooms
  FOR INSERT TO authenticated WITH CHECK (created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS focus_rooms_update_owner ON public.focus_rooms;
CREATE POLICY focus_rooms_update_owner ON public.focus_rooms
  FOR UPDATE TO authenticated USING (created_by = (SELECT auth.uid()))
  WITH CHECK (created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS focus_rooms_delete_owner ON public.focus_rooms;
CREATE POLICY focus_rooms_delete_owner ON public.focus_rooms
  FOR DELETE TO authenticated USING (created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS room_members_select_peers ON public.focus_room_members;
CREATE POLICY room_members_select_peers ON public.focus_room_members
  FOR SELECT TO authenticated USING (
    public.is_focus_room_member(room_id)
  );
DROP POLICY IF EXISTS room_members_update_self ON public.focus_room_members;
CREATE POLICY room_members_update_self ON public.focus_room_members
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS room_members_delete_self ON public.focus_room_members;
CREATE POLICY room_members_delete_self ON public.focus_room_members
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, DELETE ON public.focus_interruptions TO authenticated;
GRANT SELECT ON public.xp_events, public.challenges, public.challenge_progress TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.focus_rooms TO authenticated;
GRANT SELECT, DELETE ON public.focus_room_members TO authenticated;
GRANT UPDATE (status, last_seen_at) ON public.focus_room_members TO authenticated;
GRANT ALL ON public.ai_study_coach_usage TO service_role;

ALTER TABLE public.focus_room_members REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'focus_room_members'
    ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.focus_room_members;
  END IF;
END;
$$;

COMMIT;
