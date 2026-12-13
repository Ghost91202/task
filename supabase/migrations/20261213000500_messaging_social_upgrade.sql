BEGIN;

-- ============================================================================
-- 7ASK MESSAGING, STUDY ROOM TIMER/CHAT, REACTIONS, POLLS & ENGAGEMENT UPGRADE
-- Strictly additive migration preserving all existing data and RLS security.
-- ============================================================================

-- 1. Messaging Privacy & Notification Preferences
ALTER TABLE public.user_privacy_settings
  ADD COLUMN IF NOT EXISTS who_can_message TEXT NOT NULL DEFAULT 'friends'
    CHECK (who_can_message IN ('everyone', 'followers', 'friends', 'nobody')),
  ADD COLUMN IF NOT EXISTS allow_message_requests BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_read_receipts BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_typing_indicators BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS who_can_see_online TEXT NOT NULL DEFAULT 'friends'
    CHECK (who_can_see_online IN ('everyone', 'followers', 'friends', 'nobody')),
  ADD COLUMN IF NOT EXISTS who_can_see_last_seen TEXT NOT NULL DEFAULT 'friends'
    CHECK (who_can_see_last_seen IN ('everyone', 'followers', 'friends', 'nobody'));

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS messages_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS message_requests_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mentions_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS focus_quiet_mode BOOLEAN NOT NULL DEFAULT true;

-- 2. Conversations, Members, Messages, Requests, Reactions, Receipts, Stars & Pins
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('direct', 'group')),
  direct_pair_key TEXT UNIQUE,
  group_id UUID UNIQUE REFERENCES public.groups(id) ON DELETE CASCADE,
  title TEXT,
  avatar_url TEXT,
  last_message_id UUID,
  last_message_preview TEXT,
  last_message_at TIMESTAMPTZ,
  last_sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  announcement_only BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_last_message
  ON public.conversations (last_message_at DESC NULLS LAST, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  membership_status TEXT NOT NULL DEFAULT 'active'
    CHECK (membership_status IN ('active', 'pending_request', 'declined', 'left', 'removed')),
  last_read_message_id UUID,
  last_read_at TIMESTAMPTZ,
  unread_count INT NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  pinned_at TIMESTAMPTZ,
  is_muted BOOLEAN NOT NULL DEFAULT false,
  muted_until TIMESTAMPTZ,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  is_priority BOOLEAN NOT NULL DEFAULT false,
  cleared_before_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conversation_members_user_inbox
  ON public.conversation_members (user_id, membership_status, is_archived, is_pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_message_id TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'image', 'document', 'study_resource', 'room_invite', 'study_plan', 'journal', 'challenge', 'system')),
  content TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 4000),
  reply_to_message_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  forwarded_from_message_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_size_bytes INT CHECK (attachment_size_bytes IS NULL OR (attachment_size_bytes >= 0 AND attachment_size_bytes <= 10485760)),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  edited_at TIMESTAMPTZ,
  deleted_for_everyone_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, sender_id, client_message_id)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.message_hidden_for_users (
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  hidden_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_msg
  ON public.message_reactions (message_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.message_receipts (
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.starred_messages (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);

CREATE TABLE IF NOT EXISTS public.pinned_messages (
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  pinned_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pinned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, message_id)
);

CREATE TABLE IF NOT EXISTS public.message_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL UNIQUE REFERENCES public.conversations(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'blocked')),
  message_count INT NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_id, recipient_id),
  CHECK (requester_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_message_requests_recipient
  ON public.message_requests (recipient_id, status, updated_at DESC);

-- Storage bucket for message attachments (images + PDF/TXT/MD study docs up to 10MB)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'message-attachments',
      'message-attachments',
      false,
      10485760,
      ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS msg_attach_insert ON storage.objects;
    CREATE POLICY msg_attach_insert ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'message-attachments' AND (storage.foldername(name))[1] = auth.uid()::text);

    DROP POLICY IF EXISTS msg_attach_read ON storage.objects;
    CREATE POLICY msg_attach_read ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'message-attachments'
        AND (
          (storage.foldername(name))[1] = auth.uid()::text
          OR EXISTS (
            SELECT 1 FROM public.messages m
            JOIN public.conversation_members cm ON cm.conversation_id = m.conversation_id
            WHERE cm.user_id = auth.uid()
              AND cm.membership_status = 'active'
              AND m.attachment_url LIKE '%' || storage.objects.name || '%'
          )
        )
      );

    DROP POLICY IF EXISTS msg_attach_delete ON storage.objects;
    CREATE POLICY msg_attach_delete ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'message-attachments' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;

-- 3. Membership & Privacy Helpers
CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conv_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conv_id
      AND user_id = p_user_id
      AND membership_status IN ('active', 'pending_request')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_conversation_member(p_conv_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conv_id
      AND user_id = p_user_id
      AND membership_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_message_user(p_sender UUID, p_recipient UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_priv public.user_privacy_settings%ROWTYPE;
  v_are_friends BOOLEAN;
  v_mutual_follow BOOLEAN;
  v_is_follower BOOLEAN;
BEGIN
  IF p_sender IS NULL OR p_recipient IS NULL OR p_sender = p_recipient THEN
    RETURN 'forbidden';
  END IF;
  IF public.is_blocked_either(p_sender, p_recipient) THEN
    RETURN 'blocked';
  END IF;

  SELECT * INTO v_priv FROM public.user_privacy_settings WHERE user_id = p_recipient;
  v_are_friends := public.are_friends(p_sender, p_recipient);
  v_is_follower := public.is_following(p_sender, p_recipient);
  v_mutual_follow := v_is_follower AND public.is_following(p_recipient, p_sender);

  IF v_are_friends OR v_mutual_follow THEN
    RETURN 'allowed';
  END IF;

  IF COALESCE(v_priv.who_can_message, 'friends') = 'nobody' THEN
    RETURN 'forbidden';
  ELSIF v_priv.who_can_message = 'everyone' THEN
    RETURN 'allowed';
  ELSIF v_priv.who_can_message = 'followers' AND v_is_follower THEN
    RETURN 'allowed';
  END IF;

  IF COALESCE(v_priv.allow_message_requests, true) THEN
    RETURN 'request';
  END IF;
  RETURN 'forbidden';
END;
$$;

-- 4. RLS Policies for Messaging
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_hidden_for_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starred_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pinned_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversations_select_member ON public.conversations;
CREATE POLICY conversations_select_member ON public.conversations
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(id, auth.uid()));

DROP POLICY IF EXISTS conversation_members_select ON public.conversation_members;
CREATE POLICY conversation_members_select ON public.conversation_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS conversation_members_update_own ON public.conversation_members;
CREATE POLICY conversation_members_update_own ON public.conversation_members
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS messages_select_member ON public.messages;
CREATE POLICY messages_select_member ON public.messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_members cm
      WHERE cm.conversation_id = messages.conversation_id
        AND cm.user_id = auth.uid()
        AND cm.membership_status IN ('active', 'pending_request')
        AND (cm.cleared_before_at IS NULL OR messages.created_at > cm.cleared_before_at)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.message_hidden_for_users h
      WHERE h.message_id = messages.id AND h.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS message_hidden_own ON public.message_hidden_for_users;
CREATE POLICY message_hidden_own ON public.message_hidden_for_users
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS message_reactions_select ON public.message_reactions;
CREATE POLICY message_reactions_select ON public.message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_reactions.message_id
        AND public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS message_reactions_write ON public.message_reactions;
CREATE POLICY message_reactions_write ON public.message_reactions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_reactions.message_id
        AND public.is_active_conversation_member(m.conversation_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS message_receipts_select ON public.message_receipts;
CREATE POLICY message_receipts_select ON public.message_receipts
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_receipts.message_id
        AND m.sender_id = auth.uid()
        AND public.is_active_conversation_member(m.conversation_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS starred_messages_own ON public.starred_messages;
CREATE POLICY starred_messages_own ON public.starred_messages
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS pinned_messages_select ON public.pinned_messages;
CREATE POLICY pinned_messages_select ON public.pinned_messages
  FOR SELECT TO authenticated
  USING (public.is_active_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS message_requests_select ON public.message_requests;
CREATE POLICY message_requests_select ON public.message_requests
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR recipient_id = auth.uid());

-- 5. Messaging RPCs
CREATE OR REPLACE FUNCTION public.start_or_get_direct_conversation(p_target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pair_key TEXT;
  v_conv public.conversations%ROWTYPE;
  v_perm TEXT;
  v_req public.message_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'Choose another user to message';
  END IF;

  v_perm := public.can_message_user(v_uid, p_target_user_id);
  IF v_perm = 'blocked' THEN
    RAISE EXCEPTION 'You cannot message this user';
  ELSIF v_perm = 'forbidden' THEN
    RAISE EXCEPTION 'This user does not accept messages from non-connections';
  END IF;

  v_pair_key := LEAST(v_uid::text, p_target_user_id::text) || ':' || GREATEST(v_uid::text, p_target_user_id::text);

  SELECT * INTO v_conv FROM public.conversations WHERE direct_pair_key = v_pair_key FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO v_req FROM public.message_requests WHERE conversation_id = v_conv.id;
    IF FOUND AND v_req.status = 'declined' AND v_perm = 'request' THEN
      RAISE EXCEPTION 'Message request was declined';
    END IF;
    IF v_perm = 'allowed' THEN
      UPDATE public.conversation_members
      SET membership_status = 'active', is_archived = false, updated_at = now()
      WHERE conversation_id = v_conv.id AND user_id IN (v_uid, p_target_user_id);
      IF FOUND THEN
        UPDATE public.message_requests SET status = 'accepted', updated_at = now()
        WHERE conversation_id = v_conv.id AND status = 'pending';
      END IF;
    END IF;
    RETURN jsonb_build_object(
      'conversation_id', v_conv.id,
      'status', CASE WHEN v_perm = 'allowed' THEN 'active' ELSE COALESCE(v_req.status, 'pending_request') END
    );
  END IF;

  INSERT INTO public.conversations (kind, direct_pair_key, created_by)
  VALUES ('direct', v_pair_key, v_uid)
  RETURNING * INTO v_conv;

  INSERT INTO public.conversation_members (conversation_id, user_id, role, membership_status)
  VALUES
    (v_conv.id, v_uid, 'member', 'active'),
    (v_conv.id, p_target_user_id, 'member', CASE WHEN v_perm = 'allowed' THEN 'active' ELSE 'pending_request' END);

  IF v_perm = 'request' THEN
    INSERT INTO public.message_requests (conversation_id, requester_id, recipient_id, status)
    VALUES (v_conv.id, v_uid, p_target_user_id, 'pending')
    ON CONFLICT (requester_id, recipient_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'conversation_id', v_conv.id,
    'status', CASE WHEN v_perm = 'allowed' THEN 'active' ELSE 'pending_request' END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_group_conversation(p_group_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group public.groups%ROWTYPE;
  v_conv_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.is_group_member(p_group_id, v_uid) THEN
    RAISE EXCEPTION 'Only group members can open this group chat';
  END IF;

  SELECT * INTO v_group FROM public.groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study group not found';
  END IF;

  SELECT id INTO v_conv_id FROM public.conversations WHERE group_id = p_group_id;
  IF v_conv_id IS NULL THEN
    INSERT INTO public.conversations (kind, group_id, title, avatar_url, created_by)
    VALUES ('group', p_group_id, v_group.name, v_group.avatar_url, v_group.owner_id)
    ON CONFLICT (group_id) DO UPDATE SET title = EXCLUDED.title, avatar_url = EXCLUDED.avatar_url
    RETURNING id INTO v_conv_id;
  END IF;

  -- Sync active group_members into conversation_members and mark removed users as removed
  INSERT INTO public.conversation_members (conversation_id, user_id, role, membership_status)
  SELECT v_conv_id, gm.user_id, gm.role, 'active'
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id
  ON CONFLICT (conversation_id, user_id) DO UPDATE SET
    role = EXCLUDED.role,
    membership_status = 'active',
    updated_at = now();

  UPDATE public.conversation_members cm
  SET membership_status = 'removed', updated_at = now()
  WHERE cm.conversation_id = v_conv_id
    AND cm.membership_status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = p_group_id AND gm.user_id = cm.user_id
    );

  RETURN v_conv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_message_request(p_request_id UUID, p_action TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.message_requests%ROWTYPE;
  v_actor_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_req FROM public.message_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.recipient_id <> v_uid THEN
    RAISE EXCEPTION 'Message request not found';
  END IF;

  IF p_action = 'accept' THEN
    UPDATE public.message_requests SET status = 'accepted', updated_at = now() WHERE id = p_request_id;
    UPDATE public.conversation_members
    SET membership_status = 'active', updated_at = now()
    WHERE conversation_id = v_req.conversation_id AND user_id = v_uid;

    SELECT COALESCE(display_name, username, 'Someone') INTO v_actor_name
    FROM public.profiles WHERE id = v_uid;
    INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (
      v_req.requester_id,
      v_uid,
      'message_accepted',
      'Message request accepted',
      v_actor_name || ' accepted your message request.',
      'conversation',
      v_req.conversation_id
    );
  ELSIF p_action = 'decline' THEN
    UPDATE public.message_requests SET status = 'declined', updated_at = now() WHERE id = p_request_id;
    UPDATE public.conversation_members
    SET membership_status = 'declined', is_archived = true, unread_count = 0, updated_at = now()
    WHERE conversation_id = v_req.conversation_id AND user_id = v_uid;
  ELSIF p_action = 'block' THEN
    UPDATE public.message_requests SET status = 'blocked', updated_at = now() WHERE id = p_request_id;
    UPDATE public.conversation_members
    SET membership_status = 'declined', is_archived = true, unread_count = 0, updated_at = now()
    WHERE conversation_id = v_req.conversation_id AND user_id = v_uid;
    INSERT INTO public.user_blocks (blocker_id, blocked_id)
    VALUES (v_uid, v_req.requester_id)
    ON CONFLICT DO NOTHING;
  ELSE
    RAISE EXCEPTION 'Unsupported message request action';
  END IF;
END;
$$;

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
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_existing FROM public.messages
  WHERE conversation_id = p_conversation_id AND sender_id = v_uid AND client_message_id = p_client_message_id;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found';
  END IF;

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
        IF p_attachment_url IS NOT NULL OR p_message_type IN ('image', 'document') THEN
          RAISE EXCEPTION 'Attachments cannot be sent until the message request is accepted';
        END IF;
        UPDATE public.message_requests SET message_count = message_count + 1, updated_at = now()
        WHERE id = v_req.id;
      END IF;
    END IF;
  END IF;

  -- Simple per-user anti-spam rate guard: max 30 messages / 60s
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

CREATE OR REPLACE FUNCTION public.edit_conversation_message(p_message_id UUID, p_content TEXT)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg public.messages%ROWTYPE;
  v_clean TEXT := trim(coalesce(p_content, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF v_clean = '' THEN RAISE EXCEPTION 'Message cannot be empty'; END IF;

  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF NOT FOUND OR v_msg.sender_id <> v_uid THEN
    RAISE EXCEPTION 'You can only edit your own messages';
  END IF;
  IF v_msg.deleted_for_everyone_at IS NOT NULL THEN
    RAISE EXCEPTION 'Deleted messages cannot be edited';
  END IF;
  IF v_msg.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Messages can only be edited within 15 minutes';
  END IF;

  UPDATE public.messages SET content = v_clean, edited_at = now()
  WHERE id = p_message_id RETURNING * INTO v_msg;

  UPDATE public.conversations
  SET last_message_preview = left(v_clean, 140), updated_at = now()
  WHERE id = v_msg.conversation_id AND last_message_id = v_msg.id;

  RETURN v_msg;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_conversation_message(p_message_id UUID, p_scope TEXT DEFAULT 'self')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg public.messages%ROWTYPE;
  v_is_admin BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_msg FROM public.messages WHERE id = p_message_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_conversation_member(v_msg.conversation_id, v_uid) THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF p_scope = 'self' THEN
    INSERT INTO public.message_hidden_for_users (message_id, user_id)
    VALUES (p_message_id, v_uid)
    ON CONFLICT DO NOTHING;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = v_msg.conversation_id AND user_id = v_uid AND role IN ('owner', 'admin')
  ) INTO v_is_admin;

  IF v_msg.sender_id <> v_uid AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Only the sender or a group admin can delete for everyone';
  END IF;
  IF v_msg.sender_id = v_uid AND NOT v_is_admin AND v_msg.created_at < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Delete for everyone is limited to 24 hours';
  END IF;

  UPDATE public.messages
  SET content = '', attachment_url = NULL, attachment_name = NULL, deleted_for_everyone_at = now(), deleted_by = v_uid
  WHERE id = p_message_id;

  UPDATE public.conversations
  SET last_message_preview = 'Message deleted', updated_at = now()
  WHERE id = v_msg.conversation_id AND last_message_id = p_message_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id UUID, p_message_id UUID DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_show_receipts BOOLEAN := true;
  v_conv public.conversations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  UPDATE public.conversation_members
  SET
    unread_count = 0,
    last_read_message_id = COALESCE(p_message_id, last_read_message_id),
    last_read_at = now(),
    updated_at = now()
  WHERE conversation_id = p_conversation_id AND user_id = v_uid;

  -- Mark corresponding social_notifications read so general & chat stays synchronized
  UPDATE public.social_notifications
  SET is_read = true
  WHERE user_id = v_uid AND entity_type = 'conversation' AND entity_id = p_conversation_id AND is_read = false;

  SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
  SELECT COALESCE(show_read_receipts, true) INTO v_show_receipts
  FROM public.user_privacy_settings WHERE user_id = v_uid;

  -- Only record read receipts if user permits them AND they are an active member (never for unaccepted request recipients)
  IF v_show_receipts AND public.is_active_conversation_member(p_conversation_id, v_uid) THEN
    INSERT INTO public.message_receipts (message_id, user_id, delivered_at, read_at)
    SELECT m.id, v_uid, now(), now()
    FROM public.messages m
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id <> v_uid
      AND m.created_at > now() - interval '14 days'
    ON CONFLICT (message_id, user_id) DO UPDATE SET
      delivered_at = COALESCE(public.message_receipts.delivered_at, EXCLUDED.delivered_at),
      read_at = COALESCE(public.message_receipts.read_at, EXCLUDED.read_at);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_conversation_unread(p_conversation_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.conversation_members
  SET unread_count = GREATEST(unread_count, 1), updated_at = now()
  WHERE conversation_id = p_conversation_id AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.get_inbox_summaries(p_filter TEXT DEFAULT 'all', p_search TEXT DEFAULT NULL)
RETURNS TABLE (
  conversation_id UUID,
  kind TEXT,
  group_id UUID,
  title TEXT,
  avatar_url TEXT,
  peer_id UUID,
  peer_username TEXT,
  peer_display_name TEXT,
  peer_avatar_url TEXT,
  peer_online_state TEXT,
  peer_last_seen TIMESTAMPTZ,
  is_friend BOOLEAN,
  last_message_id UUID,
  last_message_preview TEXT,
  last_message_at TIMESTAMPTZ,
  last_sender_id UUID,
  unread_count INT,
  membership_status TEXT,
  role TEXT,
  is_pinned BOOLEAN,
  pinned_at TIMESTAMPTZ,
  is_muted BOOLEAN,
  is_archived BOOLEAN,
  announcement_only BOOLEAN,
  request_id UUID,
  request_status TEXT,
  requester_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH my_memberships AS (
    SELECT cm.*, c.kind, c.group_id, c.title AS conv_title, c.avatar_url AS conv_avatar_url,
           c.last_message_id, c.last_message_preview, c.last_message_at, c.last_sender_id,
           c.announcement_only
    FROM public.conversation_members cm
    JOIN public.conversations c ON c.id = cm.conversation_id
    WHERE cm.user_id = auth.uid()
      AND cm.membership_status IN ('active', 'pending_request')
  ),
  direct_peers AS (
    SELECT DISTINCT ON (cm.conversation_id)
      cm.conversation_id,
      p.id AS peer_id,
      p.username AS peer_username,
      p.display_name AS peer_display_name,
      p.avatar_url AS peer_avatar_url,
      p.current_activity AS peer_current_activity,
      p.last_active_at AS peer_last_active_at,
      up.who_can_see_online,
      up.who_can_see_last_seen
    FROM my_memberships mm
    JOIN public.conversation_members cm ON cm.conversation_id = mm.conversation_id AND cm.user_id <> auth.uid()
    JOIN public.profiles p ON p.id = cm.user_id
    LEFT JOIN public.user_privacy_settings up ON up.user_id = p.id
    WHERE mm.kind = 'direct'
  )
  SELECT
    mm.conversation_id,
    mm.kind,
    mm.group_id,
    COALESCE(g.name, dp.peer_display_name, CASE WHEN dp.peer_username IS NOT NULL THEN '@' || dp.peer_username ELSE NULL END, mm.conv_title, 'Study Chat') AS title,
    COALESCE(g.avatar_url, dp.peer_avatar_url, mm.conv_avatar_url) AS avatar_url,
    dp.peer_id,
    dp.peer_username,
    dp.peer_display_name,
    dp.peer_avatar_url,
    CASE
      WHEN dp.peer_id IS NULL OR public.is_blocked_either(auth.uid(), dp.peer_id) OR mm.membership_status = 'pending_request' THEN NULL
      WHEN COALESCE(dp.who_can_see_online, 'friends') = 'nobody' THEN NULL
      WHEN dp.who_can_see_online = 'friends' AND NOT public.are_friends(auth.uid(), dp.peer_id) THEN NULL
      WHEN dp.who_can_see_online = 'followers' AND NOT public.is_following(auth.uid(), dp.peer_id) THEN NULL
      WHEN dp.peer_last_active_at > now() - interval '3 minutes' THEN COALESCE(dp.peer_current_activity, 'online')
      ELSE NULL
    END AS peer_online_state,
    CASE
      WHEN dp.peer_id IS NULL OR public.is_blocked_either(auth.uid(), dp.peer_id) OR mm.membership_status = 'pending_request' THEN NULL
      WHEN COALESCE(dp.who_can_see_last_seen, 'friends') = 'nobody' THEN NULL
      WHEN dp.who_can_see_last_seen = 'friends' AND NOT public.are_friends(auth.uid(), dp.peer_id) THEN NULL
      WHEN dp.who_can_see_last_seen = 'followers' AND NOT public.is_following(auth.uid(), dp.peer_id) THEN NULL
      ELSE dp.peer_last_active_at
    END AS peer_last_seen,
    CASE WHEN dp.peer_id IS NOT NULL THEN public.are_friends(auth.uid(), dp.peer_id) ELSE false END AS is_friend,
    mm.last_message_id,
    mm.last_message_preview,
    mm.last_message_at,
    mm.last_sender_id,
    mm.unread_count,
    mm.membership_status,
    mm.role,
    mm.is_pinned,
    mm.pinned_at,
    mm.is_muted,
    mm.is_archived,
    mm.announcement_only,
    mr.id AS request_id,
    mr.status AS request_status,
    mr.requester_id
  FROM my_memberships mm
  LEFT JOIN public.groups g ON g.id = mm.group_id
  LEFT JOIN direct_peers dp ON dp.conversation_id = mm.conversation_id
  LEFT JOIN public.message_requests mr ON mr.conversation_id = mm.conversation_id
  WHERE (dp.peer_id IS NULL OR NOT public.is_blocked_either(auth.uid(), dp.peer_id))
    AND (
      CASE COALESCE(p_filter, 'all')
        WHEN 'requests' THEN mm.membership_status = 'pending_request'
        WHEN 'unread' THEN mm.membership_status = 'active' AND NOT mm.is_archived AND mm.unread_count > 0
        WHEN 'friends' THEN mm.membership_status = 'active' AND NOT mm.is_archived AND mm.kind = 'direct' AND dp.peer_id IS NOT NULL AND public.are_friends(auth.uid(), dp.peer_id)
        WHEN 'groups' THEN mm.membership_status = 'active' AND NOT mm.is_archived AND mm.kind = 'group'
        WHEN 'archived' THEN mm.is_archived = true
        ELSE mm.membership_status = 'active' AND NOT mm.is_archived
      END
    )
    AND (
      nullif(trim(coalesce(p_search, '')), '') IS NULL
      OR lower(COALESCE(g.name, dp.peer_display_name, dp.peer_username, mm.conv_title, '')) LIKE '%' || lower(trim(p_search)) || '%'
      OR lower(COALESCE(mm.last_message_preview, '')) LIKE '%' || lower(trim(p_search)) || '%'
    )
  ORDER BY mm.is_pinned DESC, COALESCE(mm.last_message_at, mm.joined_at) DESC;
$$;

-- 6. Authoritative Shared Study Room Timer, Roles, Co-hosts & Room Chat
ALTER TABLE public.focus_rooms
  ADD COLUMN IF NOT EXISTS session_id UUID,
  ADD COLUMN IF NOT EXISTS session_type TEXT NOT NULL DEFAULT 'pomodoro',
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS remaining_seconds INT,
  ADD COLUMN IF NOT EXISTS state_version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS silent_mode BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.focus_room_members
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('host', 'co_host', 'participant')),
  ADD COLUMN IF NOT EXISTS last_read_chat_at TIMESTAMPTZ;

ALTER TABLE public.room_messages
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.room_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mentions UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.room_message_reactions (
  message_id UUID NOT NULL REFERENCES public.room_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

ALTER TABLE public.room_message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS room_msg_reactions_select ON public.room_message_reactions;
CREATE POLICY room_msg_reactions_select ON public.room_message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.room_messages rm
      JOIN public.focus_room_members fm ON fm.room_id = rm.room_id
      WHERE rm.id = room_message_reactions.message_id AND fm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS room_msg_reactions_write ON public.room_message_reactions;
CREATE POLICY room_msg_reactions_write ON public.room_message_reactions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_room_timer_controller(p_room UUID, p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.focus_rooms WHERE id = p_room AND created_by = p_uid
  ) OR EXISTS (
    SELECT 1 FROM public.focus_room_members
    WHERE room_id = p_room AND user_id = p_uid AND role IN ('host', 'co_host')
  );
$$;

DROP FUNCTION IF EXISTS public.focus_room_host_action(UUID, TEXT, TEXT, BOOLEAN);
CREATE OR REPLACE FUNCTION public.focus_room_host_action(
  p_room UUID,
  p_action TEXT,
  p_announcement TEXT DEFAULT NULL,
  p_chat_enabled BOOLEAN DEFAULT NULL,
  p_target_user_id UUID DEFAULT NULL,
  p_message_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.focus_rooms%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_elapsed INT;
  v_total INT;
  v_rem INT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_room FROM public.focus_rooms WHERE id = p_room AND is_active = true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Study room not found'; END IF;

  IF NOT public.is_room_timer_controller(p_room, v_uid) THEN
    RAISE EXCEPTION 'Only the room host or a co-host can control this room';
  END IF;

  v_total := CASE
    WHEN v_room.timer_phase = 'break' THEN GREATEST(60, COALESCE(v_room.break_minutes, 5) * 60)
    ELSE GREATEST(60, COALESCE(v_room.goal_minutes, 25) * 60)
  END;

  IF p_action = 'start' OR p_action = 'next_session' THEN
    UPDATE public.focus_rooms
    SET session_id = gen_random_uuid(),
        timer_phase = 'focus',
        session_started_at = v_now,
        paused_at = NULL,
        remaining_seconds = GREATEST(60, COALESCE(goal_minutes, 25) * 60),
        completed_at = NULL,
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;
    UPDATE public.focus_room_members SET status = 'focusing', last_seen_at = v_now WHERE room_id = p_room AND status = 'idle';

  ELSIF p_action = 'start_break' THEN
    UPDATE public.focus_rooms
    SET session_id = COALESCE(session_id, gen_random_uuid()),
        timer_phase = 'break',
        session_started_at = v_now,
        paused_at = NULL,
        remaining_seconds = GREATEST(60, COALESCE(break_minutes, 5) * 60),
        completed_at = NULL,
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;
    UPDATE public.focus_room_members SET status = 'on_break', last_seen_at = v_now WHERE room_id = p_room;

  ELSIF p_action = 'pause' THEN
    IF v_room.timer_phase IN ('focus', 'break') AND v_room.session_started_at IS NOT NULL THEN
      v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_now - v_room.session_started_at))::int);
      v_rem := GREATEST(0, COALESCE(v_room.remaining_seconds, v_total) - v_elapsed);
      UPDATE public.focus_rooms
      SET timer_phase = 'paused',
          paused_at = v_now,
          remaining_seconds = v_rem,
          state_version = state_version + 1
      WHERE id = p_room RETURNING * INTO v_room;
      UPDATE public.focus_room_members SET status = 'paused', last_seen_at = v_now WHERE room_id = p_room;
    END IF;

  ELSIF p_action = 'resume' THEN
    IF v_room.timer_phase = 'paused' THEN
      UPDATE public.focus_rooms
      SET timer_phase = 'focus',
          session_started_at = v_now,
          paused_at = NULL,
          remaining_seconds = GREATEST(1, COALESCE(v_room.remaining_seconds, v_total)),
          state_version = state_version + 1
      WHERE id = p_room RETURNING * INTO v_room;
      UPDATE public.focus_room_members SET status = 'focusing', last_seen_at = v_now WHERE room_id = p_room;
    END IF;

  ELSIF p_action = 'skip_break' THEN
    UPDATE public.focus_rooms
    SET timer_phase = 'idle',
        session_started_at = NULL,
        paused_at = NULL,
        remaining_seconds = GREATEST(60, COALESCE(goal_minutes, 25) * 60),
        completed_at = NULL,
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;
    UPDATE public.focus_room_members SET status = 'idle', last_seen_at = v_now WHERE room_id = p_room;

  ELSIF p_action = 'reset_timer' THEN
    UPDATE public.focus_rooms
    SET session_id = NULL,
        session_started_at = NULL,
        paused_at = NULL,
        remaining_seconds = GREATEST(60, COALESCE(goal_minutes, 25) * 60),
        completed_at = NULL,
        timer_phase = 'idle',
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;
    UPDATE public.focus_room_members SET status = 'idle', last_seen_at = v_now WHERE room_id = p_room;

  ELSIF p_action = 'end_session' THEN
    UPDATE public.focus_rooms
    SET timer_phase = 'completed',
        paused_at = NULL,
        remaining_seconds = 0,
        completed_at = v_now,
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;
    UPDATE public.focus_room_members SET status = 'idle', last_seen_at = v_now WHERE room_id = p_room;

  ELSIF p_action = 'toggle_chat' THEN
    UPDATE public.focus_rooms SET chat_enabled = COALESCE(p_chat_enabled, NOT chat_enabled), state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;

  ELSIF p_action = 'toggle_silent' THEN
    UPDATE public.focus_rooms SET silent_mode = NOT silent_mode, state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;

  ELSIF p_action = 'set_announcement' THEN
    UPDATE public.focus_rooms SET announcement = NULLIF(left(trim(coalesce(p_announcement, '')), 240), ''), state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO v_room;

  ELSIF p_action = 'set_cohost' AND v_room.created_by = v_uid AND p_target_user_id IS NOT NULL THEN
    UPDATE public.focus_room_members SET role = 'co_host' WHERE room_id = p_room AND user_id = p_target_user_id;

  ELSIF p_action = 'kick_member' AND v_room.created_by = v_uid AND p_target_user_id IS NOT NULL AND p_target_user_id <> v_uid THEN
    DELETE FROM public.focus_room_members WHERE room_id = p_room AND user_id = p_target_user_id;

  ELSIF p_action = 'pin_message' AND p_message_id IS NOT NULL THEN
    UPDATE public.room_messages SET is_pinned = NOT is_pinned WHERE id = p_message_id AND room_id = p_room;

  ELSE
    RAISE EXCEPTION 'Unsupported room action';
  END IF;

  RETURN jsonb_build_object(
    'room_id', v_room.id,
    'session_id', v_room.session_id,
    'timer_phase', v_room.timer_phase,
    'session_started_at', v_room.session_started_at,
    'paused_at', v_room.paused_at,
    'remaining_seconds', v_room.remaining_seconds,
    'state_version', v_room.state_version,
    'completed_at', v_room.completed_at,
    'chat_enabled', v_room.chat_enabled,
    'silent_mode', v_room.silent_mode,
    'server_time', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_room_chat_read(p_room_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.focus_room_members
  SET last_read_chat_at = now()
  WHERE room_id = p_room_id AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.study_room_tick(p_room uuid, p_start boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  r public.focus_rooms%ROWTYPE;
  finish timestamptz;
  clock_time timestamptz := now();
  total_secs int;
BEGIN
  IF actor IS NULL OR NOT public.is_focus_room_member(p_room) THEN RAISE EXCEPTION 'Room unavailable'; END IF;
  SELECT * INTO r FROM public.focus_rooms WHERE id=p_room AND is_active AND (ends_at IS NULL OR ends_at>now()) FOR UPDATE;
  IF NOT FOUND OR public.is_blocked_either(actor, r.created_by) THEN RAISE EXCEPTION 'Room unavailable'; END IF;

  total_secs := CASE
    WHEN r.timer_phase = 'break' THEN GREATEST(60, COALESCE(r.break_minutes, 5) * 60)
    ELSE GREATEST(60, COALESCE(r.goal_minutes, 25) * 60)
  END;

  IF p_start THEN
    IF NOT public.is_room_timer_controller(p_room, actor) THEN
      RAISE EXCEPTION 'Only the room host or co-host can start the timer';
    END IF;
    UPDATE public.focus_rooms
    SET session_id = gen_random_uuid(),
        session_started_at = clock_time,
        paused_at = NULL,
        remaining_seconds = GREATEST(60, COALESCE(goal_minutes, 25) * 60),
        completed_at = NULL,
        timer_phase = 'focus',
        state_version = state_version + 1
    WHERE id = p_room RETURNING * INTO r;
  END IF;

  IF r.timer_phase IN ('focus', 'break') AND r.session_started_at IS NOT NULL THEN
    finish := r.session_started_at + make_interval(secs => COALESCE(r.remaining_seconds, total_secs));
    IF finish <= clock_time THEN
      UPDATE public.focus_rooms
      SET timer_phase = 'completed',
          remaining_seconds = 0,
          completed_at = COALESCE(completed_at, finish),
          state_version = state_version + 1
      WHERE id = p_room RETURNING * INTO r;
      finish := NULL;
    END IF;
  ELSE
    finish := NULL;
  END IF;

  UPDATE public.focus_room_members
  SET last_seen_at = clock_time,
      status = CASE
        WHEN r.timer_phase = 'break' AND finish > clock_time THEN 'on_break'
        WHEN r.timer_phase = 'focus' AND finish > clock_time THEN 'focusing'
        WHEN r.timer_phase = 'paused' THEN 'paused'
        ELSE 'idle'
      END
  WHERE room_id = p_room AND user_id = actor;

  IF finish IS NOT NULL AND finish > clock_time THEN
    INSERT INTO public.active_study_presence(user_id, country, city, mode, expires_at, updated_at, room_id)
      SELECT actor, trim(country), nullif(trim(city), ''), 'room', least(finish, clock_time + interval '75 seconds'), clock_time, p_room
      FROM public.profiles WHERE id = actor AND location_opt_in AND nullif(trim(country), '') IS NOT NULL
      ON CONFLICT (user_id) DO UPDATE SET country = excluded.country, city = excluded.city, expires_at = excluded.expires_at,
        mode = 'room', updated_at = excluded.updated_at, room_id = p_room;
  ELSE
    DELETE FROM public.active_study_presence WHERE user_id = actor AND room_id = p_room;
  END IF;

  RETURN jsonb_build_object(
    'server_time', clock_time,
    'ends_at', finish,
    'chat_enabled', r.chat_enabled,
    'silent_mode', r.silent_mode,
    'session_id', r.session_id,
    'timer_phase', r.timer_phase,
    'session_started_at', r.session_started_at,
    'paused_at', r.paused_at,
    'remaining_seconds', r.remaining_seconds,
    'state_version', r.state_version,
    'completed_at', r.completed_at,
    'goal_minutes', r.goal_minutes,
    'break_minutes', r.break_minutes
  );
END;
$$;

-- 7. Community Feed Reactions, Polls & Comment Edits
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_post_type_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_post_type_check
  CHECK (post_type IN ('thought', 'achievement', 'study_update', 'shared_resource', 'image', 'question', 'study_tip', 'poll'));

ALTER TABLE public.post_comments ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

DROP POLICY IF EXISTS post_comments_update_own ON public.post_comments;
CREATE POLICY post_comments_update_own ON public.post_comments
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.post_reactions (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.comment_reactions (
  comment_id UUID NOT NULL REFERENCES public.post_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (char_length(trim(emoji)) BETWEEN 1 AND 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.post_poll_votes (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_index INT NOT NULL CHECK (option_index >= 0 AND option_index <= 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS post_reactions_select ON public.post_reactions;
CREATE POLICY post_reactions_select ON public.post_reactions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS post_reactions_write ON public.post_reactions;
CREATE POLICY post_reactions_write ON public.post_reactions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS comment_reactions_select ON public.comment_reactions;
CREATE POLICY comment_reactions_select ON public.comment_reactions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS comment_reactions_write ON public.comment_reactions;
CREATE POLICY comment_reactions_write ON public.comment_reactions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS post_poll_votes_select ON public.post_poll_votes;
CREATE POLICY post_poll_votes_select ON public.post_poll_votes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS post_poll_votes_insert ON public.post_poll_votes;
CREATE POLICY post_poll_votes_insert ON public.post_poll_votes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- 8. Student Engagement: Accountability Partners, Challenges & Encouragements
CREATE TABLE IF NOT EXISTS public.accountability_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weekly_goal_minutes INT NOT NULL DEFAULT 300 CHECK (weekly_goal_minutes BETWEEN 30 AND 4200),
  weekly_goal_days INT NOT NULL DEFAULT 5 CHECK (weekly_goal_days BETWEEN 1 AND 7),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'declined', 'ended')),
  last_checkin_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_id, partner_id),
  CHECK (requester_id <> partner_id)
);

CREATE TABLE IF NOT EXISTS public.study_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 120),
  description TEXT,
  scope TEXT NOT NULL DEFAULT 'friends' CHECK (scope IN ('personal', 'friends', 'group', 'subject')),
  subject_name TEXT,
  target_minutes INT NOT NULL DEFAULT 300 CHECK (target_minutes >= 15),
  target_sessions INT NOT NULL DEFAULT 5 CHECK (target_sessions >= 1),
  target_days INT NOT NULL DEFAULT 5 CHECK (target_days >= 1),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_challenge_participants (
  challenge_id UUID NOT NULL REFERENCES public.study_challenges(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  progress_minutes INT NOT NULL DEFAULT 0 CHECK (progress_minutes >= 0),
  progress_sessions INT NOT NULL DEFAULT 0 CHECK (progress_sessions >= 0),
  progress_days INT NOT NULL DEFAULT 0 CHECK (progress_days >= 0),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.study_encouragements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('good_luck', 'keep_going', 'great_progress', 'congratulations', 'study_together')),
  context_type TEXT,
  context_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id)
);

ALTER TABLE public.accountability_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_encouragements ENABLE ROW LEVEL SECURITY;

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

DROP POLICY IF EXISTS accountability_partners_rw ON public.accountability_partners;
CREATE POLICY accountability_partners_rw ON public.accountability_partners FOR ALL TO authenticated
  USING (requester_id = auth.uid() OR partner_id = auth.uid())
  WITH CHECK (requester_id = auth.uid() OR partner_id = auth.uid());

DROP POLICY IF EXISTS study_challenges_select ON public.study_challenges;
CREATE POLICY study_challenges_select ON public.study_challenges FOR SELECT TO authenticated
  USING (
    creator_id = auth.uid()
    OR (scope = 'friends' AND public.are_friends(auth.uid(), creator_id))
    OR (group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()))
    OR public.is_challenge_participant(id, auth.uid())
  );

DROP POLICY IF EXISTS study_challenges_insert ON public.study_challenges;
CREATE POLICY study_challenges_insert ON public.study_challenges FOR INSERT TO authenticated
  WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS study_challenge_participants_rw ON public.study_challenge_participants;
CREATE POLICY study_challenge_participants_rw ON public.study_challenge_participants FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.study_challenges sc WHERE sc.id = challenge_id AND (sc.creator_id = auth.uid() OR (sc.group_id IS NOT NULL AND public.is_group_member(sc.group_id, auth.uid()))))
  )
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS study_encouragements_select ON public.study_encouragements;
CREATE POLICY study_encouragements_select ON public.study_encouragements FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS study_encouragements_insert ON public.study_encouragements;
CREATE POLICY study_encouragements_insert ON public.study_encouragements FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND NOT public.is_blocked_either(auth.uid(), recipient_id));

-- 9. Grants & Realtime Publications
REVOKE ALL ON FUNCTION
  public.can_message_user(UUID, UUID),
  public.start_or_get_direct_conversation(UUID),
  public.ensure_group_conversation(UUID),
  public.respond_message_request(UUID, TEXT),
  public.send_conversation_message(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, INT, JSONB),
  public.edit_conversation_message(UUID, TEXT),
  public.delete_conversation_message(UUID, TEXT),
  public.mark_conversation_read(UUID, UUID),
  public.mark_conversation_unread(UUID),
  public.get_inbox_summaries(TEXT, TEXT),
  public.focus_room_host_action(UUID, TEXT, TEXT, BOOLEAN, UUID, UUID),
  public.mark_room_chat_read(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.can_message_user(UUID, UUID),
  public.start_or_get_direct_conversation(UUID),
  public.ensure_group_conversation(UUID),
  public.respond_message_request(UUID, TEXT),
  public.send_conversation_message(UUID, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT, INT, JSONB),
  public.edit_conversation_message(UUID, TEXT),
  public.delete_conversation_message(UUID, TEXT),
  public.mark_conversation_read(UUID, UUID),
  public.mark_conversation_unread(UUID),
  public.get_inbox_summaries(TEXT, TEXT),
  public.focus_room_host_action(UUID, TEXT, TEXT, BOOLEAN, UUID, UUID),
  public.mark_room_chat_read(UUID)
TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversations') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversation_members') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_members;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_reactions') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_receipts') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.message_receipts;
    END IF;
  END IF;
END $$;

COMMIT;
