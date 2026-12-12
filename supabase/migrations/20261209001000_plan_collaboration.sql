BEGIN;
CREATE FUNCTION public.my_plan_role(p_plan uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE WHEN p.user_id=auth.uid() THEN 'owner' ELSE m.role END
  FROM public.study_plans p LEFT JOIN public.study_plan_members m ON m.plan_id=p.id AND m.user_id=auth.uid()
  WHERE p.id=p_plan AND (p.user_id=auth.uid() OR (p.is_collaborative AND m.role IN ('viewer','editor','contributor')
    AND NOT public.is_blocked_either(auth.uid(),p.user_id)));
$$;
CREATE POLICY shared_plan_read ON public.study_plans FOR SELECT TO authenticated USING(public.my_plan_role(id) IS NOT NULL);
CREATE POLICY shared_task_read ON public.study_plan_tasks FOR SELECT TO authenticated USING(plan_id IS NOT NULL AND public.my_plan_role(plan_id) IS NOT NULL);
CREATE POLICY plan_owner_view_members ON public.study_plan_members FOR SELECT TO authenticated USING(public.my_plan_role(plan_id)='owner');

CREATE FUNCTION public.set_plan_member(p_plan uuid,p_username text,p_role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid; permission text;
BEGIN
  PERFORM FROM public.study_plans WHERE id=p_plan AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the owner can change sharing'; END IF;
  SELECT id INTO recipient FROM public.profiles WHERE lower(username)=lower(trim(p_username));
  IF recipient IS NULL OR recipient=auth.uid() THEN RAISE EXCEPTION 'Choose another account'; END IF;
  IF p_role='remove' THEN
    DELETE FROM public.study_plan_members WHERE plan_id=p_plan AND user_id=recipient;
    UPDATE public.study_plan_tasks SET assigned_to=null WHERE plan_id=p_plan AND assigned_to=recipient;
    RETURN;
  END IF;
  SELECT coalesce(who_can_share_plans,'friends') INTO permission FROM public.user_privacy_settings WHERE user_id=recipient;
  IF p_role NOT IN ('viewer','contributor','editor') OR public.is_blocked_either(auth.uid(),recipient)
    OR NOT (coalesce(permission,'friends')='everyone'
      OR (permission='followers' AND public.is_following(auth.uid(),recipient))
      OR (coalesce(permission,'friends')='friends' AND public.are_friends(auth.uid(),recipient)))
    THEN RAISE EXCEPTION 'Sharing unavailable for this account'; END IF;
  UPDATE public.study_plans SET is_collaborative=true WHERE id=p_plan;
  INSERT INTO public.study_plan_members(plan_id,user_id,role) VALUES(p_plan,recipient,p_role)
    ON CONFLICT(plan_id,user_id) DO UPDATE SET role=excluded.role;
END;
$$;

CREATE FUNCTION public.update_collaborative_task(p_task uuid,p_version timestamptz,p_done boolean,p_assignee text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.study_plan_tasks%ROWTYPE; access_role text; recipient uuid;
BEGIN
  SELECT * INTO t FROM public.study_plan_tasks WHERE id=p_task FOR UPDATE;
  access_role:=public.my_plan_role(t.plan_id);
  IF access_role IS NULL OR access_role='viewer' OR
    (access_role='contributor' AND (t.assigned_to IS DISTINCT FROM auth.uid() OR p_assignee IS NOT NULL))
    THEN RAISE EXCEPTION 'Task access unavailable'; END IF;
  IF t.updated_at IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Another participant edited this task. Refresh and try again.'; END IF;
  IF p_assignee IS NOT NULL THEN
    SELECT p.id INTO recipient FROM public.profiles p JOIN public.study_plan_members m ON m.user_id=p.id
      WHERE m.plan_id=t.plan_id AND lower(p.username)=lower(trim(p_assignee)) AND m.role IN ('contributor','editor')
        AND NOT public.is_blocked_either(t.user_id,p.id);
    IF recipient IS NULL THEN RAISE EXCEPTION 'Choose a contributor or editor of this plan'; END IF;
  END IF;
  UPDATE public.study_plan_tasks SET assigned_to=coalesce(recipient,assigned_to),
    completed_at=CASE WHEN p_done THEN coalesce(completed_at,now()) ELSE null END,updated_at=clock_timestamp()
    WHERE id=p_task;
END;
$$;
REVOKE ALL ON FUNCTION public.my_plan_role(uuid),public.set_plan_member(uuid,text,text),public.update_collaborative_task(uuid,timestamptz,boolean,text)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_plan_role(uuid),public.set_plan_member(uuid,text,text),public.update_collaborative_task(uuid,timestamptz,boolean,text)
  TO authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT FROM pg_publication WHERE pubname='supabase_realtime') AND NOT EXISTS(
  SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='study_plan_tasks') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.study_plan_tasks;
 END IF;
END $$;
COMMIT;
