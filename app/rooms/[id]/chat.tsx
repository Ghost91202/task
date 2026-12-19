import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList, Linking, Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/ui/AppText';
import { Avatar } from '../../../components/ui/Avatar';
import { Badge } from '../../../components/ui/Badge';
import { EmojiPickerSheet } from '../../../components/social/EmojiPickerSheet';
import { ReactionBar } from '../../../components/social/ReactionBar';
import { VoiceMessageBubble } from '../../../components/social/VoiceMessageBubble';
import { VoiceMessageComposer } from '../../../components/social/VoiceMessageComposer';
import { useToastStore } from '../../../components/ui/Toast';
import { socialExtensionRepository } from '../../../repositories/socialExtensionRepository';
import { isSupabaseConfigured, supabase } from '../../../services/supabase/client';
import { subscribeManagedPostgresChannel } from '../../../services/supabase/managedChannel';
import { useAuthStore } from '../../../stores/authStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import { formatTime } from '../../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../../theme/spacing';
import { Typography } from '../../../theme/typography';
import type { RoomChatMessage, StudyRoomMemberInfo } from '../../../types/messaging';
import type { ReactionSummary } from '../../../types/social';

export default function RoomChatScreen() {
  const { id: roomId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? '';

  const [ roomName, setRoomName ] = useState( 'Room chat' );
  const [ chatEnabled, setChatEnabled ] = useState( true );
  const [ isHost, setIsHost ] = useState( false );
  const [ mutedWhileStudying, setMutedWhileStudying ] = useState( false );
  const [ messages, setMessages ] = useState<RoomChatMessage[]>( [] );
  const [ members, setMembers ] = useState<StudyRoomMemberInfo[]>( [] );
  const [ draft, setDraft ] = useState( '' );
  const [ replyTo, setReplyTo ] = useState<RoomChatMessage | null>( null );
  const [ sending, setSending ] = useState( false );
  const [ hasMore, setHasMore ] = useState( false );
  const [ emojiOpen, setEmojiOpen ] = useState( false );
  const [ reactionTargetId, setReactionTargetId ] = useState<string | null>( null );
  const [ recordingVoice, setRecordingVoice ] = useState( false );

  const flatListRef = useRef<FlatList<RoomChatMessage>>( null );
  const loadRef = useRef<() => Promise<void>>( async () => { } );

  const loadChat = useCallback( async ( beforeIso?: string ) => {
    if ( !roomId || !isSupabaseConfigured || !userId ) return;
    try {
      const [ { data: roomRow }, { data: memberRows } ] = await Promise.all( [
        supabase.from( 'focus_rooms' ).select( 'name,chat_enabled,created_by' ).eq( 'id', roomId ).maybeSingle(),
        supabase.from( 'focus_room_members' ).select( 'room_id,user_id,role,status' ).eq( 'room_id', roomId ),
      ] );
      if ( roomRow ) {
        setRoomName( roomRow.name );
        setChatEnabled( roomRow.chat_enabled !== false );
        setIsHost( roomRow.created_by === userId );
      }

      const rawMembers = ( memberRows ?? [] ) as StudyRoomMemberInfo[];
      let query = supabase
        .from( 'room_messages' )
        .select( '*' )
        .eq( 'room_id', roomId )
        .order( 'created_at', { ascending: false } )
        .limit( 35 );
      if ( beforeIso ) {
        query = query.lt( 'created_at', beforeIso );
      }
      const { data: msgRows, error } = await query;
      if ( error ) throw error;

      const rows = ( msgRows ?? [] ) as RoomChatMessage[];
      setHasMore( rows.length === 35 );

      const allUserIds = Array.from( new Set( [ ...rawMembers.map( ( m ) => m.user_id ), ...rows.map( ( m ) => m.user_id ) ] ) );
      const profileMap = new Map<string, { display_name: string | null; username: string | null; avatar_url: string | null }>();
      if ( allUserIds.length > 0 ) {
        const { data: profs } = await supabase
          .from( 'profiles' )
          .select( 'id,display_name,username,avatar_url' )
          .in( 'id', allUserIds );
        for ( const p of ( profs ?? [] ) as { id: string; display_name: string | null; username: string | null; avatar_url: string | null }[] ) {
          profileMap.set( p.id, p );
        }
      }

      setMembers(
        rawMembers.map( ( m ) => ( {
          ...m,
          display_name: profileMap.get( m.user_id )?.display_name ?? null,
          username: profileMap.get( m.user_id )?.username ?? null,
          avatar_url: profileMap.get( m.user_id )?.avatar_url ?? null,
        } ) )
      );

      // Batch reactions for loaded room messages
      const reactionMap = new Map<string, ReactionSummary[]>();
      if ( rows.length > 0 ) {
        try {
          const { data: rRows } = await supabase
            .from( 'room_message_reactions' )
            .select( 'message_id,user_id,emoji' )
            .in( 'message_id', rows.map( ( r ) => r.id ) );
          const grouped = new Map<string, Map<string, { count: number; mine: boolean }>>();
          for ( const r of ( rRows ?? [] ) as { message_id: string; user_id: string; emoji: string }[] ) {
            let msgBucket = grouped.get( r.message_id );
            if ( !msgBucket ) {
              msgBucket = new Map();
              grouped.set( r.message_id, msgBucket );
            }
            const cur = msgBucket.get( r.emoji ) ?? { count: 0, mine: false };
            cur.count += 1;
            if ( r.user_id === userId ) cur.mine = true;
            msgBucket.set( r.emoji, cur );
          }
          for ( const [ msgId, map ] of grouped.entries() ) {
            reactionMap.set(
              msgId,
              Array.from( map.entries() ).map( ( [ emoji, v ] ) => ( {
                emoji,
                count: v.count,
                reacted_by_me: v.mine,
              } ) )
            );
          }
        } catch { }
      }

      const hydrated = rows.reverse().map( ( m ) => {
        const prof = profileMap.get( m.user_id );
        return {
          ...m,
          author_display_name: prof?.display_name ?? null,
          author_username: prof?.username ?? null,
          author_avatar_url: prof?.avatar_url ?? null,
          reactions: reactionMap.get( m.id ) ?? [],
        };
      } );

      if ( beforeIso ) {
        setMessages( ( prev ) => [ ...hydrated, ...prev ] );
      } else {
        setMessages( hydrated );
        void supabase.rpc( 'mark_room_chat_read', { p_room_id: roomId } );
      }
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Unable to load room chat.',
        'error'
      );
    }
  }, [ roomId, userId ] );

  useEffect( () => {
    loadRef.current = () => loadChat();
  }, [ loadChat ] );

  useFocusEffect(
    useCallback( () => {
      void loadChat();
    }, [ loadChat ] )
  );

  useEffect( () => {
    if ( !roomId || !isSupabaseConfigured ) return;
    return subscribeManagedPostgresChannel( {
      baseTopic: `room-chat-${ roomId }`,
      bindings: [
        {
          event: '*',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${ roomId }`,
          onChange: () => void loadRef.current(),
        },
        {
          event: '*',
          schema: 'public',
          table: 'room_message_reactions',
          onChange: () => void loadRef.current(),
        },
      ],
    } );
  }, [ roomId ] );

  const pinnedMessages = useMemo( () => messages.filter( ( m ) => m.is_pinned ), [ messages ] );

  const mentionMatch = useMemo( () => {
    const m = /@([a-z0-9._]*)$/i.exec( draft );
    if ( !m ) return null;
    const q = m[ 1 ].toLowerCase();
    return members
      .filter( ( mem ) => mem.user_id !== userId && mem.username && mem.username.toLowerCase().includes( q ) )
      .slice( 0, 5 );
  }, [ draft, members, userId ] );

  const handleSend = async () => {
    const clean = draft.trim();
    if ( !clean || !roomId || !userId || sending ) return;
    setSending( true );
    try {
      const mentionedIds = members
        .filter( ( m ) => m.username && clean.toLowerCase().includes( `@${ m.username.toLowerCase() }` ) )
        .map( ( m ) => m.user_id );
      const { error } = await supabase.from( 'room_messages' ).insert( {
        room_id: roomId,
        user_id: userId,
        content: clean,
        reply_to_id: replyTo?.id ?? null,
        mentions: mentionedIds,
      } );
      if ( error ) throw error;
      setDraft( '' );
      setReplyTo( null );
      await loadChat();
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Message not sent; draft preserved.',
        'error'
      );
    } finally {
      setSending( false );
    }
  };

  const handleToggleReaction = async ( messageId: string, emoji: string ) => {
    if ( !userId ) return;
    const target = messages.find( ( m ) => m.id === messageId );
    const mine = target?.reactions?.some( ( r ) => r.emoji === emoji && r.reacted_by_me );
    try {
      if ( mine ) {
        await supabase
          .from( 'room_message_reactions' )
          .delete()
          .eq( 'message_id', messageId )
          .eq( 'user_id', userId )
          .eq( 'emoji', emoji );
      } else {
        await supabase
          .from( 'room_message_reactions' )
          .upsert( { message_id: messageId, user_id: userId, emoji } );
      }
      await loadChat();
    } catch { }
  };

  const handlePin = async ( messageId: string ) => {
    if ( !roomId || !isHost ) return;
    try {
      await supabase.rpc( 'focus_room_host_action', {
        p_room: roomId,
        p_action: 'pin_message',
        p_message_id: messageId,
      } );
      await loadChat();
    } catch { }
  };

  const msgById = useMemo( () => new Map( messages.map( ( m ) => [ m.id, m ] ) ), [ messages ] );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={1}>
            {roomName}
          </Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Room chat · {members.length} participant{members.length === 1 ? '' : 's'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setMutedWhileStudying( ( v ) => !v )}
          accessibilityRole="button"
          accessibilityLabel={mutedWhileStudying ? 'Unmute room chat alerts' : 'Mute room chat while studying'}
          style={styles.iconBtn}
        >
          <Ionicons
            name={mutedWhileStudying ? 'volume-mute' : 'volume-high-outline'}
            size={20}
            color={mutedWhileStudying ? colors.accent : colors.text}
          />
        </TouchableOpacity>
      </View>

      {mutedWhileStudying && (
        <View style={[ styles.noticeBar, { backgroundColor: colors.surfaceSecondary } ]}>
          <Ionicons name="moon-outline" size={14} color={colors.accent} />
          <Text style={[ styles.noticeText, { color: colors.textSecondary } ]}>
            Silent study mode enabled — alerts muted; messages remain preserved.
          </Text>
        </View>
      )}

      {pinnedMessages.length > 0 && (
        <View style={[ styles.pinnedBar, { backgroundColor: colors.accentLight, borderBottomColor: colors.borderSubtle } ]}>
          <Ionicons name="pin" size={14} color={colors.accent} />
          <Text style={[ styles.pinnedText, { color: colors.text } ]} numberOfLines={1}>
            {pinnedMessages[ pinnedMessages.length - 1 ].content}
          </Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={( item ) => item.id}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => {
            if ( !mutedWhileStudying && messages.length > 0 ) {
              flatListRef.current?.scrollToEnd( { animated: false } );
            }
          }}
          ListHeaderComponent={
            hasMore ? (
              <TouchableOpacity
                onPress={() => void loadChat( messages[ 0 ]?.created_at )}
                style={styles.loadOlderBtn}
              >
                <Text style={[ styles.loadOlderText, { color: colors.accent } ]}>Load older messages</Text>
              </TouchableOpacity>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
                No room messages yet. Share a goal or send a Google Meet or Jitsi link on its own to invite members.
              </Text>
            </View>
          }
          renderItem={( { item } ) => {
            const isMine = item.user_id === userId;
            const senderLabel = isMine
              ? 'You'
              : item.author_display_name || ( item.author_username ? `@${ item.author_username }` : 'Study participant' );
            const replyTarget = item.reply_to_id ? msgById.get( item.reply_to_id ) : undefined;
            return (
              <TouchableOpacity
                activeOpacity={0.9}
                onLongPress={() => {
                  setReplyTo( item );
                }}
                style={[ styles.msgRow, isMine && styles.msgRowMine ]}
              >
                {!isMine && (
                  <TouchableOpacity onPress={() => router.push( `/profile/public?userId=${ item.user_id }` as never )}>
                    <Avatar name={senderLabel} uri={item.author_avatar_url} size={30} />
                  </TouchableOpacity>
                )}
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: isMine ? colors.accentLight : colors.surface,
                      borderColor: isMine ? colors.accent : colors.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.bubbleHeader}>
                    <Text style={[ styles.senderName, { color: isMine ? colors.accent : colors.text } ]}>
                      {senderLabel}
                    </Text>
                    <Text style={[ styles.timeText, { color: colors.textTertiary } ]}>
                      {formatTime( item.created_at )}
                    </Text>
                    {item.is_pinned && <Badge label="Pinned" color={colors.accent} backgroundColor={colors.accentLight} />}
                  </View>

                  {replyTarget && (
                    <View style={[ styles.replyQuote, { borderLeftColor: colors.accent, backgroundColor: colors.surfaceSecondary } ]}>
                      <Text style={[ styles.replyQuoteText, { color: colors.textSecondary } ]} numberOfLines={1}>
                        {replyTarget.author_display_name || 'Reply'}: {replyTarget.content}
                      </Text>
                    </View>
                  )}

                  {item.message_type === 'voice' && item.audio_url ? (
                    <VoiceMessageBubble
                      audioUrl={item.audio_url}
                      durationSeconds={item.audio_duration_seconds ?? 5}
                      waveform={Array.isArray( item.audio_waveform ) ? item.audio_waveform : []}
                      isSelf={isMine}
                    />
                  ) : (
                    /^https:\/\/(meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}|meet\.jit\.si\/[a-zA-Z0-9_-]{6,100})$/.test(item.content) ? (
                      <TouchableOpacity accessibilityRole="link" onPress={() => Alert.alert('Open external study call?',
                        item.content + '\nChoose audio or video in the meeting app. Leave the call there when finished.',
                        [{text:'Cancel'}, {text:'Open meeting', onPress: () => void Linking.openURL(item.content).catch(() => Alert.alert('Could not open meeting'))}])}>
                        <Text style={{color:colors.accent}}>Join audio or video · {item.content}</Text>
                      </TouchableOpacity>
                    ) : <Text style={[ styles.msgText, { color: colors.text } ]}>{item.content}</Text>
                  )}

                  <View style={styles.msgActionsRow}>
                    <ReactionBar
                      compact
                      reactions={item.reactions}
                      onToggleReaction={( emoji ) => void handleToggleReaction( item.id, emoji )}
                    />
                    <TouchableOpacity onPress={() => setReplyTo( item )} hitSlop={6}>
                      <Text style={[ styles.inlineAction, { color: colors.textTertiary } ]}>Reply</Text>
                    </TouchableOpacity>
                    {isHost && (
                      <TouchableOpacity onPress={() => void handlePin( item.id )} hitSlop={6}>
                        <Text style={[ styles.inlineAction, { color: colors.textTertiary } ]}>
                          {item.is_pinned ? 'Unpin' : 'Pin'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />

        {mentionMatch && mentionMatch.length > 0 && (
          <View style={[ styles.mentionBar, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
            {mentionMatch.map( ( m ) => (
              <TouchableOpacity
                key={m.user_id}
                onPress={() =>
                  setDraft( ( prev ) => prev.replace( /@([a-z0-9._]*)$/i, `@${ m.username } ` ) )
                }
                style={[ styles.mentionPill, { backgroundColor: colors.surfaceSecondary } ]}
              >
                <Text style={[ styles.mentionText, { color: colors.accent } ]}>@{m.username}</Text>
              </TouchableOpacity>
            ) )}
          </View>
        )}

        {replyTo && (
          <View style={[ styles.replyBanner, { backgroundColor: colors.surfaceSecondary, borderTopColor: colors.borderSubtle } ]}>
            <Text style={[ styles.replyQuoteText, { color: colors.textSecondary, flex: 1 } ]} numberOfLines={1}>
              Replying to {replyTo.author_display_name || 'participant'}: {replyTo.content}
            </Text>
            <TouchableOpacity onPress={() => setReplyTo( null )} accessibilityLabel="Cancel reply">
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        {chatEnabled ? (
          recordingVoice ? (
            <View style={{ padding: Spacing.xs }}>
              <VoiceMessageComposer
                onCancel={() => setRecordingVoice( false )}
                onSendVoice={async ( { uri, durationSeconds, waveform, mimeType } ) => {
                  const res = await fetch( uri );
                  const blob = await res.blob();
                  const uploaded = await socialExtensionRepository.uploadVoiceMessage(
                    userId,
                    blob,
                    durationSeconds,
                    mimeType
                  );
                  await socialExtensionRepository.sendRoomVoiceMessage(
                    roomId,
                    userId,
                    uploaded.url,
                    uploaded.durationSeconds,
                    waveform,
                    user?.display_name || 'Student'
                  );
                  setRecordingVoice( false );
                  await loadChat();
                }}
              />
            </View>
          ) : (
            <View style={[ styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
              <TouchableOpacity
                onPress={() => {
                  setReactionTargetId( null );
                  setEmojiOpen( true );
                }}
                accessibilityRole="button"
                accessibilityLabel="Insert emoji"
                style={styles.iconBtn}
              >
                <Ionicons name="happy-outline" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Message study room… (@username to mention)"
                placeholderTextColor={colors.textTertiary}
                multiline
                maxLength={1000}
                style={[ styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary } ]}
              />
              {draft.trim() ? (
                <TouchableOpacity
                  onPress={() => void handleSend()}
                  disabled={sending}
                  accessibilityRole="button"
                  accessibilityLabel="Send room message"
                  style={[ styles.sendBtn, { backgroundColor: colors.accent } ]}
                >
                  <Ionicons name="send" size={18} color={colors.onAccent} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={() => setRecordingVoice( true )}
                  accessibilityRole="button"
                  accessibilityLabel="Record voice message"
                  style={[ styles.sendBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="mic-outline" size={19} color={colors.accent} />
                </TouchableOpacity>
              )}
            </View>
          )
        ) : (
          <View style={[ styles.noticeBar, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.noticeText, { color: colors.textSecondary } ]}>
              Room chat is currently paused by the host.
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>

      <EmojiPickerSheet
        visible={emojiOpen}
        onClose={() => setEmojiOpen( false )}
        onSelect={( emoji ) => {
          if ( reactionTargetId ) {
            void handleToggleReaction( reactionTargetId, emoji );
            setReactionTargetId( null );
          } else {
            setDraft( ( prev ) => `${ prev }${ emoji }` );
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    minHeight: 58,
    borderBottomWidth: 1,
    gap: Spacing.xs,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.xs },
  noticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  noticeText: { fontSize: Typography.fontSize.xs, flex: 1 },
  pinnedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  pinnedText: { fontSize: Typography.fontSize.xs, fontWeight: '600', flex: 1 },
  listContent: { padding: Spacing.md, gap: Spacing.sm, flexGrow: 1 },
  loadOlderBtn: { alignSelf: 'center', paddingVertical: 6 },
  loadOlderText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  emptyWrap: { padding: Spacing.xl, alignItems: 'center' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs, maxWidth: '88%' },
  msgRowMine: { alignSelf: 'flex-end' },
  bubble: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    gap: 4,
    minWidth: 120,
  },
  bubbleHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  senderName: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  timeText: { fontSize: 10 },
  replyQuote: {
    borderLeftWidth: 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  replyQuoteText: { fontSize: 11 },
  msgText: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  msgActionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 2, flexWrap: 'wrap' },
  inlineAction: { fontSize: 11, fontWeight: '600' },
  mentionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, padding: Spacing.xs, borderTopWidth: 1 },
  mentionPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: BorderRadius.full },
  mentionText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xs,
    borderTopWidth: 1,
    gap: 6,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    fontSize: Typography.fontSize.sm,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
