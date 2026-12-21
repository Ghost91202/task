-- Additive RPC for concurrent push worker claiming using SKIP LOCKED.
-- Prevents overlapping send-push-notifications invocations from double-sending rows.

CREATE OR REPLACE FUNCTION public.claim_notification_outbox(p_limit INTEGER DEFAULT 100)
RETURNS TABLE (
  id UUID,
  event_id UUID,
  recipient_id UUID,
  event_type TEXT,
  payload JSONB,
  attempts INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
BEGIN
  RETURN QUERY
  WITH claimed AS (
    SELECT o.id
    FROM public.notification_outbox o
    WHERE (
      o.status = 'pending'
      AND o.next_attempt_at <= now()
      AND o.attempts < 5
    )
    OR (
      o.status = 'processing'
      AND o.next_attempt_at <= now() - interval '5 minutes'
      AND o.attempts < 5
    )
    ORDER BY o.next_attempt_at ASC, o.created_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.notification_outbox o
  SET
    status = 'processing',
    attempts = o.attempts + 1,
    next_attempt_at = now()
  FROM claimed
  WHERE o.id = claimed.id
  RETURNING o.id, o.event_id, o.recipient_id, o.event_type, o.payload, o.attempts;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_outbox(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_outbox(INTEGER) TO service_role;
