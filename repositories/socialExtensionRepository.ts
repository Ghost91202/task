import { fetchWithCache, invalidateCachePrefix } from '../utils/queryCache';
import * as Crypto from 'expo-crypto';
import { getDb } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { learningRepository } from './learningRepository';
import { isUuid } from '../utils/idUtils';
import { scheduleLocalReminder } from '../utils/reminderEngine';
import { validateVoiceRecording } from '../utils/voiceMessageUtils';
import type {
  ChatMessage,
  ChatPollRecord,
  CollaborativeStreak,
  ConversationSearchFilter,
  StudyEventRecord,
  StudyStatusPreset,
  StudyStoryCategory,
  StudyStoryRecord,
  VisibleStudyStatus,
} from '../types/messaging';
import type { VisibilityLevel } from '../types/social';

function isSchemaMissing(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = `${err.code ?? ''} ${err.message ?? ''}`;
  return /42P01|42703|42883|PGRST202|PGRST204|PGRST205|does not exist|Could not find the/i.test(msg);
}

export const socialExtensionRepository = {
  // ─── Voice Upload (private message-audio bucket, 5 MB / 120s guard) ──────────
  async uploadVoiceMessage(
    userId: string,
    audioBlob: Blob,
    durationSeconds: number,
    mimeType = 'audio/mp4'
  ): Promise<{ url: string; durationSeconds: number; size: number; mime: string }> {
    if (!isSupabaseConfigured || !isUuid(userId)) {
      throw new Error('Sign in and connect to send voice messages.');
    }
    const validation = validateVoiceRecording(durationSeconds, audioBlob.size);
    if (!validation.valid) {
      throw new Error(validation.reason || 'Invalid voice recording.');
    }
    const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('ogg') ? 'ogg' : 'm4a';
    const path = `${userId}/${Crypto.randomUUID()}_voice.${ext}`;
    const { error } = await supabase.storage
      .from('message-audio')
      .upload(path, audioBlob, { contentType: mimeType, upsert: false });
    if (error) {
      if (isSchemaMissing(error)) {
        throw new Error('Voice storage bucket is pending backend deployment.');
      }
      throw new Error(error.message);
    }
    const { data: signed } = await supabase.storage
      .from('message-audio')
      .createSignedUrl(path, 60 * 60 * 24 * 7);
    return {
      url: signed?.signedUrl || path,
      durationSeconds: Math.max(1, Math.round(durationSeconds)),
      size: audioBlob.size,
      mime: mimeType,
    };
  },

  async sendRoomVoiceMessage(
    roomId: string,
    userId: string,
    audioUrl: string,
    durationSeconds: number,
    waveform: number[],
    senderName: string
  ): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) return;
    const { error } = await supabase.from('room_messages').insert({
      room_id: roomId,
      user_id: userId,
      message: `🎤 Voice note (${Math.max(1, Math.round(durationSeconds))}s)`,
      message_type: 'voice',
      audio_url: audioUrl,
      audio_duration_seconds: Math.max(1, Math.round(durationSeconds)),
      audio_waveform: waveform,
      metadata: { sender_name: senderName },
    });
    if (error && !isSchemaMissing(error)) {
      throw new Error(error.message);
    }
    if (error && isSchemaMissing(error)) {
      // Graceful fallback for rooms running pre-extension SQL schema
      await supabase.from('room_messages').insert({
        room_id: roomId,
        user_id: userId,
        message: `🎤 Voice note (${Math.max(1, Math.round(durationSeconds))}s)`,
      });
    }
  },

  // ─── Temporary Study Status ─────────────────────────────────────────────────
  async updateStudyStatus(
    userId: string,
    input: {
      preset: StudyStatusPreset | null;
      text?: string | null;
      expiresInHours?: number | null;
      expiresAtIso?: string | null;
      visibility?: 'everyone' | 'followers' | 'friends' | 'nobody';
    }
  ): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) {
      throw new Error('Sign in and connect to update your Study Status.');
    }
    const expiresAt =
      !input.preset
        ? null
        : input.expiresAtIso !== undefined
          ? input.expiresAtIso
          : input.expiresInHours && input.expiresInHours > 0
            ? new Date(Date.now() + input.expiresInHours * 3600 * 1000).toISOString()
            : null;

    const { error: rpcError } = await supabase.rpc('set_my_study_status', {
      p_preset: input.preset,
      p_text: input.text?.trim() || null,
      p_expires_at: expiresAt,
      p_visibility: input.visibility ?? null,
    });
    if (!rpcError) return;

    // Fallback to direct column update when migration RPC hasn't been deployed yet
    const msg = rpcError.message || '';
    if (!/function .*set_my_study_status/i.test(msg) && !isSchemaMissing(rpcError)) {
      throw new Error(msg);
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        study_status_preset: input.preset,
        study_status_text: input.text?.trim() || null,
        study_status_expires_at: expiresAt,
        ...(input.visibility ? { study_status_visibility: input.visibility } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    if (error) {
      if (isSchemaMissing(error)) return;
      throw new Error(error.message);
    }
  },

  async getVisibleStudyStatus(targetUserId: string): Promise<VisibleStudyStatus | null> {
    if (!isSupabaseConfigured || !isUuid(targetUserId)) return null;
    const { data, error } = await supabase.rpc('get_visible_study_status', { p_target_id: targetUserId });
    if (error) return null;
    if (!data || typeof data !== 'object') return null;
    return data as VisibleStudyStatus;
  },

  // ─── Study Events + Planner & Reminder Integration ──────────────────────────
  async createStudyEvent(
    userId: string,
    input: {
      title: string;
      subjectName?: string | null;
      eventDate: string;
      startTime: string;
      durationMinutes: number;
      description?: string | null;
      conversationId?: string | null;
      groupId?: string | null;
      roomId?: string | null;
      participantIds?: string[];
      reminderMinutesBefore?: number;
    }
  ): Promise<StudyEventRecord> {
    if (!isSupabaseConfigured || !isUuid(userId)) {
      throw new Error('Sign in and connect to schedule study events.');
    }
    const { data, error } = await supabase
      .from('study_events')
      .insert({
        creator_id: userId,
        conversation_id: input.conversationId ?? null,
        group_id: input.groupId ?? null,
        room_id: input.roomId ?? null,
        title: input.title.trim(),
        subject_name: input.subjectName?.trim() || null,
        event_date: input.eventDate,
        start_time: input.startTime,
        duration_minutes: input.durationMinutes,
        description: input.description?.trim() || null,
        reminder_minutes_before: input.reminderMinutesBefore ?? 15,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const participants = Array.from(new Set([userId, ...(input.participantIds ?? []).filter(isUuid)]));
    if (participants.length > 0) {
      await supabase.from('study_event_participants').upsert(
        participants.map((uid) => ({
          event_id: data.id,
          user_id: uid,
          rsvp_status: uid === userId ? 'accepted' : 'invited',
        })),
        { onConflict: 'event_id,user_id' }
      );
    }
    return { ...(data as StudyEventRecord), my_rsvp: 'accepted', accepted_count: 1 };
  },

  async listStudyEvents(userId: string, opts?: { groupId?: string; conversationId?: string }): Promise<StudyEventRecord[]> {
    if (!isSupabaseConfigured || !isUuid(userId)) return [];
    let query = supabase
      .from('study_events')
      .select('*, study_event_participants(user_id, rsvp_status, added_to_planner)')
      .order('event_date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(30);
    if (opts?.groupId) query = query.eq('group_id', opts.groupId);
    if (opts?.conversationId) query = query.eq('conversation_id', opts.conversationId);
    const { data, error } = await query;
    if (error) {
      if (isSchemaMissing(error)) return [];
      throw new Error(error.message);
    }
    return (data ?? []).map((row) => {
      const parts = Array.isArray(row.study_event_participants) ? row.study_event_participants : [];
      const mine = parts.find((p: { user_id: string }) => p.user_id === userId);
      const acceptedCount = parts.filter((p: { rsvp_status: string }) => p.rsvp_status === 'accepted').length;
      return {
        ...(row as StudyEventRecord),
        my_rsvp: mine?.rsvp_status ?? 'invited',
        my_added_to_planner: Boolean(mine?.added_to_planner),
        accepted_count: acceptedCount,
      };
    });
  },

  async rsvpStudyEvent(
    eventId: string,
    userId: string,
    status: 'accepted' | 'declined' | 'maybe'
  ): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) return;
    const { error } = await supabase
      .from('study_event_participants')
      .upsert(
        { event_id: eventId, user_id: userId, rsvp_status: status, updated_at: new Date().toISOString() },
        { onConflict: 'event_id,user_id' }
      );
    if (error && !isSchemaMissing(error)) throw new Error(error.message);
  },

  async addStudyEventToPlanner(userId: string, event: StudyEventRecord): Promise<void> {
    const [year, month, day] = event.event_date.split('-').map((n) => parseInt(n, 10));
    const [hour, minute] = event.start_time.split(':').map((n) => parseInt(n, 10));
    const startAt = new Date(year || 2026, (month || 1) - 1, day || 1, hour || 9, minute || 0, 0);
    const endAt = new Date(startAt.getTime() + Math.max(10, event.duration_minutes) * 60000);
    const task = await learningRepository.createTask(userId, {
      title: `Study Event: ${event.title}`,
      details: event.subject_name
        ? `${event.subject_name}${event.description ? ` · ${event.description}` : ''}`
        : event.description ?? undefined,
      dueAt: startAt.toISOString(),
      scheduledStart: startAt.toISOString(),
      scheduledEnd: endAt.toISOString(),
      priority: 2,
      estimatedMinutes: event.duration_minutes,
    });
    const reminderTime = new Date(startAt.getTime() - (event.reminder_minutes_before ?? 15) * 60000);
    if (reminderTime.getTime() > Date.now()) {
      await scheduleLocalReminder({
        id: `event-${event.id}`,
        userId,
        sourceType: 'task',
        sourceId: task.id,
        title: `Upcoming: ${event.title}`,
        body: `Starts in ${event.reminder_minutes_before ?? 15} min`,
        scheduledAt: reminderTime,
        mode: 'reminder',
      });
    }
    if (isSupabaseConfigured && isUuid(userId) && isUuid(event.id)) {
      await supabase
        .from('study_event_participants')
        .upsert(
          { event_id: event.id, user_id: userId, rsvp_status: 'accepted', added_to_planner: true, updated_at: new Date().toISOString() },
          { onConflict: 'event_id,user_id' }
        );
    }
  },

  // ─── Chat & Group Polls ─────────────────────────────────────────────────────
  async createChatPoll(
    userId: string,
    input: {
      conversationId: string;
      question: string;
      options: string[];
      allowMultiple?: boolean;
      isAnonymous?: boolean;
      expiresInHours?: number | null;
    }
  ): Promise<ChatPollRecord> {
    if (!isSupabaseConfigured || !isUuid(userId)) {
      throw new Error('Sign in and connect to create polls.');
    }
    const cleanOptions = input.options.map((o) => o.trim()).filter(Boolean).slice(0, 8);
    if (cleanOptions.length < 2) {
      throw new Error('Add at least two poll options.');
    }
    const expiresAt =
      input.expiresInHours && input.expiresInHours > 0
        ? new Date(Date.now() + input.expiresInHours * 3600 * 1000).toISOString()
        : null;
    const { data, error } = await supabase
      .from('chat_polls')
      .insert({
        conversation_id: input.conversationId,
        creator_id: userId,
        question: input.question.trim(),
        options: cleanOptions,
        allow_multiple: Boolean(input.allowMultiple),
        is_anonymous: Boolean(input.isAnonymous),
        expires_at: expiresAt,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return {
      ...(data as ChatPollRecord),
      options: cleanOptions,
      counts: cleanOptions.map(() => 0),
      my_votes: [],
    };
  },

  async voteChatPoll(pollId: string, optionIndexes: number[]): Promise<{ counts: number[]; my_votes: number[] }> {
    if (!isSupabaseConfigured) throw new Error('Connect to vote in polls.');
    const { data, error } = await supabase.rpc('vote_chat_poll', {
      p_poll_id: pollId,
      p_option_indexes: optionIndexes,
    });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as { counts?: number[]; my_votes?: number[] };
    return {
      counts: Array.isArray(res.counts) ? res.counts : [],
      my_votes: Array.isArray(res.my_votes) ? res.my_votes : [],
    };
  },

  async getChatPollResults(pollId: string): Promise<{ counts: number[]; my_votes: number[] } | null> {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase.rpc('get_chat_poll_results', { p_poll_id: pollId });
    if (error || !data) return null;
    const res = data as { counts?: number[]; my_votes?: number[] };
    return {
      counts: Array.isArray(res.counts) ? res.counts : [],
      my_votes: Array.isArray(res.my_votes) ? res.my_votes : [],
    };
  },

  // ─── Collaborative Streaks ──────────────────────────────────────────────────
  async listCollaborativeStreaks(userId: string, groupId?: string): Promise<CollaborativeStreak[]> {
    if (!isSupabaseConfigured || !isUuid(userId)) return [];
    let query = supabase
      .from('collaborative_streaks')
      .select('*, collaborative_streak_contributions(user_id, minutes)')
      .order('created_at', { ascending: false })
      .limit(20);
    if (groupId) query = query.eq('group_id', groupId);
    const { data, error } = await query;
    if (error) {
      if (isSchemaMissing(error)) return [];
      throw new Error(error.message);
    }
    return (data ?? []).map((row) => {
      const contribs = Array.isArray(row.collaborative_streak_contributions)
        ? (row.collaborative_streak_contributions as { user_id: string; minutes: number }[])
        : [];
      const byMember = new Map<string, { sessions: number; minutes: number }>();
      let totalMinutes = 0;
      for (const c of contribs) {
        totalMinutes += c.minutes || 0;
        const cur = byMember.get(c.user_id) ?? { sessions: 0, minutes: 0 };
        cur.sessions += 1;
        cur.minutes += c.minutes || 0;
        byMember.set(c.user_id, cur);
      }
      return {
        ...(row as CollaborativeStreak),
        total_sessions: contribs.length,
        total_minutes: totalMinutes,
        member_breakdown: Array.from(byMember.entries()).map(([uid, stats]) => ({
          user_id: uid,
          sessions: stats.sessions,
          minutes: stats.minutes,
        })),
      };
    });
  },

  async createCollaborativeStreak(
    userId: string,
    input: { title: string; groupId?: string | null; partnerId?: string | null; goalSessions: number; goalMinutes: number; days?: number }
  ): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) throw new Error('Connect your account first.');
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + (input.days ?? 7) * 86400000);
    const { error } = await supabase.from('collaborative_streaks').insert({
      creator_id: userId,
      group_id: input.groupId ?? null,
      partner_id: input.partnerId ?? null,
      title: input.title.trim(),
      goal_sessions: Math.max(1, input.goalSessions),
      goal_minutes: Math.max(15, input.goalMinutes),
      flexible_breaks: true,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
    });
    if (error) throw new Error(error.message);
  },

  async contributeRealSessionToStreak(userId: string, streakId: string): Promise<{ contributedMinutes: number }> {
    if (!isSupabaseConfigured || !isUuid(userId)) throw new Error('Connect your account first.');
    const db = await getDb();
    const latest = await db.getFirstAsync<{ id: string; duration_seconds: number }>(
      `SELECT id, duration_seconds FROM local_sessions
       WHERE user_id = ? AND status = 'completed' AND session_type <> 'break' AND duration_seconds >= 60
       ORDER BY start_time DESC LIMIT 1`,
      [userId]
    );
    if (!latest) {
      throw new Error('Complete a focus session of at least 1 minute first.');
    }
    const mins = Math.max(1, Math.round((latest.duration_seconds || 60) / 60));
    const { error } = await supabase.from('collaborative_streak_contributions').insert({
      streak_id: streakId,
      user_id: userId,
      session_id: latest.id,
      minutes: mins,
    });
    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        throw new Error('Your latest completed focus session was already counted toward this streak.');
      }
      throw new Error(error.message);
    }
    return { contributedMinutes: mins };
  },

  // ─── 24h Study Stories ──────────────────────────────────────────────────────
  async listActiveStories(userId: string, force = false): Promise<StudyStoryRecord[]> {
    const result = await fetchWithCache({
      userId, namespace: 'stories', staleTimeMs: 30000, force,
      fetcher: () => this.fetchActiveStories(userId),
    });
    return result.data.filter(story => Date.parse(story.expires_at) > Date.now());
  },

  async fetchActiveStories(userId: string): Promise<StudyStoryRecord[]> {
    if (!isSupabaseConfigured || !isUuid(userId)) return [];
    const { data, error } = await supabase
      .from('study_stories')
      .select('*, profiles:user_id(username, display_name, avatar_url)')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) {
      if (isSchemaMissing(error)) return [];
      throw new Error(error.message);
    }
    return (data ?? []).map((row) => {
      const prof = (row.profiles ?? {}) as { username?: string | null; display_name?: string | null; avatar_url?: string | null };
      return {
        ...(row as StudyStoryRecord),
        author_username: prof.username ?? null,
        author_display_name: prof.display_name ?? null,
        author_avatar_url: prof.avatar_url ?? null,
      };
    });
  },

  async createStudyStory(
    userId: string,
    input: {
      category: StudyStoryCategory;
      title: string;
      caption?: string | null;
      mediaUrl?: string | null;
      visibility: 'public' | 'followers' | 'friends' | 'group';
      groupId?: string | null;
    }
  ): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) throw new Error('Connect your account to post a story.');
    const { error } = await supabase.from('study_stories').insert({
      user_id: userId,
      group_id: input.groupId ?? null,
      category: input.category,
      title: input.title.trim(),
      caption: input.caption?.trim() || null,
      media_url: input.mediaUrl ?? null,
      visibility: input.visibility,
      expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    });
    if (error) throw new Error(error.message);
    invalidateCachePrefix(userId, 'stories');
  },

  async deleteStudyStory(userId: string, storyId: string): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) return;
    const { error } = await supabase.from('study_stories').delete().eq('id', storyId).eq('user_id', userId);
    if (error) throw new Error(error.message);
    invalidateCachePrefix(userId, 'stories');
  },

  async reportStory(reporterId: string, storyId: string, reason: string): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(reporterId)) return;
    await supabase.from('content_reports').insert({
      reporter_id: reporterId,
      target_type: 'story',
      target_id: storyId,
      reason: 'inappropriate',
      details: reason.slice(0, 300),
    });
  },

  // ─── In-Conversation Search & Shared Resources ──────────────────────────────
  async searchConversationMessages(
    userId: string,
    conversationId: string,
    queryText: string,
    filter: ConversationSearchFilter,
    dateRange?: { from?: string; to?: string }
  ): Promise<ChatMessage[]> {
    if (isSupabaseConfigured && isUuid(userId)) {
      const { data, error } = await supabase.rpc('search_conversation_messages', {
        p_conversation_id: conversationId,
        p_query: queryText.trim() || null,
        p_filter: filter,
        p_from: dateRange?.from ?? null,
        p_to: dateRange?.to ?? null,
      });
      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          ...(row as ChatMessage),
          reactions: [],
          delivery_state: 'sent',
        }));
      }
    }
    // Local SQLite cache fallback when offline or RPC pending deployment
    try {
      const db = await getDb();
      const rows = await db.getAllAsync<{ payload_json: string }>(
        'SELECT payload_json FROM local_messages WHERE user_id = ? AND conversation_id = ? ORDER BY created_at DESC LIMIT 200',
        userId,
        conversationId
      );
      const q = queryText.trim().toLowerCase();
      return rows
        .map((r) => JSON.parse(r.payload_json) as ChatMessage)
        .filter((m) => !m.deleted_for_everyone_at)
        .filter((m) => {
          if (filter === 'images') return m.message_type === 'image';
          if (filter === 'documents') return m.message_type === 'document';
          if (filter === 'links') return /https?:\/\//i.test(m.content);
          if (filter === 'resources') {
            return ['study_plan', 'flashcard_deck', 'journal', 'task_share', 'goal_share', 'study_resource'].includes(
              m.message_type
            );
          }
          if (filter === 'invitations') return ['room_invite', 'challenge', 'study_event'].includes(m.message_type);
          if (filter === 'voice') return m.message_type === 'voice';
          return true;
        })
        .filter((m) => !q || m.content.toLowerCase().includes(q) || (m.attachment_name ?? '').toLowerCase().includes(q));
    } catch {
      return [];
    }
  },

  // ─── Study Passport Preferences ─────────────────────────────────────────────
  async savePassportPreferences(userId: string, milestoneIds: string[], visibility: VisibilityLevel): Promise<void> {
    if (!isSupabaseConfigured || !isUuid(userId)) throw new Error('Sign in and connect to save your Study Passport.');
    const { error } = await supabase
      .from('profiles')
      .update({
        passport_milestone_ids: milestoneIds,
        passport_visibility: visibility,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);
    if (error && !isSchemaMissing(error)) throw new Error(error.message);
  },
};
