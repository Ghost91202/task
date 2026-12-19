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
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { FlowCard } from '../../components/ui/FlowCard';
import { ListRow } from '../../components/ui/ListRow';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { UnderlineTabs } from '../../components/ui/UnderlineTabs';
import { HeatmapChart } from '../../components/charts/HeatmapChart';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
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
import { formatStreakCopy } from '../../theme/ageProfiles';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { DailyStatistic, LearningNote, StudyPlan } from '../../types';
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
        const loaded = await learningRepository.getPlans(userId);
        if (current) setPlans(loaded);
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

        {/* Flat Identity Header */}
        <View style={styles.identityHeader}>
          <View style={styles.identityRow}>
            {avatarUrl && avatarUrl.startsWith('https://') ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
            ) : avatarEnabled ? (
              <TouchableOpacity
                onPress={() => router.push('/taskling' as never)}
                accessibilityRole="button"
                accessibilityLabel="Open Tasklings companion"
              >
                <CompanionAvatar personaId={avatarId} state="greeting" size={72} />
              </TouchableOpacity>
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: colors.accentLight }]}>
                <Text style={[styles.avatarInitial, { color: colors.accent }]}>
                  {displayName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.identityCopy}>
              <Text style={[styles.displayName, { color: colors.text }]} numberOfLines={1}>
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
                <TouchableOpacity onPress={() => setStatusOpen(true)} style={{ marginTop: 4 }}>
                  <Text style={[styles.handleText, { color: colors.accent }]} numberOfLines={1}>
                    {formatStudyStatusLabel(myStatus) || '+ Set study status'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {!isGuest && (
            <View style={[styles.countsRow, { borderColor: colors.borderSubtle }]}>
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

          <View style={styles.heroActions}>
            {isGuest ? (
              <Button
                title="Sign In / Create 7ask Account"
                size="sm"
                onPress={() => router.push('/(auth)/login')}
                style={{ flex: 1 }}
              />
            ) : (
              <>
                <Button
                  title="Edit profile"
                  size="sm"
                  variant="outline"
                  onPress={() => router.push('/profile/edit' as never)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Share"
                  size="sm"
                  variant="outline"
                  onPress={handleShareProfile}
                  style={{ flex: 1 }}
                />
                <TouchableOpacity
                  onPress={() => router.push(`/profile/public?preview=1&userId=${userId}` as never)}
                  accessibilityRole="button"
                  accessibilityLabel="Preview public profile"
                  style={[styles.moreBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.surface }]}
                >
                  <Ionicons name="ellipsis-horizontal" size={18} color={colors.text} />
                </TouchableOpacity>
              </>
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
            <View style={styles.twoColGrid}>
              <View style={[styles.gridCell, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>Level</Text>
                <Text style={[styles.gridValue, { color: colors.text }]}>
                  {String(levelNum).padStart(2, '0')}
                </Text>
              </View>
              <View style={[styles.gridCell, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>Focus time</Text>
                <Text style={[styles.gridValue, { color: colors.text }]}>
                  {formatMinutes(totalFocusMinutes)}
                </Text>
              </View>
              <View style={[styles.gridCell, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>Streak</Text>
                <Text style={[styles.gridValue, { color: colors.text }]}>
                  {currentStreak > 0 ? `${currentStreak} ${currentStreak === 1 ? 'day' : 'days'}` : formatStreakCopy(0)}
                </Text>
              </View>
              <View style={[styles.gridCell, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.gridLabel, { color: colors.textSecondary }]}>XP</Text>
                <Text style={[styles.gridValue, { color: colors.accent }]}>{totalXp}</Text>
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
            <View>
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
              ownPosts.map((post) => (
                <View key={post.id} style={[styles.flatItem, { borderBottomColor: colors.borderSubtle }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                      {post.title || post.post_type.replace('_', ' ')}
                    </Text>
                    <Badge label={post.visibility} color={colors.accent} backgroundColor={colors.accentLight} />
                  </View>
                  <Text style={[styles.bodyText, { color: colors.textSecondary }]} numberOfLines={3}>
                    {post.content}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {section === 'achievements' && (
          <View style={styles.sectionStack}>
            <FlowCard variant="aurora" radius="standard">
              <View style={styles.rowBetween}>
                <View style={styles.flexOne}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Study Milestones</Text>
                  <Text style={[styles.bodyText, { color: colors.textSecondary, marginTop: 2 }]}>
                    {earnedCatalog.length} of {ACHIEVEMENTS.length} unlocked · Tap any earned badge to pin to showcase
                  </Text>
                </View>
                <Badge
                  label={`${Math.round((earnedCatalog.length / Math.max(1, ACHIEVEMENTS.length)) * 100)}%`}
                  color={colors.accent}
                  backgroundColor={colors.accentLight}
                />
              </View>
            </FlowCard>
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
            {ACHIEVEMENTS.filter((ach) => {
              if (badgeCategory === 'all') return true;
              if (badgeCategory === 'focus') return ach.achievement_type === 'sessions' || ach.achievement_type === 'hours' || ach.achievement_type === 'deep_work';
              if (badgeCategory === 'consistency') return ach.achievement_type === 'streak';
              return ach.achievement_type === 'daily_goal' || ach.achievement_type === 'weekly_goal';
            }).map((ach) => {
              const unlocked = earnedIds.includes(ach.id);
              const pinned = pinnedBadgeIds.includes(ach.id);
              const progressHint =
                !unlocked && ach.id === 'first_session'
                  ? `${Math.min(1, completedSessionsCount)} of 1 session`
                  : !unlocked && ach.id === 'sessions_5'
                    ? `${Math.min(5, completedSessionsCount)} of 5 sessions`
                    : !unlocked && ach.id === 'streak_3'
                      ? `${Math.min(3, currentStreak)} of 3 days`
                      : !unlocked && ach.id === 'streak_7'
                        ? `${Math.min(7, currentStreak)} of 7 days`
                        : null;
              return (
                <TouchableOpacity
                  key={ach.id}
                  disabled={!unlocked}
                  onPress={() => togglePinBadge(ach.id)}
                  accessibilityRole={unlocked ? 'button' : 'none'}
                  style={[styles.flatAchRow, { borderBottomColor: colors.borderSubtle }]}
                >
                  <Text style={styles.achIcon}>{ach.icon}</Text>
                  <View style={styles.flexOne}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>{ach.title}</Text>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {ach.description}
                      {progressHint ? ` · ${progressHint}` : ''}
                    </Text>
                  </View>
                  <Badge
                    label={pinned ? 'Pinned' : unlocked ? 'Earned' : 'Locked'}
                    color={pinned ? colors.accent : unlocked ? colors.success : colors.textSecondary}
                    backgroundColor={pinned || unlocked ? colors.accentLight : colors.surfaceSecondary}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {section === 'journals' && (
          <View style={styles.sectionStack}>
            <Button
              title="Open Journal in Learn"
              size="sm"
              onPress={() => router.push('/learn/journal' as never)}
            />
            {notes.length === 0 ? (
              <EmptyState
                icon="📓"
                title="No Journal Entries Yet"
                description="Private by default — write and manage entries in Learn → Journal."
              />
            ) : (
              notes.slice(0, 20).map((note) => (
                <TouchableOpacity
                  key={note.id}
                  onPress={() => router.push(`/journal/editor?id=${note.id}` as never)}
                  style={[styles.flatItem, { borderBottomColor: colors.borderSubtle }]}
                >
                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                    {note.title}
                  </Text>
                  <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={2}>
                    {stripMarkdownPreview(note.content)}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {section === 'plans' && (
          <View style={styles.sectionStack}>
            <Button
              title="Open Study Planner"
              size="sm"
              onPress={() => router.push('/planner' as never)}
            />
            {plans.length === 0 ? (
              <EmptyState
                icon="🗺️"
                title="No Study Plans Yet"
                description="Build structured plans and goals inside the canonical Planner."
                actionLabel="Open Planner"
                onAction={() => router.push('/planner' as never)}
              />
            ) : (
              plans.map((plan) => (
                <Card key={plan.id} variant="flat" style={styles.flatPlanCard}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>{plan.title}</Text>
                  {plan.description ? (
                    <Text style={[styles.caption, { color: colors.textSecondary }]} numberOfLines={2}>
                      {plan.description}
                    </Text>
                  ) : null}
                </Card>
              ))
            )}
          </View>
        )}
      </ScrollView>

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
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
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
