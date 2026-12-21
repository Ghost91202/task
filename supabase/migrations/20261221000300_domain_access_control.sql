-- Project Adaptive 3.0 — Server-Side Domain Access Control & Join Requests
-- Public visibility NEVER implies unrestricted cross-domain membership.
-- All rules enforced via RLS and validated PostgreSQL functions.

BEGIN;

CREATE TABLE IF NOT EXISTS public.community_domain_policies (
  id text PRIMARY KEY,
  target_type text NOT NULL CHECK (target_type IN ('room', 'group', 'community')),
  target_id text NOT NULL,
  required_domain text NOT NULL DEFAULT 'general'
    CHECK (required_domain IN ('school_k12', 'college_study', 'competitive_exam', 'software_tech', 'design_creative', 'business_freelance', 'general')),
  policy_type text NOT NULL DEFAULT 'domain_restricted'
    CHECK (policy_type IN ('domain_restricted', 'approval_required', 'cross_domain_allowed', 'invite_only', 'private')),
  require_admin_approval_cross_domain boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id)
);

CREATE TABLE IF NOT EXISTS public.domain_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('room', 'group', 'community')),
  target_id text NOT NULL,
  requester_domain text NOT NULL,
  target_domain text NOT NULL,
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired', 'revoked')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requester_id, target_type, target_id, status)
);

CREATE INDEX IF NOT EXISTS idx_domain_join_requests_target
  ON public.domain_join_requests (target_type, target_id, status);

CREATE INDEX IF NOT EXISTS idx_domain_join_requests_requester
  ON public.domain_join_requests (requester_id, status);

ALTER TABLE public.community_domain_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.domain_join_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.community_domain_policies FROM public, anon;
GRANT SELECT ON public.community_domain_policies TO authenticated;
DROP POLICY IF EXISTS domain_policies_read ON public.community_domain_policies;
CREATE POLICY domain_policies_read ON public.community_domain_policies
  FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.domain_join_requests FROM public, anon;
GRANT SELECT, INSERT, UPDATE ON public.domain_join_requests TO authenticated;
DROP POLICY IF EXISTS join_requests_owner_read ON public.domain_join_requests;
CREATE POLICY join_requests_owner_read ON public.domain_join_requests
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR reviewed_by = auth.uid());

DROP POLICY IF EXISTS join_requests_owner_insert ON public.domain_join_requests;
CREATE POLICY join_requests_owner_insert ON public.domain_join_requests
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid() AND status = 'pending');

COMMIT;
