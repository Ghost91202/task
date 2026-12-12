-- Remote notification preferences + event triggers for friend requests, group invitations,
-- shared study plans, and shared journals, all routed cleanly through social_notifications -> outbox.

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  social_enabled BOOLEAN NOT NULL DEFAULT true,
  study_rooms_enabled BOOLEAN NOT NULL DEFAULT true,
  groups_enabled BOOLEAN NOT NULL DEFAULT true,
  achievements_enabled BOOLEAN NOT NULL DEFAULT true,
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT false,
  quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
  quiet_hours_end TEXT NOT NULL DEFAULT '07:00',
  preview_privacy TEXT NOT NULL DEFAULT 'hide_sensitive'
    CHECK (preview_privacy IN ('full', 'hide_sensitive', 'generic')),
  timezone TEXT NOT NULL DEFAULT 'UTC',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notification_preferences_owner ON public.notification_preferences;
CREATE POLICY notification_preferences_owner ON public.notification_preferences
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.notify_friend_request_events()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_name TEXT;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' AND NOT public.is_blocked_either(NEW.requester_id, NEW.target_id) THEN
    SELECT COALESCE(display_name, username, 'Someone') INTO v_actor_name FROM public.profiles WHERE id = NEW.requester_id;
    INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (NEW.target_id, NEW.requester_id, 'friend_request', 'New friend request', v_actor_name || ' sent you a study friend request.', 'profile', NEW.requester_id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' AND NOT public.is_blocked_either(NEW.requester_id, NEW.target_id) THEN
    SELECT COALESCE(display_name, username, 'Someone') INTO v_actor_name FROM public.profiles WHERE id = NEW.target_id;
    INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
    VALUES (NEW.requester_id, NEW.target_id, 'friend_accepted', 'Friend request accepted', v_actor_name || ' accepted your friend request.', 'profile', NEW.target_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS friend_requests_notify_trigger ON public.friend_requests;
CREATE TRIGGER friend_requests_notify_trigger
AFTER INSERT OR UPDATE ON public.friend_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_friend_request_events();

CREATE OR REPLACE FUNCTION public.notify_group_invitation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group_name TEXT;
  v_actor_name TEXT;
BEGIN
  IF NEW.invited_user_id IS NULL OR NEW.invited_user_id = NEW.invited_by THEN
    RETURN NEW;
  END IF;
  IF public.is_blocked_either(NEW.invited_by, NEW.invited_user_id) THEN
    RETURN NEW;
  END IF;
  SELECT name INTO v_group_name FROM public.groups WHERE id = NEW.group_id;
  SELECT COALESCE(display_name, username, 'Someone') INTO v_actor_name FROM public.profiles WHERE id = NEW.invited_by;
  INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
  VALUES (
    NEW.invited_user_id,
    NEW.invited_by,
    'group_invite',
    'Study group invitation',
    v_actor_name || ' invited you to join ' || COALESCE(v_group_name, 'a study group') || '.',
    'group',
    NEW.group_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS group_invitations_notify_trigger ON public.group_invitations;
CREATE TRIGGER group_invitations_notify_trigger
AFTER INSERT ON public.group_invitations
FOR EACH ROW EXECUTE FUNCTION public.notify_group_invitation();

CREATE OR REPLACE FUNCTION public.notify_plan_member_added()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan_owner UUID;
  v_plan_title TEXT;
  v_owner_name TEXT;
BEGIN
  SELECT user_id, title INTO v_plan_owner, v_plan_title FROM public.study_plans WHERE id = NEW.plan_id;
  IF v_plan_owner IS NULL OR NEW.user_id = v_plan_owner THEN
    RETURN NEW;
  END IF;
  IF public.is_blocked_either(v_plan_owner, NEW.user_id) THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE(display_name, username, 'Someone') INTO v_owner_name FROM public.profiles WHERE id = v_plan_owner;
  INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
  VALUES (
    NEW.user_id,
    v_plan_owner,
    'plan_shared',
    'Shared study plan',
    v_owner_name || ' shared a study plan with you.',
    'plan',
    NEW.plan_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS study_plan_members_notify_trigger ON public.study_plan_members;
CREATE TRIGGER study_plan_members_notify_trigger
AFTER INSERT ON public.study_plan_members
FOR EACH ROW EXECUTE FUNCTION public.notify_plan_member_added();

CREATE OR REPLACE FUNCTION public.notify_journal_shared()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id UUID;
  v_owner_name TEXT;
BEGIN
  SELECT user_id INTO v_owner_id FROM public.learning_notes WHERE id = NEW.journal_id;
  IF v_owner_id IS NULL OR NEW.granted_to_user_id = v_owner_id THEN
    RETURN NEW;
  END IF;
  IF public.is_blocked_either(v_owner_id, NEW.granted_to_user_id) THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE(display_name, username, 'Someone') INTO v_owner_name FROM public.profiles WHERE id = v_owner_id;
  INSERT INTO public.social_notifications(user_id, actor_id, type, title, body, entity_type, entity_id)
  VALUES (
    NEW.granted_to_user_id,
    v_owner_id,
    'journal_shared',
    'Shared study journal',
    v_owner_name || ' shared a journal entry with you.',
    'journal',
    NEW.journal_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS journal_access_grants_notify_trigger ON public.journal_access_grants;
CREATE TRIGGER journal_access_grants_notify_trigger
AFTER INSERT ON public.journal_access_grants
FOR EACH ROW EXECUTE FUNCTION public.notify_journal_shared();
