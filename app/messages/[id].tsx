import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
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
import { AppText as Text } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { ListRow } from '../../components/ui/ListRow';
import NetInfo from '@react-native-community/netinfo';
import { EmojiPickerSheet } from '../../components/social/EmojiPickerSheet';
import { ReactionBar } from '../../components/social/ReactionBar';
import { VoiceMessageComposer } from '../../components/social/VoiceMessageComposer';
import { VoiceMessageBubble } from '../../components/social/VoiceMessageBubble';
import { ChatPollCard } from '../../components/social/ChatPollCard';
import { StudyEventCard } from '../../components/social/StudyEventCard';
import { ChatWallpaperBackdrop } from '../../components/social/ChatWallpaperBackdrop';
import { CHAT_ACCENTS, ConversationToolsModals } from '../../components/social/ConversationToolsModals';
import { formatStudyStatusLabel } from '../../components/social/StudyStatusSheet';
import { useToastStore } from '../../components/ui/Toast';
import { learningRepository } from '../../repositories/learningRepository';
import { messagingRepository } from '../../repositories/messagingRepository';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { formatTime } from '../../utils/timeUtils';
import { Alert } from '../../utils/appAlert';
import { canAutoDownloadAttachment } from '../../utils/voiceMessageUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { ChatMessage, ChatPollRecord, ConversationSummary, MessageType, StudyEventRecord, VisibleStudyStatus } from '../../types/messaging';
import type { FlashcardDeck, StudyPlan, StudyTask } from '../../types';

function formatDateHeading( iso: string ): string {
  const date = new Date( iso );
  const today = new Date();
  const yesterday = new Date( Date.now() - 86_400_000 );
  if ( date.toDateString() === today.toDateString() ) return 'Today';
  if ( date.toDateString() === yesterday.toDateString() ) return 'Yesterday';
  return date.toLocaleDateString( undefined, { weekday: 'short', month: 'short', day: 'numeric' } );
}

export default function ConversationScreen() {
  const { id: conversationId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, chatWallpaper, chatAccentId, chatSpacing, mediaDownloadMode } = useSettingsStore();
  const {
    conversations,
    messagesByConv,
    hasMoreByConv,
    typingByConv,
    loadInbox,
    openConversation,
    closeConversation,
    loadOlderMessages,
    sendMessage,
    retryMessage,
    sendTypingSignal,
    toggleReaction,
  } = useMessagingStore();

  const userId = user?.id ?? '';
  const conv: ConversationSummary | undefined = useMemo(
    () => conversations.find( ( c ) => c.conversation_id === conversationId ),
    [ conversationId, conversations ]
  );
  const messages = useMemo(
    () => ( conversationId ? messagesByConv[ conversationId ] ?? [] : [] ),
    [ conversationId, messagesByConv ]
  );
  const hasMore = Boolean( conversationId && hasMoreByConv[ conversationId ] );

  const [ draft, setDraft ] = useState( '' );
  const [ replyTo, setReplyTo ] = useState<ChatMessage[ 'reply_preview' ] | null>( null );
  const [ editingMsg, setEditingMsg ] = useState<ChatMessage | null>( null );
  const [ selectedMsg, setSelectedMsg ] = useState<ChatMessage | null>( null );
  const [ reactionTargetMsg, setReactionTargetMsg ] = useState<ChatMessage | null>( null );
  const [ forwardSource, setForwardSource ] = useState<ChatMessage | null>( null );
  const [ emojiOpen, setEmojiOpen ] = useState( false );
  const [ attachOpen, setAttachOpen ] = useState( false );
  const [ optionsOpen, setOptionsOpen ] = useState( false );
  const [ showTypingSetting, setShowTypingSetting ] = useState( true );
  const [ uploadingAttach, setUploadingAttach ] = useState( false );
  const [ myPlans, setMyPlans ] = useState<StudyPlan[]>( [] );
  const [ myDecks, setMyDecks ] = useState<FlashcardDeck[]>( [] );
  const [ myTasks, setMyTasks ] = useState<StudyTask[]>( [] );
  const [ recordingVoice, setRecordingVoice ] = useState( false );
  const [ pollOpen, setPollOpen ] = useState( false );
  const [ convSearchOpen, setConvSearchOpen ] = useState( false );
  const [ resourcesOpen, setResourcesOpen ] = useState( false );
  const [ personalizeOpen, setPersonalizeOpen ] = useState( false );
  const [ peerStatus, setPeerStatus ] = useState<VisibleStudyStatus | null>( null );
  const [ connectionType, setConnectionType ] = useState<string | null>( 'wifi' );
  const [ manualLoadedIds, setManualLoadedIds ] = useState<Record<string, boolean>>( {} );
  const [ groupMembers, setGroupMembers ] = useState<{ user_id: string; username: string | null; display_name: string | null }[]>( [] );
  const [ nowMs, setNowMs ] = useState( () => Date.now() );
  const flatListRef = useRef<FlatList<ChatMessage>>( null );

  // Load draft & privacy preferences on mount
  useEffect( () => {
    if ( !userId || !conversationId ) return;
    void messagingRepository.loadDraft( userId, conversationId ).then( ( saved ) => {
      if ( saved.text ) setDraft( saved.text );
      if ( saved.replyTo ) setReplyTo( saved.replyTo );
    } );
    if ( isSupabaseConfigured ) {
      void supabase
        .from( 'user_privacy_settings' )
        .select( 'show_typing_indicators' )
        .eq( 'user_id', userId )
        .maybeSingle()
        .then( ( { data } ) => {
          if ( data && typeof data.show_typing_indicators === 'boolean' ) {
            setShowTypingSetting( data.show_typing_indicators );
          }
        } );
    }
  }, [ conversationId, userId ] );

  useEffect( () => {
    const unsub = NetInfo.addEventListener( ( st ) => {
      setConnectionType( st.type );
    } );
    return () => unsub();
  }, [] );

  useEffect( () => {
    if ( conv?.kind !== 'direct' || !conv.peer_id ) return;
    let active = true;
    void socialExtensionRepository.getVisibleStudyStatus( conv.peer_id ).then( ( s ) => {
      if ( active ) setPeerStatus( s );
    } );
    return () => {
      active = false;
    };
  }, [ conv?.kind, conv?.peer_id ] );

  // Persist draft debounced
  useEffect( () => {
    if ( !userId || !conversationId || editingMsg ) return;
    const t = setTimeout( () => {
      void messagingRepository.saveDraft( userId, conversationId, draft, replyTo );
    }, 350 );
    return () => clearTimeout( t );
  }, [ conversationId, draft, editingMsg, replyTo, userId ] );

  useFocusEffect(
    useCallback( () => {
      if ( !userId || !conversationId ) return;
      void loadInbox( userId, 'all', undefined, false );
      void openConversation( userId, conversationId );
      return () => {
        closeConversation();
      };
    }, [ closeConversation, conversationId, loadInbox, openConversation, userId ] )
  );

  // Load group members for @mentions if group chat
  useEffect( () => {
    if ( conv?.kind !== 'group' || !conv.group_id || !isSupabaseConfigured ) return;
    void supabase
      .from( 'group_members' )
      .select( 'user_id' )
      .eq( 'group_id', conv.group_id )
      .then( async ( { data } ) => {
        const ids = ( data ?? [] ).map( ( r: { user_id: string } ) => r.user_id );
        if ( ids.length === 0 ) return;
        const { data: profs } = await supabase
          .from( 'profiles' )
          .select( 'id,username,display_name' )
          .in( 'id', ids );
        setGroupMembers(
          ( profs ?? [] ).map( ( p: { id: string; username: string | null; display_name: string | null } ) => ( {
            user_id: p.id,
            username: p.username,
            display_name: p.display_name,
          } ) )
        );
      } );
  }, [ conv?.group_id, conv?.kind ] );

  const pinnedMessages = useMemo(
    () => messages.filter( ( m ) => m.is_pinned ),
    [ messages ]
  );

  useEffect( () => {
    const id = setInterval( () => setNowMs( Date.now() ), 10_000 );
    return () => clearInterval( id );
  }, [] );

  // Auto-prune expired typing indicators
  const activeTypers = useMemo( () => {
    if ( !conversationId ) return [];
    const bucket = typingByConv[ conversationId ] ?? {};
    return Object.values( bucket ).filter( ( t ) => t.expiresAt > nowMs );
  }, [ conversationId, nowMs, typingByConv ] );

  const mentionMatches = useMemo( () => {
    if ( conv?.kind !== 'group' ) return [];
    const m = /@([a-z0-9._]*)$/i.exec( draft );
    if ( !m ) return [];
    const q = m[ 1 ].toLowerCase();
    return groupMembers
      .filter( ( gm ) => gm.user_id !== userId && gm.username && gm.username.toLowerCase().includes( q ) )
      .slice( 0, 5 );
  }, [ conv?.kind, draft, groupMembers, userId ] );

  const handleSend = async () => {
    if ( !userId || !conversationId ) return;
    const trimmed = draft.trim();
    if ( !trimmed ) return;

    if ( editingMsg ) {
      try {
        await messagingRepository.editMessage( editingMsg.id, trimmed );
        setEditingMsg( null );
        setDraft( '' );
        await openConversation( userId, conversationId );
      } catch ( err ) {
        useToastStore.getState().show( err instanceof Error ? err.message : 'Could not edit message.', 'error' );
      }
      return;
    }

    setDraft( '' );
    const activeReply = replyTo;
    setReplyTo( null );
    void messagingRepository.saveDraft( userId, conversationId, '', null );

    try {
      await sendMessage( {
        userId,
        senderName: user?.display_name ?? null,
        conversationId,
        content: trimmed,
        messageType: 'text',
        replyTo: activeReply,
      } );
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Message saved offline; tap to retry.',
        'warning'
      );
    }
  };

  const handleShareResource = async (
    type: MessageType,
    title: string,
    metadata: Record<string, unknown>
  ) => {
    if ( !userId || !conversationId ) return;
    setAttachOpen( false );
    try {
      await sendMessage( {
        userId,
        senderName: user?.display_name ?? null,
        conversationId,
        content: title,
        messageType: type,
        metadata,
      } );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to share resource.', 'error' );
    }
  };

  const handleCopyText = async ( text: string ) => {
    if ( Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard ) {
      await navigator.clipboard.writeText( text );
      useToastStore.getState().show( 'Copied message text.', 'info' );
    } else {
      useToastStore.getState().show( text.slice( 0, 80 ), 'info' );
    }
  };

  const handleRespondRequest = async ( action: 'accept' | 'decline' | 'block' ) => {
    if ( !conv?.request_id ) return;
    try {
      await messagingRepository.respondMessageRequest( conv.request_id, action );
      await loadInbox( userId, 'all', undefined, true );
      if ( action !== 'accept' ) router.back();
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to respond to request.', 'error' );
    }
  };

  const isPendingRecipient =
    conv?.membership_status === 'pending_request' && conv.requester_id !== userId;
  const isAnnouncementLocked =
    conv?.kind === 'group' && conv.announcement_only && conv.role === 'member';

  const peerStatusText = useMemo( () => formatStudyStatusLabel( peerStatus ), [ peerStatus ] );
  const activeAccent = CHAT_ACCENTS[ chatAccentId ] || colors.accent;
  const wallpaperBg = useMemo( () => {
    if ( chatWallpaper === 'sage_flow' ) return colors.elevatedSurface;
    if ( chatWallpaper === 'midnight_grid' ) return colors.surfaceSecondary;
    if ( chatWallpaper === 'deep_moss' ) return colors.accentLight;
    if ( chatWallpaper === 'quiet_paper' ) return colors.surface;
    return colors.background;
  }, [ chatWallpaper, colors.accentLight, colors.background, colors.elevatedSurface, colors.surface, colors.surfaceSecondary ] );

  const headerSub = useMemo( () => {
    if ( activeTypers.length === 1 ) return `${ activeTypers[ 0 ].name } is typing…`;
    if ( activeTypers.length > 1 ) return `${ activeTypers.length } participants are typing…`;
    if ( peerStatusText && conv?.kind === 'direct' ) return peerStatusText;
    if ( conv?.kind === 'group' ) return conv.announcement_only ? 'Study group · Announcements only' : 'Study group chat';
    if ( conv?.peer_online_state ) {
      return conv.peer_online_state === 'focusing'
        ? 'Focusing'
        : conv.peer_online_state === 'room'
          ? 'Studying now'
          : 'Online';
    }
    if ( conv?.peer_last_seen ) {
      return `Last seen ${ formatTime( conv.peer_last_seen ) }`;
    }
    return conv?.peer_username ? `@${ conv.peer_username }` : 'Direct message';
  }, [ activeTypers, conv, peerStatusText ] );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: wallpaperBg } ]} edges={[ 'top', 'bottom' ]}>
      {/* Conversation Header */}
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.headerProfileBtn}
          onPress={() => {
            if ( conv?.kind === 'direct' && conv.peer_id ) {
              router.push( `/profile/public?userId=${ conv.peer_id }` as never );
            } else if ( conv?.kind === 'group' && conv.group_id ) {
              router.push( `/groups/${ conv.group_id }` as never );
            }
          }}
        >
          <Avatar name={conv?.title || 'Chat'} uri={conv?.avatar_url} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={[ styles.headerTitle, { color: colors.text } ]} numberOfLines={1}>
              {conv?.title || 'Conversation'}
            </Text>
            <Text
              style={[
                styles.headerSub,
                { color: activeTypers.length > 0 || conv?.peer_online_state ? colors.accent : colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {headerSub}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setConvSearchOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Search conversation"
          style={styles.iconBtn}
        >
          <Ionicons name="search-outline" size={20} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setOptionsOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Conversation options"
          style={styles.iconBtn}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {pinnedMessages.length > 0 && (
        <View style={[ styles.pinnedBar, { backgroundColor: colors.accentLight, borderBottomColor: colors.borderSubtle } ]}>
          <Ionicons name="pin" size={14} color={colors.accent} />
          <Text style={[ styles.pinnedText, { color: colors.text } ]} numberOfLines={1}>
            {pinnedMessages[ pinnedMessages.length - 1 ].content}
          </Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1, position: 'relative' }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        <ChatWallpaperBackdrop
          styleMode={chatWallpaper}
          accentColor={activeAccent}
          baseBackground={wallpaperBg}
        />
        <FlatList
          ref={flatListRef}
          style={{ flex: 1, backgroundColor: 'transparent' }}
          data={messages}
          keyExtractor={( item ) => item.client_message_id || item.id}
          contentContainerStyle={[
            styles.listContent,
            chatSpacing === 'compact' && { gap: 4, paddingVertical: Spacing.sm },
          ]}
          onContentSizeChange={() => {
            if ( messages.length > 0 ) {
              flatListRef.current?.scrollToEnd( { animated: false } );
            }
          }}
          ListHeaderComponent={
            hasMore ? (
              <TouchableOpacity
                onPress={() => conversationId && void loadOlderMessages( userId, conversationId )}
                style={styles.loadOlderBtn}
              >
                <Text style={[ styles.loadOlderText, { color: colors.accent } ]}>Load older messages</Text>
              </TouchableOpacity>
            ) : undefined
          }
          renderItem={( { item, index } ) => {
            const isMine = item.sender_id === userId;
            const prev = index > 0 ? messages[ index - 1 ] : null;
            const showDateSep =
              !prev ||
              new Date( prev.created_at ).toDateString() !== new Date( item.created_at ).toDateString();
            const isDeleted = Boolean( item.deleted_for_everyone_at );
            const senderLabel = isMine
              ? 'You'
              : item.sender_display_name || ( item.sender_username ? `@${ item.sender_username }` : 'Study partner' );

            const deliveryLabel = isMine
              ? item.delivery_state === 'sending'
                ? 'Sending'
                : item.delivery_state === 'retrying'
                  ? 'Retrying'
                  : item.delivery_state === 'failed'
                    ? 'Failed · Tap to retry'
                    : item.delivery_state === 'read'
                      ? 'Read'
                      : item.delivery_state === 'delivered'
                        ? 'Delivered'
                        : 'Sent'
              : null;

            return (
              <View style={{ gap: 6 }}>
                {showDateSep && (
                  <View style={styles.dateSepWrap}>
                    <View style={[ styles.dateSepPill, { backgroundColor: colors.surfaceSecondary } ]}>
                      <Text style={[ styles.dateSepText, { color: colors.textSecondary } ]}>
                        {formatDateHeading( item.created_at )}
                      </Text>
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    if ( item.delivery_state === 'failed' ) {
                      void retryMessage( userId, item );
                    } else if ( item.message_type === 'room_invite' && typeof item.metadata?.room_id === 'string' ) {
                      router.push( `/rooms/${ item.metadata.room_id }` as never );
                    } else if ( item.message_type === 'study_plan' ) {
                      router.push( '/planner/shared' as never );
                    } else if ( item.message_type === 'flashcard_deck' ) {
                      router.push( '/(tabs)/subjects' as never );
                    } else if ( item.message_type === 'task_share' || item.message_type === 'goal_share' ) {
                      router.push( '/planner/shared' as never );
                    } else if ( item.message_type === 'achievement_share' ) {
                      router.push( '/profile/passport' as never );
                    } else if ( item.message_type === 'journal' && typeof item.metadata?.journal_id === 'string' ) {
                      router.push( `/journal/shared?id=${ item.metadata.journal_id }` as never );
                    }
                  }}
                  onLongPress={() => setSelectedMsg( item )}
                  style={[ styles.msgRow, isMine && styles.msgRowMine ]}
                >
                  <View
                    style={[
                      styles.bubble,
                      isMine
                        ? { backgroundColor: colors.accentLight, borderBottomRightRadius: 6 }
                        : { backgroundColor: colors.surface, borderBottomLeftRadius: 6 },
                      item.delivery_state === 'failed'
                        ? { borderWidth: 1, borderColor: colors.danger }
                        : { borderWidth: 0 },
                    ]}
                  >
                    {!isMine && conv?.kind === 'group' && (
                      <Text style={[ styles.senderLabel, { color: colors.accent } ]}>{senderLabel}</Text>
                    )}

                    {item.reply_preview && (
                      <TouchableOpacity
                        activeOpacity={0.75}
                        onPress={() => {
                          const targetIdx = messages.findIndex( ( m ) => m.id === item.reply_preview?.id );
                          if ( targetIdx >= 0 ) {
                            flatListRef.current?.scrollToIndex( { index: targetIdx, animated: true, viewPosition: 0.4 } );
                          }
                        }}
                        style={[ styles.replyQuote, { borderLeftColor: activeAccent, backgroundColor: colors.surfaceSecondary } ]}
                      >
                        <Text style={[ styles.replySender, { color: activeAccent } ]} numberOfLines={1}>
                          {item.reply_preview.sender_name}
                        </Text>
                        <Text style={[ styles.replySnippet, { color: colors.textSecondary } ]} numberOfLines={1}>
                          {item.reply_preview.content}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {item.forwarded_from_message_id && (
                      <Text style={[ styles.forwardedTag, { color: colors.textTertiary } ]}>Forwarded</Text>
                    )}

                    {item.message_type === 'image' && item.attachment_url && !isDeleted && (
                      manualLoadedIds[ item.id ] ||
                      canAutoDownloadAttachment( mediaDownloadMode, connectionType, item.attachment_size_bytes ) ? (
                        <Image source={{ uri: item.attachment_url }} style={styles.attachImage} resizeMode="cover" />
                      ) : (
                        <TouchableOpacity
                          onPress={() => setManualLoadedIds( ( prev ) => ( { ...prev, [ item.id ]: true } ) )}
                          style={[ styles.docBadge, { backgroundColor: colors.surfaceSecondary } ]}
                        >
                          <Ionicons name="cloud-download-outline" size={16} color={colors.accent} />
                          <Text style={[ styles.docName, { color: colors.text } ]}>
                            Tap to download image
                          </Text>
                        </TouchableOpacity>
                      )
                    )}

                    {item.message_type === 'voice' && !isDeleted && (
                      <VoiceMessageBubble
                        audioUrl={item.attachment_url}
                        durationSeconds={
                          typeof item.metadata?.duration_seconds === 'number' ? item.metadata.duration_seconds : 5
                        }
                        waveform={Array.isArray( item.metadata?.waveform ) ? ( item.metadata.waveform as number[] ) : []}
                        isSelf={isMine}
                        allowAutoDownload={
                          manualLoadedIds[ item.id ] ||
                          canAutoDownloadAttachment( mediaDownloadMode, connectionType, item.attachment_size_bytes )
                        }
                        uploadFailed={item.delivery_state === 'failed'}
                        onRetryUpload={() => void retryMessage( userId, item )}
                      />
                    )}

                    {item.message_type === 'poll' && typeof item.metadata?.poll_id === 'string' && !isDeleted && (
                      <ChatPollCard
                        pollId={item.metadata.poll_id}
                        question={item.content}
                        options={Array.isArray( item.metadata?.options ) ? ( item.metadata.options as string[] ) : []}
                        allowMultiple={Boolean( item.metadata?.allow_multiple )}
                        isAnonymous={Boolean( item.metadata?.is_anonymous )}
                        expiresAt={typeof item.metadata?.expires_at === 'string' ? item.metadata.expires_at : null}
                      />
                    )}

                    {item.message_type === 'study_event' && typeof item.metadata?.event_id === 'string' && !isDeleted && (
                      <StudyEventCard
                        userId={userId}
                        event={
                          {
                            id: item.metadata.event_id,
                            creator_id: item.sender_id,
                            conversation_id: conversationId ?? null,
                            group_id: conv?.group_id ?? null,
                            room_id: typeof item.metadata?.room_id === 'string' ? item.metadata.room_id : null,
                            title: item.content,
                            subject_name: typeof item.metadata?.subject_name === 'string' ? item.metadata.subject_name : null,
                            event_date: typeof item.metadata?.event_date === 'string' ? item.metadata.event_date : new Date().toISOString().slice( 0, 10 ),
                            start_time: typeof item.metadata?.start_time === 'string' ? item.metadata.start_time : '19:00',
                            duration_minutes: typeof item.metadata?.duration_minutes === 'number' ? item.metadata.duration_minutes : 45,
                            description: null,
                            reminder_minutes_before: 15,
                            created_at: item.created_at,
                          } satisfies StudyEventRecord
                        }
                      />
                    )}

                    {item.message_type === 'document' && item.attachment_name && !isDeleted && (
                      <View style={[ styles.docBadge, { backgroundColor: colors.surfaceSecondary } ]}>
                        <Ionicons name="document-outline" size={16} color={colors.accent} />
                        <Text style={[ styles.docName, { color: colors.text } ]} numberOfLines={1}>
                          {item.attachment_name}
                        </Text>
                      </View>
                    )}

                    {( item.message_type === 'room_invite' ||
                      item.message_type === 'study_plan' ||
                      item.message_type === 'journal' ||
                      item.message_type === 'flashcard_deck' ||
                      item.message_type === 'task_share' ||
                      item.message_type === 'goal_share' ||
                      item.message_type === 'achievement_share' ) &&
                      !isDeleted && (
                        <View style={[ styles.resourcePill, { backgroundColor: colors.surfaceSecondary } ]}>
                          <Ionicons
                            name={
                              item.message_type === 'room_invite'
                                ? 'radio-outline'
                                : item.message_type === 'study_plan' || item.message_type === 'task_share'
                                  ? 'map-outline'
                                  : item.message_type === 'flashcard_deck'
                                    ? 'albums-outline'
                                    : item.message_type === 'achievement_share'
                                      ? 'ribbon-outline'
                                      : 'book-outline'
                            }
                            size={15}
                            color={activeAccent}
                          />
                          <Text style={[ styles.resourceLabel, { color: activeAccent } ]}>
                            {item.message_type === 'room_invite'
                              ? 'Open study room invitation'
                              : item.message_type === 'study_plan'
                                ? 'Open shared study plan'
                                : item.message_type === 'flashcard_deck'
                                  ? 'Review flashcard deck'
                                  : item.message_type === 'task_share'
                                    ? 'View shared task'
                                    : item.message_type === 'achievement_share'
                                      ? 'View study passport milestone'
                                      : 'Open shared study resource'}
                          </Text>
                        </View>
                      )}

                    {( isDeleted || ( item.message_type !== 'voice' && item.message_type !== 'poll' && item.message_type !== 'study_event' ) ) && (
                      <Text
                        style={[
                          styles.msgText,
                          { color: isDeleted ? colors.textTertiary : colors.text },
                          isDeleted && { fontStyle: 'italic' },
                        ]}
                      >
                        {isDeleted ? 'This message was deleted.' : item.content}
                      </Text>
                    )}

                    <View style={styles.msgFooter}>
                      {!isDeleted && (
                        <TouchableOpacity
                          onPress={() =>
                            setReplyTo( {
                              id: item.id,
                              sender_name:
                                item.sender_id === userId
                                  ? 'You'
                                  : item.sender_display_name || ( item.sender_username ? `@${ item.sender_username }` : 'Study partner' ),
                              content: item.content,
                              message_type: item.message_type,
                            } )
                          }
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel="Reply to message"
                          style={{ marginRight: 2 }}
                        >
                          <Ionicons name="arrow-undo-outline" size={12} color={colors.textTertiary} />
                        </TouchableOpacity>
                      )}
                      <Text style={[ styles.timeText, { color: colors.textTertiary } ]}>
                        {formatTime( item.created_at )}
                        {item.edited_at && !isDeleted ? ' · edited' : ''}
                      </Text>
                      {item.is_starred && <Ionicons name="star" size={11} color={colors.highlight} />}
                      {isMine && (
                        <View style={styles.receiptWrap}>
                          {item.delivery_state === 'sending' || item.delivery_state === 'retrying' ? (
                            <Ionicons name="time-outline" size={12} color={colors.textTertiary} />
                          ) : item.delivery_state === 'failed' ? (
                            <Ionicons name="alert-circle-outline" size={12} color={colors.danger} />
                          ) : item.delivery_state === 'read' ? (
                            <View style={styles.seenChip}>
                              <Ionicons name="checkmark-done" size={14} color={activeAccent} />
                              <Text style={[ styles.deliveryText, { color: activeAccent } ]}>Seen</Text>
                            </View>
                          ) : item.delivery_state === 'delivered' ? (
                            <Ionicons name="checkmark-done" size={14} color={colors.textTertiary} />
                          ) : (
                            <Ionicons name="checkmark" size={13} color={colors.textTertiary} />
                          )}
                          {( item.delivery_state === 'failed' || item.delivery_state === 'sending' || item.delivery_state === 'retrying' ) && deliveryLabel && (
                            <Text
                              style={[
                                styles.deliveryText,
                                { color: item.delivery_state === 'failed' ? colors.danger : colors.textTertiary },
                              ]}
                            >
                              {deliveryLabel}
                            </Text>
                          )}
                        </View>
                      )}
                    </View>

                    {!isDeleted && item.reactions.length > 0 && (
                      <ReactionBar
                        compact
                        reactions={item.reactions}
                        allowAdd={false}
                        onToggleReaction={( emoji ) =>
                          conversationId && void toggleReaction( userId, conversationId, item.id, emoji )
                        }
                      />
                    )}
                  </View>
                </TouchableOpacity>
              </View>
            );
          }}
        />

        {mentionMatches.length > 0 && (
          <View style={[ styles.mentionBar, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
            {mentionMatches.map( ( m ) => (
              <TouchableOpacity
                key={m.user_id}
                onPress={() => setDraft( ( prev ) => prev.replace( /@([a-z0-9._]*)$/i, `@${ m.username } ` ) )}
                style={[ styles.mentionPill, { backgroundColor: colors.surfaceSecondary } ]}
              >
                <Text style={[ styles.mentionText, { color: colors.accent } ]}>@{m.username}</Text>
              </TouchableOpacity>
            ) )}
          </View>
        )}

        {activeTypers.length > 0 && (
          <View style={[ styles.typingStreamPill, { backgroundColor: colors.surface, borderColor: activeAccent } ]}>
            <View style={[ styles.typingDot, { backgroundColor: activeAccent } ]} />
            <View style={[ styles.typingDot, { backgroundColor: activeAccent, opacity: 0.7 } ]} />
            <View style={[ styles.typingDot, { backgroundColor: activeAccent, opacity: 0.45 } ]} />
            <Text style={[ styles.typingStreamText, { color: colors.text } ]} numberOfLines={1}>
              {activeTypers.length === 1
                ? `${ activeTypers[ 0 ].name } is typing…`
                : `${ activeTypers.length } participants are typing…`}
            </Text>
          </View>
        )}

        {( replyTo || editingMsg ) && (
          <View style={[ styles.replyBanner, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
            <View style={[ styles.replyAccentBar, { backgroundColor: activeAccent } ]} />
            <View style={{ flex: 1 }}>
              <Text style={[ styles.replySender, { color: activeAccent } ]} numberOfLines={1}>
                {editingMsg ? 'Editing message' : `Replying to ${ replyTo?.sender_name }`}
              </Text>
              <Text style={[ styles.replySnippet, { color: colors.textSecondary } ]} numberOfLines={1}>
                {editingMsg ? editingMsg.content : replyTo?.content}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setReplyTo( null );
                setEditingMsg( null );
                if ( editingMsg ) setDraft( '' );
              }}
              accessibilityLabel="Cancel reply or edit"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        {isPendingRecipient ? (
          <View style={[ styles.requestBar, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
            <Text style={[ styles.requestNotice, { color: colors.textSecondary } ]}>
              Message request · Accept to reply, enable read receipts, or view online status.
            </Text>
            <View style={styles.requestBtns}>
              <Button title="Accept" size="sm" onPress={() => void handleRespondRequest( 'accept' )} />
              <Button title="Decline" size="sm" variant="outline" onPress={() => void handleRespondRequest( 'decline' )} />
              <Button title="Block" size="sm" variant="ghost" onPress={() => void handleRespondRequest( 'block' )} />
            </View>
          </View>
        ) : isAnnouncementLocked ? (
          <View style={[ styles.requestBar, { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle } ]}>
            <Text style={[ styles.requestNotice, { color: colors.textSecondary } ]}>
              Only group administrators can post in announcement-only mode.
            </Text>
          </View>
        ) : recordingVoice ? (
          <View style={{ padding: Spacing.xs }}>
            <VoiceMessageComposer
              onCancel={() => setRecordingVoice( false )}
              onSendVoice={async ( { uri, durationSeconds, waveform, mimeType } ) => {
                if ( !conversationId ) return;
                const res = await fetch( uri );
                const blob = await res.blob();
                const uploaded = await socialExtensionRepository.uploadVoiceMessage(
                  userId,
                  blob,
                  durationSeconds,
                  mimeType
                );
                setRecordingVoice( false );
                await sendMessage( {
                  userId,
                  senderName: user?.display_name ?? null,
                  conversationId,
                  content: `Voice message (${ uploaded.durationSeconds }s)`,
                  messageType: 'voice',
                  attachmentUrl: uploaded.url,
                  attachmentName: `voice_${ uploaded.durationSeconds }s.m4a`,
                  attachmentMime: uploaded.mime,
                  attachmentSizeBytes: uploaded.size,
                  metadata: {
                    duration_seconds: uploaded.durationSeconds,
                    waveform,
                  },
                } );
              }}
            />
          </View>
        ) : (
          <View style={[ styles.composer, { backgroundColor: colors.background, borderTopWidth: 0, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm } ]}>
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'flex-end',
                backgroundColor: colors.surface,
                borderRadius: 24,
                paddingHorizontal: 8,
                paddingVertical: 4,
                gap: 4,
              }}
            >
              <TouchableOpacity
                onPress={() => {
                  void Promise.all( [
                    learningRepository.getPlans( userId ).then( setMyPlans ),
                    learningRepository.getDecks( userId ).then( setMyDecks ),
                    learningRepository.getTasks( userId ).then( setMyTasks ),
                  ] ).catch( () => { } );
                  setAttachOpen( true );
                }}
                accessibilityRole="button"
                accessibilityLabel="Attach file or study action"
                style={[ styles.iconBtn, { minWidth: 36, minHeight: 36 } ]}
              >
                <Ionicons name="add" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
              <TextInput
                value={draft}
                onChangeText={( val ) => {
                  setDraft( val );
                  if ( conversationId ) {
                    sendTypingSignal(
                      conversationId,
                      userId,
                      user?.display_name || 'Someone',
                      showTypingSetting,
                      Boolean( val.trim() )
                    );
                  }
                }}
                placeholder="Type a message…"
                placeholderTextColor={colors.textTertiary}
                multiline
                maxLength={4000}
                style={[ styles.input, { color: colors.text, backgroundColor: 'transparent', paddingHorizontal: 4 } ]}
              />
              <TouchableOpacity
                onPress={() => {
                  setReactionTargetMsg( null );
                  setEmojiOpen( true );
                }}
                accessibilityRole="button"
                accessibilityLabel="Open emoji picker"
                style={[ styles.iconBtn, { minWidth: 36, minHeight: 36 } ]}
              >
                <Ionicons name="happy-outline" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {draft.trim() ? (
              <TouchableOpacity
                onPress={() => void handleSend()}
                accessibilityRole="button"
                accessibilityLabel="Send message"
                style={[ styles.sendBtn, { backgroundColor: activeAccent, width: 44, height: 44, borderRadius: 22 } ]}
              >
                <Ionicons name="send" size={18} color={colors.onAccent} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => setRecordingVoice( true )}
                accessibilityRole="button"
                accessibilityLabel="Record voice note"
                style={[ styles.sendBtn, { backgroundColor: colors.surface, width: 44, height: 44, borderRadius: 22 } ]}
              >
                <Ionicons name="mic-outline" size={20} color={activeAccent} />
              </TouchableOpacity>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Message Long-Press Bento Action Deck (distinct 7ask design) */}
      <BottomSheet
        visible={Boolean( selectedMsg )}
        onClose={() => setSelectedMsg( null )}
        title="Message Studio"
      >
        {selectedMsg && (
          <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
            {!selectedMsg.deleted_for_everyone_at && (
              <View style={styles.reactionDeckRow}>
                <View style={{ flex: 1 }}>
                  <ReactionBar
                    reactions={selectedMsg.reactions}
                    onToggleReaction={( emoji ) => {
                      setSelectedMsg( null );
                      if ( conversationId ) void toggleReaction( userId, conversationId, selectedMsg.id, emoji );
                    }}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => {
                    const target = selectedMsg;
                    setSelectedMsg( null );
                    setReactionTargetMsg( target );
                    setEmojiOpen( true );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="More emojis"
                  style={[ styles.moreEmojiBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                >
                  <Ionicons name="add" size={18} color={activeAccent} />
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.bentoGrid}>
              <TouchableOpacity
                onPress={() => {
                  setReplyTo( {
                    id: selectedMsg.id,
                    sender_name:
                      selectedMsg.sender_id === userId
                        ? 'You'
                        : selectedMsg.sender_display_name || 'Study partner',
                    content: selectedMsg.content,
                    message_type: selectedMsg.message_type,
                  } );
                  setSelectedMsg( null );
                }}
                style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <Ionicons name="arrow-undo-outline" size={20} color={activeAccent} />
                <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Reply</Text>
              </TouchableOpacity>

              {selectedMsg.content && !selectedMsg.deleted_for_everyone_at ? (
                <TouchableOpacity
                  onPress={() => {
                    const text = selectedMsg.content;
                    setSelectedMsg( null );
                    void handleCopyText( text );
                  }}
                  style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                >
                  <Ionicons name="copy-outline" size={20} color={colors.text} />
                  <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Copy</Text>
                </TouchableOpacity>
              ) : null}

              {!selectedMsg.deleted_for_everyone_at && selectedMsg.message_type !== 'journal' && (
                <TouchableOpacity
                  onPress={() => {
                    setForwardSource( selectedMsg );
                    setSelectedMsg( null );
                  }}
                  style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                >
                  <Ionicons name="arrow-redo-outline" size={20} color={colors.text} />
                  <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Forward</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={async () => {
                  const m = selectedMsg;
                  setSelectedMsg( null );
                  await messagingRepository.toggleStarMessage( m.id, userId, Boolean( m.is_starred ) );
                  if ( conversationId ) await openConversation( userId, conversationId );
                }}
                style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <Ionicons name={selectedMsg.is_starred ? 'star' : 'star-outline'} size={20} color={colors.highlight} />
                <Text style={[ styles.bentoLabel, { color: colors.text } ]}>
                  {selectedMsg.is_starred ? 'Unstar' : 'Star'}
                </Text>
              </TouchableOpacity>

              {conv?.kind === 'group' && ( conv.role === 'owner' || conv.role === 'admin' ) && (
                <TouchableOpacity
                  onPress={async () => {
                    const m = selectedMsg;
                    setSelectedMsg( null );
                    if ( conversationId ) {
                      await messagingRepository.togglePinMessage( conversationId, m.id, userId, Boolean( m.is_pinned ) );
                      await openConversation( userId, conversationId );
                    }
                  }}
                  style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                >
                  <Ionicons name="pin-outline" size={20} color={activeAccent} />
                  <Text style={[ styles.bentoLabel, { color: colors.text } ]}>
                    {selectedMsg.is_pinned ? 'Unpin' : 'Pin'}
                  </Text>
                </TouchableOpacity>
              )}

              {selectedMsg.sender_id === userId &&
                !selectedMsg.deleted_for_everyone_at &&
                nowMs - Date.parse( selectedMsg.created_at ) < 15 * 60_000 && (
                  <TouchableOpacity
                    onPress={() => {
                      setEditingMsg( selectedMsg );
                      setDraft( selectedMsg.content );
                      setSelectedMsg( null );
                    }}
                    style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
                  >
                    <Ionicons name="pencil-outline" size={20} color={colors.text} />
                    <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Edit</Text>
                  </TouchableOpacity>
                )}

              <TouchableOpacity
                onPress={async () => {
                  const m = selectedMsg;
                  setSelectedMsg( null );
                  await messagingRepository.deleteMessage( m.id, 'self' );
                  if ( conversationId ) await openConversation( userId, conversationId );
                }}
                style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <Ionicons name="eye-off-outline" size={20} color={colors.textSecondary} />
                <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Hide for me</Text>
              </TouchableOpacity>

              {( selectedMsg.sender_id === userId || ( conv?.kind === 'group' && ( conv.role === 'owner' || conv.role === 'admin' ) ) ) &&
                !selectedMsg.deleted_for_everyone_at && (
                  <TouchableOpacity
                    onPress={async () => {
                      const m = selectedMsg;
                      setSelectedMsg( null );
                      try {
                        await messagingRepository.deleteMessage( m.id, 'everyone' );
                        if ( conversationId ) await openConversation( userId, conversationId );
                      } catch ( err ) {
                        useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to delete.', 'error' );
                      }
                    }}
                    style={[ styles.bentoTile, { backgroundColor: colors.surfaceSecondary, borderColor: colors.danger } ]}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                    <Text style={[ styles.bentoLabel, { color: colors.danger } ]}>Unsend</Text>
                  </TouchableOpacity>
                )}
            </View>
          </View>
        )}
      </BottomSheet>

      {/* Forward Destination Sheet */}
      <BottomSheet
        visible={Boolean( forwardSource )}
        onClose={() => setForwardSource( null )}
        title="Forward to conversation"
      >
        <View style={{ paddingBottom: Spacing.md }}>
          {conversations
            .filter( ( c ) => c.membership_status === 'active' && c.conversation_id !== conversationId )
            .map( ( target ) => (
              <ListRow
                key={target.conversation_id}
                title={target.title}
                subtitle={target.kind === 'group' ? 'Study group' : 'Direct message'}
                left={<Avatar name={target.title} uri={target.avatar_url} size={32} />}
                onPress={async () => {
                  const src = forwardSource;
                  setForwardSource( null );
                  if ( !src ) return;
                  try {
                    await sendMessage( {
                      userId,
                      senderName: user?.display_name ?? null,
                      conversationId: target.conversation_id,
                      content: src.content,
                      messageType: src.message_type,
                      forwardedFromMessageId: src.id,
                      metadata: src.metadata,
                    } );
                    useToastStore.getState().show( `Forwarded to ${ target.title }`, 'success' );
                  } catch ( err ) {
                    useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to forward.', 'error' );
                  }
                }}
              />
            ) )}
        </View>
      </BottomSheet>

      {/* Attachment & Study Resource Picker */}
      <BottomSheet
        visible={attachOpen}
        onClose={() => setAttachOpen( false )}
        title="Share in conversation"
      >
        <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
          {Platform.OS === 'web' && (
            <Button
              title={uploadingAttach ? 'Uploading…' : 'Upload image or PDF/text document'}
              variant="outline"
              loading={uploadingAttach}
              onPress={() => {
                if ( typeof document === 'undefined' || !conversationId ) return;
                const input = document.createElement( 'input' );
                input.type = 'file';
                input.accept = 'image/jpeg,image/png,image/webp,application/pdf,text/plain,text/markdown';
                input.onchange = async () => {
                  const file = input.files?.[ 0 ];
                  if ( !file ) return;
                  setUploadingAttach( true );
                  try {
                    const mime = file.type || 'application/octet-stream';
                    const uploaded = await messagingRepository.uploadAttachment( userId, file, file.name, mime );
                    const msgType: MessageType = mime.startsWith( 'image/' ) ? 'image' : 'document';
                    setAttachOpen( false );
                    await sendMessage( {
                      userId,
                      senderName: user?.display_name ?? null,
                      conversationId,
                      content: msgType === 'image' ? '' : uploaded.name,
                      messageType: msgType,
                      attachmentUrl: uploaded.url,
                      attachmentName: uploaded.name,
                      attachmentMime: uploaded.mime,
                      attachmentSizeBytes: uploaded.size,
                    } );
                  } catch ( err ) {
                    useToastStore.getState().show( err instanceof Error ? err.message : 'Upload failed.', 'error' );
                  } finally {
                    setUploadingAttach( false );
                  }
                };
                input.click();
              }}
            />
          )}

          <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>STUDY ACTIONS</Text>
          <ListRow
            icon="bar-chart-outline"
            title="Create poll"
            subtitle="Vote on topics, session times, or revisions"
            onPress={() => {
              setAttachOpen( false );
              setPollOpen( true );
            }}
          />
          <ListRow
            icon="calendar-outline"
            title="Schedule study event"
            subtitle="Invite participants and add directly to planner"
            onPress={() => {
              setAttachOpen( false );
              router.push( `/events/create?conversationId=${ conversationId ?? '' }` as never );
            }}
          />
          <ListRow
            icon="radio-outline"
            title="Start study room together"
            subtitle="Create a shared timer room and invite this chat"
            onPress={() => {
              setAttachOpen( false );
              router.push( '/rooms/create' as never );
            }}
          />

          <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>SHARE FLASHCARD DECKS & TASKS</Text>
          {myDecks.slice( 0, 3 ).map( ( deck ) => (
            <ListRow
              key={`deck-${ deck.id }`}
              icon="albums-outline"
              title={deck.title}
              subtitle="Share flashcard deck"
              onPress={() =>
                void handleShareResource( 'flashcard_deck', `Flashcard deck: ${ deck.title }`, { deck_id: deck.id } )
              }
            />
          ) )}
          {myTasks.slice( 0, 3 ).map( ( task ) => (
            <ListRow
              key={`task-${ task.id }`}
              icon="checkbox-outline"
              title={task.title}
              subtitle="Share study task"
              onPress={() =>
                void handleShareResource( 'task_share', `Study task: ${ task.title }`, { task_id: task.id } )
              }
            />
          ) )}

          <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>SHARE STUDY PLANS</Text>
          {myPlans.length === 0 ? (
            <Text style={[ styles.headerSub, { color: colors.textSecondary } ]}>
              Create a study plan in Learn → Planner to share it here.
            </Text>
          ) : (
            myPlans.slice( 0, 5 ).map( ( plan ) => (
              <ListRow
                key={plan.id}
                icon="map-outline"
                title={plan.title}
                subtitle="Share study plan link"
                onPress={() =>
                  void handleShareResource( 'study_plan', `Study plan: ${ plan.title }`, { plan_id: plan.id } )
                }
              />
            ) )
          )}
        </View>
      </BottomSheet>

      {/* Distinct 7ask Chat Studio Bento Options Sheet (not WhatsApp list menu) */}
      <BottomSheet
        visible={optionsOpen}
        onClose={() => setOptionsOpen( false )}
        title={`${ conv?.title || 'Chat' } · Studio`}
      >
        <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
          <View style={styles.studioBannerRow}>
            <Avatar name={conv?.title || 'Chat'} uri={conv?.avatar_url} size={42} />
            <View style={{ flex: 1 }}>
              <Text style={[ styles.headerTitle, { color: colors.text } ]} numberOfLines={1}>
                {conv?.title || 'Conversation'}
              </Text>
              <Text style={[ styles.headerSub, { color: colors.textSecondary } ]}>
                {conv?.kind === 'group' ? 'Study Circle Workspace' : 'Private Study Thread'}
              </Text>
            </View>
          </View>

          <View style={styles.bentoGrid}>
            <TouchableOpacity
              onPress={() => {
                setOptionsOpen( false );
                setPersonalizeOpen( true );
              }}
              style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: activeAccent } ]}
            >
              <Ionicons name="color-palette-outline" size={22} color={activeAccent} />
              <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Background &amp; Theme</Text>
              <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Canvas &amp; density</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setOptionsOpen( false );
                setResourcesOpen( true );
              }}
              style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
            >
              <Ionicons name="folder-open-outline" size={22} color={colors.accent} />
              <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Shared Vault</Text>
              <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Files, decks &amp; links</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setOptionsOpen( false );
                setConvSearchOpen( true );
              }}
              style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
            >
              <Ionicons name="search-outline" size={22} color={colors.text} />
              <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Search Chat</Text>
              <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Messages &amp; dates</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setOptionsOpen( false );
                router.push( `/events/create?conversationId=${ conversationId ?? '' }` as never );
              }}
              style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
            >
              <Ionicons name="calendar-outline" size={22} color={colors.accent} />
              <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Study Session</Text>
              <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Schedule together</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={async () => {
                setOptionsOpen( false );
                if ( conv ) {
                  await messagingRepository.updateConversationPref( conv.conversation_id, userId, { is_muted: !conv.is_muted } );
                  await loadInbox( userId, 'all', undefined, true );
                }
              }}
              style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
            >
              <Ionicons name={conv?.is_muted ? 'volume-high-outline' : 'volume-mute-outline'} size={22} color={colors.text} />
              <Text style={[ styles.bentoLabel, { color: colors.text } ]}>
                {conv?.is_muted ? 'Unmute Alerts' : 'Mute Alerts'}
              </Text>
              <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>
                {conv?.is_muted ? 'Currently silenced' : 'Active push alerts'}
              </Text>
            </TouchableOpacity>

            {conv?.kind === 'group' && conv.group_id ? (
              <TouchableOpacity
                onPress={() => {
                  setOptionsOpen( false );
                  router.push( `/groups/${ conv.group_id }` as never );
                }}
                style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <Ionicons name="people-outline" size={22} color={colors.text} />
                <Text style={[ styles.bentoLabel, { color: colors.text } ]}>Circle Hub</Text>
                <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Members &amp; streaks</Text>
              </TouchableOpacity>
            ) : conv?.kind === 'direct' && conv.peer_id ? (
              <TouchableOpacity
                onPress={() => {
                  setOptionsOpen( false );
                  Alert.alert( `Block ${ conv.title }?`, 'You will stop receiving messages from this user.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Block',
                      style: 'destructive',
                      onPress: () => {
                        void socialProfileRepository.blockUser( conv.peer_id!, userId ).then( () => {
                          router.back();
                        } );
                      },
                    },
                  ] );
                }}
                style={[ styles.bentoTileLarge, { backgroundColor: colors.surfaceSecondary, borderColor: colors.danger } ]}
              >
                <Ionicons name="ban-outline" size={22} color={colors.danger} />
                <Text style={[ styles.bentoLabel, { color: colors.danger } ]}>Block Contact</Text>
                <Text style={[ styles.bentoSub, { color: colors.textSecondary } ]}>Safety &amp; privacy</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {conv?.kind === 'group' && ( conv.role === 'owner' || conv.role === 'admin' ) && (
            <Button
              title={conv.announcement_only ? 'Allow all members to message' : 'Switch to announcement-only mode'}
              size="sm"
              variant="outline"
              onPress={async () => {
                setOptionsOpen( false );
                await supabase
                  .from( 'conversations' )
                  .update( { announcement_only: !conv.announcement_only } )
                  .eq( 'id', conv.conversation_id );
                await loadInbox( userId, 'all', undefined, true );
              }}
            />
          )}
        </View>
      </BottomSheet>

      <EmojiPickerSheet
        visible={emojiOpen}
        onClose={() => {
          setEmojiOpen( false );
          setReactionTargetMsg( null );
        }}
        onSelect={( emoji ) => {
          if ( reactionTargetMsg && conversationId ) {
            void toggleReaction( userId, conversationId, reactionTargetMsg.id, emoji );
            setReactionTargetMsg( null );
          } else {
            setDraft( ( prev ) => `${ prev }${ emoji }` );
          }
        }}
      />

      {conversationId && (
        <ConversationToolsModals
          userId={userId}
          conversationId={conversationId}
          messages={messages}
          pollOpen={pollOpen}
          onClosePoll={() => setPollOpen( false )}
          onPollCreated={async ( poll: ChatPollRecord ) => {
            await sendMessage( {
              userId,
              senderName: user?.display_name ?? null,
              conversationId,
              content: poll.question,
              messageType: 'poll',
              metadata: {
                poll_id: poll.id,
                options: poll.options,
                allow_multiple: poll.allow_multiple,
                is_anonymous: poll.is_anonymous,
                expires_at: poll.expires_at,
              },
            } );
          }}
          searchOpen={convSearchOpen}
          onCloseSearch={() => setConvSearchOpen( false )}
          resourcesOpen={resourcesOpen}
          onCloseResources={() => setResourcesOpen( false )}
          personalizeOpen={personalizeOpen}
          onClosePersonalize={() => setPersonalizeOpen( false )}
          onOpenResource={( m ) => {
            if ( m.message_type === 'room_invite' && typeof m.metadata?.room_id === 'string' ) {
              router.push( `/rooms/${ m.metadata.room_id }` as never );
            } else if ( m.message_type === 'study_plan' || m.message_type === 'task_share' ) {
              router.push( '/planner/shared' as never );
            } else if ( m.message_type === 'flashcard_deck' ) {
              router.push( '/(tabs)/subjects' as never );
            } else if ( m.message_type === 'journal' && typeof m.metadata?.journal_id === 'string' ) {
              router.push( `/journal/shared?id=${ m.metadata.journal_id }` as never );
            }
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    minHeight: 58,
    borderBottomWidth: 1,
    gap: 4,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerProfileBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  headerSub: { fontSize: Typography.fontSize.xs },
  pinnedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  pinnedText: { fontSize: Typography.fontSize.xs, fontWeight: '600', flex: 1 },
  listContent: { padding: Spacing.md, gap: Spacing.xs, flexGrow: 1 },
  loadOlderBtn: { alignSelf: 'center', paddingVertical: 8 },
  loadOlderText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  dateSepWrap: { alignItems: 'center', marginVertical: Spacing.xs },
  dateSepPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: BorderRadius.full },
  dateSepText: { fontSize: 11, fontWeight: '600' },
  msgRow: { flexDirection: 'row', maxWidth: '84%' },
  msgRowMine: { alignSelf: 'flex-end' },
  bubble: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    gap: 4,
    minWidth: 100,
  },
  senderLabel: { fontSize: 11, fontWeight: '700' },
  replyQuote: { borderLeftWidth: 2, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  replySender: { fontSize: 11, fontWeight: '700' },
  replySnippet: { fontSize: 11 },
  forwardedTag: { fontSize: 10, fontStyle: 'italic' },
  attachImage: { width: 220, height: 150, borderRadius: BorderRadius.md },
  docBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: BorderRadius.md },
  docName: { fontSize: Typography.fontSize.xs, fontWeight: '600', flexShrink: 1 },
  resourcePill: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: BorderRadius.md },
  resourceLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  msgText: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  msgFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  timeText: { fontSize: 10 },
  deliveryText: { fontSize: 10, fontWeight: '600' },
  receiptWrap: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  seenChip: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  typingStreamPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.xs,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    gap: 5,
  },
  typingDot: { width: 6, height: 6, borderRadius: 3 },
  typingStreamText: { fontSize: 11, fontWeight: '600', marginLeft: 2 },
  replyAccentBar: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  reactionDeckRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  moreEmojiBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  bentoTile: {
    width: '31.5%',
    minHeight: 72,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    gap: 6,
  },
  bentoTileLarge: {
    width: '48.5%',
    minHeight: 86,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: Spacing.sm,
    gap: 4,
    justifyContent: 'center',
  },
  bentoLabel: { fontSize: 12, fontWeight: '700' },
  bentoSub: { fontSize: 11 },
  studioBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingBottom: 4,
  },
  mentionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, padding: Spacing.xs, borderTopWidth: 1 },
  mentionPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: BorderRadius.full },
  mentionText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: Spacing.sm,
  },
  requestBar: {
    padding: Spacing.md,
    borderTopWidth: 1,
    gap: Spacing.sm,
  },
  requestNotice: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  requestBtns: { flexDirection: 'row', gap: Spacing.sm },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xs,
    borderTopWidth: 1,
    gap: 4,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 116,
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
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4, marginTop: Spacing.xs },
} );
