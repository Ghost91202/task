import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListRow';
import { SearchInput } from '../../components/ui/SearchInput';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { useToastStore } from '../../components/ui/Toast';
import { StudyStatusSheet } from '../../components/social/StudyStatusSheet';
import { communityRepository } from '../../repositories/communityRepository';
import { messagingRepository } from '../../repositories/messagingRepository';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Alert } from '../../utils/appAlert';
import { Typography } from '../../theme/typography';
import type { ConversationSummary, InboxFilter, VisibleStudyStatus } from '../../types/messaging';
import type { ConnectionSummary, StudyGroup, UserSearchResult } from '../../types/social';

function formatCompactTimestamp( iso?: string | null ): string {
  if ( !iso ) return '';
  const diffMs = Date.now() - Date.parse( iso );
  if ( !Number.isFinite( diffMs ) || diffMs < 60_000 ) return 'Now';
  const mins = Math.floor( diffMs / 60_000 );
  if ( mins < 60 ) return `${ mins }m`;
  const hours = Math.floor( mins / 60 );
  if ( hours < 24 ) return `${ hours }h`;
  const days = Math.floor( hours / 24 );
  if ( days < 7 ) return `${ days }d`;
  return new Date( iso ).toLocaleDateString( undefined, { month: 'short', day: 'numeric' } );
}

export default function MessagesInboxScreen() {
  const { tab: initialTab } = useLocalSearchParams<{ tab?: InboxFilter }>();
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const {
    conversations,
    pendingRequestCount,
    inboxLoading,
    loadInbox,
    markRead,
    markUnread,
  } = useMessagingStore();

  const userId = user?.id ?? '';
  const [ filter, setFilter ] = useState<InboxFilter>( initialTab ?? 'all' );
  const [ searchQuery, setSearchQuery ] = useState( '' );
  const [ refreshing, setRefreshing ] = useState( false );
  const [ actionTarget, setActionTarget ] = useState<ConversationSummary | null>( null );
  const [ newChatOpen, setNewChatOpen ] = useState( false );
  const [ peerSearch, setPeerSearch ] = useState( '' );
  const [ connections, setConnections ] = useState<ConnectionSummary[]>( [] );
  const [ myGroups, setMyGroups ] = useState<StudyGroup[]>( [] );
  const [ searchResults, setSearchResults ] = useState<UserSearchResult[]>( [] );
  const [ busyConvId, setBusyConvId ] = useState<string | null>( null );
  const [ myStatus, setMyStatus ] = useState<VisibleStudyStatus | null>( null );
  const [ statusSheetOpen, setStatusSheetOpen ] = useState( false );

  useFocusEffect(
    useCallback( () => {
      if ( !isGuest && userId ) {
        void loadInbox( userId, 'all', undefined, false );
        void socialExtensionRepository.getVisibleStudyStatus( userId ).then( setMyStatus ).catch( () => { } );
      }
    }, [ isGuest, loadInbox, userId ] )
  );

  useEffect( () => {
    if ( !newChatOpen || !userId || isGuest ) return;
    void Promise.all( [
      socialProfileRepository.getConnectionsOverview( userId ).then( ( ov ) => {
        const merged = new Map<string, ConnectionSummary>();
        for ( const c of [ ...ov.friends, ...ov.following ] ) merged.set( c.id, c );
        setConnections( Array.from( merged.values() ) );
      } ),
      communityRepository.getMyGroups( userId ).then( setMyGroups ),
    ] ).catch( () => { } );
  }, [ isGuest, newChatOpen, userId ] );

  useEffect( () => {
    if ( !newChatOpen || !userId || !peerSearch.trim() ) {
      return;
    }
    const timer = setTimeout( () => {
      void socialProfileRepository
        .searchUsers( peerSearch, userId )
        .then( setSearchResults )
        .catch( () => setSearchResults( [] ) );
    }, 240 );
    return () => clearTimeout( timer );
  }, [ newChatOpen, peerSearch, userId ] );

  const visibleSearchResults = peerSearch.trim() ? searchResults : [];

  const handleRefresh = async () => {
    if ( !userId || isGuest ) return;
    setRefreshing( true );
    await loadInbox( userId, 'all', undefined, true );
    setRefreshing( false );
  };

  const visibleConversations = useMemo( () => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter( ( item ) => {
      if ( filter === 'requests' && item.membership_status !== 'pending_request' ) return false;
      if ( filter !== 'requests' && ( item.membership_status !== 'active' || item.is_archived ) ) return false;
      if ( filter === 'unread' && item.unread_count <= 0 ) return false;
      if ( filter === 'friends' && ( item.kind !== 'direct' || !item.is_friend ) ) return false;
      if ( filter === 'groups' && item.kind !== 'group' ) return false;
      if ( q ) {
        return (
          item.title.toLowerCase().includes( q ) ||
          ( item.peer_username || '' ).toLowerCase().includes( q ) ||
          ( item.last_message_preview || '' ).toLowerCase().includes( q )
        );
      }
      return true;
    } );
  }, [ conversations, filter, searchQuery ] );

  const startDirectChat = async ( targetUserId: string ) => {
    try {
      const { conversationId, status } = await messagingRepository.startOrGetDirectConversation( targetUserId );
      setNewChatOpen( false );
      await loadInbox( userId, 'all', undefined, true );
      if ( status === 'pending_request' ) {
        useToastStore.getState().show( 'Message request created. Recipient can accept or decline.', 'info' );
      }
      router.push( `/messages/${ conversationId }` as never );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to start conversation.', 'error' );
    }
  };

  const openGroupChat = async ( groupId: string ) => {
    try {
      const conversationId = await messagingRepository.ensureGroupConversation( groupId );
      setNewChatOpen( false );
      await loadInbox( userId, 'all', undefined, true );
      router.push( `/messages/${ conversationId }` as never );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to open group chat.', 'error' );
    }
  };

  const handleRequestAction = async ( item: ConversationSummary, action: 'accept' | 'decline' | 'block' ) => {
    if ( !item.request_id ) return;
    setBusyConvId( item.conversation_id );
    try {
      await messagingRepository.respondMessageRequest( item.request_id, action );
      await loadInbox( userId, 'all', undefined, true );
      if ( action === 'accept' ) {
        useToastStore.getState().show( 'Message request accepted.', 'success' );
        router.push( `/messages/${ item.conversation_id }` as never );
      } else if ( action === 'block' ) {
        useToastStore.getState().show( 'Sender blocked.', 'info' );
      } else {
        useToastStore.getState().show( 'Message request declined.', 'info' );
      }
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to update request.', 'error' );
    } finally {
      setBusyConvId( null );
    }
  };

  if ( isGuest || !userId ) {
    return (
      <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={[ styles.title, { color: colors.text } ]}>Messages</Text>
          <View style={{ width: TouchTarget.minimum }} />
        </View>
        <View style={styles.center}>
          <View style={{alignSelf:'center',marginBottom:12}}>
            <View style={{backgroundColor:colors.accentLight,borderRadius:28,padding:24}}>
              <Ionicons name="chatbubbles-outline" size={52} color={colors.accent}/>
            </View>
            <View style={{position:'absolute',right:-9,bottom:-9,borderRadius:18,backgroundColor:colors.surface,padding:7}}>
              <Ionicons name="lock-closed" size={20} color={colors.success}/>
            </View>
          </View>
          <EmptyState
            icon=""
            title="Sign in to message study partners"
            description="Start a private conversation or find a study group. You can choose who can message you in Privacy & safety."
            actionLabel="Sign In / Create Account"
            onAction={() => router.push( '/(auth)/login' )}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      {/* Compact Chats Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => ( router.canGoBack() ? router.back() : router.replace( '/(tabs)/community' ) )}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[ styles.circleAction, { backgroundColor: colors.surface } ]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.title, { color: colors.text } ]}>Chats</Text>
        <TouchableOpacity
          onPress={() => setStatusSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Set study status"
          style={[ styles.circleAction, { backgroundColor: colors.surface } ]}
        >
          <Ionicons name="sparkles-outline" size={17} color={myStatus ? colors.accent : colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setNewChatOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="New conversation"
          style={[ styles.circleAction, { backgroundColor: colors.accent } ]}
        >
          <Ionicons name="add" size={20} color={colors.onAccent} />
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <SearchInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search chats, friends, groups…"
        />
      </View>

      <View style={{ paddingBottom: Spacing.xs }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: 8 }}
        >
          {( [
            { id: 'all', label: 'All' },
            { id: 'unread', label: 'Unread' },
            { id: 'friends', label: 'Friends' },
            { id: 'groups', label: 'Groups' },
            { id: 'requests', label: pendingRequestCount > 0 ? `Requests (${ pendingRequestCount })` : 'Requests' },
          ] as { id: InboxFilter; label: string }[] ).map( ( tab ) => {
            const active = filter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setFilter( tab.id )}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: BorderRadius.full,
                  backgroundColor: active ? colors.accent : colors.surface,
                }}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: active ? '700' : '600',
                    color: active ? colors.onAccent : colors.textSecondary,
                  }}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          } )}
        </ScrollView>
      </View>

      <FlatList
        data={visibleConversations}
        keyExtractor={( item ) => item.conversation_id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.accent} />}
        contentContainerStyle={visibleConversations.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <EmptyState
            icon={filter === 'requests' ? '📩' : '💬'}
            title={
              inboxLoading
                ? 'Loading messages…'
                : filter === 'requests'
                  ? 'No pending message requests'
                  : filter === 'unread'
                    ? 'All caught up'
                    : 'No conversations yet'
            }
            description={
              filter === 'requests'
                ? 'Incoming message requests from non-connections will appear here for your approval.'
                : 'Start a direct message with a study friend or open one of your group chats.'
            }
            actionLabel={filter === 'all' ? 'New message' : undefined}
            onAction={filter === 'all' ? () => setNewChatOpen( true ) : undefined}
          />
        }
        renderItem={( { item } ) => {
          const isRequest = item.membership_status === 'pending_request';
          const previewText = item.has_draft
            ? `Draft: ${ item.draft_preview }`
            : item.last_message_preview || ( item.kind === 'group' ? 'Group study chat' : 'Say hello' );

          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => router.push( `/messages/${ item.conversation_id }` as never )}
              onLongPress={() => setActionTarget( item )}
              style={[ styles.row, { borderBottomColor: colors.borderSubtle } ]}
            >
              <Avatar
                name={item.title}
                uri={item.avatar_url}
                size={46}
              />

              <View style={styles.rowCenter}>
                <View style={styles.nameLine}>
                  <Text style={[ styles.convName, { color: colors.text } ]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {Boolean( item.peer_online_state ) && (
                    <View style={[ styles.onlineDot, { backgroundColor: colors.accent } ]} />
                  )}
                  {item.is_pinned && (
                    <Ionicons name="pin" size={13} color={colors.textTertiary} />
                  )}
                  {item.is_muted && (
                    <Ionicons name="volume-mute-outline" size={13} color={colors.textTertiary} />
                  )}
                </View>

                <Text
                  style={[
                    styles.preview,
                    { color: item.has_draft ? colors.accent : item.unread_count > 0 ? colors.text : colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {previewText}
                </Text>

                {isRequest && item.request_id && (
                  <View style={styles.requestActions}>
                    <Button
                      title="Accept"
                      size="sm"
                      loading={busyConvId === item.conversation_id}
                      onPress={() => void handleRequestAction( item, 'accept' )}
                    />
                    <Button
                      title="Decline"
                      size="sm"
                      variant="outline"
                      onPress={() => void handleRequestAction( item, 'decline' )}
                    />
                    <Button
                      title="Block"
                      size="sm"
                      variant="ghost"
                      onPress={() => void handleRequestAction( item, 'block' )}
                    />
                  </View>
                )}
              </View>

              <View style={styles.rowRight}>
                <Text style={[ styles.timestamp, { color: item.unread_count > 0 ? colors.accent : colors.textTertiary } ]}>
                  {formatCompactTimestamp( item.last_message_at )}
                </Text>
                {item.unread_count > 0 && (
                  <View style={[ styles.unreadPill, { backgroundColor: colors.accent } ]}>
                    <Text style={[ styles.unreadText, { color: colors.onAccent } ]}>
                      {item.unread_count > 99 ? '99+' : item.unread_count}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Contextual Long-Press Actions Sheet */}
      <BottomSheet
        visible={Boolean( actionTarget )}
        onClose={() => setActionTarget( null )}
        title={actionTarget?.title ?? 'Conversation options'}
      >
        {actionTarget && (
          <View style={{ paddingBottom: Spacing.md }}>
            <ListRow
              icon={actionTarget.is_pinned ? 'pin-outline' : 'pin'}
              title={actionTarget.is_pinned ? 'Unpin conversation' : 'Pin conversation'}
              onPress={async () => {
                const t = actionTarget;
                setActionTarget( null );
                await messagingRepository.updateConversationPref( t.conversation_id, userId, { is_pinned: !t.is_pinned } );
                await loadInbox( userId, 'all', undefined, true );
              }}
            />
            <ListRow
              icon={actionTarget.is_muted ? 'volume-high-outline' : 'volume-mute-outline'}
              title={actionTarget.is_muted ? 'Unmute notifications' : 'Mute conversation'}
              onPress={async () => {
                const t = actionTarget;
                setActionTarget( null );
                await messagingRepository.updateConversationPref( t.conversation_id, userId, { is_muted: !t.is_muted } );
                await loadInbox( userId, 'all', undefined, true );
              }}
            />
            <ListRow
              icon={actionTarget.unread_count > 0 ? 'checkmark-done-outline' : 'mail-unread-outline'}
              title={actionTarget.unread_count > 0 ? 'Mark as read' : 'Mark as unread'}
              onPress={async () => {
                const t = actionTarget;
                setActionTarget( null );
                if ( t.unread_count > 0 ) await markRead( userId, t.conversation_id, t.last_message_id );
                else await markUnread( userId, t.conversation_id );
              }}
            />
            <ListRow
              icon="archive-outline"
              title="Archive conversation"
              onPress={async () => {
                const t = actionTarget;
                setActionTarget( null );
                await messagingRepository.updateConversationPref( t.conversation_id, userId, { is_archived: true } );
                await loadInbox( userId, 'all', undefined, true );
              }}
            />
            <ListRow
              icon="trash-outline"
              title="Clear local message history"
              onPress={() => {
                const t = actionTarget;
                setActionTarget( null );
                Alert.alert( 'Clear conversation history?', 'Removes local and prior history from your inbox view.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Clear',
                    style: 'destructive',
                    onPress: () => {
                      void messagingRepository.clearLocalConversationHistory( userId, t.conversation_id ).then( () => {
                        void loadInbox( userId, 'all', undefined, true );
                      } );
                    },
                  },
                ] );
              }}
            />
            {actionTarget.kind === 'direct' && actionTarget.peer_id && (
              <ListRow
                icon="ban-outline"
                title="Block user"
                onPress={() => {
                  const t = actionTarget;
                  setActionTarget( null );
                  Alert.alert( `Block ${ t.title }?`, 'They will no longer be able to message or follow you.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Block',
                      style: 'destructive',
                      onPress: () => {
                        void socialProfileRepository.blockUser( t.peer_id!, userId ).then( () => {
                          useToastStore.getState().show( 'User blocked.', 'info' );
                          void loadInbox( userId, 'all', undefined, true );
                        } );
                      },
                    },
                  ] );
                }}
              />
            )}
            <ListRow
              icon="flag-outline"
              title="Report conversation"
              showDivider={false}
              onPress={async () => {
                const t = actionTarget;
                setActionTarget( null );
                await communityRepository.reportContent( {
                  reporterId: userId,
                  targetType: t.kind === 'group' ? 'group' : 'profile',
                  targetId: t.group_id || t.peer_id || t.conversation_id,
                  reason: 'harassment',
                  details: `Reported conversation ${ t.conversation_id }`,
                } );
                useToastStore.getState().show( 'Conversation reported for safety review.', 'info' );
              }}
            />
          </View>
        )}
      </BottomSheet>

      {/* New Conversation Sheet */}
      <BottomSheet
        visible={newChatOpen}
        onClose={() => setNewChatOpen( false )}
        title="New message"
      >
        <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
          <SearchInput
            value={peerSearch}
            onChangeText={setPeerSearch}
            placeholder="Search @username or study friend…"
          />

          {visibleSearchResults.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>SEARCH RESULTS</Text>
              {visibleSearchResults.map( ( u ) => (
                <ListRow
                  key={u.id}
                  title={u.display_name || `@${ u.username }`}
                  subtitle={`@${ u.username }${ u.is_friend ? ' · Friend' : '' }`}
                  left={<Avatar name={u.display_name || u.username} uri={u.avatar_url} size={34} />}
                  onPress={() => void startDirectChat( u.id )}
                />
              ) )}
            </View>
          )}

          {!peerSearch.trim() && connections.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>FRIENDS &amp; FOLLOWING</Text>
              {connections.slice( 0, 8 ).map( ( c ) => (
                <ListRow
                  key={c.id}
                  title={c.display_name || ( c.username ? `@${ c.username }` : 'Study friend' )}
                  subtitle={c.username ? `@${ c.username }` : undefined}
                  left={<Avatar name={c.display_name || c.username || 'F'} uri={c.avatar_url} size={34} />}
                  onPress={() => void startDirectChat( c.id )}
                />
              ) )}
            </View>
          )}

          {!peerSearch.trim() && myGroups.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={[ styles.sectionLabel, { color: colors.textTertiary } ]}>YOUR STUDY GROUPS</Text>
              {myGroups.map( ( g ) => (
                <ListRow
                  key={g.id}
                  icon="people-outline"
                  title={g.name}
                  subtitle={`Group chat · ${ g.my_role ?? 'member' }`}
                  onPress={() => void openGroupChat( g.id )}
                />
              ) )}
            </View>
          )}
        </View>
      </BottomSheet>

      <StudyStatusSheet
        visible={statusSheetOpen}
        userId={userId}
        initialStatus={myStatus}
        onClose={() => setStatusSheetOpen( false )}
        onUpdated={setMyStatus}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.xl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    minHeight: 58,
    gap: 4,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: Typography.fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  searchWrap: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xs },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: Spacing.md,
    marginVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusStripText: { flex: 1, fontSize: Typography.fontSize.xs, fontWeight: '500' },
  statusAction: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  listContent: { paddingBottom: Spacing[ '4xl' ] },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    gap: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowCenter: { flex: 1, gap: 3 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  convName: { fontSize: Typography.fontSize.base, fontWeight: '700', flexShrink: 1 },
  onlineDot: { width: 7, height: 7, borderRadius: 4 },
  preview: { fontSize: Typography.fontSize.sm },
  rowRight: { alignItems: 'flex-end', gap: 6, minWidth: 44 },
  timestamp: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { fontSize: 11, fontWeight: '800' },
  requestActions: { flexDirection: 'row', gap: Spacing.xs, marginTop: 6 },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4, marginTop: Spacing.xs },
} );
