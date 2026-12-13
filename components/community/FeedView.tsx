import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { ReactionBar } from '../social/ReactionBar';
import { useToastStore } from '../ui/Toast';
import { communityRepository, type FeedFilter } from '../../repositories/communityRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Alert } from '../../utils/appAlert';
import { formatShortDate } from '../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { SocialPost } from '../../types/social';

export interface FeedViewProps {
  initialFilter?: FeedFilter;
  showFilterPills?: boolean;
  showInlineCreateBtn?: boolean;
  refreshSignal?: number;
}

type FeedSortMode = 'latest' | 'relevant';

function formatPostBadge( postType: SocialPost[ 'post_type' ] ): string | null {
  if ( postType === 'achievement' ) return 'Milestone';
  if ( postType === 'question' ) return 'Question';
  if ( postType === 'study_tip' ) return 'Study tip';
  if ( postType === 'poll' ) return 'Poll';
  if ( postType === 'shared_resource' ) return 'Resource';
  return null;
}

export const FeedView: React.FC<FeedViewProps> = ( {
  initialFilter = 'community',
  showFilterPills = true,
  showInlineCreateBtn = false,
  refreshSignal = 0,
} ) => {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ filter, setFilter ] = useState<FeedFilter>( initialFilter );
  const [ sortMode, setSortMode ] = useState<FeedSortMode>( 'latest' );
  const [ posts, setPosts ] = useState<SocialPost[]>( [] );
  const [ nextCursor, setNextCursor ] = useState<string | null>( null );
  const [ loading, setLoading ] = useState( false );
  const [ loadError, setLoadError ] = useState<string | null>( null );
  const [ mutedUserIds, setMutedUserIds ] = useState<Set<string>>( new Set() );
  const [ nowMs ] = useState( () => Date.now() );

  const loadFeed = useCallback( async ( cursor: string | null = null, force = false ) => {
    if ( isGuest || !user?.id ) {
      setPosts( [] );
      setNextCursor( null );
      return;
    }
    if ( posts.length === 0 || cursor !== null ) {
      setLoading( true );
    }
    setLoadError( null );
    try {
      const res = await communityRepository.getFeed( {
        userId: user.id,
        filter,
        cursor,
        force,
      } );
      setPosts( ( prev ) => ( cursor ? [ ...prev, ...res.posts ] : res.posts ) );
      setNextCursor( res.nextCursor );
    } catch ( error ) {
      console.error( '[Feed] Could not load posts:', error );
      setLoadError( error instanceof Error ? error.message : 'Unable to load community feed.' );
    } finally {
      setLoading( false );
    }
  }, [ filter, isGuest, posts.length, user ] );

  useEffect( () => {
    const id = setTimeout( () => {
      void loadFeed( null, refreshSignal > 0 );
    }, 0 );
    return () => clearTimeout( id );
  }, [ loadFeed, refreshSignal ] );

  const handleToggleLike = async ( post: SocialPost ) => {
    if ( !user?.id ) return;
    const prevLiked = Boolean( post.liked_by_me );
    setPosts( ( list ) =>
      list.map( ( p ) =>
        p.id === post.id
          ? {
            ...p,
            liked_by_me: !prevLiked,
            likes_count: Math.max( 0, p.likes_count + ( prevLiked ? -1 : 1 ) ),
          }
          : p
      )
    );
    try {
      await communityRepository.toggleLike( post.id, user.id, prevLiked );
    } catch {
      void loadFeed( null );
    }
  };

  const handleToggleReaction = async ( post: SocialPost, emoji: string ) => {
    if ( !user?.id ) return;
    const current = post.reactions ?? [];
    const mine = current.some( ( r ) => r.emoji === emoji && r.reacted_by_me );

    setPosts( ( list ) =>
      list.map( ( p ) => {
        if ( p.id !== post.id ) return p;
        const next = [ ...( p.reactions ?? [] ) ];
        const idx = next.findIndex( ( r ) => r.emoji === emoji );
        if ( mine ) {
          if ( idx >= 0 ) {
            const count = next[ idx ].count - 1;
            if ( count <= 0 ) next.splice( idx, 1 );
            else next[ idx ] = { ...next[ idx ], count, reacted_by_me: false };
          }
        } else if ( idx >= 0 ) {
          next[ idx ] = { ...next[ idx ], count: next[ idx ].count + 1, reacted_by_me: true };
        } else {
          next.push( { emoji, count: 1, reacted_by_me: true } );
        }
        return { ...p, reactions: next };
      } )
    );

    try {
      await communityRepository.togglePostReaction( post.id, user.id, emoji, mine );
    } catch {
      void loadFeed( null, true );
    }
  };

  const handlePollVote = async ( post: SocialPost, optionIndex: number ) => {
    if ( !user?.id || post.my_poll_vote !== null && post.my_poll_vote !== undefined ) return;
    const prevVotes = post.poll_votes ?? [ 0, 0, 0, 0 ];
    const nextVotes = [ ...prevVotes ];
    while ( nextVotes.length <= optionIndex ) nextVotes.push( 0 );
    nextVotes[ optionIndex ] += 1;

    setPosts( ( list ) =>
      list.map( ( p ) => ( p.id === post.id ? { ...p, poll_votes: nextVotes, my_poll_vote: optionIndex } : p ) )
    );
    try {
      await communityRepository.votePoll( post.id, user.id, optionIndex );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to record vote.', 'error' );
      void loadFeed( null, true );
    }
  };

  const orderedPosts = useMemo( () => {
    const visible = posts.filter( ( p ) => !mutedUserIds.has( p.user_id ) );
    if ( sortMode === 'latest' ) return visible;
    // Transparent study-focused relevance: prioritizes study questions, tips, achievements, and active discussions
    const weight = ( p: SocialPost ) => {
      const typeBonus =
        p.post_type === 'question' || p.post_type === 'study_tip' || p.post_type === 'achievement' ? 3 : 1;
      const reactionCount = ( p.reactions ?? [] ).reduce( ( s, r ) => s + r.count, 0 );
      const discussion = p.comments_count * 2 + p.likes_count + reactionCount;
      const ageHours = Math.max( 1, ( nowMs - Date.parse( p.created_at ) ) / 3_600_000 );
      return ( typeBonus * 4 + discussion ) / Math.pow( ageHours + 2, 0.7 );
    };
    return [ ...visible ].sort( ( a, b ) => weight( b ) - weight( a ) );
  }, [ mutedUserIds, nowMs, posts, sortMode ] );

  if ( isGuest || !user?.id ) {
    return (
      <EmptyState
        icon="🌱"
        title="Sign In to Join the Study Community"
        description="Share verified achievements, reflections, and collaborate with friends while keeping personal focus completely offline-ready."
        actionLabel="Sign In / Create Account"
        onAction={() => router.push( '/(auth)/login' )}
      />
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        {showFilterPills ? (
          <View style={styles.filterRow}>
            {( [
              { id: 'community', label: 'Public' },
              { id: 'following', label: 'Following' },
              { id: 'friends', label: 'Friends' },
              { id: 'saved', label: 'Saved' },
            ] as const ).map( ( item ) => (
              <Chip
                key={item.id}
                label={item.label}
                selected={filter === item.id}
                onPress={() => setFilter( item.id )}
              />
            ) )}
          </View>
        ) : (
          <View style={styles.filterRow}>
            <Chip
              label="Latest"
              selected={sortMode === 'latest'}
              onPress={() => setSortMode( 'latest' )}
            />
            <Chip
              label="Study picks"
              selected={sortMode === 'relevant'}
              onPress={() => setSortMode( 'relevant' )}
            />
          </View>
        )}
        {showInlineCreateBtn && (
          <Button
            title="Post"
            size="sm"
            onPress={() => router.push( '/community/post-editor' as never )}
          />
        )}
      </View>

      {loadError ? (
        <Card variant="outlined" style={{ padding: Spacing.md, gap: Spacing.sm }}>
          <Text style={{ color: colors.textSecondary }}>{loadError}</Text>
          <Button title="Retry" size="sm" variant="outline" onPress={() => void loadFeed( null, true )} />
        </Card>
      ) : null}

      {orderedPosts.length === 0 ? (
        <EmptyState
          icon="✍️"
          title="No Posts in This Feed Yet"
          description="Share a study takeaway, question, poll, or verified focus achievement to inspire study partners."
          actionLabel="Write a Study Post"
          onAction={() => router.push( '/community/post-editor' as never )}
        />
      ) : (
        <View style={styles.feedList}>
          {orderedPosts.map( ( post, index ) => {
            const isLast = index === orderedPosts.length - 1;
            const displayAuthor =
              post.author_display_name?.trim() ||
              ( post.author_username ? `@${ post.author_username }` : null ) ||
              ( post.user_id === user.id ? user.display_name || 'You' : 'Study Partner' );
            const typeBadge = formatPostBadge( post.post_type );
            const pollOptions = Array.isArray( post.metadata?.poll_options )
              ? ( post.metadata.poll_options as string[] )
              : null;
            const totalVotes = ( post.poll_votes ?? [] ).reduce( ( s, v ) => s + v, 0 );
            const previewComment = post.preview_comments?.[ 0 ];

            return (
              <View
                key={post.id}
                style={[
                  styles.postCard,
                  {
                    borderBottomColor: colors.borderSubtle,
                    borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <View style={styles.postHeader}>
                  <TouchableOpacity
                    onPress={() => router.push( `/profile/public?userId=${ post.user_id }` as never )}
                    accessibilityRole="button"
                    style={styles.authorBtn}
                  >
                    <Avatar name={displayAuthor} uri={post.author_avatar_url} size={38} />
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.authorName, { color: colors.text } ]} numberOfLines={1}>
                        {displayAuthor}
                      </Text>
                      <Text style={[ styles.postMeta, { color: colors.textTertiary } ]} numberOfLines={1}>
                        {post.author_username ? `@${ post.author_username } · ` : ''}
                        {formatShortDate( post.created_at )}
                        {post.visibility !== 'public' ? ` · ${ post.visibility }` : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {typeBadge ? (
                    <Badge
                      label={typeBadge}
                      color={colors.accent}
                      backgroundColor={colors.accentLight}
                    />
                  ) : null}
                  <TouchableOpacity
                    onPress={() => {
                      if ( post.user_id === user.id ) {
                        Alert.alert( 'Manage post', post.title || 'Your study post', [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete post',
                            style: 'destructive',
                            onPress: () => {
                              void communityRepository.deletePost( post.id, user.id ).then( () => {
                                setPosts( ( list ) => list.filter( ( p ) => p.id !== post.id ) );
                                useToastStore.getState().show( 'Post removed.', 'info' );
                              } );
                            },
                          },
                        ] );
                      } else {
                        Alert.alert( 'Post options', `Manage post by ${ displayAuthor }`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Mute author',
                            onPress: () => {
                              setMutedUserIds( ( prev ) => new Set( [ ...prev, post.user_id ] ) );
                              useToastStore.getState().show( `Muted ${ displayAuthor } for this session.`, 'info', 4500, {
                                label: 'Undo',
                                onPress: () => setMutedUserIds( ( prev ) => {
                                  const next = new Set( prev );
                                  next.delete( post.user_id );
                                  return next;
                                } ),
                              } );
                            },
                          },
                          {
                            text: 'Report post',
                            style: 'destructive',
                            onPress: () => {
                              void communityRepository.reportContent( {
                                reporterId: user.id,
                                targetType: 'post',
                                targetId: post.id,
                                reason: 'inappropriate',
                              } );
                              useToastStore.getState().show( 'Reported post for review.', 'info' );
                            },
                          },
                        ] );
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Post options"
                    hitSlop={8}
                    style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Ionicons name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>

                {post.title ? (
                  <Text style={[ styles.postTitle, { color: colors.text } ]}>{post.title}</Text>
                ) : null}
                <Text style={[ styles.postContent, { color: colors.text } ]}>{post.content}</Text>

                {post.media_url && post.media_url.startsWith( 'https://' ) ? (
                  <Image
                    source={{ uri: post.media_url }}
                    style={[ styles.postImage, { borderColor: colors.borderSubtle } ]}
                    resizeMode="cover"
                  />
                ) : null}

                {post.post_type === 'poll' && pollOptions && pollOptions.length >= 2 && (
                  <View style={[ styles.pollCard, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
                    {pollOptions.map( ( opt, idx ) => {
                      const votes = post.poll_votes?.[ idx ] ?? 0;
                      const pct = totalVotes > 0 ? Math.round( ( votes / totalVotes ) * 100 ) : 0;
                      const isChosen = post.my_poll_vote === idx;
                      const hasVoted = post.my_poll_vote !== null && post.my_poll_vote !== undefined;
                      return (
                        <TouchableOpacity
                          key={`${ post.id }-opt-${ idx }`}
                          disabled={hasVoted}
                          onPress={() => void handlePollVote( post, idx )}
                          style={[
                            styles.pollOption,
                            {
                              borderColor: isChosen ? colors.accent : colors.borderSubtle,
                              backgroundColor: isChosen ? colors.accentLight : colors.surface,
                            },
                          ]}
                        >
                          <Text style={[ styles.pollOptText, { color: colors.text } ]}>{opt}</Text>
                          {hasVoted && (
                            <Text tabularNums style={[ styles.pollPctText, { color: isChosen ? colors.accent : colors.textSecondary } ]}>
                              {pct}%
                            </Text>
                          )}
                        </TouchableOpacity>
                      );
                    } )}
                    <Text style={[ styles.pollMeta, { color: colors.textTertiary } ]}>
                      {totalVotes} vote{totalVotes === 1 ? '' : 's'}
                      {post.my_poll_vote !== null && post.my_poll_vote !== undefined ? ' · Voted' : ' · Tap to vote'}
                    </Text>
                  </View>
                )}

                <ReactionBar
                  compact
                  reactions={post.reactions}
                  onToggleReaction={( emoji ) => void handleToggleReaction( post, emoji )}
                />

                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    onPress={() => void handleToggleLike( post )}
                    accessibilityRole="button"
                    accessibilityLabel={`Like post (${ post.likes_count })`}
                    style={styles.actionItem}
                  >
                    <Ionicons
                      name={post.liked_by_me ? 'heart' : 'heart-outline'}
                      size={18}
                      color={post.liked_by_me ? colors.danger : colors.textSecondary}
                    />
                    <Text style={[ styles.actionText, { color: colors.textSecondary } ]}>{post.likes_count}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push( `/community/comments/${ post.id }` as never )}
                    accessibilityRole="button"
                    accessibilityLabel={`Comments (${ post.comments_count })`}
                    style={styles.actionItem}
                  >
                    <Ionicons name="chatbubble-outline" size={18} color={colors.textSecondary} />
                    <Text style={[ styles.actionText, { color: colors.textSecondary } ]}>{post.comments_count}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={async () => {
                      const nextSaved = !post.saved_by_me;
                      await communityRepository.toggleSave( post.id, user.id, Boolean( post.saved_by_me ) );
                      setPosts( ( list ) =>
                        list.map( ( p ) => ( p.id === post.id ? { ...p, saved_by_me: nextSaved } : p ) )
                      );
                      useToastStore.getState().show(
                        nextSaved ? 'Saved to your collection.' : 'Removed from saved posts.',
                        'info'
                      );
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={post.saved_by_me ? 'Remove saved post' : 'Save post'}
                    style={styles.actionItem}
                  >
                    <Ionicons
                      name={post.saved_by_me ? 'bookmark' : 'bookmark-outline'}
                      size={18}
                      color={post.saved_by_me ? colors.accent : colors.textSecondary}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() =>
                      router.push(
                        `/share?template=post&entityType=post&entityId=${ post.id }&title=${ encodeURIComponent( post.title || `${ displayAuthor } on 7ask` ) }&excerpt=${ encodeURIComponent( post.content.slice( 0, 180 ) ) }&username=${ encodeURIComponent( post.author_username || '' ) }` as never
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Share post via Share Studio"
                    style={styles.actionItem}
                  >
                    <Ionicons name="share-outline" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                {previewComment && (
                  <TouchableOpacity
                    onPress={() => router.push( `/community/comments/${ post.id }` as never )}
                    style={[ styles.commentPreviewBox, { backgroundColor: colors.surfaceSecondary } ]}
                  >
                    <Text style={[ styles.commentPreviewText, { color: colors.textSecondary } ]} numberOfLines={1}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                        {previewComment.author_display_name || ( previewComment.author_username ? `@${ previewComment.author_username }` : 'Member' )}
                      </Text>
                      {'  '}
                      {previewComment.content}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          } )}

          {nextCursor && (
            <Button
              title="Load Older Posts"
              variant="outline"
              loading={loading}
              onPress={() => void loadFeed( nextCursor )}
            />
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create( {
  container: { gap: Spacing.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, flex: 1 },
  feedList: { gap: 0 },
  postCard: { paddingVertical: Spacing.md, gap: Spacing.xs },
  postHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  authorBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, minHeight: 44 },
  authorName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  postMeta: { fontSize: Typography.fontSize.xs },
  postTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  postContent: { fontSize: Typography.fontSize.sm, lineHeight: 21 },
  postImage: { width: '100%', height: 210, borderRadius: 12, borderWidth: 1, marginTop: 4 },
  pollCard: { borderRadius: BorderRadius.md, borderWidth: 1, padding: Spacing.sm, gap: 6, marginTop: 4 },
  pollOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  pollOptText: { fontSize: Typography.fontSize.sm, fontWeight: '600', flex: 1 },
  pollPctText: { fontSize: Typography.fontSize.xs, fontWeight: '800' },
  pollMeta: { fontSize: 11, marginTop: 2 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 44,
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.xs,
  },
  actionText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  commentPreviewBox: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
  },
  commentPreviewText: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
} );
