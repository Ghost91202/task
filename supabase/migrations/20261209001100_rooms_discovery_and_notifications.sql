BEGIN;

-- ============================================================================
-- ADVANCED STUDY ROOM DISCOVERY, HOST CONTROLS, PRESENCE HEARTBEAT & STORAGE
-- ============================================================================

-- 1. Storage bucket for optional post media (images validated on upload)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'post-media',
      'post-media',
      true,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS post_media_read ON storage.objects;
    CREATE POLICY post_media_read ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'post-media');

    DROP POLICY IF EXISTS post_media_insert ON storage.objects;
    CREATE POLICY post_media_insert ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'post-media' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS post_media_delete ON storage.objects;
    CREATE POLICY post_media_delete ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'post-media' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;

-- 2. Discoverable Study Rooms RPC (respects blocks, privacy, capacity, never fabricates rooms)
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
  ORDER BY r.created_at DESC
  LIMIT 40;
$$;

CREATE OR REPLACE FUNCTION public.join_discoverable_focus_room(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.focus_rooms%ROWTYPE;
  v_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room
  FROM public.focus_rooms
  WHERE id = p_room_id AND is_active = true AND (ends_at IS NULL OR ends_at > now())
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study room is closed or unavailable';
  END IF;

  IF public.is_blocked_either(v_uid, v_room.created_by) THEN
    RAISE EXCEPTION 'Study room is unavailable';
  END IF;

  IF NOT (
    v_room.created_by = v_uid
    OR v_room.visibility = 'public'
    OR (v_room.visibility = 'friends' AND public.are_friends(v_uid, v_room.created_by))
    OR (v_room.visibility = 'followers' AND public.is_following(v_uid, v_room.created_by))
    OR (v_room.visibility = 'group' AND v_room.group_id IS NOT NULL AND public.is_group_member(v_room.group_id, v_uid))
  ) THEN
    RAISE EXCEPTION 'Invitation code required to join this private room';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.focus_room_members WHERE room_id = p_room_id;
  IF v_count >= v_room.max_participants AND NOT EXISTS (
    SELECT 1 FROM public.focus_room_members WHERE room_id = p_room_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Study room is currently full';
  END IF;

  INSERT INTO public.focus_room_members (room_id, user_id, status, last_seen_at)
  VALUES (p_room_id, v_uid, 'idle', now())
  ON CONFLICT (room_id, user_id) DO UPDATE SET last_seen_at = now();
END;
$$;

-- 3. Host moderation & timer control inside study rooms
CREATE OR REPLACE FUNCTION public.focus_room_host_action(
  p_room UUID,
  p_action TEXT,
  p_announcement TEXT DEFAULT NULL,
  p_chat_enabled BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.focus_rooms%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_room FROM public.focus_rooms WHERE id = p_room AND is_active = true FOR UPDATE;
  IF NOT FOUND OR v_room.created_by <> v_uid THEN
    RAISE EXCEPTION 'Only the room host can perform this action';
  END IF;

  IF p_action = 'reset_timer' THEN
    UPDATE public.focus_rooms SET session_started_at = NULL, timer_phase = 'idle' WHERE id = p_room;
    UPDATE public.focus_room_members SET status = 'idle' WHERE room_id = p_room;
  ELSIF p_action = 'toggle_chat' THEN
    UPDATE public.focus_rooms SET chat_enabled = COALESCE(p_chat_enabled, NOT chat_enabled) WHERE id = p_room;
  ELSIF p_action = 'set_announcement' THEN
    UPDATE public.focus_rooms SET announcement = NULLIF(left(trim(coalesce(p_announcement, '')), 240), '') WHERE id = p_room;
  ELSE
    RAISE EXCEPTION 'Unsupported room action';
  END IF;
END;
$$;

-- 4. Opt-in Manual Study Presence (no GPS, expires automatically after 3 minutes)
CREATE OR REPLACE FUNCTION public.upsert_study_presence(
  p_country TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_mode TEXT DEFAULT 'solo'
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
  IF v_country IS NULL THEN
    RETURN;
  END IF;

  v_mode := CASE WHEN p_mode IN ('solo', 'room') THEN p_mode ELSE 'solo' END;

  INSERT INTO public.active_study_presence (user_id, country, city, mode, expires_at, updated_at)
  VALUES (v_uid, v_country, v_city, v_mode, now() + interval '3 minutes', now())
  ON CONFLICT (user_id) DO UPDATE SET
    country = EXCLUDED.country,
    city = EXCLUDED.city,
    mode = EXCLUDED.mode,
    expires_at = EXCLUDED.expires_at,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_study_presence()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.active_study_presence WHERE user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION
  public.list_discoverable_focus_rooms(TEXT, TEXT),
  public.join_discoverable_focus_room(UUID),
  public.focus_room_host_action(UUID, TEXT, TEXT, BOOLEAN),
  public.upsert_study_presence(TEXT, TEXT, TEXT),
  public.clear_study_presence()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.list_discoverable_focus_rooms(TEXT, TEXT),
  public.join_discoverable_focus_room(UUID),
  public.focus_room_host_action(UUID, TEXT, TEXT, BOOLEAN),
  public.upsert_study_presence(TEXT, TEXT, TEXT),
  public.clear_study_presence()
TO authenticated;

-- 5. Enable Realtime for room chat, room timer state, and social notifications when publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'room_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.room_messages;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'focus_rooms') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.focus_rooms;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'social_notifications') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_notifications;
    END IF;
  END IF;
END $$;

COMMIT;
