BEGIN;
-- A publication is a snapshot. Editing a personal note never changes an existing publication.
CREATE TABLE public.journal_publications (
  journal_id uuid PRIMARY KEY REFERENCES public.learning_notes ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  audience text NOT NULL CHECK(audience IN ('public','friends','followers','group','selected','link')),
  group_id uuid REFERENCES public.groups ON DELETE CASCADE,
  title text NOT NULL, content text NOT NULL, published_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.journal_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.journal_publications,public.journal_share_tokens,public.journal_access_grants FROM PUBLIC, anon,authenticated;

CREATE FUNCTION public.publish_journal(p_note uuid,p_audience text,p_version timestamptz,p_recipient text DEFAULT NULL,p_group uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n public.learning_notes%ROWTYPE; recipient uuid; secret text;
BEGIN
  SELECT * INTO n FROM public.learning_notes WHERE id=p_note AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sync this journal before sharing'; END IF;
  IF p_version IS DISTINCT FROM n.updated_at THEN RAISE EXCEPTION 'Sync and reopen the saved journal to preview the latest version'; END IF;
  IF p_audience='group' AND NOT public.is_group_member(p_group,auth.uid()) THEN RAISE EXCEPTION 'Group unavailable'; END IF;
  IF p_audience='selected' THEN
    SELECT id INTO recipient FROM public.profiles WHERE lower(username)=lower(trim(p_recipient));
    IF recipient IS NULL OR NOT public.are_friends(auth.uid(),recipient) OR public.is_blocked_either(auth.uid(),recipient)
      THEN RAISE EXCEPTION 'Choose an approved friend'; END IF;
  END IF;
  INSERT INTO public.journal_publications(journal_id,owner_id,audience,group_id,title,content)
    VALUES(n.id,n.user_id,p_audience,CASE WHEN p_audience='group' THEN p_group END,n.title,n.content)
    ON CONFLICT(journal_id) DO UPDATE SET audience=excluded.audience,group_id=excluded.group_id,title=excluded.title,
      content=excluded.content,published_at=now();
  UPDATE public.journal_share_tokens SET revoked_at=now() WHERE journal_id=n.id AND revoked_at IS NULL;
  DELETE FROM public.journal_access_grants WHERE journal_id=n.id;
  IF recipient IS NOT NULL THEN INSERT INTO public.journal_access_grants VALUES(n.id,recipient,now()); END IF;
  IF p_audience='link' THEN
    secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
    INSERT INTO public.journal_share_tokens(journal_id,owner_id,token_hash,expires_at,requires_auth)
      VALUES(n.id,n.user_id,encode(sha256(convert_to(secret,'UTF8')),'hex'),now()+interval '7 days',true);
  END IF;
  RETURN secret;
END;
$$;
CREATE FUNCTION public.unpublish_journal(p_note uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM FROM public.learning_notes WHERE id=p_note AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Journal unavailable'; END IF;
  DELETE FROM public.journal_publications WHERE journal_id=p_note;
  UPDATE public.journal_share_tokens SET revoked_at=now() WHERE journal_id=p_note AND revoked_at IS NULL;
  DELETE FROM public.journal_access_grants WHERE journal_id=p_note;
END;
$$;
CREATE FUNCTION public.read_shared_journal(p_note uuid,p_token text DEFAULT NULL)
RETURNS TABLE(title text,content text,published_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT j.title,j.content,j.published_at FROM public.journal_publications j
  WHERE j.journal_id=p_note AND auth.uid() IS NOT NULL AND NOT public.is_blocked_either(auth.uid(),j.owner_id)
  AND (j.owner_id=auth.uid() OR j.audience='public'
    OR (j.audience='friends' AND public.are_friends(auth.uid(),j.owner_id))
    OR (j.audience='followers' AND public.is_following(auth.uid(),j.owner_id))
    OR (j.audience='group' AND public.is_group_member(j.group_id,auth.uid()))
    OR (j.audience='selected' AND EXISTS(SELECT FROM public.journal_access_grants WHERE journal_id=j.journal_id AND granted_to_user_id=auth.uid()))
    OR (j.audience='link' AND EXISTS(SELECT FROM public.journal_share_tokens WHERE journal_id=j.journal_id AND revoked_at IS NULL
      AND expires_at>now() AND token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex'))));
$$;
REVOKE ALL ON FUNCTION public.publish_journal(uuid,text,timestamptz,text,uuid),public.unpublish_journal(uuid),public.read_shared_journal(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.publish_journal(uuid,text,timestamptz,text,uuid),public.unpublish_journal(uuid),public.read_shared_journal(uuid,text) TO authenticated;
COMMIT;
