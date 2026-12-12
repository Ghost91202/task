-- Push device ownership and transactional notification outbox.

CREATE TABLE IF NOT EXISTS public.push_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  push_token TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  last_registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_push_devices_delivery
  ON public.push_devices (user_id, active, last_registered_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'suppressed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(event_id, recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_ready
  ON public.notification_outbox(status, next_attempt_at, created_at);

ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS push_devices_owner ON public.push_devices;
CREATE POLICY push_devices_owner ON public.push_devices
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON public.notification_outbox FROM anon, authenticated;
GRANT SELECT ON public.notification_outbox TO authenticated;

CREATE OR REPLACE FUNCTION public.enqueue_social_push()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.actor_id IS NOT NULL AND NEW.actor_id = NEW.user_id THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notification_outbox(
    event_id, recipient_id, event_type, payload, status, attempts, next_attempt_at
  ) VALUES (
    NEW.id,
    NEW.user_id,
    NEW.type,
    jsonb_build_object(
      'title', NEW.title,
      'body', NEW.body,
      'entity_type', NEW.entity_type,
      'entity_id', NEW.entity_id
    ),
    'pending',
    0,
    now()
  )
  ON CONFLICT (event_id, recipient_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS social_notifications_enqueue_push ON public.social_notifications;
CREATE TRIGGER social_notifications_enqueue_push
AFTER INSERT ON public.social_notifications
FOR EACH ROW EXECUTE FUNCTION public.enqueue_social_push();
