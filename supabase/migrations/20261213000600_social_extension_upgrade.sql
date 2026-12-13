BEGIN;

-- ============================================================================
-- 7ASK SOCIAL STUDY EXTENSION UPGRADE
-- Voice messages, study status, study events, chat polls, collaborative streaks,
-- study stories, study buddy matching, study passport & conversation search.
-- Strictly additive migration preserving all existing data and RLS policies.
-- ============================================================================

-- 1. Extend message types & room messages for voice notes, polls, events & study actions
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_message_type_check
  CHECK (message_type IN (
    'text', 'image', 'document', 'voice', 'poll', 'study_event',
    'flashcard_deck', 'task_share', 'goal_share', 'achievement_share',
    'study_resource', 'room_invite', 'study_plan', 'journal', 'challenge', 'system'
  ));

ALTER TABLE public.room_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS audio_duration_seconds INT,
  ADD COLUMN IF NOT EXISTS audio_waveform JSONB DEFAULT '[]'::jsonb;

-- Private storage bucket for short voice messages (max 5 MB)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'message-audio',
      'message-audio',
      false,
      5242880,
      ARRAY['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm', 'audio/ogg']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS msg_audio_insert ON storage.objects;
    CREATE POLICY msg_audio_insert ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'message-audio' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS msg_audio_read ON storage.objects;
    CREATE POLICY msg_audio_read ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'message-audio'
        AND (
          (storage.foldername(name))[1] = auth.uid()::text
          OR EXISTS (
            SELECT 1 FROM public.messages m
            JOIN public.conversation_members cm ON cm.conversation_id = m.conversation_id
            WHERE cm.user_id = auth.uid()
              AND cm.membership_status = 'active'
              AND m.attachment_url LIKE '%' || storage.objects.name || '%'
          )
          OR EXISTS (
            SELECT 1 FROM public.room_messages rm
            JOIN public.focus_room_members fm ON fm.room_id = rm.room_id
            WHERE fm.user_id = auth.uid()
              AND rm.audio_url LIKE '%' || storage.objects.name || '%'
          )
        )
      );

    DROP POLICY IF EXISTS msg_audio_delete ON storage.objects;
    CREATE POLICY msg_audio_delete ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'message-audio' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;

-- Update send_conversation_message to guard voice notes on unaccepted message requests too
CREATE OR REPLACE FUNCTION public.send_conversation_message(
  p_conversation_id UUID,
  p_client_message_id TEXT,
  p_message_type TEXT DEFAULT 'text',
  p_content TEXT DEFAULT '',
  p_reply_to_message_id UUID DEFAULT NULL,
  p_forwarded_from_message_id UUID DEFAULT NULL,
  p_attachment_url TEXT DEFAULT NULL,
  p_attachment_name TEXT DEFAULT NULL,
  p_attachment_mime TEXT DEFAULT NULL,
  p_attachment_size_bytes INT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_conv public.conversations%ROWTYPE;
  v_sender_member public.conversation_members%ROWTYPE;
  v_existing public.messages%ROWTYPE;
  v_msg public.messages%ROWTYPE;
  v_req public.message_requests%ROWTYPE;
  v_recent_count INT;
  v_preview TEXT;
  v_sender_name TEXT;
  v_rec RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_existing FROM public.messages
  WHERE conversation_id = p_conversation_id AND sender_id = v_uid AND client_message_id = p_client_message_id;
  IF FOUND THEN RETURN v_existing; END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversation not found'; END IF;

  SELECT * INTO v_sender_member FROM public.conversation_members
  WHERE conversation_id = p_conversation_id AND user_id = v_uid;
  IF NOT FOUND OR v_sender_member.membership_status <> 'active' THEN
    RAISE EXCEPTION 'You are not an active member of this conversation';
  END IF;

  IF v_conv.kind = 'group' AND v_conv.announcement_only AND v_sender_member.role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only group administrators can send messages in announcement mode';
  END IF;

  IF v_conv.kind = 'direct' THEN
    IF EXISTS (
      SELECT 1 FROM public.conversation_members cm
      WHERE cm.conversation_id = p_conversation_id AND cm.user_id <> v_uid
        AND public.is_blocked_either(v_uid, cm.user_id)
    ) THEN
      RAISE EXCEPTION 'Cannot send messages to a blocked user';
    END IF;

    SELECT * INTO v_req FROM public.message_requests WHERE conversation_id = p_conversation_id FOR UPDATE;
    IF FOUND AND v_req.status <> 'accepted' THEN
      IF v_req.status IN ('declined', 'blocked') THEN
        RAISE EXCEPTION 'Message request was not accepted';
      END IF;
      IF v_req.requester_id = v_uid THEN
        IF v_req.message_count >= 1 THEN
          RAISE EXCEPTION 'Wait for the recipient to accept your message request before sending more messages';
        END IF;
        IF p_attachment_url IS NOT NULL OR p_message_type IN ('image', 'document', 'voice') THEN
          RAISE EXCEPTION 'Attachments and voice messages cannot be sent until the message request is accepted';
        END IF;
        UPDATE public.message_requests SET message_count = message_count + 1, updated_at = now()
        WHERE id = v_req.id;
      END IF;
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_recent_count FROM public.messages
  WHERE sender_id = v_uid AND created_at > now() - interval '60 seconds';
  IF v_recent_count >= 30 THEN
    RAISE EXCEPTION 'Slow down — too many messages sent in a short time';
  END IF;

  IF trim(coalesce(p_content, '')) = '' AND p_attachment_url IS NULL AND p_message_type = 'text' THEN
    RAISE EXCEPTION 'Message cannot be empty';
  END IF;

  INSERT INTO public.messages (
    conversation_id, sender_id, client_message_id, message_type, content,
    reply_to_message_id, forwarded_from_message_id,
    attachment_url, attachment_name, attachment_mime, attachment_size_bytes, metadata
  ) VALUES (
    p_conversation_id, v_uid, p_client_message_id, p_message_type, trim(coalesce(p_content, '')),
    p_reply_to_message_id, p_forwarded_from_message_id,
    p_attachment_url, p_attachment_name, p_attachment_mime, p_attachment_size_bytes, COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING * INTO v_msg;

  v_preview := CASE
    WHEN p_message_type = 'image' THEN COALESCE(NULLIF(left(trim(p_content), 120), ''), '📷 Photo')
    WHEN p_message_type = 'document' THEN '📎 ' || COALESCE(p_attachment_name, 'Document')
    WHEN p_message_type = 'voice' THEN '🎤 Voice message'
    WHEN p_message_type = 'poll' THEN '📊 ' || COALESCE(NULLIF(left(trim(p_content), 120), ''), 'Poll')
    WHEN p_message_type = 'study_event' THEN '📅 ' || COALESCE(NULLIF(left(trim(p_content), 120), ''), 'Study event')
    WHEN p_message_type = 'flashcard_deck' THEN '🃏 Flashcard deck'
    WHEN p_message_type = 'task_share' THEN '✅ Shared study task'
    WHEN p_message_type = 'goal_share' THEN '🎯 Shared goal'
    WHEN p_message_type = 'achievement_share' THEN '🏅 Achievement'
    WHEN p_message_type = 'room_invite' THEN '🎯 Study room invitation'
    WHEN p_message_type = 'study_plan' THEN '🗓️ Shared study plan'
    WHEN p_message_type = 'journal' THEN '📔 Shared study journal'
    WHEN p_message_type = 'challenge' THEN '🏆 Study challenge'
    ELSE left(trim(p_content), 140)
  END;

  UPDATE public.conversations
  SET
    last_message_id = v_msg.id,
    last_message_preview = v_preview,
    last_message_at = v_msg.created_at,
    last_sender_id = v_uid,
    updated_at = v_msg.created_at
  WHERE id = p_conversation_id;

  UPDATE public.conversation_members
  SET
    unread_count = CASE WHEN user_id = v_uid THEN 0 ELSE unread_count + 1 END,
    last_read_message_id = CASE WHEN user_id = v_uid THEN v_msg.id ELSE last_read_message_id END,
    last_read_at = CASE WHEN user_id = v_uid THEN v_msg.created_at ELSE last_read_at END,
    updated_at = v_msg.created_at
  WHERE conversation_id = p_conversation_id
    AND membership_status IN ('active', 'pending_request');

  SELECT COALESCE(display_name, username, 'Someone') INTO v_sender_name
  FROM public.profiles WHERE id = v_uid;

  FOR v_rec IN
    SELECT cm.user_id, cm.membership_status, cm.is_muted, cm.muted_until
    FROM public.conversation_members cm
    WHERE cm.conversation_id = p_conversation_id
      AND cm.user_id <> v_uid
      AND cm.membership_status IN ('active', 'pending_request')
      AND NOT public.is_blocked_either(v_uid, cm.user_id)
  LOOP
    IF NOT (v_rec.is_muted AND (v_rec.muted_until IS NULL OR v_rec.muted_until > now())) THEN
      INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
      VALUES (
        v_rec.user_id,
        v_uid,
        CASE
          WHEN v_rec.membership_status = 'pending_request' THEN 'message_request'
          WHEN v_conv.kind = 'group' THEN 'group_message'
          ELSE 'dm_message'
        END,
        CASE
          WHEN v_rec.membership_status = 'pending_request' THEN 'Message request from ' || v_sender_name
          WHEN v_conv.kind = 'group' THEN COALESCE(v_conv.title, 'Study Group') || ' · ' || v_sender_name
          ELSE v_sender_name
        END,
        v_preview,
        'conversation',
        p_conversation_id
      );
    END IF;
  END LOOP;

  RETURN v_msg;
END;
$$;

-- 2. Temporary Study Status, Study Buddy Preferences & Study Passport on Profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS study_status_preset TEXT
    CHECK (study_status_preset IS NULL OR study_status_preset IN ('studying', 'available', 'deep_work', 'on_break', 'exam_prep', 'dnd', 'custom')),
  ADD COLUMN IF NOT EXISTS study_status_text TEXT,
  ADD COLUMN IF NOT EXISTS study_status_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS study_status_visibility TEXT NOT NULL DEFAULT 'friends'
    CHECK (study_status_visibility IN ('everyone', 'followers', 'friends', 'nobody')),
  ADD COLUMN IF NOT EXISTS study_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_minor BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS passport_milestone_ids TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS passport_visibility TEXT NOT NULL DEFAULT 'followers'
    CHECK (passport_visibility IN ('everyone', 'followers', 'friends', 'only_me'));

CREATE OR REPLACE FUNCTION public.get_visible_study_status(p_target_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_target_id IS NULL THEN RETURN NULL; END IF;
  IF v_uid <> p_target_id AND public.is_blocked_either(v_uid, p_target_id) THEN RETURN NULL; END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = p_target_id;
  IF NOT FOUND OR v_prof.study_status_preset IS NULL THEN RETURN NULL; END IF;
  IF v_prof.study_status_expires_at IS NOT NULL AND v_prof.study_status_expires_at <= now() THEN
    RETURN NULL;
  END IF;

  IF v_uid <> p_target_id THEN
    IF v_prof.study_status_visibility = 'nobody' THEN RETURN NULL;
    ELSIF v_prof.study_status_visibility = 'friends' AND NOT public.are_friends(v_uid, p_target_id) THEN RETURN NULL;
    ELSIF v_prof.study_status_visibility = 'followers' AND NOT public.is_following(v_uid, p_target_id) THEN RETURN NULL;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'preset', v_prof.study_status_preset,
    'text', v_prof.study_status_text,
    'expires_at', v_prof.study_status_expires_at
  );
END;
$$;

-- 3. Study Events & RSVPs
CREATE TABLE IF NOT EXISTS public.study_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  room_id UUID REFERENCES public.focus_rooms(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  subject_name TEXT,
  event_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 45 CHECK (duration_minutes BETWEEN 10 AND 360),
  description TEXT,
  reminder_minutes_before INT NOT NULL DEFAULT 15 CHECK (reminder_minutes_before BETWEEN 0 AND 1440),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_event_participants (
  event_id UUID NOT NULL REFERENCES public.study_events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rsvp_status TEXT NOT NULL DEFAULT 'invited' CHECK (rsvp_status IN ('invited', 'accepted', 'declined', 'maybe')),
  added_to_planner BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE OR REPLACE FUNCTION public.is_study_event_participant(p_event_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_event_participants
    WHERE event_id = p_event_id AND user_id = p_user_id
  );
$$;

ALTER TABLE public.study_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_event_participants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS study_events_select ON public.study_events;
CREATE POLICY study_events_select ON public.study_events FOR SELECT TO authenticated
  USING (
    creator_id = auth.uid()
    OR (conversation_id IS NOT NULL AND public.is_active_conversation_member(conversation_id, auth.uid()))
    OR (group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()))
    OR public.is_study_event_participant(id, auth.uid())
  );

DROP POLICY IF EXISTS study_events_write ON public.study_events;
CREATE POLICY study_events_write ON public.study_events FOR ALL TO authenticated
  USING (creator_id = auth.uid())
  WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS study_event_participants_select ON public.study_event_participants;
CREATE POLICY study_event_participants_select ON public.study_event_participants FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.study_events se WHERE se.id = event_id AND (se.creator_id = auth.uid() OR (se.conversation_id IS NOT NULL AND public.is_active_conversation_member(se.conversation_id, auth.uid())) OR (se.group_id IS NOT NULL AND public.is_group_member(se.group_id, auth.uid())))));

DROP POLICY IF EXISTS study_event_participants_write ON public.study_event_participants;
CREATE POLICY study_event_participants_write ON public.study_event_participants FOR ALL TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.study_events se WHERE se.id = event_id AND se.creator_id = auth.uid()))
  WITH CHECK (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.study_events se WHERE se.id = event_id AND se.creator_id = auth.uid()));

-- 4. Conversation & Group Polls
CREATE TABLE IF NOT EXISTS public.chat_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK (char_length(trim(question)) BETWEEN 2 AND 240),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  allow_multiple BOOLEAN NOT NULL DEFAULT false,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chat_poll_votes (
  poll_id UUID NOT NULL REFERENCES public.chat_polls(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_index INT NOT NULL CHECK (option_index >= 0 AND option_index <= 12),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id, option_index)
);

ALTER TABLE public.chat_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_polls_select ON public.chat_polls;
CREATE POLICY chat_polls_select ON public.chat_polls FOR SELECT TO authenticated
  USING (public.is_active_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS chat_polls_insert ON public.chat_polls;
CREATE POLICY chat_polls_insert ON public.chat_polls FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.uid() AND public.is_active_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS chat_poll_votes_select ON public.chat_poll_votes;
CREATE POLICY chat_poll_votes_select ON public.chat_poll_votes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_polls cp
      WHERE cp.id = chat_poll_votes.poll_id
        AND public.is_active_conversation_member(cp.conversation_id, auth.uid())
        AND (NOT cp.is_anonymous OR chat_poll_votes.user_id = auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.vote_chat_poll(p_poll_id UUID, p_option_indexes INT[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_poll public.chat_polls%ROWTYPE;
  v_opt INT;
  v_max_idx INT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_poll FROM public.chat_polls WHERE id = p_poll_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_active_conversation_member(v_poll.conversation_id, v_uid) THEN
    RAISE EXCEPTION 'Poll not accessible';
  END IF;
  IF v_poll.expires_at IS NOT NULL AND v_poll.expires_at <= now() THEN
    RAISE EXCEPTION 'This poll has closed';
  END IF;
  IF array_length(p_option_indexes, 1) IS NULL OR array_length(p_option_indexes, 1) = 0 THEN
    RAISE EXCEPTION 'Select at least one option';
  END IF;
  IF NOT v_poll.allow_multiple AND array_length(p_option_indexes, 1) > 1 THEN
    RAISE EXCEPTION 'Only one option is allowed in this poll';
  END IF;

  v_max_idx := jsonb_array_length(v_poll.options) - 1;
  DELETE FROM public.chat_poll_votes WHERE poll_id = p_poll_id AND user_id = v_uid;

  FOREACH v_opt IN ARRAY p_option_indexes LOOP
    IF v_opt < 0 OR v_opt > v_max_idx THEN
      RAISE EXCEPTION 'Invalid poll option';
    END IF;
    INSERT INTO public.chat_poll_votes (poll_id, user_id, option_index)
    VALUES (p_poll_id, v_uid, v_opt)
    ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN (
    SELECT jsonb_build_object(
      'poll_id', p_poll_id,
      'counts', (
        SELECT jsonb_agg(COALESCE(v.cnt, 0) ORDER BY idx)
        FROM generate_series(0, v_max_idx) AS idx
        LEFT JOIN (
          SELECT option_index, COUNT(*)::int AS cnt
          FROM public.chat_poll_votes
          WHERE poll_id = p_poll_id
          GROUP BY option_index
        ) v ON v.option_index = idx
      ),
      'my_votes', COALESCE((
        SELECT jsonb_agg(option_index ORDER BY option_index)
        FROM public.chat_poll_votes
        WHERE poll_id = p_poll_id AND user_id = v_uid
      ), '[]'::jsonb)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_chat_poll_results(p_poll_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_poll public.chat_polls%ROWTYPE;
  v_max_idx INT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_poll FROM public.chat_polls WHERE id = p_poll_id;
  IF NOT FOUND OR NOT public.is_active_conversation_member(v_poll.conversation_id, v_uid) THEN
    RAISE EXCEPTION 'Poll not accessible';
  END IF;
  v_max_idx := GREATEST(0, jsonb_array_length(v_poll.options) - 1);
  RETURN jsonb_build_object(
    'poll_id', p_poll_id,
    'counts', (
      SELECT jsonb_agg(COALESCE(v.cnt, 0) ORDER BY idx)
      FROM generate_series(0, v_max_idx) AS idx
      LEFT JOIN (
        SELECT option_index, COUNT(*)::int AS cnt
        FROM public.chat_poll_votes
        WHERE poll_id = p_poll_id
        GROUP BY option_index
      ) v ON v.option_index = idx
    ),
    'my_votes', COALESCE((
      SELECT jsonb_agg(option_index ORDER BY option_index)
      FROM public.chat_poll_votes
      WHERE poll_id = p_poll_id AND user_id = v_uid
    ), '[]'::jsonb)
  );
END;
$$;

-- 5. Collaborative Streaks (real session-backed & deduplicated per session_id)
CREATE TABLE IF NOT EXISTS public.collaborative_streaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  partner_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  goal_sessions INT NOT NULL DEFAULT 3 CHECK (goal_sessions >= 1),
  goal_minutes INT NOT NULL DEFAULT 180 CHECK (goal_minutes >= 15),
  flexible_breaks BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.collaborative_streak_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  streak_id UUID NOT NULL REFERENCES public.collaborative_streaks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  minutes INT NOT NULL CHECK (minutes > 0 AND minutes <= 600),
  contributed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (streak_id, session_id)
);

CREATE OR REPLACE FUNCTION public.is_collaborative_streak_member(p_streak_id UUID, p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.collaborative_streaks cs
    WHERE cs.id = p_streak_id
      AND (
        cs.creator_id = p_uid
        OR cs.partner_id = p_uid
        OR (cs.group_id IS NOT NULL AND public.is_group_member(cs.group_id, p_uid))
      )
  );
$$;

ALTER TABLE public.collaborative_streaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collaborative_streak_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS collab_streaks_select ON public.collaborative_streaks;
CREATE POLICY collab_streaks_select ON public.collaborative_streaks FOR SELECT TO authenticated
  USING (public.is_collaborative_streak_member(id, auth.uid()));

DROP POLICY IF EXISTS collab_streaks_insert ON public.collaborative_streaks;
CREATE POLICY collab_streaks_insert ON public.collaborative_streaks FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS collab_contrib_rw ON public.collaborative_streak_contributions;
CREATE POLICY collab_contrib_rw ON public.collaborative_streak_contributions FOR ALL TO authenticated
  USING (public.is_collaborative_streak_member(streak_id, auth.uid()))
  WITH CHECK (user_id = auth.uid() AND public.is_collaborative_streak_member(streak_id, auth.uid()));

-- 6. Study Stories (24h auto-expiring, configurable visibility, early delete & report)
CREATE TABLE IF NOT EXISTS public.study_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'progress'
    CHECK (category IN ('progress', 'goal', 'achievement', 'desk', 'exam', 'reflection')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  caption TEXT,
  media_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'friends'
    CHECK (visibility IN ('public', 'followers', 'friends', 'group')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_stories_active
  ON public.study_stories (expires_at DESC, created_at DESC);

ALTER TABLE public.study_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS study_stories_select ON public.study_stories;
CREATE POLICY study_stories_select ON public.study_stories FOR SELECT TO authenticated
  USING (
    expires_at > now()
    AND NOT public.is_blocked_either(auth.uid(), user_id)
    AND NOT EXISTS (SELECT 1 FROM public.user_mutes um WHERE um.muter_id = auth.uid() AND um.muted_id = study_stories.user_id)
    AND (
      user_id = auth.uid()
      OR visibility = 'public'
      OR (visibility = 'followers' AND public.is_following(auth.uid(), user_id))
      OR (visibility = 'friends' AND public.are_friends(auth.uid(), user_id))
      OR (visibility = 'group' AND group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS study_stories_write ON public.study_stories;
CREATE POLICY study_stories_write ON public.study_stories FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('post', 'comment', 'profile', 'group', 'room', 'story'));

-- 7. Upgraded Privacy-Conscious Study Buddy Matching (age-sensitive + transparent match reasons)
DROP FUNCTION IF EXISTS public.list_study_buddy_matches();
CREATE OR REPLACE FUNCTION public.list_study_buddy_matches()
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  "sharedInterests" TEXT[],
  study_preferences JSONB,
  match_reasons TEXT[]
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    peer.id,
    peer.username,
    peer.display_name,
    peer.avatar_url,
    shared.topics,
    jsonb_strip_nulls(jsonb_build_object(
      'session_minutes', peer.study_preferences->'session_minutes',
      'availability', peer.study_preferences->'availability',
      'languages', peer.study_preferences->'languages',
      'goal', peer.study_preferences->'goal'
    )) AS study_preferences,
    ARRAY_REMOVE(ARRAY[
      CASE WHEN cardinality(shared.topics) > 0 THEN 'Shared interests: ' || array_to_string(shared.topics[1:2], ', ') END,
      CASE WHEN (me.study_preferences->>'session_minutes') IS NOT NULL
        AND (me.study_preferences->>'session_minutes') = (peer.study_preferences->>'session_minutes')
        THEN 'Same focus block (' || (peer.study_preferences->>'session_minutes') || 'm)' END,
      CASE WHEN (me.study_preferences->>'availability') IS NOT NULL
        AND (me.study_preferences->>'availability') = (peer.study_preferences->>'availability')
        THEN 'Matching study window' END
    ], NULL) AS match_reasons
  FROM public.profiles me
  JOIN public.profiles peer ON peer.id <> me.id
  LEFT JOIN public.user_privacy_settings privacy ON privacy.user_id = peer.id
  CROSS JOIN LATERAL (
    SELECT ARRAY(
      SELECT DISTINCT lower(trim(p.topic))
      FROM unnest(peer.interests) AS p(topic)
      JOIN unnest(me.interests) AS m(topic) ON lower(trim(m.topic)) = lower(trim(p.topic))
      WHERE trim(p.topic) <> ''
      ORDER BY 1
    ) AS topics
  ) shared
  WHERE me.id = auth.uid()
    AND me.study_buddy_opt_in
    AND peer.study_buddy_opt_in
    AND peer.is_discoverable
    AND NOT peer.is_private
    AND peer.username IS NOT NULL
    AND COALESCE(privacy.show_in_search, true)
    AND COALESCE(peer.is_minor, false) = COALESCE(me.is_minor, false)
    AND NOT public.is_blocked_either(me.id, peer.id)
    AND (
      cardinality(shared.topics) > 0
      OR ((me.study_preferences->>'session_minutes') IS NOT NULL
          AND (me.study_preferences->>'session_minutes') = (peer.study_preferences->>'session_minutes'))
    )
  ORDER BY cardinality(shared.topics) DESC, peer.id
  LIMIT 30;
$$;

-- 8. Indexed In-Conversation Search RPC (enforces active membership & deleted/hidden exclusions)
CREATE INDEX IF NOT EXISTS idx_messages_conv_type_created
  ON public.messages (conversation_id, message_type, created_at DESC);

CREATE OR REPLACE FUNCTION public.search_conversation_messages(
  p_conversation_id UUID,
  p_query TEXT DEFAULT NULL,
  p_filter TEXT DEFAULT 'all',
  p_from TIMESTAMPTZ DEFAULT NULL,
  p_to TIMESTAMPTZ DEFAULT NULL
)
RETURNS SETOF public.messages
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.*
  FROM public.messages m
  JOIN public.conversation_members cm
    ON cm.conversation_id = m.conversation_id AND cm.user_id = auth.uid()
  WHERE m.conversation_id = p_conversation_id
    AND cm.membership_status = 'active'
    AND (cm.cleared_before_at IS NULL OR m.created_at > cm.cleared_before_at)
    AND m.deleted_for_everyone_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.message_hidden_for_users h
      WHERE h.message_id = m.id AND h.user_id = auth.uid()
    )
    AND (p_from IS NULL OR m.created_at >= p_from)
    AND (p_to IS NULL OR m.created_at <= p_to)
    AND (
      CASE COALESCE(p_filter, 'all')
        WHEN 'images' THEN m.message_type = 'image'
        WHEN 'documents' THEN m.message_type = 'document'
        WHEN 'links' THEN m.content ~* 'https?://'
        WHEN 'resources' THEN m.message_type IN ('study_plan', 'flashcard_deck', 'journal', 'task_share', 'goal_share', 'study_resource')
        WHEN 'invitations' THEN m.message_type IN ('room_invite', 'challenge', 'study_event')
        WHEN 'voice' THEN m.message_type = 'voice'
        ELSE true
      END
    )
    AND (
      nullif(trim(coalesce(p_query, '')), '') IS NULL
      OR lower(coalesce(m.content, '')) LIKE '%' || lower(trim(p_query)) || '%'
      OR lower(coalesce(m.attachment_name, '')) LIKE '%' || lower(trim(p_query)) || '%'
    )
  ORDER BY m.created_at DESC
  LIMIT 60;
$$;

-- 9. Grants
REVOKE ALL ON FUNCTION
  public.get_visible_study_status(UUID),
  public.is_study_event_participant(UUID, UUID),
  public.vote_chat_poll(UUID, INT[]),
  public.get_chat_poll_results(UUID),
  public.is_collaborative_streak_member(UUID, UUID),
  public.list_study_buddy_matches(),
  public.search_conversation_messages(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_visible_study_status(UUID),
  public.is_study_event_participant(UUID, UUID),
  public.vote_chat_poll(UUID, INT[]),
  public.get_chat_poll_results(UUID),
  public.is_collaborative_streak_member(UUID, UUID),
  public.list_study_buddy_matches(),
  public.search_conversation_messages(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
TO authenticated;

COMMIT;
