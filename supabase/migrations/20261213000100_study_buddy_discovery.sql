BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS study_buddy_opt_in boolean NOT NULL DEFAULT false;
GRANT UPDATE (study_buddy_opt_in) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.list_study_buddy_matches()
RETURNS TABLE (id uuid, username text, display_name text, avatar_url text, "sharedInterests" text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT peer.id, peer.username, peer.display_name, peer.avatar_url, shared.topics
  FROM public.profiles me
  JOIN public.profiles peer ON peer.id <> me.id
  LEFT JOIN public.user_privacy_settings privacy ON privacy.user_id = peer.id
  CROSS JOIN LATERAL (
    SELECT ARRAY(
      SELECT DISTINCT lower(trim(p.topic)) FROM unnest(peer.interests) AS p(topic)
      JOIN unnest(me.interests) AS m(topic) ON lower(trim(m.topic)) = lower(trim(p.topic))
      WHERE trim(p.topic) <> '' ORDER BY 1
    ) AS topics
  ) shared
  WHERE me.id = auth.uid() AND me.study_buddy_opt_in AND peer.study_buddy_opt_in
    AND peer.is_discoverable AND NOT peer.is_private AND peer.username IS NOT NULL
    AND coalesce(privacy.show_in_search, true)
    AND NOT public.is_blocked_either(me.id, peer.id)
    AND cardinality(shared.topics) > 0
  ORDER BY cardinality(shared.topics) DESC, peer.id LIMIT 30
$$;
REVOKE ALL ON FUNCTION public.list_study_buddy_matches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_study_buddy_matches() TO authenticated;
COMMIT;
