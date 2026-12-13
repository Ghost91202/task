BEGIN;

-- Uncorrelated actor lookups can be evaluated as InitPlans. Keep the existing
-- membership, cutoff, hidden-row and visibility predicates on every read.
ALTER POLICY messages_select_member ON public.messages USING (
  EXISTS (SELECT 1 FROM public.conversation_members cm
    WHERE cm.conversation_id = messages.conversation_id AND cm.user_id = (SELECT auth.uid())
      AND cm.membership_status IN ('active','pending_request')
      AND (cm.cleared_before_at IS NULL OR messages.created_at > cm.cleared_before_at))
  AND NOT EXISTS (SELECT 1 FROM public.message_hidden_for_users h
    WHERE h.message_id = messages.id AND h.user_id = (SELECT auth.uid()))
);
ALTER POLICY posts_select ON public.posts USING (
  NOT is_hidden AND NOT public.is_blocked_either((SELECT auth.uid()),user_id)
  AND (user_id = (SELECT auth.uid()) OR visibility = 'public'
    OR (visibility = 'followers' AND public.is_following((SELECT auth.uid()),user_id))
    OR (visibility = 'friends' AND public.are_friends((SELECT auth.uid()),user_id))
    OR (visibility = 'group' AND group_id IS NOT NULL AND public.is_group_member(group_id,(SELECT auth.uid()))))
);

CREATE FUNCTION public.get_feed_page(
  p_filter text DEFAULT 'community', p_group_id uuid DEFAULT NULL,
  p_before timestamptz DEFAULT NULL, p_id uuid DEFAULT NULL, p_limit int DEFAULT 15
) RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH page AS MATERIALIZED (
    SELECT p.id,p.user_id,p.group_id,p.post_type,p.title,p.content,p.media_url,
           p.visibility,p.metadata,p.likes_count,p.comments_count,p.created_at
    FROM public.posts p
    WHERE NOT p.is_hidden AND (SELECT auth.uid()) IS NOT NULL
      AND p.created_at <= coalesce(p_before,'infinity')
      AND (p_before IS NULL OR p.created_at < p_before OR p.id > p_id)
      AND NOT EXISTS (SELECT 1 FROM public.hidden_posts h WHERE h.user_id=(SELECT auth.uid()) AND h.post_id=p.id)
      AND NOT EXISTS (SELECT 1 FROM public.user_mutes m WHERE m.muter_id=(SELECT auth.uid()) AND m.muted_id=p.user_id)
      AND CASE p_filter
        WHEN 'saved' THEN EXISTS (SELECT 1 FROM public.saved_posts s WHERE s.user_id=(SELECT auth.uid()) AND s.post_id=p.id)
        WHEN 'group' THEN p.group_id=p_group_id
        WHEN 'friends' THEN p.user_id=(SELECT auth.uid()) OR public.are_friends((SELECT auth.uid()),p.user_id)
        WHEN 'following' THEN p.user_id=(SELECT auth.uid()) OR public.is_following((SELECT auth.uid()),p.user_id)
        ELSE p.visibility='public'
      END
    ORDER BY p.created_at DESC,p.id LIMIT greatest(1,least(50,p_limit))
  )
  SELECT to_jsonb(p) || jsonb_build_object(
    'author_username',a.username,'author_display_name',a.display_name,'author_avatar_url',a.avatar_url,
    'liked_by_me',EXISTS (SELECT 1 FROM public.post_likes l WHERE l.post_id=p.id AND l.user_id=(SELECT auth.uid())),
    'saved_by_me',EXISTS (SELECT 1 FROM public.saved_posts s WHERE s.post_id=p.id AND s.user_id=(SELECT auth.uid())),
    'reactions',coalesce((SELECT jsonb_agg(r) FROM (
      SELECT emoji,count(*) AS count,bool_or(user_id=(SELECT auth.uid())) AS reacted_by_me
      FROM public.post_reactions WHERE post_id=p.id GROUP BY emoji) r),'[]'),
    'poll_votes',CASE WHEN p.post_type='poll' THEN (
      SELECT jsonb_agg(coalesce(v.n,0) ORDER BY opt) FROM generate_series(0,9) opt
      LEFT JOIN (SELECT option_index,count(*) AS n FROM public.post_poll_votes WHERE post_id=p.id
                 GROUP BY option_index) v ON v.option_index=opt) END,
    'my_poll_vote',(SELECT option_index FROM public.post_poll_votes WHERE post_id=p.id AND user_id=(SELECT auth.uid())),
    'preview_comments',coalesce((SELECT jsonb_agg(c) FROM (
      SELECT pc.id,pc.post_id,pc.user_id,pc.parent_comment_id,pc.content,pc.created_at,
             ca.username AS author_username,ca.display_name AS author_display_name
      FROM public.post_comments pc LEFT JOIN public.profiles ca ON ca.id=pc.user_id
      WHERE pc.post_id=p.id AND pc.parent_comment_id IS NULL
      ORDER BY pc.created_at DESC,pc.id DESC LIMIT 1) c),'[]'))
  FROM page p LEFT JOIN public.profiles a ON a.id=p.user_id
  ORDER BY p.created_at DESC,p.id;
$$;

CREATE FUNCTION public.get_message_page(
  p_conversation_id uuid, p_before timestamptz DEFAULT NULL, p_id uuid DEFAULT NULL,
  p_limit int DEFAULT 30, p_ids uuid[] DEFAULT NULL
) RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH page AS MATERIALIZED (
    SELECT m.* FROM public.messages m
    WHERE m.conversation_id=p_conversation_id
      AND (m.created_at,m.id) < (coalesce(p_before,'infinity'),p_id)
      AND (p_ids IS NULL OR m.id=ANY(p_ids[1:50]))
    ORDER BY m.created_at DESC,m.id DESC LIMIT greatest(1,least(50,p_limit))
  )
  SELECT to_jsonb(m) || jsonb_build_object(
    'sender_username',a.username,'sender_display_name',a.display_name,'sender_avatar_url',a.avatar_url,
    'is_starred',EXISTS(SELECT 1 FROM public.starred_messages WHERE message_id=m.id AND user_id=(SELECT auth.uid())),
    'is_pinned',EXISTS(SELECT 1 FROM public.pinned_messages WHERE message_id=m.id AND conversation_id=p_conversation_id),
    'reactions',coalesce((SELECT jsonb_agg(r) FROM (
      SELECT emoji,count(*) AS count,bool_or(user_id=(SELECT auth.uid())) AS reacted_by_me
      FROM public.message_reactions WHERE message_id=m.id GROUP BY emoji) r),'[]'),
    'delivery_state',CASE WHEN m.sender_id=(SELECT auth.uid()) THEN (
      SELECT CASE WHEN bool_or(read_at IS NOT NULL) THEN 'read'
                  WHEN bool_or(delivered_at IS NOT NULL) THEN 'delivered' ELSE 'sent' END
      FROM public.message_receipts WHERE message_id=m.id AND user_id<>m.sender_id) ELSE 'sent' END,
    'reply_preview',CASE WHEN reply.id IS NOT NULL THEN jsonb_build_object(
      'id',reply.id,'sender_name',coalesce(ra.display_name,'@'||ra.username,'Message'),
      'content',reply.content,'message_type',reply.message_type) END)
  FROM page m LEFT JOIN public.profiles a ON a.id=m.sender_id
  LEFT JOIN public.messages reply ON reply.id=m.reply_to_message_id AND reply.conversation_id=p_conversation_id
  LEFT JOIN public.profiles ra ON ra.id=reply.sender_id
  ORDER BY m.created_at,m.id;
$$;

CREATE FUNCTION public.get_reward_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'total',coalesce((SELECT sum(amount) FROM public.xp_events WHERE user_id=(SELECT auth.uid())),0),
    'history',coalesce((SELECT jsonb_agg(e) FROM (
      SELECT id,amount,reason,created_at FROM public.xp_events WHERE user_id=(SELECT auth.uid())
      ORDER BY created_at DESC,id DESC LIMIT 10) e),'[]'),
    'challenges',coalesce((SELECT jsonb_agg(c) FROM (
      SELECT id,title,target_seconds,starts_at,ends_at FROM public.challenges WHERE ends_at>=now()
      ORDER BY ends_at) c),'[]'),
    'progress',coalesce((SELECT jsonb_agg(r) FROM (
      SELECT challenge_id,progress_seconds,completed_at FROM public.challenge_progress cp
      JOIN public.challenges c ON c.id=cp.challenge_id AND c.ends_at>=now()
      WHERE cp.user_id=(SELECT auth.uid())) r),'[]')
  );
$$;

REVOKE ALL ON FUNCTION public.get_feed_page(text,uuid,timestamptz,uuid,int),
  public.get_message_page(uuid,timestamptz,uuid,int,uuid[]),public.get_reward_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_feed_page(text,uuid,timestamptz,uuid,int),
  public.get_message_page(uuid,timestamptz,uuid,int,uuid[]),public.get_reward_summary() TO authenticated;

COMMIT;
