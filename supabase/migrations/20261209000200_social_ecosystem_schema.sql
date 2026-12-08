BEGIN;

-- ============================================================================
-- 1. USERNAME, PROFILE IDENTITY, VISIBILITY & PRIVACY SETTINGS
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS education TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT,
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_discoverable BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS username_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS leaderboard_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS location_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_activity TEXT,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.profile_visibility_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  bio_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (bio_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  location_visibility TEXT NOT NULL DEFAULT 'only_me' CHECK (location_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  subjects_visibility TEXT NOT NULL DEFAULT 'followers' CHECK (subjects_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  education_visibility TEXT NOT NULL DEFAULT 'followers' CHECK (education_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  focus_duration_visibility TEXT NOT NULL DEFAULT 'followers' CHECK (focus_duration_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  streak_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (streak_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  achievements_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (achievements_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  level_xp_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (level_xp_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  followers_visibility TEXT NOT NULL DEFAULT 'followers' CHECK (followers_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  following_visibility TEXT NOT NULL DEFAULT 'followers' CHECK (following_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  journals_visibility TEXT NOT NULL DEFAULT 'only_me' CHECK (journals_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  plans_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (plans_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  online_status_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (online_status_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  activity_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (activity_visibility IN ('everyone', 'followers', 'friends', 'only_me')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_privacy_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  who_can_follow TEXT NOT NULL DEFAULT 'everyone' CHECK (who_can_follow IN ('everyone', 'approval', 'nobody')),
  who_can_friend TEXT NOT NULL DEFAULT 'everyone' CHECK (who_can_friend IN ('everyone', 'followers', 'nobody')),
  who_can_invite_rooms TEXT NOT NULL DEFAULT 'followers' CHECK (who_can_invite_rooms IN ('everyone', 'followers', 'friends', 'nobody')),
  who_can_invite_groups TEXT NOT NULL DEFAULT 'friends' CHECK (who_can_invite_groups IN ('everyone', 'followers', 'friends', 'nobody')),
  who_can_share_plans TEXT NOT NULL DEFAULT 'friends' CHECK (who_can_share_plans IN ('everyone', 'followers', 'friends', 'nobody')),
  show_in_search BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. SOCIAL RELATIONSHIPS (FOLLOWS, REQUESTS, FRIENDSHIPS, BLOCKS, MUTES)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.follows (
  follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE TABLE IF NOT EXISTS public.follow_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_id, target_id),
  CHECK (requester_id <> target_id)
);

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (requester_id, target_id),
  CHECK (requester_id <> target_id)
);

CREATE TABLE IF NOT EXISTS public.friendships (
  user_a UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);

CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS public.user_mutes (
  muter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  muted_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (muter_id, muted_id),
  CHECK (muter_id <> muted_id)
);

-- ============================================================================
-- 3. PRIVATE STUDY GROUPS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  description TEXT,
  avatar_url TEXT,
  is_private BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_members (
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.group_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  max_uses INT NOT NULL DEFAULT 25 CHECK (max_uses > 0),
  use_count INT NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, user_id)
);

-- ============================================================================
-- 4. COMMUNITY FEED & CONTENT MODERATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.groups(id) ON DELETE CASCADE,
  post_type TEXT NOT NULL DEFAULT 'thought'
    CHECK (post_type IN ('thought', 'achievement', 'study_update', 'shared_resource', 'image')),
  title TEXT,
  content TEXT NOT NULL CHECK (char_length(content) <= 5000),
  media_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'followers', 'friends', 'group', 'only_me')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  likes_count INT NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  comments_count INT NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.post_likes (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES public.post_comments(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saved_posts (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.hidden_posts (
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'profile', 'group', 'room')),
  target_id UUID NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'impersonation', 'privacy', 'other')),
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 5. ADVANCED STUDY ROOMS & FOCUS WORLD PRESENCE
-- ============================================================================

ALTER TABLE public.focus_rooms
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS subject_name TEXT,
  ADD COLUMN IF NOT EXISTS study_category TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS max_participants INT NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS session_minutes INT NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS break_minutes INT NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS session_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS timer_phase TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS rules TEXT,
  ADD COLUMN IF NOT EXISTS chat_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS announcement TEXT;

CREATE TABLE IF NOT EXISTS public.room_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.focus_rooms(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.focus_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.active_study_presence (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  country TEXT NOT NULL,
  city TEXT,
  subject_name TEXT,
  mode TEXT NOT NULL DEFAULT 'online_study' CHECK (mode IN ('online_study', 'room')),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 6. COLLABORATIVE STUDY PLANS & JOURNAL SHARING
-- ============================================================================

ALTER TABLE public.study_plans
  ADD COLUMN IF NOT EXISTS is_collaborative BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'friends', 'followers', 'group', 'public')),
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE;

CREATE TABLE IF NOT EXISTS public.study_plan_members (
  plan_id UUID NOT NULL REFERENCES public.study_plans(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'contributor', 'editor', 'owner')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, user_id)
);

ALTER TABLE public.study_plan_tasks
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.learning_notes
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'selected', 'friends', 'followers', 'group', 'public')),
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.journal_access_grants (
  journal_id UUID NOT NULL REFERENCES public.learning_notes(id) ON DELETE CASCADE,
  granted_to_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (journal_id, granted_to_user_id)
);

CREATE TABLE IF NOT EXISTS public.journal_share_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id UUID NOT NULL REFERENCES public.learning_notes(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  requires_auth BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 7. SOCIAL NOTIFICATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.social_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 8. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_posts_feed ON public.posts (created_at DESC, id) WHERE is_hidden = false;
CREATE INDEX IF NOT EXISTS idx_posts_user ON public.posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_group ON public.posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_comments_post ON public.post_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_social_notifications_user ON public.social_notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_presence_expiry ON public.active_study_presence (expires_at, country, city);

-- ============================================================================
-- 9. SECURITY HELPER FUNCTIONS (NON-RECURSIVE SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_blocked_either(p_u1 UUID, p_u2 UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE (blocker_id = p_u1 AND blocked_id = p_u2)
       OR (blocker_id = p_u2 AND blocked_id = p_u1)
  );
$$;

CREATE OR REPLACE FUNCTION public.are_friends(p_u1 UUID, p_u2 UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE user_a = LEAST(p_u1, p_u2) AND user_b = GREATEST(p_u1, p_u2)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_following(p_follower UUID, p_target UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.follows
    WHERE follower_id = p_follower AND following_id = p_target
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_member(p_group_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_admin(p_group_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = p_user_id AND role IN ('owner', 'admin')
  );
$$;

-- ============================================================================
-- 10. USERNAME VALIDATION & CLAIM RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_username_availability(p_username TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := lower(trim(coalesce(p_username, '')));
  v_reserved TEXT[] := ARRAY[
    'admin','root','support','system','focus','moderator','official','help','api','app',
    'guest','null','undefined','settings','profile','community','learn','insights','home'
  ];
BEGIN
  IF char_length(v_clean) < 3 OR char_length(v_clean) > 24 THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'Username must be 3 to 24 characters.');
  END IF;
  IF v_clean !~ '^[a-z0-9._]+$' THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'Use only letters, numbers, periods, or underscores.');
  END IF;
  IF v_clean = ANY(v_reserved) THEN
    RETURN jsonb_build_object('valid', false, 'available', false, 'reason', 'That username is reserved.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = v_clean AND id IS DISTINCT FROM auth.uid()
  ) THEN
    RETURN jsonb_build_object('valid', true, 'available', false, 'reason', 'Username is already taken.');
  END IF;
  RETURN jsonb_build_object('valid', true, 'available', true, 'reason', 'Available');
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_username(p_username TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := lower(trim(coalesce(p_username, '')));
  v_check JSONB;
  v_current_username TEXT;
  v_last_changed TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  v_check := public.check_username_availability(v_clean);
  IF NOT COALESCE((v_check ->> 'valid')::boolean, false) OR NOT COALESCE((v_check ->> 'available')::boolean, false) THEN
    RAISE EXCEPTION '%', COALESCE(v_check ->> 'reason', 'Invalid username');
  END IF;
  SELECT username, username_changed_at INTO v_current_username, v_last_changed
  FROM public.profiles WHERE id = v_uid;
  IF v_current_username IS NOT NULL AND lower(v_current_username) <> v_clean
     AND v_last_changed IS NOT NULL AND v_last_changed > now() - interval '14 days' THEN
    RAISE EXCEPTION 'Usernames can only be changed once every 14 days.';
  END IF;
  UPDATE public.profiles
  SET username = v_clean, username_changed_at = now(), updated_at = now()
  WHERE id = v_uid;
  RETURN v_clean;
END;
$$;

-- ============================================================================
-- 11. PUBLIC PROFILE, AGGREGATED WORLD & LEADERBOARD RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_world_activity()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_countries JSONB;
  v_cities JSONB;
BEGIN
  -- Expire stale presence rows cleanly
  DELETE FROM public.active_study_presence WHERE expires_at < now();

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb) INTO v_countries
  FROM (
    SELECT country, COUNT(*)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now() AND pr.location_opt_in = true
    GROUP BY country
    ORDER BY active_users DESC
  ) c;

  -- Enforce minimum privacy threshold (>= 3 active users) on city-level counts
  SELECT COALESCE(jsonb_agg(row_to_json(ct)), '[]'::jsonb) INTO v_cities
  FROM (
    SELECT country, city, COUNT(*)::int AS active_users
    FROM public.active_study_presence p
    JOIN public.profiles pr ON pr.id = p.user_id
    WHERE p.expires_at >= now()
      AND pr.location_opt_in = true
      AND p.city IS NOT NULL
      AND trim(p.city) <> ''
    GROUP BY country, city
    HAVING COUNT(*) >= 3
    ORDER BY active_users DESC
    LIMIT 40
  ) ct;

  RETURN jsonb_build_object(
    'updated_at', now(),
    'countries', v_countries,
    'cities', v_cities
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_metric TEXT DEFAULT 'weekly_focus',
  p_scope TEXT DEFAULT 'global',
  p_timeframe TEXT DEFAULT 'week',
  p_group_id UUID DEFAULT NULL
)
RETURNS TABLE (
  rank_position INT,
  user_id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  score BIGINT,
  level_num INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cutoff TIMESTAMPTZ := CASE
    WHEN p_timeframe = 'today' THEN date_trunc('day', now())
    WHEN p_timeframe = 'week' THEN date_trunc('week', now())
    WHEN p_timeframe = 'month' THEN date_trunc('month', now())
    ELSE '1970-01-01'::timestamPTZ
  END;
  v_viewer_country TEXT;
  v_viewer_city TEXT;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT country, city INTO v_viewer_country, v_viewer_city FROM public.profiles WHERE id = v_uid;
  END IF;

  RETURN QUERY
  WITH eligible_users AS (
    SELECT pr.id, pr.username, pr.display_name, pr.avatar_url
    FROM public.profiles pr
    WHERE (
      p_scope = 'friends' AND (pr.id = v_uid OR public.are_friends(v_uid, pr.id))
    ) OR (
      p_scope = 'group' AND p_group_id IS NOT NULL AND public.is_group_member(p_group_id, v_uid) AND public.is_group_member(p_group_id, pr.id)
    ) OR (
      p_scope IN ('global', 'country', 'city')
      AND pr.leaderboard_opt_in = true
      AND (p_scope <> 'country' OR (v_viewer_country IS NOT NULL AND lower(pr.country) = lower(v_viewer_country)))
      AND (p_scope <> 'city' OR (v_viewer_city IS NOT NULL AND lower(pr.city) = lower(v_viewer_city)))
    )
    AND (v_uid IS NULL OR NOT public.is_blocked_either(v_uid, pr.id))
  ),
  xp_totals AS (
    SELECT xe.user_id, COALESCE(SUM(GREATEST(0, xe.amount)), 0)::bigint AS total_xp,
           COALESCE(SUM(CASE WHEN xe.created_at >= v_cutoff THEN GREATEST(0, xe.amount) ELSE 0 END), 0)::bigint AS period_xp
    FROM public.xp_events xe
    GROUP BY xe.user_id
  ),
  focus_totals AS (
    -- Cap each single session at 8h (28800s) server-side to ignore runaway timer anomalies
    SELECT fs.user_id,
           COALESCE(SUM(LEAST(28800, COALESCE(fs.duration_seconds, 0))), 0)::bigint AS total_secs
    FROM public.focus_sessions fs
    WHERE fs.status = 'completed'
      AND fs.session_type <> 'break'
      AND fs.start_time >= v_cutoff
      AND fs.start_time <= now() + interval '5 minutes'
    GROUP BY fs.user_id
  ),
  scored AS (
    SELECT
      eu.id AS u_id,
      eu.username AS u_name,
      eu.display_name AS d_name,
      eu.avatar_url AS a_url,
      CASE
        WHEN p_metric = 'xp' THEN COALESCE(xp.period_xp, 0)
        ELSE ROUND(COALESCE(ft.total_secs, 0) / 60.0)::bigint
      END AS computed_score,
      (FLOOR(COALESCE(xp.total_xp, 0) / 500.0)::int + 1) AS lvl
    FROM eligible_users eu
    LEFT JOIN xp_totals xp ON xp.user_id = eu.id
    LEFT JOIN focus_totals ft ON ft.user_id = eu.id
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY s.computed_score DESC, s.lvl DESC, s.u_id ASC)::int AS rank_position,
    s.u_id,
    s.u_name,
    s.d_name,
    s.a_url,
    s.computed_score,
    s.lvl
  FROM scored s
  WHERE s.computed_score > 0 OR s.u_id = v_uid
  ORDER BY rank_position ASC
  LIMIT 100;
END;
$$;

-- ============================================================================
-- 12. RLS ENABLE & CORE POLICIES
-- ============================================================================

ALTER TABLE public.profile_visibility_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_privacy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_mutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hidden_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_study_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_plan_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_share_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pvs_own ON public.profile_visibility_settings;
CREATE POLICY pvs_own ON public.profile_visibility_settings FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS ups_own ON public.user_privacy_settings;
CREATE POLICY ups_own ON public.user_privacy_settings FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS follows_select ON public.follows;
CREATE POLICY follows_select ON public.follows FOR SELECT USING (
  (auth.uid() = follower_id OR auth.uid() = following_id) AND NOT public.is_blocked_either(follower_id, following_id)
);
DROP POLICY IF EXISTS follows_insert ON public.follows;
CREATE POLICY follows_insert ON public.follows FOR INSERT WITH CHECK (
  auth.uid() = follower_id AND NOT public.is_blocked_either(follower_id, following_id)
);
DROP POLICY IF EXISTS follows_delete ON public.follows;
CREATE POLICY follows_delete ON public.follows FOR DELETE USING (
  auth.uid() = follower_id OR auth.uid() = following_id
);

DROP POLICY IF EXISTS follow_req_rw ON public.follow_requests;
CREATE POLICY follow_req_rw ON public.follow_requests FOR ALL
  USING (auth.uid() = requester_id OR auth.uid() = target_id)
  WITH CHECK ((auth.uid() = requester_id OR auth.uid() = target_id) AND NOT public.is_blocked_either(requester_id, target_id));

DROP POLICY IF EXISTS friend_req_rw ON public.friend_requests;
CREATE POLICY friend_req_rw ON public.friend_requests FOR ALL
  USING (auth.uid() = requester_id OR auth.uid() = target_id)
  WITH CHECK ((auth.uid() = requester_id OR auth.uid() = target_id) AND NOT public.is_blocked_either(requester_id, target_id));

DROP POLICY IF EXISTS friendships_rw ON public.friendships;
CREATE POLICY friendships_rw ON public.friendships FOR ALL
  USING (auth.uid() = user_a OR auth.uid() = user_b)
  WITH CHECK ((auth.uid() = user_a OR auth.uid() = user_b) AND NOT public.is_blocked_either(user_a, user_b));

DROP POLICY IF EXISTS user_blocks_own ON public.user_blocks;
CREATE POLICY user_blocks_own ON public.user_blocks FOR ALL USING (auth.uid() = blocker_id) WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS user_mutes_own ON public.user_mutes;
CREATE POLICY user_mutes_own ON public.user_mutes FOR ALL USING (auth.uid() = muter_id) WITH CHECK (auth.uid() = muter_id);

DROP POLICY IF EXISTS groups_select ON public.groups;
CREATE POLICY groups_select ON public.groups FOR SELECT USING (
  auth.uid() = owner_id OR public.is_group_member(id, auth.uid())
);
DROP POLICY IF EXISTS groups_write ON public.groups;
CREATE POLICY groups_write ON public.groups FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS group_members_select ON public.group_members;
CREATE POLICY group_members_select ON public.group_members FOR SELECT USING (
  public.is_group_member(group_id, auth.uid())
);
DROP POLICY IF EXISTS group_members_write ON public.group_members;
CREATE POLICY group_members_write ON public.group_members FOR ALL
  USING (public.is_group_admin(group_id, auth.uid()) OR auth.uid() = user_id)
  WITH CHECK (public.is_group_admin(group_id, auth.uid()) OR auth.uid() = user_id);

DROP POLICY IF EXISTS posts_select ON public.posts;
CREATE POLICY posts_select ON public.posts FOR SELECT USING (
  NOT is_hidden
  AND NOT public.is_blocked_either(auth.uid(), user_id)
  AND (
    auth.uid() = user_id
    OR visibility = 'public'
    OR (visibility = 'followers' AND public.is_following(auth.uid(), user_id))
    OR (visibility = 'friends' AND public.are_friends(auth.uid(), user_id))
    OR (visibility = 'group' AND group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()))
  )
);
DROP POLICY IF EXISTS posts_write ON public.posts;
CREATE POLICY posts_write ON public.posts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND (group_id IS NULL OR public.is_group_member(group_id, auth.uid())));

DROP POLICY IF EXISTS post_likes_rw ON public.post_likes;
CREATE POLICY post_likes_rw ON public.post_likes FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS post_comments_rw ON public.post_comments;
CREATE POLICY post_comments_rw ON public.post_comments FOR ALL
  USING (auth.uid() IS NOT NULL AND NOT public.is_blocked_either(auth.uid(), user_id))
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS saved_posts_own ON public.saved_posts;
CREATE POLICY saved_posts_own ON public.saved_posts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS hidden_posts_own ON public.hidden_posts;
CREATE POLICY hidden_posts_own ON public.hidden_posts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS content_reports_insert ON public.content_reports;
CREATE POLICY content_reports_insert ON public.content_reports FOR INSERT WITH CHECK (auth.uid() = reporter_id);

DROP POLICY IF EXISTS room_messages_rw ON public.room_messages;
CREATE POLICY room_messages_rw ON public.room_messages FOR ALL
  USING (public.is_focus_room_member(room_id) AND NOT public.is_blocked_either(auth.uid(), user_id))
  WITH CHECK (auth.uid() = user_id AND public.is_focus_room_member(room_id));

DROP POLICY IF EXISTS presence_own ON public.active_study_presence;
CREATE POLICY presence_own ON public.active_study_presence FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS plan_members_rw ON public.study_plan_members;
CREATE POLICY plan_members_rw ON public.study_plan_members FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS journal_grants_own ON public.journal_access_grants;
CREATE POLICY journal_grants_own ON public.journal_access_grants FOR SELECT USING (auth.uid() = granted_to_user_id);

DROP POLICY IF EXISTS journal_tokens_own ON public.journal_share_tokens;
CREATE POLICY journal_tokens_own ON public.journal_share_tokens FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS social_notifications_own ON public.social_notifications;
CREATE POLICY social_notifications_own ON public.social_notifications FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

COMMIT;
