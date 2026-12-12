import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Alert } from '../../utils/appAlert';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { EmptyState } from '../ui/EmptyState';
import { TextInputField } from '../ui/TextInput';
import { useToastStore } from '../ui/Toast';
import { communityRepository, type FeedFilter } from '../../repositories/communityRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { formatShortDate } from '../../utils/timeUtils';
import { shareText } from '../../utils/shareText';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { PostComment, SocialPost } from '../../types/social';

export interface FeedViewProps {
  initialFilter?: FeedFilter;
  showFilterPills?: boolean;
  showInlineCreateBtn?: boolean;
  refreshSignal?: number;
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
  const [ posts, setPosts ] = useState<SocialPost[]>( [] );
  const [ nextCursor, setNextCursor ] = useState<string | null>( null );
  const [ loading, setLoading ] = useState( false );
  const [ loadError, setLoadError ] = useState<string | null>( null );
  const [ expandedPostId, setExpandedPostId ] = useState<string | null>( null );
  const [ commentsByPost, setCommentsByPost ] = useState<Record<string, PostComment[]>>( {} );
  const [ commentDraft, setCommentDraft ] = useState( '' );
  const [ mutedUserIds, setMutedUserIds ] = useState<Set<string>>( new Set() );
  const [ replyTargetByPost, setReplyTargetByPost ] = useState<Record<string, PostComment | null>>( {} );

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

  const handleToggleComments = async ( postId: string ) => {
    if ( expandedPostId === postId ) {
      setExpandedPostId( null );
      return;
    }
    setExpandedPostId( postId );
    try {
      const list = await communityRepository.getComments( postId );
      setCommentsByPost( ( prev ) => ( { ...prev, [ postId ]: list } ) );
    } catch { }
  };

  const handleAddComment = async ( postId: string ) => {
    if ( !user?.id || !commentDraft.trim() ) return;
    const replyTarget = replyTargetByPost[ postId ] ?? null;
    try {
      const added = await communityRepository.addComment(
        postId,
        user.id,
        commentDraft,
        replyTarget?.id ?? null
      );
      setCommentDraft( '' );
      setReplyTargetByPost( ( prev ) => ( { ...prev, [ postId ]: null } ) );
      setCommentsByPost( ( prev ) => ( {
        ...prev,
        [ postId ]: [ ...( prev[ postId ] ?? [] ), {
          ...added,
          author_display_name: user.display_name,
        } ],
      } ) );
      setPosts( ( list ) =>
        list.map( ( p ) => ( p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p ) )
      );
    } catch ( error ) {
      useToastStore.getState().show( error instanceof Error ? error.message : 'Unable to post comment.', 'error' );
    }
  };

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
      {( showFilterPills || showInlineCreateBtn ) && (
        <View style={styles.topRow}>
          {showFilterPills && (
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
          )}
          {showInlineCreateBtn && (
            <Button
              title="Post"
              size="sm"
              onPress={() => router.push( '/community/post-editor' as never )}
            />
          )}
        </View>
      )}

      {loadError ? (
        <Card variant="outlined" style={{ padding: Spacing.md, gap: Spacing.sm }}>
          <Text style={{ color: colors.textSecondary }}>{loadError}</Text>
          <Button title="Retry" size="sm" variant="outline" onPress={() => void loadFeed( null, true )} />
        </Card>
      ) : null}

      {posts.length === 0 ? (
        <EmptyState
          icon="✍️"
          title="No Posts in This Feed Yet"
          description="Share a study takeaway, learning question, or verified focus achievement to inspire study partners."
          actionLabel="Write a Study Post"
          onAction={() => router.push( '/community/post-editor' as never )}
        />
      ) : (
        <View style={styles.feedList}>
          {posts.filter( ( p ) => !mutedUserIds.has( p.user_id ) ).map( ( post, index ) => {
            const comments = commentsByPost[ post.id ] ?? [];
            const isExpanded = expandedPostId === post.id;
            const isLast = index === posts.length - 1;
            const displayAuthor = post.author_display_name || ( post.author_username ? `@${ post.author_username }` : '7ask Member' );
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
                    <View style={[ styles.avatar, { backgroundColor: colors.accentLight } ]}>
                      <Text style={[ styles.avatarInitial, { color: colors.accent } ]}>
                        {displayAuthor.charAt( 0 ).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.authorName, { color: colors.text } ]} numberOfLines={1}>
                        {displayAuthor}
                      </Text>
                      <Text style={[ styles.postMeta, { color: colors.textTertiary } ]} numberOfLines={1}>
                        {post.author_username ? `@${ post.author_username } · ` : ''}{formatShortDate( post.created_at )}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {post.post_type === 'achievement' ? (
                    <Badge
                      label="Milestone"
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
                    onPress={() => void handleToggleComments( post.id )}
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
                    onPress={() => void shareText(
                      post.title || `${ displayAuthor } on 7ask`,
                      `${ post.title ? `${ post.title }\n\n` : '' }${ post.content }`
                    )}
                    accessibilityRole="button"
                    accessibilityLabel="Share post"
                    style={styles.actionItem}
                  >
                    <Ionicons name="share-outline" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                {isExpanded && (
                  <View style={[ styles.commentsBox, { borderTopColor: colors.borderSubtle } ]}>
                    {comments.map( ( c ) => (
                      <View
                        key={c.id}
                        style={[
                          styles.commentRow,
                          c.parent_comment_id
                            ? [ styles.replyRow, { borderLeftColor: colors.border } ]
                            : undefined,
                        ]}
                      >
                        <View style={styles.commentMetaRow}>
                          <Text style={[ styles.commentAuthor, { color: colors.text } ]}>
                            {c.author_display_name || `@${ c.author_username || 'student' }`}
                          </Text>
                          {!c.parent_comment_id && (
                            <TouchableOpacity
                              onPress={() =>
                                setReplyTargetByPost( ( prev ) => ( { ...prev, [ post.id ]: c } ) )
                              }
                            >
                              <Text style={[ styles.replyLink, { color: colors.accent } ]}>Reply</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                        <Text style={[ styles.commentBody, { color: colors.textSecondary } ]}>{c.content}</Text>
                      </View>
                    ) )}
                    {replyTargetByPost[ post.id ] && (
                      <View style={[ styles.replyBanner, { backgroundColor: colors.surfaceSecondary } ]}>
                        <Text style={[ styles.replyBannerText, { color: colors.textSecondary } ]} numberOfLines={1}>
                          Replying to {replyTargetByPost[ post.id ]?.author_display_name || `@${ replyTargetByPost[ post.id ]?.author_username || 'student' }`}
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            setReplyTargetByPost( ( prev ) => ( { ...prev, [ post.id ]: null } ) )
                          }
                        >
                          <Text style={[ styles.replyLink, { color: colors.danger } ]}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.commentInputRow}>
                      <TextInputField
                        value={commentDraft}
                        onChangeText={setCommentDraft}
                        placeholder={replyTargetByPost[ post.id ] ? 'Write a reply…' : 'Add a constructive comment…'}
                        containerStyle={{ flex: 1 }}
                      />
                      <Button title="Send" size="sm" onPress={() => void handleAddComment( post.id )} />
                    </View>
                  </View>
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
  postCard: { paddingVertical: Spacing.md, gap: Spacing.sm },
  postHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  authorBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, minHeight: 44 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  authorName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  postMeta: { fontSize: Typography.fontSize.xs },
  postTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  postContent: { fontSize: Typography.fontSize.sm, lineHeight: 21 },
  postImage: { width: '100%', height: 210, borderRadius: 12, borderWidth: 1, marginTop: 4 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingTop: Spacing.xs },
  actionItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 44, minHeight: TouchTarget.minimum, paddingHorizontal: Spacing.xs },
  actionText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  commentsBox: { gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1 },
  commentRow: { gap: 2 },
  replyRow: { marginLeft: Spacing.md, paddingLeft: Spacing.sm, borderLeftWidth: 2 },
  commentMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  commentAuthor: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  replyLink: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: 8,
  },
  replyBannerText: { fontSize: Typography.fontSize.xs, flex: 1, marginRight: Spacing.sm },
  commentBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  commentInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
} );
