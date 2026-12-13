import React, { useCallback, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ListRow } from '../../components/ui/ListRow';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { FeedView } from '../../components/community/FeedView';
import { StoriesStrip } from '../../components/community/StoriesStrip';
import { AppErrorBoundary } from '../../components/ui/AppErrorBoundary';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type CommunitySection = 'discover' | 'following' | 'groups';

export default function CommunityScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors, communityDailyLimitMinutes, setCommunityDailyLimit } = useSettingsStore();
  const { unreadCount, refresh: refreshNotifications } = useNotificationStore();
  const totalUnreadMessages = useMessagingStore( s => s.totalUnreadMessages );
  const loadInbox = useMessagingStore( s => s.loadInbox );

  const [ section, setSection ] = useState<CommunitySection>( 'discover' );
  const [ refreshSignal, setRefreshSignal ] = useState( 0 );
  const [ refreshing, setRefreshing ] = useState( false );
  const [ browsedSeconds, setBrowsedSeconds ] = useState( 0 );
  const [ dismissedLimitMinutes, setDismissedLimitMinutes ] = useState<number | null>( null );

  const userId = user?.id ?? null;

  useFocusEffect(
    useCallback( () => {
      if ( !isGuest && userId ) {
        void refreshNotifications( userId );
        void loadInbox( userId, 'all', undefined, false );
      }
      if ( !communityDailyLimitMinutes ) return;
      const interval = setInterval( () => {
        setBrowsedSeconds( ( s ) => s + 5 );
      }, 5000 );
      return () => clearInterval( interval );
    }, [ isGuest, loadInbox, refreshNotifications, userId, communityDailyLimitMinutes ] )
  );

  const limitReached =
    Boolean( communityDailyLimitMinutes ) &&
    dismissedLimitMinutes !== communityDailyLimitMinutes &&
    browsedSeconds >= ( communityDailyLimitMinutes ?? 0 ) * 60;

  const handlePullRefresh = () => {
    setRefreshing( true );
    setRefreshSignal( ( s ) => s + 1 );
    if ( !isGuest && user?.id ) {
      void refreshNotifications( user.id, true );
    }
    setTimeout( () => setRefreshing( false ), 450 );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handlePullRefresh}
            tintColor={colors.accent}
          />
        }
      >
        <View style={styles.header}>
          <Text style={[ styles.title, { color: colors.text } ]}>Community</Text>
          <View style={styles.headerActions}>
            <ExpandableGlobalSearch
              defaultCategory="all"
              placeholder="Search posts, users, rooms, groups…"
            />
            <TouchableOpacity
              onPress={() => router.push( '/messages' as never )}
              accessibilityRole="button"
              accessibilityLabel="Direct and group messages"
              style={styles.iconBtn}
            >
              <Ionicons name="chatbubbles-outline" size={21} color={colors.text} />
              {totalUnreadMessages > 0 && (
                <View style={[ styles.badgeDot, { backgroundColor: colors.accent } ]}>
                  <Text style={[ styles.badgeDotText, { color: colors.onAccent } ]}>
                    {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push( '/notifications' as never )}
              accessibilityRole="button"
              accessibilityLabel="Notifications inbox"
              style={styles.iconBtn}
            >
              <Ionicons name="notifications-outline" size={21} color={colors.text} />
              {unreadCount > 0 && (
                <View style={[ styles.badgeDot, { backgroundColor: colors.danger } ]}>
                  <Text style={styles.badgeDotText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {limitReached ? (
          <Card variant="outlined" style={[ styles.bannerCard, { borderColor: colors.warning, backgroundColor: colors.warningLight } ]}>
            <Text style={[ styles.bannerTitle, { color: colors.text } ]}>
              Community pause ({communityDailyLimitMinutes}m limit reached)
            </Text>
            <Text style={[ styles.bannerBody, { color: colors.textSecondary } ]}>
              Ready to jump back into a focus block?
            </Text>
            <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
              <Button
                title="Return to Focus"
                size="sm"
                onPress={() => router.push( '/(tabs)/timer' )}
              />
              <Button
                title="Dismiss"
                size="sm"
                variant="outline"
                onPress={() => setDismissedLimitMinutes( communityDailyLimitMinutes )}
              />
            </View>
          </Card>
        ) : null}

        {!isGuest && user?.id && !user.username ? (
          <Card variant="flat" style={styles.bannerCard}>
            <Text style={[ styles.bannerTitle, { color: colors.text } ]}>Choose your @username</Text>
            <Text style={[ styles.bannerBody, { color: colors.textSecondary } ]}>
              Set a handle so friends can find your profile, study groups, and shared plans.
            </Text>
            <Button
              title="Claim Username"
              size="sm"
              onPress={() => router.push( '/(auth)/username-setup' as never )}
            />
          </Card>
        ) : null}

        <UnderlineTabs
          options={[
            { id: 'discover', label: 'Discover' },
            { id: 'following', label: 'Following' },
            { id: 'groups', label: 'Groups' },
          ]}
          selectedId={section}
          onSelect={( id ) => setSection( id )}
        />

        {section === 'discover' && (
          <View style={styles.stack}>
            <View style={styles.discoveryRow}>
              <TouchableOpacity
                onPress={() => router.push( '/community/world' as never )}
                accessibilityRole="button"
                style={[
                  styles.discoveryCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[ styles.tileIcon, { backgroundColor: colors.accentLight } ]}>
                  <Ionicons name="globe-outline" size={18} color={colors.accent} />
                </View>
                <Text style={[ styles.discoveryTitle, { color: colors.text } ]} numberOfLines={1}>
                  Focus World
                </Text>
                <Text style={[ styles.discoverySub, { color: colors.textSecondary } ]} numberOfLines={1}>
                  Explore study activity
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push( '/community/leaderboard' as never )}
                accessibilityRole="button"
                style={[
                  styles.discoveryCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[ styles.tileIcon, { backgroundColor: colors.accentLight } ]}>
                  <Ionicons name="trophy-outline" size={18} color={colors.highlight} />
                </View>
                <Text style={[ styles.discoveryTitle, { color: colors.text } ]} numberOfLines={1}>
                  Leaderboard
                </Text>
                <Text style={[ styles.discoverySub, { color: colors.textSecondary } ]} numberOfLines={1}>
                  Weekly progress
                </Text>
              </TouchableOpacity>
            </View>

            <StoriesStrip refreshSignal={refreshSignal} />

            <View style={styles.sectionHeaderRow}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Study feed</Text>
              {!isGuest && (
                <TouchableOpacity
                  onPress={() => router.push( '/community/post-editor' as never )}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={{ color: colors.accent, fontSize: Typography.fontSize.sm, fontWeight: '600' }}>
                    + Post
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <AppErrorBoundary scope="Community Feed" compact>
              <FeedView
                key="discover"
                initialFilter="community"
                showFilterPills={false}
                showInlineCreateBtn={false}
                refreshSignal={refreshSignal}
              />
            </AppErrorBoundary>
          </View>
        )}

        {section === 'following' && (
          <View style={styles.stack}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Following & friends</Text>
              {!isGuest && (
                <TouchableOpacity
                  onPress={() => router.push( '/community/post-editor' as never )}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={{ color: colors.accent, fontSize: Typography.fontSize.sm, fontWeight: '600' }}>
                    + Post
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <FeedView
              key="following"
              initialFilter="following"
              showFilterPills
              showInlineCreateBtn={false}
              refreshSignal={refreshSignal}
            />
          </View>
        )}

        {section === 'groups' && (
          <View style={styles.stack}>
            <ListRow
              icon="people-outline"
              title="Private study groups"
              subtitle="Invite-only study circles, group chats, and challenges"
              onPress={() => router.push( '/groups' as never )}
            />
            <ListRow
              icon="trophy-outline"
              title="Study challenges & accountability"
              subtitle="Collaborative streaks, weekly goals, and partner check-ins"
              onPress={() => router.push( '/community/engagement' as never )}
            />
            <ListRow
              icon="person-add-outline"
              title="Friends & requests"
              subtitle="Manage followers, friends, and pending invitations"
              onPress={() => router.push( '/social/connections' as never )}
            />
            <ListRow
              icon="map-outline"
              title="Shared study plans"
              subtitle="Collaborate on weekly and exam plans with friends"
              onPress={() => router.push( '/planner/shared' as never )}
            />
            <ListRow
              icon="hourglass-outline"
              title="Browsing reminder"
              subtitle={communityDailyLimitMinutes ? `Remind after ${ communityDailyLimitMinutes } min` : 'No browsing limit'}
              showDivider={false}
              onPress={() => {
                const next = communityDailyLimitMinutes === null ? 15 : communityDailyLimitMinutes === 15 ? 30 : null;
                setDismissedLimitMinutes( null );
                void setCommunityDailyLimit( next, user?.id || 'guest_user' );
              }}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: 8,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeDotText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  bannerCard: { padding: Spacing.md, marginBottom: Spacing.md, gap: Spacing.xs },
  bannerTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  bannerBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  stack: { gap: Spacing.md, marginTop: Spacing.md },
  discoveryRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  discoveryCard: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 6,
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  discoveryTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  discoverySub: { fontSize: Typography.fontSize.xs },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
} );
