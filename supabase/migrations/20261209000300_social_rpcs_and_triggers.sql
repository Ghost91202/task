BEGIN;

-- ============================================================================
-- 1. VERIFIED POST COUNTERS & ANTI-FABRICATION TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_and_maintain_posts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ach_id TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.post_type = 'achievement' THEN
    v_ach_id := NEW.metadata ->> 'achievement_id';
    IF v_ach_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.user_achievementsa
      WHERE user_id = NEW.user_id AND achievement_id = v_ach_id
    ) THEN
      RAISE EXCEPTION 'Cannot share unverified achievement (%)', v_ach_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_verify_posts ON public.posts;
CREATE TRIGGER trg_verify_posts
  BEFORE INSERT ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.verify_and_maintain_posts();

CREATE OR REPLACE FUNCTION public.sync_post_like_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_post_likes_count ON public.post_likes;
CREATE TRIGGER trg_post_likes_count
  AFTER INSERT OR DELETE ON public.post_likes
  FOR EACH ROW EXECUTE FUNCTION public.sync_post_like_count();

CREATE OR REPLACE FUNCTION public.sync_post_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_post_comments_count ON public.post_comments;
CREATE TRIGGER trg_post_comments_count
  AFTER INSERT OR DELETE ON public.post_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_post_comment_count();

-- ============================================================================
-- 2. SOCIAL DISCOVERY, PUBLIC PROFILES & RELATIONSHIP RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.search_discoverable_users(p_query TEXT, p_limit INT DEFAULT 20)
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  is_private BOOLEAN,
  is_following BOOLEAN,
  is_friend BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_q TEXT := lower(trim(coalesce(p_query, '')));
  v_safe_limit INT := LEAST(25, GREATEST(1, COALESCE(p_limit, 20)));
BEGIN
  IF char_length(v_q) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pr.id,
    pr.username,
    pr.display_name,
    pr.avatar_url,
    CASE
      WHEN COALESCE(pvs.bio_visibility, 'everyone') = 'everyone'
        OR (pvs.bio_visibility = 'followers' AND v_uid IS NOT NULL AND public.is_following(v_uid, pr.id))
        OR (pvs.bio_visibility = 'friends' AND v_uid IS NOT NULL AND public.are_friends(v_uid, pr.id))
      THEN pr.bio
      ELSE NULL
    END AS bio,
    pr.is_private,
    COALESCE(v_uid IS NOT NULL AND public.is_following(v_uid, pr.id), false) AS is_following,
    COALESCE(v_uid IS NOT NULL AND public.are_friends(v_uid, pr.id), false) AS is_friend
  FROM public.profiles pr
  LEFT JOIN public.profile_visibility_settings pvs ON pvs.user_id = pr.id
  LEFT JOIN public.user_privacy_settings ups ON ups.user_id = pr.id
  WHERE pr.id IS DISTINCT FROM v_uid
    AND pr.username IS NOT NULL
    AND pr.is_discoverable = true
    AND COALESCE(ups.show_in_search, true) = true
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, pr.id))
    AND (lower(pr.username) LIKE '%' || v_q || '%' OR lower(COALESCE(pr.display_name, '')) LIKE '%' || v_q || '%')
  ORDER BY (lower(pr.username) = v_q) DESC, (lower(pr.username) LIKE v_q || '%') DESC, pr.username ASC
  LIMIT v_safe_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_profile(p_target_id UUID DEFAULT NULL, p_username TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target public.profiles%ROWTYPE;
  v_vis public.profile_visibility_settings%ROWTYPE;
  v_is_self BOOLEAN := false;
  v_is_follower BOOLEAN := false;
  v_is_friend BOOLEAN := false;
  v_total_seconds BIGINT := 0;
  v_total_xp BIGINT := 0;
  v_follower_count INT := 0;
  v_following_count INT := 0;
  v_achievements JSONB := '[]'::jsonb;
  v_subjects JSONB := '[]'::jsonb;
BEGIN
  IF p_target_id IS NOT NULL THEN
    SELECT * INTO v_target FROM public.profiles WHERE id = p_target_id;
  ELSIF p_username IS NOT NULL THEN
    SELECT * INTO v_target FROM public.profiles WHERE lower(username) = lower(trim(p_username));
  END IF;

  IF v_target.id IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_uid IS NOT NULL AND v_uid <> v_target.id AND public.is_blocked_either(v_uid, v_target.id) THEN
    RETURN NULL;
  END IF;

  v_is_self := (v_uid IS NOT NULL AND v_uid = v_target.id);
  IF v_uid IS NOT NULL AND NOT v_is_self THEN
    v_is_follower := public.is_following(v_uid, v_target.id);
    v_is_friend := public.are_friends(v_uid, v_target.id);
  END IF;

  SELECT * INTO v_vis FROM public.profile_visibility_settings WHERE user_id = v_target.id;

  -- Helper checks inlined via CASE expressions below
  SELECT COALESCE(SUM(duration_seconds), 0)::bigint INTO v_total_seconds
  FROM public.focus_sessions
  WHERE user_id = v_target.id AND status = 'completed' AND session_type <> 'break';

  SELECT COALESCE(SUM(GREATEST(0, amount)), 0)::bigint INTO v_total_xp
  FROM public.xp_events WHERE user_id = v_target.id;

  SELECT COUNT(*)::int INTO v_follower_count FROM public.follows WHERE following_id = v_target.id;
  SELECT COUNT(*)::int INTO v_following_count FROM public.follows WHERE follower_id = v_target.id;

  IF v_is_self OR COALESCE(v_vis.achievements_visibility, 'everyone') = 'everyone'
     OR (v_vis.achievements_visibility = 'followers' AND v_is_follower)
     OR (v_vis.achievements_visibility = 'friends' AND v_is_friend) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('achievement_id', ua.achievement_id, 'earned_at', ua.earned_at)), '[]'::jsonb)
    INTO v_achievements
    FROM public.user_achievements ua
    WHERE ua.user_id = v_target.id;
  END IF;

  IF v_is_self OR COALESCE(v_vis.subjects_visibility, 'followers') = 'everyone'
     OR (v_vis.subjects_visibility = 'followers' AND v_is_follower)
     OR (v_vis.subjects_visibility = 'friends' AND v_is_friend) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'icon', s.icon, 'color', s.color)), '[]'::jsonb)
    INTO v_subjects
    FROM public.subjects s
    WHERE s.user_id = v_target.id AND COALESCE(s.is_archived, false) = false;
  END IF;

  RETURN jsonb_build_object(
    'id', v_target.id,
    'username', v_target.username,
    'display_name', v_target.display_name,
    'avatar_url', v_target.avatar_url,
    'cover_url', v_target.cover_url,
    'is_private', v_target.is_private,
    'interests', v_target.interests,
    'is_self', v_is_self,
    'is_following', v_is_follower,
    'is_friend', v_is_friend,
    'bio', CASE
      WHEN v_is_self OR COALESCE(v_vis.bio_visibility, 'everyone') = 'everyone'
        OR (v_vis.bio_visibility = 'followers' AND v_is_follower)
        OR (v_vis.bio_visibility = 'friends' AND v_is_friend)
      THEN v_target.bio ELSE NULL END,
    'city', CASE
      WHEN v_is_self OR COALESCE(v_vis.location_visibility, 'only_me') = 'everyone'
        OR (v_vis.location_visibility = 'followers' AND v_is_follower)
        OR (v_vis.location_visibility = 'friends' AND v_is_friend)
      THEN v_target.city ELSE NULL END,
    'country', CASE
      WHEN v_is_self OR COALESCE(v_vis.location_visibility, 'only_me') = 'everyone'
        OR (v_vis.location_visibility = 'followers' AND v_is_follower)
        OR (v_vis.location_visibility = 'friends' AND v_is_friend)
      THEN v_target.country ELSE NULL END,
    'education', CASE
      WHEN v_is_self OR COALESCE(v_vis.education_visibility, 'followers') = 'everyone'
        OR (v_vis.education_visibility = 'followers' AND v_is_follower)
        OR (v_vis.education_visibility = 'friends' AND v_is_friend)
      THEN v_target.education ELSE NULL END,
    'total_focus_minutes', CASE
      WHEN v_is_self OR COALESCE(v_vis.focus_duration_visibility, 'followers') = 'everyone'
        OR (v_vis.focus_duration_visibility = 'followers' AND v_is_follower)
        OR (v_vis.focus_duration_visibility = 'friends' AND v_is_friend)
      THEN ROUND(v_total_seconds / 60.0) ELSE NULL END,
    'level', CASE
      WHEN v_is_self OR COALESCE(v_vis.level_xp_visibility, 'everyone') = 'everyone'
        OR (v_vis.level_xp_visibility = 'followers' AND v_is_follower)
        OR (v_vis.level_xp_visibility = 'friends' AND v_is_friend)
      THEN (FLOOR(v_total_xp / 500.0)::int + 1) ELSE NULL END,
    'total_xp', CASE
      WHEN v_is_self OR COALESCE(v_vis.level_xp_visibility, 'everyone') = 'everyone'
        OR (v_vis.level_xp_visibility = 'followers' AND v_is_follower)
        OR (v_vis.level_xp_visibility = 'friends' AND v_is_friend)
      THEN v_total_xp ELSE NULL END,
    'followers_count', CASE
      WHEN v_is_self OR COALESCE(v_vis.followers_visibility, 'followers') = 'everyone'
        OR (v_vis.followers_visibility = 'followers' AND v_is_follower)
        OR (v_vis.followers_visibility = 'friends' AND v_is_friend)
      THEN v_follower_count ELSE NULL END,
    'following_count', CASE
      WHEN v_is_self OR COALESCE(v_vis.following_visibility, 'followers') = 'everyone'
        OR (v_vis.following_visibility = 'followers' AND v_is_follower)
        OR (v_vis.following_visibility = 'friends' AND v_is_friend)
      THEN v_following_count ELSE NULL END,
    'current_activity', CASE
      WHEN v_is_self OR COALESCE(v_vis.activity_visibility, 'friends') = 'everyone'
        OR (v_vis.activity_visibility = 'followers' AND v_is_follower)
        OR (v_vis.activity_visibility = 'friends' AND v_is_friend)
      THEN v_target.current_activity ELSE NULL END,
    'achievements', v_achievements,
    'subjects', v_subjects
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.block_user(p_target_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR v_uid = p_target_id THEN
    RAISE EXCEPTION 'Invalid block target';
  END IF;
  INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES (v_uid, p_target_id) ON CONFLICT DO NOTHING;
  DELETE FROM public.follows WHERE (follower_id = v_uid AND following_id = p_target_id) OR (follower_id = p_target_id AND following_id = v_uid);
  DELETE FROM public.follow_requests WHERE (requester_id = v_uid AND target_id = p_target_id) OR (requester_id = p_target_id AND target_id = v_uid);
  DELETE FROM public.friendships WHERE user_a = LEAST(v_uid, p_target_id) AND user_b = GREATEST(v_uid, p_target_id);
  DELETE FROM public.friend_requests WHERE (requester_id = v_uid AND target_id = p_target_id) OR (requester_id = p_target_id AND target_id = v_uid);
END;
$$;

CREATE OR REPLACE FUNCTION public.send_follow_action(p_target_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_private BOOLEAN;
  v_who_can_follow TEXT;
  v_actor_name TEXT;
BEGIN
  IF v_uid IS NULL OR v_uid = p_target_id THEN
    RAISE EXCEPTION 'Invalid follow target';
  END IF;
  IF public.is_blocked_either(v_uid, p_target_id) THEN
    RAISE EXCEPTION 'Cannot interact with this user';
  END IF;
  SELECT pr.is_private, COALESCE(ups.who_can_follow, 'everyone')
  INTO v_is_private, v_who_can_follow
  FROM public.profiles pr
  LEFT JOIN public.user_privacy_settings ups ON ups.user_id = pr.id
  WHERE pr.id = p_target_id;

  IF v_who_can_follow = 'nobody' THEN
    RAISE EXCEPTION 'This user is not accepting followers right now.';
  END IF;

  SELECT COALESCE(display_name, username, 'Someone') INTO v_actor_name FROM public.profiles WHERE id = v_uid;

  IF v_is_private OR v_who_can_follow = 'approval' THEN
    INSERT INTO public.follow_requests (requester_id, target_id, status)
    VALUES (v_uid, p_target_id, 'pending')
    ON CONFLICT (requester_id, target_id) DO UPDATE SET status = 'pending', updated_at = now();

    INSERT INTO public.social_notifications (user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (p_target_id, v_uid, 'follow_request', 'New follow request', v_actor_name || ' requested to follow you.', 'profile', v_uid);
    RETURN 'requested';
  ELSE
    INSERT INTO public.follows (follower_id, following_id) VALUES (v_uid, p_target_id) ON CONFLICT DO NOTHING;
    INSERT INTO public.social_notifications (user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (p_target_id, v_uid, 'new_follower', 'New follower', v_actor_name || ' started following you.', 'profile', v_uid);
    RETURN 'following';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_follow_request(p_request_id UUID, p_accept BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.follow_requests%ROWTYPE;
  v_target_name TEXT;
BEGIN
  SELECT * INTO v_req FROM public.follow_requests WHERE id = p_request_id AND target_id = v_uid AND status = 'pending';
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Follow request not found';
  END IF;
  UPDATE public.follow_requests SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, updated_at = now()
  WHERE id = p_request_id;
  IF p_accept AND NOT public.is_blocked_either(v_req.requester_id, v_uid) THEN
    INSERT INTO public.follows (follower_id, following_id) VALUES (v_req.requester_id, v_uid) ON CONFLICT DO NOTHING;
    SELECT COALESCE(display_name, username, 'User') INTO v_target_name FROM public.profiles WHERE id = v_uid;
    INSERT INTO public.social_notifications (user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (v_req.requester_id, v_uid, 'follow_accepted', 'Follow request accepted', v_target_name || ' accepted your follow request.', 'profile', v_uid);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_friend_request(p_request_id UUID, p_accept BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.friend_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM public.friend_requests WHERE id = p_request_id AND target_id = v_uid AND status = 'pending';
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Friend request not found';
  END IF;
  UPDATE public.friend_requests SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, updated_at = now()
  WHERE id = p_request_id;
  IF p_accept AND NOT public.is_blocked_either(v_req.requester_id, v_uid) THEN
    INSERT INTO public.friendships (user_a, user_b)
    VALUES (LEAST(v_req.requester_id, v_uid), GREATEST(v_req.requester_id, v_uid))
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_private_group(p_name TEXT, p_description TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_group_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  INSERT INTO public.groups (owner_id, name, description) VALUES (v_uid, trim(p_name), NULLIF(trim(coalesce(p_description, '')), ''))
  RETURNING id INTO v_group_id;
  INSERT INTO public.group_members (group_id, user_id, role) VALUES (v_group_id, v_uid, 'owner');
  RETURN v_group_id;
END;
$$;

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
    AND use_count < max_uses;
  IF v_inv.id IS NULL THEN
    RAISE EXCEPTION 'Invite code is invalid or expired.';
  END IF;
  IF v_inv.invited_user_id IS NOT NULL AND v_inv.invited_user_id <> v_uid THEN
    RAISE EXCEPTION 'This invitation was issued to another user.';
  END IF;
  INSERT INTO public.group_members (group_id, user_id, role) VALUES (v_inv.group_id, v_uid, 'member')
  ON CONFLICT DO NOTHING;
  UPDATE public.group_invitations SET use_count = use_count + 1 WHERE id = v_inv.id;
  RETURN v_inv.group_id;
END;
$$;

COMMIT;
