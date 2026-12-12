BEGIN;
-- Clients can read their memberships. The server timestamps participant and regional presence.
REVOKE INSERT,UPDATE,DELETE ON public.active_study_presence FROM PUBLIC,anon,authenticated;
ALTER TABLE public.active_study_presence ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.focus_rooms ON DELETE CASCADE;
REVOKE UPDATE ON public.focus_rooms FROM PUBLIC,anon,authenticated;
GRANT UPDATE(is_active,name,description,rules,chat_enabled,announcement) ON public.focus_rooms TO authenticated;

CREATE FUNCTION public.study_room_tick(p_room uuid, p_start boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid(); r public.focus_rooms%ROWTYPE; finish timestamptz; clock_time timestamptz := now();
BEGIN
  IF actor IS NULL OR NOT public.is_focus_room_member(p_room) THEN RAISE EXCEPTION 'Room unavailable'; END IF;
  SELECT * INTO r FROM public.focus_rooms WHERE id=p_room AND is_active AND (ends_at IS NULL OR ends_at>now()) FOR UPDATE;
  IF NOT FOUND OR public.is_blocked_either(actor,r.created_by) THEN RAISE EXCEPTION 'Room unavailable'; END IF;
  finish := r.session_started_at + make_interval(mins=>r.goal_minutes);
  IF p_start THEN
    IF actor<>r.created_by THEN RAISE EXCEPTION 'Only the host can start the timer'; END IF;
    IF finish IS NULL OR finish<=clock_time THEN
      UPDATE public.focus_rooms SET session_started_at=clock_time, timer_phase='focus' WHERE id=p_room;
      finish := clock_time + make_interval(mins=>r.goal_minutes);
    END IF;
  END IF;
  UPDATE public.focus_room_members SET last_seen_at=clock_time,
    status=CASE WHEN finish>clock_time THEN 'focusing' ELSE 'idle' END WHERE room_id=p_room AND user_id=actor;
  IF finish>clock_time THEN
    INSERT INTO public.active_study_presence(user_id,country,city,mode,expires_at,updated_at,room_id)
      SELECT actor,trim(country),nullif(trim(city),''),'room',least(finish,clock_time+interval '75 seconds'),clock_time,p_room
      FROM public.profiles WHERE id=actor AND location_opt_in AND nullif(trim(country),'') IS NOT NULL
      ON CONFLICT(user_id) DO UPDATE SET country=excluded.country,city=excluded.city,expires_at=excluded.expires_at,
        mode='room',updated_at=excluded.updated_at,room_id=p_room;
  ELSE
    DELETE FROM public.active_study_presence WHERE user_id=actor AND room_id=p_room;
  END IF;
  RETURN jsonb_build_object('server_time',clock_time,'ends_at',finish,'chat_enabled',r.chat_enabled);
END;
$$;
REVOKE ALL ON FUNCTION public.study_room_tick(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.study_room_tick(uuid,boolean) TO authenticated;

CREATE FUNCTION public.exit_study_presence(p_room uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  DELETE FROM public.active_study_presence WHERE user_id=auth.uid() AND room_id=p_room;
  UPDATE public.focus_room_members SET status='idle',last_seen_at=now() WHERE room_id=p_room AND user_id=auth.uid();
$$;
REVOKE ALL ON FUNCTION public.exit_study_presence(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.exit_study_presence(uuid) TO authenticated;

DROP POLICY room_messages_rw ON public.room_messages;
CREATE POLICY chat_read ON public.room_messages FOR SELECT TO authenticated USING
  (public.is_focus_room_member(room_id) AND NOT public.is_blocked_either(auth.uid(),user_id)
   AND EXISTS(SELECT FROM public.focus_rooms r WHERE r.id=room_id AND r.chat_enabled AND r.is_active AND NOT public.is_blocked_either(auth.uid(),r.created_by)));
CREATE POLICY chat_send ON public.room_messages FOR INSERT TO authenticated WITH CHECK
  (user_id=auth.uid() AND public.is_focus_room_member(room_id)
   AND EXISTS(SELECT FROM public.focus_rooms r WHERE r.id=room_id AND r.chat_enabled AND r.is_active AND NOT public.is_blocked_either(auth.uid(),r.created_by)));
CREATE POLICY chat_remove ON public.room_messages FOR DELETE TO authenticated USING(user_id=auth.uid());
CREATE INDEX IF NOT EXISTS room_messages_recent ON public.room_messages(room_id,created_at DESC);
COMMIT;
