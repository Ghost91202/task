import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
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
import { AGE_PROFILES } from '../../theme/ageProfiles';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type CommunitySection = 'for_you' | 'following' | 'groups';
const SECTION_ORDER: CommunitySection[] = ['for_you', 'following', 'groups'];

export default function CommunityScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string; saved?: string }>();
  const { width: screenWidth } = useWindowDimensions();
  const systemMotionOff = useReducedMotion();
  const reduceMotion = useSettingsStore(s => s.reducedMotion || s.systemReducedMotion) || systemMotionOff;
  const { user, isGuest } = useAuthStore();
  const { colors, communityDailyLimitMinutes, setCommunityDailyLimit, ageProfile } = useSettingsStore();
  const agePolicy = AGE_PROFILES[ageProfile] || AGE_PROFILES.adult;
  const { unreadCount, refresh: refreshNotifications } = useNotificationStore();
  const totalUnreadMessages = useMessagingStore((s) => s.totalUnreadMessages);
  const loadInbox = useMessagingStore((s) => s.loadInbox);

  const section =
    params.section && SECTION_ORDER.includes(params.section as CommunitySection)
      ? (params.section as CommunitySection)
      : 'for_you';
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [browsedSeconds, setBrowsedSeconds] = useState(0);
  const [dismissedLimitMinutes, setDismissedLimitMinutes] = useState<number | null>(null);
  const [worldCollapsed, setWorldCollapsed] = useState(false);
  const showSavedOnly = params.saved === '1';

  const curSectionIdx = SECTION_ORDER.indexOf(section);
  const pagerX = useSharedValue(-curSectionIdx * screenWidth);

  useEffect(() => {
    const target = -curSectionIdx * screenWidth;
    if (reduceMotion) {
      pagerX.set(target);
    } else {
      pagerX.set(withSpring(target, { damping: 24, stiffness: 250, mass: 0.9 }));
    }
  }, [curSectionIdx, pagerX, reduceMotion, screenWidth]);

  const selectSection = useCallback(
    (next: CommunitySection) => {
      if (next === section) return;
      router.setParams({ section: next, saved: undefined });
    },
    [router, section]
  );

  const setSavedOnly = useCallback(
    (show: boolean) => {
      router.setParams({ section: 'for_you', saved: show ? '1' : undefined });
    },
    [router]
  );

  const sectionSwipeGesture = Gesture.Pan()
    .enabled(Platform.OS !== 'web')
    .activeOffsetX([-18, 18])
    .failOffsetY([-10, 10])
    .onUpdate((event) => {
      const base = -curSectionIdx * screenWidth;
      const minX = -(SECTION_ORDER.length - 1) * screenWidth;
      const nextX = base + event.translationX;
      // Soft rubber-band resistance only at outer edges
      const clamped =
        nextX > 0 ? nextX * 0.2 : nextX < minX ? minX + (nextX - minX) * 0.2 : nextX;
      pagerX.set(reduceMotion ? base : clamped);
    })
    .onEnd((event) => {
      const goNext = event.translationX < -screenWidth * 0.2 || event.velocityX < -350;
      const goPrev = event.translationX > screenWidth * 0.2 || event.velocityX > 350;
      if (goNext && curSectionIdx < SECTION_ORDER.length - 1) {
        runOnJS(selectSection)(SECTION_ORDER[curSectionIdx + 1]);
      } else if (goPrev && curSectionIdx > 0) {
        runOnJS(selectSection)(SECTION_ORDER[curSectionIdx - 1]);
      } else {
        pagerX.set(withSpring(-curSectionIdx * screenWidth, { damping: 24, stiffness: 250 }));
      }
    });

  const pagerStyle = useAnimatedStyle(() => ({
    flexDirection: 'row',
    width: screenWidth * SECTION_ORDER.length,
    flex: 1,
    transform: [{ translateX: pagerX.value }],
  }));

  const userId = user?.id ?? null;

  useFocusEffect(
    useCallback(() => {
      if (agePolicy.communityEnabled && !isGuest && userId) {
        void refreshNotifications(userId);
        void loadInbox(userId, 'all', undefined, false);
      }
      if (!communityDailyLimitMinutes) return;
      const interval = setInterval(() => {
        setBrowsedSeconds((s) => s + 5);
      }, 5000);
      return () => clearInterval(interval);
    }, [agePolicy.communityEnabled, isGuest, loadInbox, refreshNotifications, userId, communityDailyLimitMinutes])
  );

  const limitReached =
    Boolean(communityDailyLimitMinutes) &&
    dismissedLimitMinutes !== communityDailyLimitMinutes &&
    browsedSeconds >= (communityDailyLimitMinutes ?? 0) * 60;

  const handlePullRefresh = useCallback(() => {
    setRefreshing(true);
    setRefreshSignal((s) => s + 1);
    if (!isGuest && user?.id) {
      void refreshNotifications(user.id, true);
    }
    setTimeout(() => setRefreshing(false), 450);
  }, [isGuest, refreshNotifications, user]);

  if (!agePolicy.communityEnabled) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <View style={styles.padded}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Community</Text>
          </View>
          <Card variant="outlined" style={{ gap: Spacing.sm }}>
            <Ionicons name="shield-checkmark-outline" size={28} color={colors.accent} />
            <Text style={[styles.bannerTitle, { color: colors.text }]}>
              Safe Focus Mode (Junior Profile)
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20 }}>
              Community feeds, direct messages, public leaderboards, and external links are turned off for Junior profiles to protect younger learners.
            </Text>
            <Button
              title="Open Focus Timer"
              onPress={() => router.push('/(tabs)/timer' as never)}
            />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  const sharedTopBanners = (
    <View style={styles.bannerStack}>
      {limitReached ? (
        <Card variant="outlined" style={[styles.bannerCard, { borderColor: colors.warning, backgroundColor: colors.warningLight }]}>
          <Text style={[styles.bannerTitle, { color: colors.text }]}>
            Community pause ({communityDailyLimitMinutes}m limit reached)
          </Text>
          <Text style={[styles.bannerBody, { color: colors.textSecondary }]}>
            Ready to jump back into a focus block?
          </Text>
          <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
            <Button
              title="Return to Focus"
              size="sm"
              onPress={() => router.push('/(tabs)/timer')}
            />
            <Button
              title="Dismiss"
              size="sm"
              variant="outline"
              onPress={() => setDismissedLimitMinutes(communityDailyLimitMinutes)}
            />
          </View>
        </Card>
      ) : null}

      {!isGuest && user?.id && !user.username ? (
        <Card variant="flat" style={styles.bannerCard}>
          <Text style={[styles.bannerTitle, { color: colors.text }]}>Choose your @username</Text>
          <Text style={[styles.bannerBody, { color: colors.textSecondary }]}>
            Set a handle so friends can find your profile, study groups, and shared plans.
          </Text>
          <Button
            title="Claim Username"
            size="sm"
            onPress={() => router.push('/(auth)/username-setup' as never)}
          />
        </Card>
      ) : null}
    </View>
  );

  const forYouHeader = (
    <View style={styles.feedHeaderStack}>
      {sharedTopBanners}

      {!isGuest && !showSavedOnly && (
        <View
          style={[
            styles.composerCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.push('/community/post-editor' as never)}
            accessibilityRole="button"
            accessibilityLabel="Write a new study post"
            style={styles.composerPromptRow}
          >
            <Avatar name={user?.display_name || 'You'} uri={user?.avatar_url} size={34} />
            <Text style={[styles.composerPlaceholder, { color: colors.textTertiary }]}>
              Share a study win, question, or poll…
            </Text>
            <View style={[styles.composerSendCircle, { backgroundColor: colors.accentLight }]}>
              <Ionicons name="create-outline" size={16} color={colors.accent} />
            </View>
          </TouchableOpacity>
          <View style={[styles.composerQuickRow, { borderTopColor: colors.borderSubtle }]}>
            {(
              [
                { type: 'study_tip', icon: 'bulb-outline', label: 'Tip' },
                { type: 'question', icon: 'help-circle-outline', label: 'Question' },
                { type: 'poll', icon: 'stats-chart-outline', label: 'Poll' },
              ] as const
            ).map((item) => (
              <TouchableOpacity
                key={item.type}
                onPress={() => router.push(`/community/post-editor?type=${item.type}` as never)}
                accessibilityRole="button"
                accessibilityLabel={`Create ${item.label.toLowerCase()} post`}
                style={styles.composerQuickBtn}
              >
                <Ionicons name={item.icon} size={15} color={colors.accent} />
                <Text style={[styles.composerQuickLabel, { color: colors.textSecondary }]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {!worldCollapsed && (
        <View
          style={[
            styles.worldModule,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.push('/community/world' as never)}
            accessibilityRole="button"
            accessibilityLabel="Open Focus World"
            style={styles.worldTouch}
          >
            <View style={[styles.worldIcon, { backgroundColor: colors.accentLight }]}>
              <Ionicons name="globe-outline" size={18} color={colors.accent} />
            </View>
            <View style={styles.worldText}>
              <Text style={[styles.worldTitle, { color: colors.text }]} numberOfLines={1}>
                Focus World
              </Text>
              <Text style={[styles.worldSub, { color: colors.textSecondary }]} numberOfLines={1}>
                Real study rooms & Bot co-study desks
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setWorldCollapsed(true)}
            accessibilityRole="button"
            accessibilityLabel="Collapse Focus World banner"
            hitSlop={8}
            style={styles.worldDismiss}
          >
            <Ionicons name="close" size={16} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      )}

      <StoriesStrip refreshSignal={section === 'for_you' ? refreshSignal : 0} hideCreateTile />

      {showSavedOnly ? (
        <View style={[styles.savedNotice, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
          <Ionicons name="bookmark" size={14} color={colors.accent} />
          <Text style={[styles.savedNoticeText, { color: colors.text }]}>Showing saved posts</Text>
          <TouchableOpacity
            onPress={() => setSavedOnly(false)}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '700' }}>
              Show all
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.topChrome}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.text }]}>Community</Text>
          <View style={styles.headerActions}>
            <ExpandableGlobalSearch
              defaultCategory="all"
              placeholder="Search posts, users, rooms, groups…"
            />
            {!isGuest && (
              <TouchableOpacity
                onPress={() =>
                  setSavedOnly(!showSavedOnly)
                }
                accessibilityRole="button"
                accessibilityLabel={showSavedOnly ? 'Show all posts' : 'View saved posts'}
                accessibilityState={{ selected: showSavedOnly }}
                style={styles.iconBtn}
              >
                <Ionicons
                  name={showSavedOnly ? 'bookmark' : 'bookmark-outline'}
                  size={20}
                  color={showSavedOnly ? colors.accent : colors.text}
                />
              </TouchableOpacity>
            )}
            {agePolicy.dmsEnabled && (
              <TouchableOpacity
                onPress={() => router.push('/messages' as never)}
                accessibilityRole="button"
                accessibilityLabel="Direct and group messages"
                style={styles.iconBtn}
              >
                <Ionicons name="chatbubbles-outline" size={20} color={colors.text} />
                {totalUnreadMessages > 0 && (
                  <View style={[styles.badgeDot, { backgroundColor: colors.accent }]}>
                    <Text style={[styles.badgeDotText, { color: colors.onAccent }]}>
                      {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => router.push('/notifications' as never)}
              accessibilityRole="button"
              accessibilityLabel="Notifications inbox"
              style={styles.iconBtn}
            >
              <Ionicons name="notifications-outline" size={20} color={colors.text} />
              {unreadCount > 0 && (
                <View style={[styles.badgeDot, { backgroundColor: colors.danger }]}>
                  <Text style={styles.badgeDotText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.tabsRow}>
          <View style={styles.tabsFlex}>
            <UnderlineTabs
              options={[
                { id: 'for_you', label: 'For You' },
                { id: 'following', label: 'Following' },
                { id: 'groups', label: 'Groups' },
              ]}
              selectedId={section}
              onSelect={selectSection}
            />
          </View>
          {!isGuest && section !== 'for_you' && (
            <TouchableOpacity
              onPress={() => router.push('/community/post-editor' as never)}
              accessibilityRole="button"
              accessibilityLabel="Create post"
              style={[styles.createPill, { backgroundColor: colors.accent }]}
            >
              <Ionicons name="add" size={16} color={colors.onAccent} />
              <Text style={[styles.createPillText, { color: colors.onAccent }]}>Post</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.pagerViewport}>
        <GestureDetector gesture={sectionSwipeGesture}>
          <Animated.View style={pagerStyle}>
            <View style={{ width: screenWidth, flex: 1 }}>
              <AppErrorBoundary scope="Community Feed" compact>
                <FeedView
                  key={userId + (showSavedOnly ? ':saved' : ':for_you')}
                  initialFilter={showSavedOnly ? 'saved' : 'community'}
                  refreshSignal={section === 'following' ? refreshSignal : 0}
                  refreshing={refreshing}
                  onRefresh={handlePullRefresh}
                  listHeader={forYouHeader}
                  listFooter={
                    agePolicy.publicLeaderboardEnabled ? (
                      <ListRow
                        icon="trophy-outline"
                        title="Weekly Leaderboard"
                        subtitle="Compare focus consistency with peers"
                        showDivider={false}
                        onPress={() => router.push('/community/leaderboard' as never)}
                      />
                    ) : null
                  }
                  contentContainerStyle={styles.listContent}
                />
              </AppErrorBoundary>
            </View>

            <View style={{ width: screenWidth, flex: 1 }}>
              {section === 'following' && <AppErrorBoundary scope="Following Feed" compact>
                <FeedView
                  key={userId + ":following"}
                  initialFilter="following"
                  showFollowingSubFilter
                  refreshSignal={refreshSignal}
                  refreshing={refreshing}
                  onRefresh={handlePullRefresh}
                  listHeader={sharedTopBanners}
                  contentContainerStyle={styles.listContent}
                />
              </AppErrorBoundary>}
            </View>

            <View style={{ width: screenWidth, flex: 1 }}>
              <ScrollView contentContainerStyle={styles.groupsContent} showsVerticalScrollIndicator={false}>
                {sharedTopBanners}
                <Text style={[styles.groupSectionLabel, { color: colors.textTertiary }]}>
                  STUDY CIRCLES
                </Text>
                <Card variant="outlined" style={styles.groupedCard}>
                  <ListRow
                    icon="people-outline"
                    title="Private study groups"
                    subtitle="Invite-only study circles, group chats, and challenges"
                    onPress={() => router.push('/groups' as never)}
                  />
                  <ListRow
                    icon="person-add-outline"
                    title="Friends & requests"
                    subtitle="Manage followers, friends, and pending invitations"
                    onPress={() => router.push('/social/connections' as never)}
                  />
                  <ListRow
                    icon="map-outline"
                    title="Shared study plans"
                    subtitle="Collaborate on weekly and exam plans with friends"
                    showDivider={false}
                    onPress={() => router.push('/planner/shared' as never)}
                  />
                </Card>

                <Text style={[styles.groupSectionLabel, { color: colors.textTertiary }]}>
                  ACCOUNTABILITY
                </Text>
                <Card variant="outlined" style={styles.groupedCard}>
                  <ListRow
                    icon="trophy-outline"
                    title="Study challenges & accountability"
                    subtitle="Collaborative streaks, weekly goals, and partner check-ins"
                    showDivider={!agePolicy.publicLeaderboardEnabled}
                    onPress={() => router.push('/community/engagement' as never)}
                  />
                  {agePolicy.publicLeaderboardEnabled && (
                    <ListRow
                      icon="podium-outline"
                      title="Weekly leaderboard"
                      subtitle="Compare focus consistency with peers"
                      showDivider={false}
                      onPress={() => router.push('/community/leaderboard' as never)}
                    />
                  )}
                </Card>

                <Text style={[styles.groupSectionLabel, { color: colors.textTertiary }]}>
                  WELLBEING
                </Text>
                <Card variant="outlined" style={styles.groupedCard}>
                  <ListRow
                    icon="hourglass-outline"
                    title="Browsing reminder"
                    subtitle={
                      communityDailyLimitMinutes
                        ? `Remind after ${communityDailyLimitMinutes} min`
                        : 'No browsing limit'
                    }
                    showDivider={false}
                    onPress={() => {
                      const next =
                        communityDailyLimitMinutes === null ? 15 : communityDailyLimitMinutes === 15 ? 30 : null;
                      setDismissedLimitMinutes(null);
                      void setCommunityDailyLimit(next, user?.id || 'guest_user');
                    }}
                  />
                </Card>
              </ScrollView>
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  padded: { paddingHorizontal: Spacing.md },
  topChrome: {
    paddingHorizontal: Spacing.md,
    gap: 2,
  },
  bodyFlex: { flex: 1 },
  pagerViewport: { flex: 1, overflow: 'hidden' },
  listContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
  },
  groupsContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing['4xl'],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.xs,
  },
  title: {
    fontSize: Typography.fontSize['2xl'],
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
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
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tabsFlex: { flex: 1 },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm + 2,
    height: 36,
    borderRadius: BorderRadius.full,
  },
  createPillText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  bannerStack: { gap: Spacing.xs },
  bannerCard: { padding: Spacing.md, gap: Spacing.xs },
  bannerTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  bannerBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  feedHeaderStack: { gap: Spacing.sm },
  worldModule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  worldTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    minHeight: TouchTarget.minimum,
  },
  worldIcon: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  worldText: { flex: 1 },
  worldTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  worldSub: { fontSize: Typography.fontSize.xs },
  worldDismiss: {
    minWidth: 38,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderRadius: BorderRadius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 7,
  },
  savedNoticeText: { flex: 1, fontSize: Typography.fontSize.xs, fontWeight: '600' },
  composerCard: {
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  composerPromptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    minHeight: 52,
  },
  composerPlaceholder: {
    flex: 1,
    fontSize: Typography.fontSize.sm,
  },
  composerSendCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerQuickRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerQuickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 38,
  },
  composerQuickLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  groupSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: Spacing.md,
    marginBottom: Spacing.xs,
    paddingHorizontal: 4,
  },
  groupedCard: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
});
