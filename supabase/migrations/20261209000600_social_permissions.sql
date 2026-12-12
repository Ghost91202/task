BEGIN;

-- Connections and group roles are established by their authorized RPCs.
REVOKE INSERT, UPDATE ON public.follows, public.follow_requests, public.friend_requests,
  public.friendships, public.group_members FROM PUBLIC, anon, authenticated;
DROP POLICY group_members_write ON public.group_members;
CREATE POLICY members_leave ON public.group_members FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND role <> 'owner');

CREATE FUNCTION public.send_friend_request(p_target uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  permission text;
BEGIN
  IF actor IS NULL OR actor = p_target OR public.is_blocked_either(actor,p_target) THEN
    RAISE EXCEPTION 'Request unavailable';
  END IF;
  SELECT who_can_friend INTO permission FROM public.user_privacy_settings WHERE user_id = p_target;
  IF permission = 'nobody' OR (permission = 'followers' AND NOT public.is_following(actor,p_target)) THEN
    RAISE EXCEPTION 'This account is not accepting friend requests';
  END IF;
  IF public.are_friends(actor,p_target) THEN RETURN; END IF;
  INSERT INTO public.friend_requests(requester_id,target_id) VALUES(actor,p_target)
    ON CONFLICT(requester_id,target_id) DO UPDATE SET status='pending', updated_at=now()
    WHERE friend_requests.status <> 'pending' AND friend_requests.updated_at < now() - interval '1 day';
  IF FOUND THEN
    INSERT INTO public.social_notifications(user_id,actor_id,type,title,body,entity_type,entity_id)
    VALUES(p_target,actor,'friend_request','Friend request','A study partner sent a friend request.','profile',actor);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

CREATE POLICY invite_admin_read ON public.group_invitations FOR SELECT TO authenticated
  USING (public.is_group_admin(group_id,auth.uid()));
CREATE POLICY invite_admin_create ON public.group_invitations FOR INSERT TO authenticated
  WITH CHECK (invited_by = auth.uid() AND public.is_group_admin(group_id,auth.uid())
    AND expires_at > now() AND expires_at <= now()+interval '30 days' AND use_count=0);
CREATE POLICY invite_admin_revoke ON public.group_invitations FOR UPDATE TO authenticated
  USING (public.is_group_admin(group_id,auth.uid())) WITH CHECK (public.is_group_admin(group_id,auth.uid()));
REVOKE UPDATE ON public.group_invitations FROM PUBLIC, anon, authenticated;
GRANT UPDATE(revoked_at) ON public.group_invitations TO authenticated;

DROP POLICY post_likes_rw ON public.post_likes;
CREATE POLICY likes_visible ON public.post_likes FOR SELECT TO authenticated USING
  (EXISTS(SELECT FROM public.posts p WHERE p.id=post_id) AND NOT public.is_blocked_either(auth.uid(),user_id));
CREATE POLICY likes_add ON public.post_likes FOR INSERT TO authenticated WITH CHECK
  (auth.uid()=user_id AND EXISTS(SELECT FROM public.posts p WHERE p.id=post_id));
CREATE POLICY likes_remove ON public.post_likes FOR DELETE TO authenticated USING(auth.uid()=user_id);
DROP POLICY post_comments_rw ON public.post_comments;
CREATE POLICY comments_visible ON public.post_comments FOR SELECT TO authenticated USING
  (EXISTS(SELECT FROM public.posts p WHERE p.id=post_id) AND NOT public.is_blocked_either(auth.uid(),user_id));
CREATE POLICY comments_add ON public.post_comments FOR INSERT TO authenticated WITH CHECK
  (auth.uid()=user_id AND EXISTS(SELECT FROM public.posts p WHERE p.id=post_id));
CREATE POLICY comments_remove ON public.post_comments FOR DELETE TO authenticated USING(auth.uid()=user_id);

CREATE OR REPLACE FUNCTION public.verify_and_maintain_posts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.group_id IS NOT NULL AND NEW.visibility <> 'group' THEN RAISE EXCEPTION 'Group content must stay in the group'; END IF;
  IF NEW.post_type='achievement' AND NOT EXISTS (
    SELECT FROM public.user_achievements WHERE user_id=NEW.user_id AND achievement_id=NEW.metadata->>'achievement_id'
  ) THEN RAISE EXCEPTION 'Choose an earned achievement'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER trg_verify_posts ON public.posts;
CREATE TRIGGER trg_verify_posts BEFORE INSERT OR UPDATE OF metadata,post_type,visibility,group_id ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.verify_and_maintain_posts();

-- Signup metadata is claimed within the account-creation transaction, including email-confirmation signups.
CREATE FUNCTION public.set_signup_username() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE handle text; checked jsonb;
BEGIN
  SELECT lower(trim(raw_user_meta_data->>'username')) INTO handle FROM auth.users WHERE id=NEW.id;
  IF handle IS NULL THEN RETURN NEW; END IF;
  checked := public.check_username_availability(handle);
  IF NOT (checked->>'available')::boolean THEN RAISE EXCEPTION '%', checked->>'reason'; END IF;
  NEW.username := handle;
  NEW.username_changed_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER signup_username BEFORE INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_signup_username();
CREATE OR REPLACE FUNCTION public.join_group_by_code(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.group_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT * INTO v_inv FROM public.group_invitations
  WHERE invite_code = upper(trim(coalesce(p_code, '')))
    AND revoked_at IS NULL
    AND expires_at > now()
    FOR UPDATE;
  IF v_inv.id IS NULL THEN
    RAISE EXCEPTION 'Invite code is invalid or expired.';
  END IF;
  IF v_inv.invited_user_id IS NOT NULL AND v_inv.invited_user_id <> v_uid THEN
    RAISE EXCEPTION 'This invitation was issued to another user.';
  END IF;
  IF EXISTS (SELECT FROM public.group_members m WHERE m.group_id=v_inv.group_id AND public.is_blocked_either(m.user_id,v_uid)) THEN
    RAISE EXCEPTION 'Invitation unavailable';
  END IF;
  IF public.is_group_member(v_inv.group_id,v_uid) THEN RETURN v_inv.group_id; END IF;
  IF v_inv.use_count >= v_inv.max_uses THEN RAISE EXCEPTION 'Invitation is fully used'; END IF;
  INSERT INTO public.group_members (group_id, user_id, role) VALUES (v_inv.group_id, v_uid, 'member')
  ON CONFLICT DO NOTHING;
  UPDATE public.group_invitations SET use_count = use_count + 1 WHERE id = v_inv.id;
  RETURN v_inv.group_id;
END;
$$;

COMMIT;
