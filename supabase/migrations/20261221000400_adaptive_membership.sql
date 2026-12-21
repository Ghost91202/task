BEGIN;
-- Only a trusted backend can attest eligibility. Editable profiles are never consulted.
CREATE TABLE public.adaptive_eligibility (
 user_id uuid REFERENCES public.profiles ON DELETE CASCADE,
 domain text NOT NULL,
 valid_until timestamptz NOT NULL,
 PRIMARY KEY(user_id,domain)
);
ALTER TABLE public.adaptive_eligibility ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.adaptive_eligibility FROM PUBLIC, anon, authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.domain_join_requests,public.community_domain_policies FROM authenticated;
REVOKE INSERT,UPDATE ON public.group_members FROM authenticated;
REVOKE UPDATE(role) ON public.group_members, public.focus_room_members FROM authenticated;
CREATE TABLE public.adaptive_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES public.domain_join_requests,
 decision text NOT NULL, actor uuid NOT NULL, decided_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.adaptive_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.adaptive_reviews FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.adaptive_admin(kind text,target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND CASE kind
 WHEN 'room' THEN EXISTS(SELECT FROM public.focus_rooms WHERE id=target AND created_by=auth.uid())
 WHEN 'group' THEN EXISTS(SELECT FROM public.groups WHERE id=target AND owner_id=auth.uid())
   OR EXISTS(SELECT FROM public.group_members WHERE group_id=target AND user_id=auth.uid() AND role='admin')
 ELSE false END
$$;
CREATE POLICY adaptive_admin_read ON public.domain_join_requests FOR SELECT TO authenticated
 USING (CASE WHEN target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 THEN public.adaptive_admin(target_type,target_id::uuid) ELSE false END);

CREATE FUNCTION public.request_adaptive_access(kind text,target uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); p public.community_domain_policies; rid uuid; host uuid;
BEGIN
 SELECT * INTO p FROM public.community_domain_policies WHERE target_type=kind AND target_id=target::text FOR SHARE;
 IF u IS NULL OR p.id IS NULL OR p.policy_type NOT IN ('domain_restricted','approval_required') THEN
   RAISE EXCEPTION 'Approval unavailable'; END IF;
 IF kind='room' THEN SELECT created_by INTO host FROM public.focus_rooms WHERE id=target AND is_active AND (ends_at IS NULL OR ends_at>now());
 ELSIF kind='group' THEN SELECT owner_id INTO host FROM public.groups WHERE id=target; END IF;
 IF host IS NULL OR host=u OR public.is_blocked_either(u,host) THEN RAISE EXCEPTION 'Unavailable'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text||kind||target::text,0));
 SELECT id INTO rid FROM public.domain_join_requests WHERE target_type=kind AND target_id=target::text AND requester_id=u AND status='pending';
 IF rid IS NOT NULL THEN RETURN rid; END IF;
 -- Preserve earlier decisions in the append-only audit table before reusing the legacy unique status slot.
 SELECT id INTO rid FROM public.domain_join_requests WHERE target_type=kind AND target_id=target::text AND requester_id=u
 AND status IN ('rejected','revoked') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF rid IS NOT NULL THEN
   UPDATE public.domain_join_requests SET status='pending',created_at=now(),target_domain=p.required_domain,reviewed_by=NULL,reviewed_at=NULL WHERE id=rid;
 ELSE
   INSERT INTO public.domain_join_requests(requester_id,target_type,target_id,requester_domain,target_domain)
   VALUES(u,kind,target::text,'unverified',p.required_domain) RETURNING id INTO rid;
 END IF;
 RETURN rid;
END $$;

CREATE FUNCTION public.guard_adaptive_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE kind text:=TG_ARGV[0]; target uuid; host uuid; p public.community_domain_policies; eligible boolean;
BEGIN
 IF kind='room' THEN target:=NEW.room_id; SELECT created_by INTO host FROM public.focus_rooms WHERE id=target;
 ELSE target:=NEW.group_id; SELECT owner_id INTO host FROM public.groups WHERE id=target; END IF;
 IF NEW.user_id=host THEN RETURN NEW; END IF;
 SELECT * INTO p FROM public.community_domain_policies WHERE target_type=kind AND target_id=target::text FOR SHARE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF public.is_blocked_either(host,NEW.user_id) THEN RAISE EXCEPTION 'Unavailable'; END IF;
 IF p.policy_type IN ('cross_domain_allowed','invite_only','private') THEN RETURN NEW; END IF;
 eligible:=EXISTS(SELECT FROM public.adaptive_eligibility WHERE user_id=NEW.user_id AND domain=p.required_domain AND valid_until>now());
 IF eligible AND p.policy_type='domain_restricted' THEN RETURN NEW; END IF;
 IF p.required_domain='school_k12' AND NOT eligible THEN RAISE EXCEPTION 'Verified eligibility required'; END IF;
 IF NOT EXISTS(SELECT FROM public.domain_join_requests r WHERE r.requester_id=NEW.user_id AND r.target_type=kind
 AND r.target_id=target::text AND r.status='approved' AND r.target_domain=p.required_domain AND r.reviewed_by=auth.uid()
 AND public.adaptive_admin(kind,target) AND r.reviewed_at=statement_timestamp()) THEN RAISE EXCEPTION 'Approval required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER adaptive_room_guard BEFORE INSERT OR UPDATE OF room_id,user_id ON public.focus_room_members
 FOR EACH ROW EXECUTE FUNCTION public.guard_adaptive_membership('room');
CREATE TRIGGER adaptive_group_guard BEFORE INSERT OR UPDATE OF group_id,user_id ON public.group_members
 FOR EACH ROW EXECUTE FUNCTION public.guard_adaptive_membership('group');

CREATE FUNCTION public.review_adaptive_access(request uuid,decision text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.domain_join_requests; target uuid; room public.focus_rooms; host uuid;
BEGIN
 SELECT * INTO r FROM public.domain_join_requests WHERE id=request FOR UPDATE;
 IF NOT FOUND OR decision IS NULL OR decision NOT IN ('approved','rejected','revoked') OR
    r.status<>(CASE WHEN decision='revoked' THEN 'approved' ELSE 'pending' END) THEN RAISE EXCEPTION 'Invalid review'; END IF;
 target:=r.target_id::uuid;
 IF r.requester_id=auth.uid() OR NOT public.adaptive_admin(r.target_type,target) THEN RAISE EXCEPTION 'Administrator required'; END IF;
 IF decision='approved' THEN
   PERFORM 1 FROM public.community_domain_policies WHERE target_type=r.target_type AND target_id=r.target_id
    AND required_domain=r.target_domain AND policy_type IN ('approval_required','domain_restricted') FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Policy changed'; END IF;
   IF r.target_type='room' THEN
     SELECT * INTO room FROM public.focus_rooms WHERE id=target FOR UPDATE;
     IF NOT FOUND OR NOT room.is_active OR room.ends_at<=now() OR room.visibility<>'public' OR
      (SELECT count(*) FROM public.focus_room_members WHERE room_id=target)>=room.max_participants
      THEN RAISE EXCEPTION 'Room unavailable'; END IF;
   ELSE
     SELECT owner_id INTO host FROM public.groups WHERE id=target AND NOT is_private FOR UPDATE;
     IF host IS NULL OR EXISTS(SELECT FROM public.group_members m WHERE m.group_id=target AND public.is_blocked_either(m.user_id,r.requester_id))
     THEN RAISE EXCEPTION 'Group unavailable'; END IF;
   END IF;
 END IF;
 UPDATE public.domain_join_requests SET status=decision,reviewed_by=auth.uid(),reviewed_at=statement_timestamp() WHERE id=request;
 IF decision='approved' THEN
   IF r.target_type='room' THEN INSERT INTO public.focus_room_members(room_id,user_id) VALUES(target,r.requester_id);
   ELSE INSERT INTO public.group_members(group_id,user_id) VALUES(target,r.requester_id); END IF;
 ELSIF decision='revoked' THEN
   IF r.target_type='room' THEN DELETE FROM public.focus_room_members WHERE room_id=target AND user_id=r.requester_id AND role='participant';
   ELSE DELETE FROM public.group_members WHERE group_id=target AND user_id=r.requester_id AND role='member'; END IF;
   IF NOT FOUND THEN RAISE EXCEPTION 'Membership changed'; END IF;
 END IF;
 INSERT INTO public.adaptive_reviews(request_id,decision,actor) VALUES(request,decision,auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.adaptive_admin(text,uuid),public.request_adaptive_access(text,uuid),public.review_adaptive_access(uuid,text),public.guard_adaptive_membership() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.adaptive_admin(text,uuid),public.request_adaptive_access(text,uuid),public.review_adaptive_access(uuid,text) TO authenticated;
COMMIT;
