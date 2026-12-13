export type VisibilityLevel = 'everyone' | 'followers' | 'friends' | 'only_me';
export type PostVisibility = 'public' | 'followers' | 'friends' | 'group' | 'only_me';
export type PostType =
  | 'thought'
  | 'achievement'
  | 'study_update'
  | 'shared_resource'
  | 'image'
  | 'question'
  | 'study_tip'
  | 'poll';
export type MessagePermission = 'everyone' | 'followers' | 'friends' | 'nobody';
export type FollowPermission = 'everyone' | 'approval' | 'nobody';
export type FriendPermission = 'everyone' | 'followers' | 'nobody';
export type InvitePermission = 'everyone' | 'followers' | 'friends' | 'nobody';
export type GroupRole = 'owner' | 'admin' | 'member';
export type PlanRole = 'viewer' | 'contributor' | 'editor' | 'owner';
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'impersonation' | 'privacy' | 'other';

export interface ProfileVisibilitySettings {
  user_id: string;
  bio_visibility: VisibilityLevel;
  location_visibility: VisibilityLevel;
  subjects_visibility: VisibilityLevel;
  education_visibility: VisibilityLevel;
  focus_duration_visibility: VisibilityLevel;
  streak_visibility: VisibilityLevel;
  achievements_visibility: VisibilityLevel;
  level_xp_visibility: VisibilityLevel;
  followers_visibility: VisibilityLevel;
  following_visibility: VisibilityLevel;
  journals_visibility: VisibilityLevel;
  plans_visibility: VisibilityLevel;
  online_status_visibility: VisibilityLevel;
  activity_visibility: VisibilityLevel;
}

export interface UserPrivacySettings {
  user_id: string;
  who_can_follow: FollowPermission;
  who_can_friend: FriendPermission;
  who_can_invite_rooms: InvitePermission;
  who_can_invite_groups: InvitePermission;
  who_can_share_plans: InvitePermission;
  show_in_search: boolean;
  who_can_message?: MessagePermission;
  allow_message_requests?: boolean;
  show_read_receipts?: boolean;
  show_typing_indicators?: boolean;
  who_can_see_online?: MessagePermission;
  who_can_see_last_seen?: MessagePermission;
}

export interface EditableSocialProfile {
  username: string | null;
  display_name: string | null;
  bio: string | null;
  interests: string[];
  education: string | null;
  city: string | null;
  country: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_private: boolean;
  is_discoverable: boolean;
  study_buddy_opt_in?: boolean;
  study_preferences?: {
    session_minutes?: number;
    availability?: string;
    languages?: string[];
    goal?: string;
  };
  is_minor?: boolean;
  passport_milestone_ids?: string[];
  passport_visibility?: VisibilityLevel;
  leaderboard_opt_in: boolean;
  location_opt_in: boolean;
  visibility: ProfileVisibilitySettings;
  privacy: UserPrivacySettings;
}

export interface PublicProfileData {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  is_private: boolean;
  interests: string[];
  is_self: boolean;
  is_following: boolean;
  is_friend: boolean;
  bio: string | null;
  city: string | null;
  country: string | null;
  education: string | null;
  total_focus_minutes: number | null;
  level: number | null;
  total_xp: number | null;
  followers_count: number | null;
  following_count: number | null;
  current_activity: string | null;
  achievements: { achievement_id: string; earned_at: string }[];
  subjects: { id: string; name: string; icon?: string; color: string }[];
}

export interface UserSearchResult {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_private: boolean;
  is_following: boolean;
  is_friend: boolean;
}

export interface ConnectionSummary {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

export interface StudyBuddyMatch extends ConnectionSummary {
  sharedInterests: string[];
  study_preferences?: {
    session_minutes?: number;
    availability?: string;
    languages?: string[];
    goal?: string;
  };
  match_reasons?: string[];
}

export interface PendingSocialRequest {
  id: string;
  requester_id: string;
  target_id: string;
  status: string;
  created_at: string;
  requester?: ConnectionSummary;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  user_ids?: string[];
}

export interface SocialPost {
  id: string;
  user_id: string;
  group_id: string | null;
  post_type: PostType;
  title: string | null;
  content: string;
  media_url: string | null;
  visibility: PostVisibility;
  metadata: Record<string, unknown>;
  likes_count: number;
  comments_count: number;
  created_at: string;
  author_username?: string | null;
  author_display_name?: string | null;
  author_avatar_url?: string | null;
  liked_by_me?: boolean;
  saved_by_me?: boolean;
  reactions?: ReactionSummary[];
  poll_votes?: number[];
  my_poll_vote?: number | null;
  preview_comments?: PostComment[];
}

export interface PostComment {
  id: string;
  post_id: string;
  user_id: string;
  parent_comment_id: string | null;
  content: string;
  created_at: string;
  edited_at?: string | null;
  author_username?: string | null;
  author_display_name?: string | null;
  author_avatar_url?: string | null;
  reactions?: ReactionSummary[];
  pending?: boolean;
  failed?: boolean;
}

export interface StudyGroup {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  is_private: boolean;
  created_at: string;
  my_role?: GroupRole;
}

export interface LeaderboardEntry {
  rank_position: number;
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  score: number;
  level_num: number;
}

export interface WorldActivitySnapshot {
  updated_at: string;
  countries: { country: string; active_users: number }[];
  cities: { country: string; city: string; active_users: number }[];
}

export interface SocialNotification {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface GroupMember {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
}

export interface GroupInvitation {
  id: string;
  group_id: string;
  invite_code: string;
  expires_at: string | null;
  revoked_at: string | null;
  use_count: number;
  max_uses: number | null;
  created_at: string;
}
