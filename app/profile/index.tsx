import { CompanionAvatar } from '../../components/avatar/CompanionAvatar';
import React, { useCallback, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppText as Text } from '../../components/ui/AppText';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListRow';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { SearchInput } from '../../components/ui/SearchInput';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { HeatmapChart } from '../../components/charts/HeatmapChart';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
import { CommunityPost } from '../../components/community/CommunityPost';
import { formatStudyStatusLabel, StudyStatusSheet } from '../../components/social/StudyStatusSheet';
import { ACHIEVEMENTS } from '../../constants/achievements';
import { achievementRepository } from '../../repositories/achievementRepository';
import { learningRepository } from '../../repositories/learningRepository';
import { useLocalRefresh } from '../../components/useLocalRefresh';
import { getDb } from '../../database/localDb';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { statsRepository } from '../../repositories/statsRepository';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useStudyStore } from '../../stores/studyStore';
import { fetchWithCache, invalidateCachePrefix } from '../../utils/queryCache';
import { formatMinutes, stripMarkdownPreview, toWholeFocusMinutes } from '../../utils/timeUtils';
import { computeBloomGrowthStage } from '../../utils/avatarEngine';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { DailyStatistic, LearningNote, StudyPlan, StudyTask } from '../../types';
import type { EditableSocialProfile, SocialPost } from '../../types/social';
import type { VisibleStudyStatus } from '../../types/messaging';

type ProfileSection = 'overview' | 'posts' | 'achievements' | 'journals' | 'plans';

const PROFILE_TABS: { id: ProfileSection; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'posts', label: 'Posts' },
  { id: 'achievements', label: 'Badges' },
  { id: 'journals', label: 'Journals' },
  { id: 'plans', label: 'Plans' },
];

function getBadgeVectorIcon(type: string): keyof typeof Ionicons.glyphMap {
  if (type === 'streak') return 'flame';
  if (type === 'hours' || type === 'deep_work') return 'timer';
  if (type === 'daily_goal' || type === 'weekly_goal') return 'trophy';
  return 'ribbon';
}

export default function ProfileScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors, avatarEnabled, avatarId } = useSettingsStore();
  const currentStreak = useStudyStore(s => s.currentStreak);
  const { unreadCount, refresh: refreshNotifications } = useNotificationStore();

  const userId = user?.id || 'guest_user';
  const [section, setSection] = useState<ProfileSection>('overview');
  const [socialProfile, setSocialProfile] = useState<EditableSocialProfile | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [friendsCount, setFriendsCount] = useState(0);
  const [totalFocusMinutes, setTotalFocusMinutes] = useState(0);
  const [completedSessionsCount, setCompletedSessionsCount] = useState(0);
  const [levelNum, setLevelNum] = useState(1);
  const [totalXp, setTotalXp] = useState(0);
  const [earnedIds, setEarnedIds] = useState<string[]>([]);
  const [pinnedBadgeIds, setPinnedBadgeIds] = useState<string[]>([]);
  const [badgeCategory, setBadgeCategory] = useState<'all' | 'focus' | 'consistency' | 'goals'>('all');
  const [dailyStats, setDailyStats] = useState<DailyStatistic[]>([]);
  const [ownPosts, setOwnPosts] = useState<SocialPost[]>([]);
  const [notes, setNotes] = useState<LearningNote[]>([]);
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [planTasks, setPlanTasks] = useState<StudyTask[]>([]);
  const [journalQuery, setJournalQuery] = useState('');
  const [journalFilter, setJournalFilter] = useState<'all' | 'private' | 'pinned'>('all');
  const [pinnedNoteIds, setPinnedNoteIds] = useState<string[]>([]);
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(null);
  const [myStatus, setMyStatus] = useState<VisibleStudyStatus | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);

  useLocalRefresh(userId, useCallback(async (isCurrent: () => boolean) => {
    const db = await getDb();
    const totals = await db.getFirstAsync<{ count: number; seconds: number }>(
      `SELECT count(*) AS count, sum(CASE WHEN duration_seconds >= 60 THEN duration_seconds ELSE 0 END) AS seconds
       FROM local_sessions WHERE user_id = ? AND status = 'completed'`, userId
    );
    if (!isCurrent()) return;
    setTotalFocusMinutes(toWholeFocusMinutes(totals?.seconds ?? 0));
    setCompletedSessionsCount(totals?.count ?? 0);
    await Promise.all([
      statsRepository.getEngagementRewards(userId, local => {
        if (isCurrent()) {
          setLevelNum(local.level.level);
          setTotalXp(local.totalXp);
        }
      }).then(rewards => {
        if (!isCurrent()) return;
        setLevelNum(rewards.level.level);
        setTotalXp(rewards.totalXp);
      }),
      achievementRepository.getEarned(userId).then(earned => {
        if (isCurrent()) setEarnedIds(earned.map(e => e.achievement_id));
      }),
      statsRepository.getDailyStatistics(userId).then(rows => {
        if (isCurrent()) setDailyStats(rows);
      }),
      AsyncStorage.getItem(`7ask:pinned_badges:${userId}`).then(raw => {
        if (!isCurrent() || !raw) return;
        try {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setPinnedBadgeIds(parsed.filter((x): x is string => typeof x === 'string').slice(0, 3));
          }
        } catch { }
      }),
    ]);
  }, [userId]));

  useFocusEffect(useCallback(() => {
    let current = true;
    const loadSection = async () => {
      if (section === 'journals') {
        const loaded = await learningRepository.getNotes(userId);
        if (current) setNotes(loaded);
      } else if (section === 'plans') {
        const [loadedPlans, loadedTasks] = await Promise.all([
          learningRepository.getPlans(userId),
          learningRepository.getTasks(userId),
        ]);
        if (current) {
          setPlans(loadedPlans);
          setPlanTasks(loadedTasks);
        }
      } else if (section === 'posts' && !isGuest && isSupabaseConfigured) {
        const result = await fetchWithCache({
          userId, namespace: 'own_posts', staleTimeMs: 90_000,
          fetcher: async () => {
            const { data, error } = await supabase.from('posts').select('*').eq('user_id', userId)
              .order('created_at', { ascending: false }).limit(30);
            if (error) throw error;
            return (data ?? []) as SocialPost[];
          },
        });
        if (current) setOwnPosts(result.data);
      }
    };
    void loadSection().catch(() => {});
    return () => { current = false; };
  }, [section, userId, isGuest]));

  useFocusEffect(useCallback(() => {
    if (isGuest || !isSupabaseConfigured) return;
    let current = true;
    void fetchWithCache({
      userId, namespace: 'own_profile', staleTimeMs: 300_000,
      fetcher: () => socialProfileRepository.getOwnEditableProfile(userId),
    }).then(result => { if (current) setSocialProfile(result.data); }).catch(() => {});
    void socialProfileRepository.getConnectionsOverview(userId).then(connections => {
      if (!current) return;
      setFollowersCount(connections.followers.length);
      setFollowingCount(connections.following.length);
      setFriendsCount(connections.friends.length);
    }).catch(() => {});
    void fetchWithCache({
      userId, namespace: 'own_status', staleTimeMs: 30000,
      fetcher: () => socialExtensionRepository.getVisibleStudyStatus(userId),
    }).then(result => { if (current) setMyStatus(result.data); }).catch(() => {});
    void refreshNotifications(userId);
    return () => { current = false; };
  }, [isGuest, refreshNotifications, userId]));

  const displayName = socialProfile?.display_name || user?.display_name || 'Guest Scholar';
  const username = socialProfile?.username || user?.username || null;
  const avatarUrl = socialProfile?.avatar_url || user?.avatar_url || null;
  const bio = socialProfile?.bio || null;
  const xpIntoLevel = totalXp % 500;
  const earnedCatalog = ACHIEVEMENTS.filter((a) => earnedIds.includes(a.id));
  const pinnedShowcase = ACHIEVEMENTS.filter((a) => pinnedBadgeIds.includes(a.id) && earnedIds.includes(a.id));

  const togglePinBadge = (badgeId: string) => {
    if (!earnedIds.includes(badgeId)) return;
    setPinnedBadgeIds((prev) => {
      const next = prev.includes(badgeId)
        ? prev.filter((id) => id !== badgeId)
        : prev.length >= 3
          ? [...prev.slice(1), badgeId]
          : [...prev, badgeId];
      void AsyncStorage.setItem(`7ask:pinned_badges:${userId}`, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const handleShareProfile = () => {
    if (isGuest) {
      router.push('/(auth)/login');
      return;
    }
    const metricVal = currentStreak > 0 ? `${currentStreak}d` : `${totalFocusMinutes}m`;
    router.push(
      `/share?template=${currentStreak >= 3 ? 'study_streak' : 'focus_achievement'}&title=${encodeURIComponent(displayName || 'Focused on 7ask')}&metricValue=${encodeURIComponent(metricVal)}&subtitle=${encodeURIComponent(`${completedSessionsCount} focus sessions · Level ${levelNum}`)}&username=${encodeURIComponent(username || '')}` as never
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
            <TouchableOpacity
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as never))}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              style={styles.iconBtn}
            >
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Profile</Text>
          </View>
          <View style={styles.headerActions}>
            <ExpandableGlobalSearch defaultCategory="users" placeholder="Find friends, posts, or tasks…" />
            <TouchableOpacity
              onPress={() => router.push('/notifications' as never)}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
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
            <TouchableOpacity
              onPress={() => router.push('/preferences' as never)}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              style={styles.iconBtn}
            >
              <Ionicons name="settings-outline" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Botanical Cover & Identity Header */}
        <View style={[styles.identityHeader, { backgroundColor: colors.surface, borderRadius: BorderRadius['2xl'], overflow: 'hidden', marginBottom: Spacing.sm }]}>
          <View style={{ height: 96, width: '100%', position: 'relative' }}>
            <Image
              source={require('../../assets/elysium/today_sanctuary.png')}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
            <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(16, 23, 20, 0.36)' }} />
            <View style={{ position: 'absolute', top: 10, right: 12, flexDirection: 'row', gap: 6 }}>
              {!isGuest && (
                <>
                  <TouchableOpacity
                    onPress={() => router.push('/profile/edit' as never)}
                    accessibilityRole="button"
                    accessibilityLabel="Edit profile"
                    style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full, backgroundColor: 'rgba(16,23,20,0.72)' }}
                  >
                    <Text style={{ color: '#F3F0E7', fontSize: 11.5, fontWeight: '600' }}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleShareProfile}
                    accessibilityRole="button"
                    accessibilityLabel="Share profile"
                    style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(16,23,20,0.72)', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="share-outline" size={14} color="#F3F0E7" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => router.push(`/profile/public?preview=1&userId=${userId}` as never)}
                    accessibilityRole="button"
                    accessibilityLabel="Preview public profile"
                    style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(16,23,20,0.72)', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="eye-outline" size={14} color="#F3F0E7" />
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          <View style={{ paddingHorizontal: Spacing.base, paddingBottom: Spacing.base, marginTop: -34 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.sm }}>
              <View style={{ borderRadius: 42, padding: 3, backgroundColor: colors.surface }}>
                {avatarUrl && avatarUrl.startsWith('https://') ? (
                  <Image source={{ uri: avatarUrl }} style={{ width: 76, height: 76, borderRadius: 38 }} />
                ) : avatarEnabled ? (
                  <TouchableOpacity
                    onPress={() => router.push('/taskling' as never)}
                    accessibilityRole="button"
                    accessibilityLabel="Open Tasklings companion"
                  >
                    <CompanionAvatar personaId={avatarId} state="greeting" size={76} />
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.avatarFallback, { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accentLight }]}>
                    <Text style={[styles.avatarInitial, { color: colors.accent }]}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: BorderRadius.full, backgroundColor: colors.accentLight }}>
                <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                  Lv. {levelNum} · {totalXp} XP
                </Text>
              </View>
            </View>

            <View style={{ marginTop: Spacing.xs, gap: 2 }}>
              <Text style={[styles.displayName, { color: colors.text, fontSize: 21 }]} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={[styles.handleText, { color: colors.accent }]}>
                {isGuest
                  ? 'Guest mode · offline storage'
                  : username
                    ? `@${username}`
                    : 'Set up your @username'}
              </Text>
              {bio ? (
                <Text style={[styles.bioText, { color: colors.textSecondary }]} numberOfLines={2}>
                  {bio}
                </Text>
              ) : socialProfile?.city || socialProfile?.country ? (
                <Text style={[styles.bioText, { color: colors.textSecondary }]} numberOfLines={1}>
                  {[socialProfile.city?.trim(), socialProfile.country?.trim()].filter(Boolean).join(', ')}
                </Text>
              ) : null}
              {!isGuest && (
                <TouchableOpacity onPress={() => setStatusOpen(true)} style={{ alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: BorderRadius.full, backgroundColor: colors.surfaceSecondary }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 11.5, fontWeight: '600' }} numberOfLines={1}>
                    {formatStudyStatusLabel(myStatus) || '+ Set study status'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {isGuest ? (
              <Button
                title="Sign In / Create 7ask Account"
                size="sm"
                onPress={() => router.push('/(auth)/login')}
                style={{ marginTop: Spacing.md }}
              />
            ) : (
              <View style={[styles.countsRow, { borderColor: colors.borderSubtle, borderBottomWidth: 0, marginTop: Spacing.md, paddingBottom: 0 }]}>
                <TouchableOpacity
                  onPress={() => router.push('/social/connections?tab=followers' as never)}
                  accessibilityRole="button"
                  style={styles.countBtn}
                >
                  <Text style={[styles.countValue, { color: colors.text }]}>{followersCount}</Text>
                  <Text style={[styles.countLabel, { color: colors.textSecondary }]}>Followers</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => router.push('/social/connections?tab=following' as never)}
                  accessibilityRole="button"
                  style={styles.countBtn}
                >
                  <Text style={[styles.countValue, { color: colors.text }]}>{followingCount}</Text>
                  <Text style={[styles.countLabel, { color: colors.textSecondary }]}>Following</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => router.push('/social/connections?tab=friends' as never)}
                  accessibilityRole="button"
                  style={styles.countBtn}
                >
                  <Text style={[styles.countValue, { color: colors.text }]}>{friendsCount}</Text>
                  <Text style={[styles.countLabel, { color: colors.textSecondary }]}>Friends</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>

        <UnderlineTabs
          options={PROFILE_TABS}
          selectedId={section}
          onSelect={(id) => setSection(id)}
        />

        {section === 'overview' && (
          <View style={styles.sectionStack}>
            <View
              style={{
                borderRadius: BorderRadius.xl,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                padding: Spacing.base,
                gap: Spacing.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textTertiary, letterSpacing: 0.4 }}>
                    Elysium Passport
                  </Text>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 2 }}>
                    Level {String(levelNum).padStart(2, '0')} · {totalXp} XP
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Share passport"
                  onPress={() => router.push('/profile/passport' as never)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: BorderRadius.full,
                    backgroundColor: colors.surfaceSecondary,
                  }}
                >
                  <Ionicons name="share-outline" size={14} color={colors.text} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>Share</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }} tabularNums>
                    {formatMinutes(totalFocusMinutes)}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>Total focus</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.highlight }} tabularNums>
                    {currentStreak > 0 ? `${currentStreak}d` : '0d'}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>Streak</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.accent }} tabularNums>
                    {Math.min(100, Math.round((xpIntoLevel / 500) * 100))}%
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginTop: 2 }}>Level progress</Text>
                </View>
              </View>
            </View>

            {(() => {
              const growth = computeBloomGrowthStage(currentStreak, totalFocusMinutes);
              return (
                <View style={[styles.levelStrip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.levelTitle, { color: colors.text }]}>
                      {growth.glyph} Bloom · {growth.label}
                    </Text>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {growth.nextMilestone}
                    </Text>
                  </View>
                  <View style={{ marginTop: Spacing.xs }}>
                    <ProgressBar progress={growth.progress} height={6} />
                  </View>
                </View>
              );
            })()}

            <View style={[styles.levelStrip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.levelTitle, { color: colors.text }]}>Progress to Level {levelNum + 1}</Text>
                <Text style={[styles.caption, { color: colors.textSecondary, fontVariant: ['tabular-nums'] }]}>
                  {500 - xpIntoLevel} XP left
                </Text>
              </View>
              <View style={{ marginTop: Spacing.xs }}>
                <ProgressBar progress={xpIntoLevel / 500} height={6} />
              </View>
            </View>

            {pinnedShowcase.length > 0 && (
              <View style={[styles.levelStrip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.levelTitle, { color: colors.text }]}>Pinned Showcase</Text>
                  <TouchableOpacity onPress={() => setSection('achievements')}>
                    <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs }}>
                  {pinnedShowcase.map((b) => (
                    <Badge
                      key={b.id}
                      label={`${b.icon} ${b.title}`}
                      color={colors.accent}
                      backgroundColor={colors.accentLight}
                    />
                  ))}
                </View>
              </View>
            )}

            <View style={[styles.levelStrip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <Text style={[styles.levelTitle, { color: colors.text, marginBottom: Spacing.xs }]}>
                30-Day Study Consistency
              </Text>
              <HeatmapChart stats={dailyStats} />
            </View>

            <Text style={[styles.sectionTitle, { color: colors.text }]}>Study journey</Text>
            <View style={{ backgroundColor: colors.surface, borderRadius: BorderRadius.xl, paddingHorizontal: Spacing.md }}>
              <ListRow
                icon="analytics-outline"
                title="Personal insights"
                subtitle="Trends and Focus DNA"
                onPress={() => router.push('/insights' as never)}
              />
              <ListRow
                icon="sparkles-outline"
                title="Weekly study recap"
                subtitle="Summary, comparison & shareable report card"
                onPress={() => router.push('/insights/weekly-recap' as never)}
              />
              <ListRow
                icon="compass-outline"
                title="Study passport"
                subtitle="All earned milestones & public showcase selection"
                onPress={() => router.push('/profile/passport' as never)}
              />
              <ListRow
                icon="ribbon-outline"
                title="Achievements"
                subtitle={`${earnedCatalog.length} of ${ACHIEVEMENTS.length} milestones earned`}
                onPress={() => setSection('achievements')}
              />
              <ListRow
                icon="create-outline"
                title="Study journal"
                subtitle="Open private writing in Learn"
                onPress={() => router.push('/learn/journal' as never)}
              />
              <ListRow
                icon="today-outline"
                title="Study planner"
                subtitle="Open canonical agenda & goals"
                onPress={() => router.push('/planner' as never)}
                showDivider={false}
              />
            </View>
          </View>
        )}

        {section === 'posts' && (
          <View style={styles.sectionStack}>
            {isGuest ? (
              <EmptyState
                icon="✍️"
                title="Sign In to Share Study Updates"
                description="Your published thoughts, study reflections, and verified achievements appear here."
                actionLabel="Sign In"
                onAction={() => router.push('/(auth)/login')}
              />
            ) : ownPosts.length === 0 ? (
              <EmptyState
                icon="📝"
                title="No Posts Yet"
                description="Share a study milestone or reflection from Community."
                actionLabel="Create Post"
                onAction={() => router.push('/community/post-editor' as never)}
              />
            ) : (
              ownPosts.map((post, idx) => (
                <CommunityPost
                  key={post.id}
                  post={{
                    ...post,
                    author_display_name: post.author_display_name || displayName,
                    author_username: post.author_username || username,
                    author_avatar_url: post.author_avatar_url || avatarUrl,
                  }}
                  currentUserId={userId}
                  currentUserDisplayName={displayName}
                  isLast={idx === ownPosts.length - 1}
                  onPressAuthor={() => {}}
                  onPressOptions={() => router.push(`/community/comments/${post.id}` as never)}
                  onToggleLike={() => {}}
                  onToggleReaction={() => {}}
                  onPollVote={() => {}}
                  onPressComments={() => router.push(`/community/comments/${post.id}` as never)}
                  onToggleSave={() => {}}
                  onPressShare={() => handleShareProfile()}
                />
              ))
            )}
          </View>
        )}

        {section === 'achievements' && (
          <View style={styles.sectionStack}>
            <View
              style={{
                backgroundColor: colors.surface,
                borderRadius: BorderRadius.xl,
                padding: Spacing.base,
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.md,
              }}
            >
              <ProgressRing
                size={68}
                strokeWidth={6}
                progress={earnedCatalog.length / Math.max(1, ACHIEVEMENTS.length)}
              >
                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }} tabularNums>
                  {Math.round((earnedCatalog.length / Math.max(1, ACHIEVEMENTS.length)) * 100)}%
                </Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                  {earnedCatalog.length} of {ACHIEVEMENTS.length} Unlocked
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                  Tier: {earnedCatalog.length >= 10 ? 'Master' : earnedCatalog.length >= 5 ? 'Scholar' : 'Seedling'} · Tap any badge for details
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
              {( [
                ['all', 'All'],
                ['focus', 'Focus'],
                ['consistency', 'Streaks'],
                ['goals', 'Goals'],
              ] as const ).map(([catId, catLabel]) => (
                <Chip
                  key={catId}
                  label={catLabel}
                  selected={badgeCategory === catId}
                  onPress={() => setBadgeCategory(catId)}
                />
              ))}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {ACHIEVEMENTS.filter((ach) => {
                if (badgeCategory === 'all') return true;
                if (badgeCategory === 'focus') return ach.achievement_type === 'sessions' || ach.achievement_type === 'hours' || ach.achievement_type === 'deep_work';
                if (badgeCategory === 'consistency') return ach.achievement_type === 'streak';
                return ach.achievement_type === 'daily_goal' || ach.achievement_type === 'weekly_goal';
              }).map((ach) => {
                const unlocked = earnedIds.includes(ach.id);
                const pinned = pinnedBadgeIds.includes(ach.id);
                const ratio =
                  ach.id === 'first_session'
                    ? Math.min(1, completedSessionsCount / 1)
                    : ach.id === 'sessions_5'
                      ? Math.min(1, completedSessionsCount / 5)
                      : ach.id === 'streak_3'
                        ? Math.min(1, currentStreak / 3)
                        : ach.id === 'streak_7'
                          ? Math.min(1, currentStreak / 7)
                          : unlocked ? 1 : 0;
                const progressLabel =
                  !unlocked && ach.id === 'first_session'
                    ? `${Math.min(1, completedSessionsCount)} / 1`
                    : !unlocked && ach.id === 'sessions_5'
                      ? `${Math.min(5, completedSessionsCount)} / 5`
                      : !unlocked && ach.id === 'streak_3'
                        ? `${Math.min(3, currentStreak)} / 3d`
                        : !unlocked && ach.id === 'streak_7'
                          ? `${Math.min(7, currentStreak)} / 7d`
                          : null;

                return (
                  <TouchableOpacity
                    key={ach.id}
                    onPress={() => setSelectedBadgeId(ach.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${ach.title}, ${unlocked ? 'Unlocked' : 'Locked'}`}
                    style={{
                      width: '48.2%',
                      backgroundColor: colors.surface,
                      borderRadius: BorderRadius.xl,
                      padding: Spacing.md,
                      gap: 8,
                      opacity: unlocked ? 1 : 0.72,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: unlocked ? colors.accentLight : colors.surfaceSecondary,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons
                          name={unlocked ? getBadgeVectorIcon(ach.achievement_type) : 'lock-closed-outline'}
                          size={20}
                          color={unlocked ? colors.accent : colors.textTertiary}
                        />
                      </View>
                      {pinned ? (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: BorderRadius.full, backgroundColor: colors.warningLight }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: colors.highlight }}>Pinned</Text>
                        </View>
                      ) : unlocked ? (
                        <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                      {ach.title}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 15 }} numberOfLines={2}>
                      {ach.description}
                    </Text>
                    {!unlocked && progressLabel ? (
                      <View style={{ gap: 4, marginTop: 2 }}>
                        <ProgressBar progress={ratio} height={4} />
                        <Text style={{ fontSize: 10, fontWeight: '600', color: colors.textTertiary }} tabularNums>
                          {progressLabel}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {section === 'journals' && (
          <View style={styles.sectionStack}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              <View style={{ flex: 1 }}>
                <SearchInput
                  value={journalQuery}
                  onChangeText={setJournalQuery}
                  placeholder="Search journals & reflections…"
                />
              </View>
              <Button
                title="+ New"
                size="sm"
                onPress={() => router.push('/journal/editor' as never)}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
              {( [
                ['all', 'All'],
                ['pinned', 'Pinned'],
                ['private', 'Private'],
              ] as const ).map(([fId, fLabel]) => (
                <Chip
                  key={fId}
                  label={fLabel}
                  selected={journalFilter === fId}
                  onPress={() => setJournalFilter(fId)}
                />
              ))}
            </View>

            {(() => {
              const filteredNotes = notes.filter((n) => {
                if (journalFilter === 'pinned' && !pinnedNoteIds.includes(n.id)) return false;
                if (journalQuery.trim()) {
                  const q = journalQuery.trim().toLowerCase();
                  return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
                }
                return true;
              });

              if (filteredNotes.length === 0) {
                return (
                  <EmptyState
                    icon="📓"
                    title={notes.length === 0 ? 'Your Knowledge Library Awaits' : 'No Matching Journals'}
                    description="Private by default — capture calm study reflections and notes."
                    actionLabel="Create Journal"
                    onAction={() => router.push('/journal/editor' as never)}
                  />
                );
              }

              return filteredNotes.slice(0, 20).map((note) => {
                const isPinned = pinnedNoteIds.includes(note.id);
                return (
                  <TouchableOpacity
                    key={note.id}
                    onPress={() => router.push(`/journal/editor?id=${note.id}` as never)}
                    activeOpacity={0.85}
                    style={{
                      backgroundColor: colors.surface,
                      borderRadius: BorderRadius.xl,
                      padding: Spacing.base,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Ionicons name="lock-closed-outline" size={13} color={colors.textTertiary} />
                        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                          {note.title}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() =>
                          setPinnedNoteIds((prev) =>
                            prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id]
                          )
                        }
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={isPinned ? 'Unpin journal' : 'Pin journal'}
                      >
                        <Ionicons
                          name={isPinned ? 'pin' : 'pin-outline'}
                          size={16}
                          color={isPinned ? colors.accent : colors.textTertiary}
                        />
                      </TouchableOpacity>
                    </View>
                    <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 18 }} numberOfLines={2}>
                      {stripMarkdownPreview(note.content)}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      {note.mood ? (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: BorderRadius.full, backgroundColor: colors.accentLight }}>
                          <Text style={{ fontSize: 10.5, fontWeight: '600', color: colors.accent }}>{note.mood}</Text>
                        </View>
                      ) : null}
                      <Text style={{ fontSize: 11, color: colors.textTertiary }}>
                        {new Date(note.updated_at || note.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              });
            })()}
          </View>
        )}

        {section === 'plans' && (
          <View style={styles.sectionStack}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                Goal Roadmaps ({plans.length})
              </Text>
              <Button
                title="+ New plan"
                size="sm"
                onPress={() => router.push('/planner' as never)}
              />
            </View>
            {plans.length === 0 ? (
              <EmptyState
                icon="🗺️"
                title="No Study Plans Yet"
                description="Turn big goals into structured milestone roadmaps."
                actionLabel="Create Plan"
                onAction={() => router.push('/planner' as never)}
              />
            ) : (
              plans.map((plan) => {
                const tasksForPlan = planTasks.filter((t) => t.plan_id === plan.id && !t.parent_task_id);
                const doneCount = tasksForPlan.filter((t) => Boolean(t.completed_at)).length;
                const totalCount = tasksForPlan.length;
                const pct = totalCount > 0 ? doneCount / totalCount : 0;

                return (
                  <TouchableOpacity
                    key={plan.id}
                    onPress={() => router.push('/planner' as never)}
                    activeOpacity={0.85}
                    style={{
                      backgroundColor: colors.surface,
                      borderRadius: BorderRadius.xl,
                      padding: Spacing.base,
                      gap: Spacing.sm,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                      <ProgressRing size={50} strokeWidth={5} progress={pct}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text }} tabularNums>
                          {Math.round(pct * 100)}%
                        </Text>
                      </ProgressRing>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                          {plan.title}
                        </Text>
                        {plan.description ? (
                          <Text style={{ fontSize: 12, color: colors.textSecondary }} numberOfLines={1}>
                            {plan.description}
                          </Text>
                        ) : null}
                        <Text style={{ fontSize: 11.5, color: colors.accent, fontWeight: '600' }}>
                          {totalCount > 0 ? `${doneCount} of ${totalCount} milestones done` : 'Tap to add milestones →'}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {(() => {
        const selectedAch = ACHIEVEMENTS.find((a) => a.id === selectedBadgeId);
        if (!selectedAch) return null;
        const unlocked = earnedIds.includes(selectedAch.id);
        const pinned = pinnedBadgeIds.includes(selectedAch.id);
        return (
          <BottomSheet
            visible
            onClose={() => setSelectedBadgeId(null)}
            title={selectedAch.title}
            subtitle={unlocked ? 'Unlocked achievement' : 'Locked milestone'}
          >
            <View style={{ alignItems: 'center', gap: Spacing.md, paddingBottom: Spacing.md }}>
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  backgroundColor: unlocked ? colors.accentLight : colors.surfaceSecondary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons
                  name={unlocked ? getBadgeVectorIcon(selectedAch.achievement_type) : 'lock-closed-outline'}
                  size={34}
                  color={unlocked ? colors.accent : colors.textTertiary}
                />
              </View>
              <Text style={{ fontSize: 14, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 }}>
                {selectedAch.description}
              </Text>
              {unlocked ? (
                <View style={{ flexDirection: 'row', gap: Spacing.sm, width: '100%' }}>
                  <Button
                    title={pinned ? 'Unpin from showcase' : 'Pin to profile'}
                    variant="secondary"
                    onPress={() => {
                      togglePinBadge(selectedAch.id);
                      setSelectedBadgeId(null);
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Share"
                    onPress={() => {
                      setSelectedBadgeId(null);
                      handleShareProfile();
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              ) : null}
            </View>
          </BottomSheet>
        );
      })()}

      <StudyStatusSheet
        visible={statusOpen}
        userId={userId}
        initialStatus={myStatus}
        onClose={() => setStatusOpen(false)}
        onUpdated={value => {
          invalidateCachePrefix(userId, 'own_status');
          setMyStatus(value);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing['4xl'],
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  headerTitle: {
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
  identityHeader: {
    gap: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatarImage: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: Typography.fontSize.xl, fontWeight: '700' },
  identityCopy: { flex: 1, gap: 2 },
  displayName: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  handleText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  bioText: { fontSize: Typography.fontSize.xs, lineHeight: 18, marginTop: 2 },
  countsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.sm,
  },
  countBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: TouchTarget.minimum },
  countValue: { fontSize: Typography.fontSize.base, fontWeight: '700', fontVariant: ['tabular-nums'] },
  countLabel: { fontSize: Typography.fontSize.xs },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  moreBtn: {
    width: 40,
    height: 36,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionStack: { gap: Spacing.md, marginTop: Spacing.md },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  gridCell: {
    width: '48%',
    flexGrow: 1,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: 4,
  },
  gridLabel: { fontSize: Typography.fontSize.xs },
  gridValue: { fontSize: Typography.fontSize.lg, fontWeight: '700', fontVariant: ['tabular-nums'] },
  levelStrip: {
    borderRadius: BorderRadius.xl,
    borderWidth: 0,
    padding: Spacing.md,
  },
  levelTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', marginTop: Spacing.xs },
  cardTitle: { fontSize: Typography.fontSize.base, fontWeight: '600', flex: 1 },
  caption: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  bodyText: { fontSize: Typography.fontSize.sm, lineHeight: 20, marginTop: 4 },
  flatItem: {
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flatAchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  achIcon: { fontSize: 22 },
  flexOne: { flex: 1 },
  flatPlanCard: { padding: Spacing.md, gap: 4 },
});
