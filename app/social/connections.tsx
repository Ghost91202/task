import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { SearchInput } from '../../components/ui/SearchInput';
import { useToastStore } from '../../components/ui/Toast';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { ConnectionSummary, PendingSocialRequest, StudyBuddyMatch, UserSearchResult } from '../../types/social';

type ConnTab = 'discover' | 'buddies' | 'friends' | 'followers' | 'following' | 'requests' | 'blocked';

export default function ConnectionsScreen() {
  const { tab: initialTab } = useLocalSearchParams<{ tab?: ConnTab }>();
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ activeTab, setActiveTab ] = useState<ConnTab>( initialTab ?? 'discover' );
  const [ search, setSearch ] = useState( '' );
  const [ listFilter, setListFilter ] = useState( '' );
  const [ searchResults, setSearchResults ] = useState<UserSearchResult[]>( [] );
  const [ followers, setFollowers ] = useState<ConnectionSummary[]>( [] );
  const [ following, setFollowing ] = useState<ConnectionSummary[]>( [] );
  const [ friends, setFriends ] = useState<ConnectionSummary[]>( [] );
  const [ followReqs, setFollowReqs ] = useState<PendingSocialRequest[]>( [] );
  const [ friendReqs, setFriendReqs ] = useState<PendingSocialRequest[]>( [] );
  const [ blocked, setBlocked ] = useState<ConnectionSummary[]>( [] );
  const [ buddies, setBuddies ] = useState<StudyBuddyMatch[]>( [] );

  const [ buddyStatus, setBuddyStatus ] = useState<'loading' | 'ready' | 'error'>( 'loading' );
  useFocusEffect( useCallback( () => {
    if ( activeTab !== 'buddies' || isGuest || !user?.id ) return;
    let current = true;
    setBuddyStatus( 'loading' );
    setBuddies( [] );
    void socialProfileRepository.getStudyBuddyMatches( user.id ).then( matches => {
      if ( current ) {
        setBuddies( matches );
        setBuddyStatus( 'ready' );
      }
    } ).catch( () => { if ( current ) setBuddyStatus( 'error' ); } );
    return () => { current = false; };
  }, [ activeTab, user, isGuest ] ) );

  const loadAll = useCallback( async () => {
    if ( isGuest || !user?.id ) return;
    try {
      const overview = await socialProfileRepository.getConnectionsOverview( user.id );
      setFollowers( overview.followers );
      setFollowing( overview.following );
      setFriends( overview.friends );
      setFollowReqs( overview.followRequests );
      setFriendReqs( overview.friendRequests );
      setBlocked( overview.blocked );
    } catch ( error ) {
      console.error( '[Connections] Load error:', error );
    }
  }, [ isGuest, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadAll();
    }, [ loadAll ] )
  );

  useEffect( () => {
    if ( isGuest || search.trim().length < 2 ) return;
    let active = true;
    const timer = setTimeout( () => {
      void socialProfileRepository
        .searchUsers( search )
        .then( ( list ) => {
          if ( active ) setSearchResults( list );
        } )
        .catch( () => { } );
    }, 320 );
    return () => {
      active = false;
      clearTimeout( timer );
    };
  }, [ isGuest, search ] );

  const renderPersonRow = ( person: ConnectionSummary, rightAction?: React.ReactNode ) => (
    <Card key={person.id} variant="outlined" style={styles.personCard}>
      <TouchableOpacity
        onPress={() => router.push( `/profile/public?userId=${ person.id }` as never )}
        accessibilityRole="button"
        style={styles.personLeft}
      >
        <View style={[ styles.avatar, { backgroundColor: colors.accentLight } ]}>
          <Text style={[ styles.avatarText, { color: colors.accent } ]}>
            {( person.display_name || person.username || 'S' ).charAt( 0 ).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[ styles.name, { color: colors.text } ]} numberOfLines={1}>
            {person.display_name || ( person.username ? `@${ person.username }` : '7ask Member' )}
          </Text>
          {person.username ? (
            <Text style={[ styles.handle, { color: colors.textSecondary } ]} numberOfLines={1}>
              @{person.username}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
      {rightAction}
    </Card>
  );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Social Connections</Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {isGuest || !user?.id ? (
          <EmptyState
            icon="🤝"
            title="Sign In to Connect"
            description="Create an account to search study partners by @username, follow peers, or manage friend requests."
            actionLabel="Sign In"
            onAction={() => router.push( '/(auth)/login' )}
          />
        ) : (
          <>
            <Text style={{ fontSize: Typography.fontSize.xs, color: colors.textSecondary, lineHeight: 17 }}>
              Following shares public study updates (one-way). Friends are mutual connections who can invite each other to private study rooms and shared plans.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
              {( [
                { id: 'discover', label: 'Find Users' },
                { id: 'buddies', label: `Study Buddies (${ buddies.length })` },
                { id: 'friends', label: `Friends (${ friends.length })` },
                { id: 'followers', label: `Followers (${ followers.length })` },
                { id: 'following', label: `Following (${ following.length })` },
                { id: 'requests', label: `Requests (${ followReqs.length + friendReqs.length })` },
                { id: 'blocked', label: `Blocked (${ blocked.length })` },
              ] as const ).map( ( item ) => (
                <Chip
                  key={item.id}
                  label={item.label}
                  selected={activeTab === item.id}
                  onPress={() => setActiveTab( item.id )}
                />
              ) )}
            </ScrollView>

            {activeTab === 'discover' && (
              <>
                <SearchInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search by @username or name…"
                  accessibilityLabel="Search users"
                />
                {search.trim().length < 2 ? (
                  <EmptyState
                    icon="🔎"
                    title="Find Study Partners"
                    description="Type at least 2 characters of a username or display name."
                  />
                ) : searchResults.length === 0 ? (
                  <EmptyState icon="🫥" title="No Discoverable Users Found" description="No matching public profiles were found." />
                ) : (
                  searchResults.map( ( u ) =>
                    renderPersonRow(
                      u,
                      <Button
                        title={u.is_following ? 'View' : 'Follow'}
                        size="sm"
                        variant={u.is_following ? 'outline' : 'primary'}
                        onPress={async () => {
                          if ( u.is_following ) {
                            router.push( `/profile/public?userId=${ u.id }` as never );
                            return;
                          }
                          await socialProfileRepository.followOrRequest( u.id );
                          useToastStore.getState().show( 'Updated follow request.', 'success' );
                          void loadAll();
                        }}
                      />
                    )
                  )
                )}
              </>
            )}

            {activeTab === 'buddies' && (
              buddyStatus !== 'ready' ? (
                <Text style={{ color: colors.textSecondary }}>
                  {buddyStatus === 'loading' ? 'Finding study buddies…' : 'Study Buddy discovery is unavailable. Try again later.'}
                </Text>
              ) : buddies.length === 0 ? (
                <EmptyState
                  icon="🤝"
                  title="No Discoverable Study Buddies Yet"
                  description="Enable Study Buddy discovery and add your study interests in Edit Profile to find a match."
                  actionLabel="Edit Study Interests"
                  onAction={() => router.push( '/profile/edit' as never )}
                />
              ) : (
                buddies.map( ( b ) =>
                  renderPersonRow(
                    b,
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      {b.match_reasons && b.match_reasons.length > 0 ? (
                        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                          {b.match_reasons[ 0 ]}
                        </Text>
                      ) : b.sharedInterests.length > 0 ? (
                        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                          {b.sharedInterests.slice( 0, 2 ).join( ' · ' )}
                        </Text>
                      ) : null}
                      {b.study_preferences?.availability ? (
                        <Text style={{ color: colors.textSecondary, fontSize: 10 }}>
                          {b.study_preferences.availability}
                          {b.study_preferences.session_minutes ? ` · ${ b.study_preferences.session_minutes }m` : ''}
                        </Text>
                      ) : null}
                      <Button
                        title="Invite / View"
                        size="sm"
                        variant="outline"
                        onPress={() => router.push( `/profile/public?userId=${ b.id }` as never )}
                      />
                    </View>
                  )
                )
              )
            )}

            {( activeTab === 'friends' || activeTab === 'followers' || activeTab === 'following' || activeTab === 'blocked' ) && (
              <SearchInput
                value={listFilter}
                onChangeText={setListFilter}
                placeholder={`Filter ${ activeTab } by name or @username…`}
              />
            )}

            {activeTab === 'friends' && (
              friends.length === 0
                ? <EmptyState icon="🧑‍🤝‍🧑" title="No Friends Yet" description="Send a friend request from any discoverable profile." />
                : friends
                  .filter( ( p ) => {
                    const q = listFilter.trim().toLowerCase();
                    return !q || ( p.display_name || '' ).toLowerCase().includes( q ) || ( p.username || '' ).toLowerCase().includes( q );
                  } )
                  .map( ( p ) =>
                    renderPersonRow(
                      p,
                      <Button
                        title="Remove"
                        size="sm"
                        variant="outline"
                        onPress={async () => {
                          await socialProfileRepository.removeFriend( user.id, p.id );
                          void loadAll();
                        }}
                      />
                    )
                  )
            )}

            {activeTab === 'followers' && (
              followers.length === 0
                ? <EmptyState icon="🌱" title="No Followers Yet" description="Enable a public profile or share study posts to connect." />
                : followers
                  .filter( ( p ) => {
                    const q = listFilter.trim().toLowerCase();
                    return !q || ( p.display_name || '' ).toLowerCase().includes( q ) || ( p.username || '' ).toLowerCase().includes( q );
                  } )
                  .map( ( p ) => renderPersonRow( p ) )
            )}

            {activeTab === 'following' && (
              following.length === 0
                ? <EmptyState icon="🧭" title="Not Following Anyone" description="Search for study partners under Find Users." />
                : following
                  .filter( ( p ) => {
                    const q = listFilter.trim().toLowerCase();
                    return !q || ( p.display_name || '' ).toLowerCase().includes( q ) || ( p.username || '' ).toLowerCase().includes( q );
                  } )
                  .map( ( p ) =>
                    renderPersonRow(
                      p,
                      <Button
                        title="Unfollow"
                        size="sm"
                        variant="outline"
                        onPress={async () => {
                          await socialProfileRepository.unfollow( user.id, p.id );
                          void loadAll();
                        }}
                      />
                    )
                  )
            )}

            {activeTab === 'requests' && (
              followReqs.length + friendReqs.length === 0 ? (
                <EmptyState icon="📬" title="No Pending Requests" description="Incoming follow and friend requests appear here." />
              ) : (
                <>
                  {followReqs.map( ( req ) => (
                    <Card key={`flw-${ req.id }`} variant="outlined" style={styles.reqCard}>
                      <Text style={[ styles.name, { color: colors.text } ]}>
                        Follow request from {req.requester?.display_name || `@${ req.requester?.username || 'user' }`}
                      </Text>
                      <View style={styles.reqActions}>
                        <Button
                          title="Accept"
                          size="sm"
                          onPress={async () => {
                            await socialProfileRepository.respondFollowRequest( req.id, true );
                            void loadAll();
                          }}
                        />
                        <Button
                          title="Decline"
                          size="sm"
                          variant="outline"
                          onPress={async () => {
                            await socialProfileRepository.respondFollowRequest( req.id, false );
                            void loadAll();
                          }}
                        />
                      </View>
                    </Card>
                  ) )}
                  {friendReqs.map( ( req ) => (
                    <Card key={`frd-${ req.id }`} variant="outlined" style={styles.reqCard}>
                      <Text style={[ styles.name, { color: colors.text } ]}>
                        Friend request from {req.requester?.display_name || `@${ req.requester?.username || 'user' }`}
                      </Text>
                      <View style={styles.reqActions}>
                        <Button
                          title="Accept"
                          size="sm"
                          onPress={async () => {
                            await socialProfileRepository.respondFriendRequest( req.id, true );
                            void loadAll();
                          }}
                        />
                        <Button
                          title="Decline"
                          size="sm"
                          variant="outline"
                          onPress={async () => {
                            await socialProfileRepository.respondFriendRequest( req.id, false );
                            void loadAll();
                          }}
                        />
                      </View>
                    </Card>
                  ) )}
                </>
              )
            )}

            {activeTab === 'blocked' && (
              blocked.length === 0
                ? <EmptyState icon="🛡️" title="No Blocked Users" description="Accounts you block cannot view your profile or contact you." />
                : blocked.map( ( p ) =>
                  renderPersonRow(
                    p,
                    <Button
                      title="Unblock"
                      size="sm"
                      variant="outline"
                      onPress={async () => {
                        await socialProfileRepository.unblockUser( user.id, p.id );
                        void loadAll();
                      }}
                    />
                  )
                )
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  tabsRow: { gap: Spacing.xs, paddingVertical: 2 },
  personCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
  personLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  name: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  handle: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  reqCard: { padding: Spacing.md, gap: Spacing.sm },
  reqActions: { flexDirection: 'row', gap: Spacing.sm },
} );
