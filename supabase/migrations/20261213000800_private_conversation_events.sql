BEGIN;

-- Stable topics shared by active members, checked at Realtime join. No message
-- content is broadcast. Clients re-read changed records under messages RLS.
CREATE POLICY conversation_broadcast_read ON realtime.messages
  FOR SELECT TO authenticated USING (
    extension='broadcast' AND EXISTS (
      SELECT 1 FROM public.conversation_members
      WHERE user_id=(SELECT auth.uid()) AND membership_status='active'
        AND 'conv-typing:' || conversation_id::text = (SELECT realtime.topic()))
  );
CREATE POLICY conversation_broadcast_send ON realtime.messages
  FOR INSERT TO authenticated WITH CHECK (
    extension='broadcast' AND EXISTS (
      SELECT 1 FROM public.conversation_members
      WHERE user_id=(SELECT auth.uid()) AND membership_status='active'
        AND 'conv-typing:' || conversation_id::text = (SELECT realtime.topic()))
  );

-- Transition tables allow one event per conversation even for bulk receipts.
CREATE FUNCTION public.broadcast_message_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item record;
BEGIN
  FOR item IN
    SELECT m.conversation_id, (array_agg(DISTINCT m.id))[1:50] AS ids,
      count(DISTINCT m.id)>50 AS overflow
    FROM changed JOIN public.messages m ON m.id=changed.message_id
    GROUP BY m.conversation_id
  LOOP
    PERFORM realtime.send(jsonb_build_object('ids',item.ids,'overflow',item.overflow),
      'message_change','conv-typing:' || item.conversation_id::text,true);
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.broadcast_message_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER receipt_added AFTER INSERT ON public.message_receipts
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_message_change();
CREATE TRIGGER receipt_updated AFTER UPDATE ON public.message_receipts
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_message_change();
CREATE TRIGGER reaction_added AFTER INSERT ON public.message_reactions
  REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_message_change();
CREATE TRIGGER reaction_removed AFTER DELETE ON public.message_reactions
  REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION public.broadcast_message_change();

-- Avoid rewriting two weeks of receipts and emitting repeated inbox updates
-- on each open. Retain existing privacy and pending-request semantics.
CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id uuid,p_message_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  member public.conversation_members;
  boundary timestamptz;
  remaining int;
BEGIN
  SELECT * INTO member FROM public.conversation_members
    WHERE conversation_id=p_conversation_id AND user_id=actor
      AND membership_status IN ('active','pending_request') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversation unavailable'; END IF;

  IF p_message_id IS NOT NULL THEN
    SELECT created_at INTO boundary FROM public.messages
      WHERE id=p_message_id AND conversation_id=p_conversation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Message unavailable'; END IF;
    IF EXISTS (SELECT 1 FROM public.messages WHERE id=member.last_read_message_id
               AND (created_at,id)>(boundary,p_message_id)) THEN RETURN; END IF;
  ELSE
    boundary := now();
  END IF;

  SELECT count(*) INTO remaining FROM public.messages m
    WHERE m.conversation_id=p_conversation_id AND m.sender_id<>actor
      AND (m.created_at,m.id)>(boundary,p_message_id)
      AND NOT EXISTS (SELECT 1 FROM public.message_hidden_for_users h WHERE h.user_id=actor AND h.message_id=m.id);
  UPDATE public.conversation_members SET unread_count=remaining,
    last_read_message_id=coalesce(p_message_id,last_read_message_id),
    last_read_at=now(),updated_at=now()
    WHERE conversation_id=p_conversation_id AND user_id=actor
      AND (unread_count<>remaining OR last_read_at IS NULL OR
           (p_message_id IS NOT NULL AND last_read_message_id IS DISTINCT FROM p_message_id));

  UPDATE public.social_notifications SET is_read=true WHERE user_id=actor
    AND entity_type='conversation' AND entity_id=p_conversation_id AND NOT is_read
    AND (remaining=0 OR created_at<=boundary);

  IF member.membership_status='active' AND EXISTS (
    SELECT 1 FROM public.user_privacy_settings WHERE user_id=actor AND coalesce(show_read_receipts,true)
  ) THEN
    INSERT INTO public.message_receipts(message_id,user_id,delivered_at,read_at)
    SELECT m.id,actor,now(),now() FROM public.messages m
    WHERE m.conversation_id=p_conversation_id AND m.sender_id<>actor
      AND m.created_at>greatest(now()-interval '14 days',member.cleared_before_at)
      AND (p_message_id IS NULL OR (m.created_at,m.id)<=(boundary,p_message_id))
      AND NOT EXISTS (SELECT 1 FROM public.message_hidden_for_users h WHERE h.user_id=actor AND h.message_id=m.id)
      AND NOT EXISTS (SELECT 1 FROM public.message_receipts r WHERE r.user_id=actor AND r.message_id=m.id AND r.read_at IS NOT NULL)
    ON CONFLICT (message_id,user_id) DO UPDATE SET
      delivered_at=coalesce(public.message_receipts.delivered_at,excluded.delivered_at),read_at=excluded.read_at
      WHERE public.message_receipts.read_at IS NULL;
  END IF;
END;
$$;

COMMIT;
