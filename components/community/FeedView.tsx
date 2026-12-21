import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  ScrollView,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { ShimmerSkeleton } from '../motion/MotionPrimitives';
import { CommunityPost } from './CommunityPost';
import { useToastStore } from '../ui/Toast';
import { communityRepository, type FeedFilter } from '../../repositories/communityRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Alert } from '../../utils/appAlert';
import { getPostDomainRelevance,rankInterest } from '../../utils/domainAccess';
import { Spacing } from '../../theme/spacing';
import type { SocialPost } from '../../types/social';

export interface FeedViewProps {
  initialFilter?: FeedFilter;
  showFilterPills?: boolean;
  showFollowingSubFilter?: boolean;
  showInlineCreateBtn?: boolean;
  refreshSignal?: number;
  refreshing?: boolean;
  onRefresh?: () => void;
  listHeader?: React.ReactElement | null;
  listFooter?: React.ReactElement | null;
  contentContainerStyle?: object;
}

type FeedSortMode = 'latest' | 'relevant';

export const FeedView: React.FC<FeedViewProps> = ({
  initialFilter = 'community',
  showFilterPills = false,
  showFollowingSubFilter = false,
  showInlineCreateBtn = false,
  refreshSignal = 0,
  refreshing = false,
  onRefresh,
  listHeader = null,
  listFooter = null,
  contentContainerStyle,
}) => {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors, userPersona, personaSubtype, jobRole, secondaryInterests, onboardingProfile } = useSettingsStore();

  const [filter, setFilter] = useState<FeedFilter>(initialFilter);
  const [sortMode, setSortMode] = useState<FeedSortMode>('latest');
  const [domainOnly, setDomainOnly] = useState(true);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mutedUserIds, setMutedUserIds] = useState<Set<string>>(new Set());
  const [nowMs] = useState(() => Date.now());

  const owner = user?.id;
  const sequence = React.useRef(0);
  const pendingPage = React.useRef<string | null>(null);
  const loadFeed = useCallback(
    async (cursor: string | null = null, force = false) => {
      if (cursor && pendingPage.current === cursor) return;
      pendingPage.current = cursor;
      const request = ++sequence.current;
      if (isGuest || !owner) {
        setPosts([]);
        setNextCursor(null);
        setInitialLoading(false);
        return;
      }
      if (cursor !== null) setLoading(true);
      setLoadError(null);
      try {
        const res = await communityRepository.getFeed({
          userId: owner,
          filter,
          cursor,
          force,
        });
        if (sequence.current !== request) return;
        setPosts((prev) => {
          if (!cursor) return res.posts;
          const existingIds = new Set(prev.map((p) => p.id));
          return [...prev, ...res.posts.filter((p) => !existingIds.has(p.id))];
        });
        setNextCursor(res.nextCursor);
      } catch (error) {
        if (sequence.current !== request) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to load community feed.');
      } finally {
        if (sequence.current === request) {
          pendingPage.current = null;
          setLoading(false);
          setInitialLoading(false);
        }
      }
    },
    [filter, isGuest, owner]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      setPosts([]);
      setNextCursor(null);
      setInitialLoading(true);
      void loadFeed();
    }, 0);
    return () => clearTimeout(id);
  }, [loadFeed]);

  const lastRefresh = React.useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal > lastRefresh.current) {
      lastRefresh.current = refreshSignal;
      void loadFeed(null, true);
    }
  }, [loadFeed, refreshSignal]);

  const handleToggleLike = useCallback(
    async (post: SocialPost) => {
      if (!user?.id) return;
      const prevLiked = Boolean(post.liked_by_me);
      const prevCount = post.likes_count;
      setPosts((list) =>
        list.map((p) =>
          p.id === post.id
            ? {
                ...p,
                liked_by_me: !prevLiked,
                likes_count: Math.max(0, prevCount + (prevLiked ? -1 : 1)),
              }
            : p
        )
      );
      try {
        await communityRepository.setUnifiedPostReaction(
          post.id,
          user.id,
          prevLiked ? null : 'like',
          '❤️',
          prevLiked,
          false
        );
      } catch {
        setPosts((list) =>
          list.map((p) =>
            p.id === post.id ? { ...p, liked_by_me: prevLiked, likes_count: prevCount } : p
          )
        );
        useToastStore.getState().show('Could not update like. Reverted.', 'error');
      }
    },
    [user]
  );

  const handleToggleReaction = useCallback(
    async (post: SocialPost, emoji: string) => {
      if (!user?.id) return;
      const prevReactions = post.reactions ?? [];
      const mine = prevReactions.some((r) => r.emoji === emoji && r.reacted_by_me);

      setPosts((list) =>
        list.map((p) => {
          if (p.id !== post.id) return p;
          const next = [...prevReactions];
          const idx = next.findIndex((r) => r.emoji === emoji);
          if (mine) {
            if (idx >= 0) {
              const count = next[idx].count - 1;
              if (count <= 0) next.splice(idx, 1);
              else next[idx] = { ...next[idx], count, reacted_by_me: false };
            }
          } else if (idx >= 0) {
            next[idx] = { ...next[idx], count: next[idx].count + 1, reacted_by_me: true };
          } else {
            next.push({ emoji, count: 1, reacted_by_me: true });
          }
          return { ...p, reactions: next };
        })
      );

      const emojiToType: Record<string, 'excited' | 'super_support' | 'mind_blown' | 'appreciate'> = {
        '🔥': 'excited',
        '⚡': 'super_support',
        '✨': 'mind_blown',
        '🤯': 'mind_blown',
        '👏': 'appreciate',
      };
      const mappedType = mine ? null : (emojiToType[emoji] ?? 'appreciate');

      try {
        await communityRepository.setUnifiedPostReaction(
          post.id,
          user.id,
          mappedType,
          emoji,
          Boolean(post.liked_by_me),
          mine
        );
      } catch {
        setPosts((list) =>
          list.map((p) => (p.id === post.id ? { ...p, reactions: prevReactions } : p))
        );
      }
    },
    [user]
  );

  const handlePollVote = useCallback(
    async (post: SocialPost, optionIndex: number) => {
      if (!user?.id || (post.my_poll_vote !== null && post.my_poll_vote !== undefined)) return;
      const prevVotes = post.poll_votes ?? [0, 0, 0, 0];
      const prevVoteChoice = post.my_poll_vote ?? null;
      const nextVotes = [...prevVotes];
      while (nextVotes.length <= optionIndex) nextVotes.push(0);
      nextVotes[optionIndex] += 1;

      setPosts((list) =>
        list.map((p) =>
          p.id === post.id ? { ...p, poll_votes: nextVotes, my_poll_vote: optionIndex } : p
        )
      );
      try {
        await communityRepository.votePoll(post.id, user.id, optionIndex);
      } catch (err) {
        setPosts((list) =>
          list.map((p) =>
            p.id === post.id ? { ...p, poll_votes: prevVotes, my_poll_vote: prevVoteChoice } : p
          )
        );
        useToastStore
          .getState()
          .show(err instanceof Error ? err.message : 'Unable to record vote.', 'error');
      }
    },
    [user]
  );

  const handleToggleSave = useCallback(
    async (post: SocialPost) => {
      if (!user?.id) return;
      const prevSaved = Boolean(post.saved_by_me);
      const nextSaved = !prevSaved;
      setPosts((list) =>
        list.map((p) => (p.id === post.id ? { ...p, saved_by_me: nextSaved } : p))
      );
      try {
        await communityRepository.toggleSave(post.id, user.id, prevSaved);
        useToastStore
          .getState()
          .show(nextSaved ? 'Saved to your collection.' : 'Removed from saved posts.', 'info');
      } catch {
        setPosts((list) =>
          list.map((p) => (p.id === post.id ? { ...p, saved_by_me: prevSaved } : p))
        );
        useToastStore.getState().show('Could not update saved state.', 'error');
      }
    },
    [user]
  );

  const handlePressAuthor = useCallback(
    (authorId: string) => {
      router.push(`/profile/public?userId=${authorId}` as never);
    },
    [router]
  );

  const handlePressComments = useCallback(
    (post: SocialPost) => {
      router.push(`/community/comments/${post.id}` as never);
    },
    [router]
  );

  const handlePressShare = useCallback(
    (post: SocialPost, displayAuthor: string) => {
      router.push(
        `/share?template=post&entityType=post&entityId=${post.id}&title=${encodeURIComponent(
          post.title || `${displayAuthor} on 7ask`
        )}&excerpt=${encodeURIComponent(post.content.slice(0, 180))}&username=${encodeURIComponent(
          post.author_username || ''
        )}` as never
      );
    },
    [router]
  );

  const handlePressOptions = useCallback(
    (post: SocialPost, displayAuthor: string) => {
      if (!user?.id) return;
      if (post.user_id === user.id) {
        Alert.alert('Manage post', post.title || 'Your study post', [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete post',
            style: 'destructive',
            onPress: () => {
              void communityRepository.deletePost(post.id, user.id).then(() => {
                setPosts((list) => list.filter((p) => p.id !== post.id));
                useToastStore.getState().show('Post removed.', 'info');
              });
            },
          },
        ]);
      } else {
        Alert.alert('Post options', `Manage post by ${displayAuthor}`, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Mute author',
            onPress: () => {
              setMutedUserIds((prev) => new Set([...prev, post.user_id]));
              useToastStore.getState().show(`Muted ${displayAuthor} for this session.`, 'info', 4500, {
                label: 'Undo',
                onPress: () =>
                  setMutedUserIds((prev) => {
                    const next = new Set(prev);
                    next.delete(post.user_id);
                    return next;
                  }),
              });
            },
          },
          {
            text: 'Report post',
            style: 'destructive',
            onPress: () => {
              void communityRepository.reportContent({
                reporterId: user.id,
                targetType: 'post',
                targetId: post.id,
                reason: 'inappropriate',
              });
              useToastStore.getState().show('Reported post for review.', 'info');
            },
          },
        ]);
      }
    },
    [user]
  );

  const orderedPosts = useMemo(() => {
    const userDomainCtx = { persona: userPersona, subtype: personaSubtype, jobRole };
    const visible = posts.filter((p) => {
      if (mutedUserIds.has(p.user_id)) return false;
      if (!domainOnly || filter === 'following' || filter === 'friends' || filter === 'saved') {
        return true;
      }
      const text = `${p.content ?? ''} ${p.post_type ?? ''}`;
      return getPostDomainRelevance(userDomainCtx, text).relevant;
    });
    if (sortMode === 'latest') return visible;
    const weight = (p: SocialPost) => {
      const domainScore = rankInterest(userDomainCtx, [p.content,p.post_type].join(' '),secondaryInterests,
        [onboardingProfile?.educationLevel,onboardingProfile?.targetExamOrSemester].join(' ')).score;
      const typeBonus =
        p.post_type === 'question' || p.post_type === 'study_tip' || p.post_type === 'achievement'
          ? 3
          : 1;
      const reactionCount = (p.reactions ?? []).reduce((s, r) => s + r.count, 0);
      const discussion = p.comments_count * 2 + p.likes_count + reactionCount;
      const ageHours = Math.max(1, (nowMs - Date.parse(p.created_at)) / 3_600_000);
      return domainScore + (typeBonus * 4 + discussion) / Math.pow(ageHours + 2, 0.7);
    };
    return visible.map(post=>({post,score:weight(post)})).sort((a,b)=>b.score-a.score).map(item=>item.post);
  }, [secondaryInterests,onboardingProfile,domainOnly, filter, jobRole, mutedUserIds, nowMs, personaSubtype, posts, sortMode, userPersona]);

  const headerNode = (
    <View style={styles.headerBlock}>
      {listHeader}
      <View style={styles.topRow}>
        {showFilterPills ? (
          <View style={styles.filterRow}>
            {(
              [
                { id: 'community', label: 'Public' },
                { id: 'following', label: 'Following' },
                { id: 'friends', label: 'Friends' },
                { id: 'saved', label: 'Saved' },
              ] as const
            ).map((item) => (
              <Chip
                key={item.id}
                label={item.label}
                selected={filter === item.id}
                onPress={() => setFilter(item.id)}
              />
            ))}
            <Chip
              label={domainOnly ? 'For My Domain' : 'All Domains'}
              selected={domainOnly}
              onPress={() => setDomainOnly((prev) => !prev)}
            />
          </View>
        ) : showFollowingSubFilter ? (
          <View style={styles.filterRow}>
            <Chip label="Friends only" selected={filter === 'friends'}
              onPress={() => { sequence.current++; setPosts([]); setNextCursor(null); setFilter(filter === 'friends' ? 'following' : 'friends'); }} />
          </View>
        ) : filter !== 'saved' ? (
          <Chip label={sortMode === 'latest' ? 'Latest ↓' : 'Study picks ↓'}
            selected={sortMode === 'relevant'}
            onPress={() => setSortMode(sortMode === 'latest' ? 'relevant' : 'latest')} />
        ) : null}

        {showInlineCreateBtn && (
          <Button
            title="Post"
            size="sm"
            onPress={() => router.push('/community/post-editor' as never)}
          />
        )}
      </View>

      {loadError ? (
        <Card variant="outlined" style={styles.errorCard}>
          <Text style={{ color: colors.textSecondary }}>{loadError}</Text>
          <Button title="Retry" size="sm" variant="outline" onPress={() => void loadFeed(null, true)} />
        </Card>
      ) : null}
    </View>
  );

  const footerNode = (
    <View style={styles.footerBlock}>
      {nextCursor ? (
        <Button
          title="Load Older Posts"
          variant="outline"
          loading={loading}
          onPress={() => void loadFeed(nextCursor)}
        />
      ) : null}
      {listFooter}
    </View>
  );

  if (isGuest || !user?.id) {
    return (
      <ScrollView contentContainerStyle={contentContainerStyle}>
        {listHeader}
        <EmptyState
          icon="🌱"
          title="Sign In to Join the Study Community"
          description="Share verified achievements, reflections, and collaborate with friends while keeping personal focus completely offline-ready."
          actionLabel="Sign In / Create Account"
          onAction={() => router.push('/(auth)/login')}
        />
        {listFooter}
      </ScrollView>
    );
  }

  return (
    <FlatList
      data={initialLoading && orderedPosts.length === 0 ? [] : orderedPosts}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => (
        <CommunityPost
          post={item}
          currentUserId={user.id}
          currentUserDisplayName={user.display_name}
          isLast={index === orderedPosts.length - 1}
          onPressAuthor={handlePressAuthor}
          onPressOptions={handlePressOptions}
          onToggleLike={(post) => void handleToggleLike(post)}
          onToggleReaction={(post, emoji) => void handleToggleReaction(post, emoji)}
          onPollVote={(post, idx) => void handlePollVote(post, idx)}
          onPressComments={handlePressComments}
          onToggleSave={(post) => void handleToggleSave(post)}
          onPressShare={handlePressShare}
        />
      )}
      ListHeaderComponent={headerNode}
      ListEmptyComponent={
        initialLoading ? (
          <View style={styles.skeletonWrap}>
            <ShimmerSkeleton height={116} radius={12} />
            <ShimmerSkeleton height={116} radius={12} />
            <ShimmerSkeleton height={116} radius={12} />
          </View>
        ) : (
          <EmptyState
            icon="✍️"
            title={filter === 'saved' ? 'No Saved Posts Yet' : 'No Posts Here Yet'}
            description={
              filter === 'saved'
                ? 'Bookmark helpful study posts to revisit them here anytime.'
                : 'Share a study takeaway, question, poll, or milestone with peers.'
            }
            actionLabel={filter === 'saved' ? undefined : 'Write a Post'}
            onAction={
              filter === 'saved'
                ? undefined
                : () => router.push('/community/post-editor' as never)
            }
          />
        )
      }
      ListFooterComponent={footerNode}
      onEndReached={() => {
        if (nextCursor && !loading) void loadFeed(nextCursor);
      }}
      onEndReachedThreshold={0.45}
      showsVerticalScrollIndicator={false}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={7}
      removeClippedSubviews
      contentContainerStyle={contentContainerStyle}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
          />
        ) : undefined
      }
    />
  );
};

const styles = StyleSheet.create({
  headerBlock: { gap: Spacing.sm, marginBottom: Spacing.xs },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, flex: 1 },
  errorCard: { padding: Spacing.md, gap: Spacing.sm },
  skeletonWrap: { gap: Spacing.md, paddingVertical: Spacing.sm },
  footerBlock: { gap: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing['4xl'] },
});
