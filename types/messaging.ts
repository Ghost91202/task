import type { GroupRole, ReactionSummary } from './social';

export type ConversationKind = 'direct' | 'group';
export type InboxFilter = 'all' | 'unread' | 'friends' | 'groups' | 'requests';
export type MembershipStatus = 'active' | 'pending_request' | 'declined' | 'left' | 'removed';

export type MessageType =
  | 'text'
  | 'image'
  | 'document'
  | 'voice'
  | 'poll'
  | 'study_event'
  | 'flashcard_deck'
  | 'task_share'
  | 'goal_share'
  | 'achievement_share'
  | 'study_resource'
  | 'room_invite'
  | 'study_plan'
  | 'journal'
  | 'challenge'
  | 'system';

export type StudyStatusPreset =
  | 'studying'
  | 'available'
  | 'deep_work'
  | 'on_break'
  | 'in_room'
  | 'exam_prep'
  | 'dnd'
  | 'offline'
  | 'custom';

export interface VisibleStudyStatus {
  preset: StudyStatusPreset;
  text: string | null;
  expires_at: string | null;
}

export interface StudyEventRecord {
  id: string;
  creator_id: string;
  conversation_id: string | null;
  group_id: string | null;
  room_id: string | null;
  title: string;
  subject_name: string | null;
  event_date: string;
  start_time: string;
  duration_minutes: number;
  description: string | null;
  reminder_minutes_before: number;
  created_at: string;
  my_rsvp?: 'invited' | 'accepted' | 'declined' | 'maybe';
  my_added_to_planner?: boolean;
  accepted_count?: number;
}

export interface ChatPollRecord {
  id: string;
  conversation_id: string;
  message_id: string | null;
  creator_id: string;
  question: string;
  options: string[];
  allow_multiple: boolean;
  is_anonymous: boolean;
  expires_at: string | null;
  created_at: string;
  counts?: number[];
  my_votes?: number[];
}

export interface CollaborativeStreak {
  id: string;
  creator_id: string;
  group_id: string | null;
  partner_id: string | null;
  title: string;
  goal_sessions: number;
  goal_minutes: number;
  flexible_breaks: boolean;
  starts_at: string;
  ends_at: string;
  created_at: string;
  total_sessions: number;
  total_minutes: number;
  member_breakdown: { user_id: string; sessions: number; minutes: number }[];
}

export type StudyStoryCategory = 'progress' | 'goal' | 'achievement' | 'desk' | 'exam' | 'reflection';

export interface StudyStoryRecord {
  id: string;
  user_id: string;
  group_id: string | null;
  category: StudyStoryCategory;
  title: string;
  caption: string | null;
  media_url: string | null;
  visibility: 'public' | 'followers' | 'friends' | 'group';
  metadata: Record<string, unknown>;
  expires_at: string;
  created_at: string;
  author_username?: string | null;
  author_display_name?: string | null;
  author_avatar_url?: string | null;
}

export type ChatWallpaperStyle = 'default' | 'sage_flow' | 'midnight_grid' | 'deep_moss' | 'quiet_paper';
export type ChatAccentId = 'sage' | 'mint' | 'amber' | 'ocean' | 'lavender';
export type ChatSpacingMode = 'comfortable' | 'compact';
export type MediaDownloadMode = 'wifi_only' | 'always' | 'ask';
export type ConversationSearchFilter = 'all' | 'images' | 'documents' | 'links' | 'resources' | 'invitations' | 'voice';

export interface WeeklyRecapData {
  weekStartIso: string;
  weekEndIso: string;
  totalFocusMinutes: number;
  completedSessions: number;
  tasksCompleted: number;
  flashcardsReviewed: number;
  topSubjects: { subjectName: string; minutes: number }[];
  goalCompletionPercent: number;
  previousWeekMinutes: number | null;
  weekOverWeekDeltaPercent: number | null;
  milestonesUnlocked: string[];
}

export type MessageDeliveryState =
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'retrying';

export interface ConversationSummary {
  conversation_id: string;
  kind: ConversationKind;
  group_id: string | null;
  title: string;
  avatar_url: string | null;
  peer_id: string | null;
  peer_username: string | null;
  peer_display_name: string | null;
  peer_avatar_url: string | null;
  peer_online_state: string | null;
  peer_last_seen: string | null;
  is_friend: boolean;
  last_message_id: string | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  last_sender_id: string | null;
  unread_count: number;
  membership_status: MembershipStatus;
  role: GroupRole;
  is_pinned: boolean;
  pinned_at: string | null;
  is_muted: boolean;
  is_archived: boolean;
  announcement_only: boolean;
  request_id: string | null;
  request_status: string | null;
  requester_id: string | null;
  has_draft?: boolean;
  draft_preview?: string | null;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  message_type: MessageType;
  content: string;
  reply_to_message_id: string | null;
  reply_preview?: {
    id: string;
    sender_name: string;
    content: string;
    message_type: MessageType;
  } | null;
  forwarded_from_message_id: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size_bytes: number | null;
  metadata: Record<string, unknown>;
  edited_at: string | null;
  deleted_for_everyone_at: string | null;
  deleted_by: string | null;
  created_at: string;
  sender_username?: string | null;
  sender_display_name?: string | null;
  sender_avatar_url?: string | null;
  reactions: ReactionSummary[];
  is_starred?: boolean;
  is_pinned?: boolean;
  delivery_state: MessageDeliveryState;
}

export type RoomTimerPhase = 'idle' | 'ready' | 'focus' | 'break' | 'paused' | 'completed';
export type RoomMemberRole = 'host' | 'co_host' | 'participant';
export type RoomParticipantState = 'idle' | 'focusing' | 'on_break' | 'paused' | 'away';

export interface StudyRoomInfo {
  id: string;
  created_by: string;
  host_username?: string | null;
  host_display_name?: string | null;
  name: string;
  description?: string | null;
  subject_name?: string | null;
  invite_code: string;
  visibility: 'private' | 'public' | 'friends' | 'followers' | 'group';
  group_id?: string | null;
  goal_minutes: number;
  break_minutes: number;
  max_participants: number;
  session_type: string;
  chat_enabled: boolean;
  silent_mode: boolean;
  announcement?: string | null;
  country?: string | null;
  city?: string | null;
  is_active: boolean;
  scheduled_start_at?: string | null;
  ends_at?: string | null;
  session_id?: string | null;
  timer_phase: RoomTimerPhase;
  session_started_at?: string | null;
  paused_at?: string | null;
  remaining_seconds?: number | null;
  state_version: number;
  completed_at?: string | null;
  created_at?: string;
}

export interface StudyRoomMemberInfo {
  room_id: string;
  user_id: string;
  role: RoomMemberRole;
  status: RoomParticipantState;
  last_seen_at?: string | null;
  last_read_chat_at?: string | null;
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
}

export interface RoomChatMessage {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  message_type?: MessageType;
  audio_url?: string | null;
  audio_duration_seconds?: number | null;
  audio_waveform?: number[] | null;
  reply_to_id?: string | null;
  is_pinned?: boolean;
  mentions?: string[];
  edited_at?: string | null;
  created_at: string;
  author_username?: string | null;
  author_display_name?: string | null;
  author_avatar_url?: string | null;
  reactions?: ReactionSummary[];
}

export type ShareCardTemplate =
  | 'focus_achievement'
  | 'study_streak'
  | 'weekly_report'
  | 'room_invitation'
  | 'study_plan'
  | 'public_journal'
  | 'leaderboard'
  | 'challenge'
  | 'profile'
  | 'post';

export type ShareCardAspect = 'square' | 'story' | 'portrait' | 'landscape';
export type ShareCardTheme = 'midnight_sage' | 'deep_lavender' | 'warm_amber' | 'ocean_blue' | 'light_sage';

export interface ShareCardPayload {
  template: ShareCardTemplate;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  metricValue?: string;
  metricLabel?: string;
  metaLine?: string;
  excerpt?: string;
  username?: string | null;
  ctaLabel?: string;
  deepLink?: string;
  chartBars?: number[];
  isPrivateResource?: boolean;
  entityType?: 'room' | 'plan' | 'journal' | 'post' | 'profile' | 'challenge' | 'achievement' | 'report';
  entityId?: string;
}

export interface AccountabilityPartner {
  id: string;
  requester_id: string;
  partner_id: string;
  peer_id: string;
  peer_username: string | null;
  peer_display_name: string | null;
  weekly_goal_minutes: number;
  weekly_goal_days: number;
  status: 'pending' | 'active' | 'declined' | 'ended';
  last_checkin_at: string | null;
}

export interface StudyChallenge {
  id: string;
  creator_id: string;
  group_id: string | null;
  title: string;
  description: string | null;
  scope: 'personal' | 'friends' | 'group' | 'subject';
  subject_name: string | null;
  target_minutes: number;
  target_sessions: number;
  target_days: number;
  starts_at: string;
  ends_at: string;
  my_progress_minutes?: number;
  my_progress_sessions?: number;
  my_progress_days?: number;
  participant_count?: number;
}
