import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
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
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { PostComment, SocialPost } from '../../types/social';

export const FeedView: React.FC = () => {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ filter, setFilter ] = useState<FeedFilter>( 'community' );
  const [ posts, setPosts ] = useState<SocialPost[]>( [] );
  const [ nextCursor, setNextCursor ] = useState<string | null>( null );
  const [ loading, setLoading ] = useState( false );
  const [ expandedPostId, setExpandedPostId ] = useState<string | null>( null );
  const [ commentsByPost, setCommentsByPost ] = useState<Record<string, PostComment[]>>( {} );
  const [ commentDraft, setCommentDraft ] = useState( '' );

  const loadFeed = useCallback( async ( cursor: string | null = null ) => {
    if ( isGuest || !user?.id ) {
      setPosts( [] );
      setNextCursor( null );
      return;
    }
    setLoading( true );
    try {
      const res = await communityRepository.getFeed( {
        userId: user.id,
        filter,
        cursor,
      } );
      setPosts( ( prev ) => ( cursor ? [ ...prev, ...res.posts ] : res.posts ) );
      setNextCursor( res.nextCursor );
    } catch ( error ) {
      console.error( '[Feed] Could not load posts:', error );
    } finally {
      setLoading( false );
    }
  }, [ filter, isGuest, user ] );

  useEffect( () => {
    const id = setTimeout( () => {
      void loadFeed( null );
    }, 0 );
    return () => clearTimeout( id );
  }, [ loadFeed ] );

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
    try {
      const added = await communityRepository.addComment( postId, user.id, commentDraft );
      setCommentDraft( '' );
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
      <View style={styles.topRow}>
        <View style={styles.filterRow}>
          {( [
            { id: 'community', label: 'Public' },
            { id: 'following', label: 'Following' },
            { id: 'friends', label: 'Friends' },
          ] as const ).map( ( item ) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={filter === item.id}
              onPress={() => setFilter( item.id )}
            />
          ) )}
        </View>
        <Button
          title="Post"
          size="sm"
          onPress={() => router.push( '/community/post-editor' as never )}
        />
      </View>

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
          {posts.map( ( post ) => {
            const comments = commentsByPost[ post.id ] ?? [];
            const isExpanded = expandedPostId === post.id;
            return (
              <Card key={post.id} variant="outlined" style={styles.postCard}>
                <View style={styles.postHeader}>
                  <TouchableOpacity
                    onPress={() => router.push( `/profile/public?userId=${ post.user_id }` as never )}
                    accessibilityRole="button"
                    style={styles.authorBtn}
                  >
                    <View style={[ styles.avatar, { backgroundColor: colors.accentLight } ]}>
                      <Text style={[ styles.avatarInitial, { color: colors.accent } ]}>
                        {( post.author_display_name || post.author_username || 'S' ).charAt( 0 ).toUpperCase()}
                      </Text>
                    </View>
                    <View>
                      <Text style={[ styles.authorName, { color: colors.text } ]}>
                        {post.author_display_name || `@${ post.author_username || 'student' }`}
                      </Text>
                      <Text style={[ styles.postMeta, { color: colors.textTertiary } ]}>
                        @{post.author_username || 'user'} · {formatShortDate( post.created_at )} · {post.visibility}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <Badge
                    label={post.post_type === 'achievement' ? 'Verified' : post.post_type.replace( '_', ' ' )}
                    color={colors.accent}
                    backgroundColor={colors.accentLight}
                  />
                </View>

                {post.title ? (
                  <Text style={[ styles.postTitle, { color: colors.text } ]}>{post.title}</Text>
                ) : null}
                <Text style={[ styles.postContent, { color: colors.text } ]}>{post.content}</Text>

                <View style={[ styles.actionsRow, { borderTopColor: colors.borderSubtle } ]}>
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
                      await communityRepository.toggleSave( post.id, user.id, Boolean( post.saved_by_me ) );
                      setPosts( ( list ) =>
                        list.map( ( p ) => ( p.id === post.id ? { ...p, saved_by_me: !p.saved_by_me } : p ) )
                      );
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Save post"
                    style={styles.actionItem}
                  >
                    <Ionicons
                      name={post.saved_by_me ? 'bookmark' : 'bookmark-outline'}
                      size={18}
                      color={post.saved_by_me ? colors.accent : colors.textSecondary}
                    />
                  </TouchableOpacity>

                  {post.user_id === user.id ? (
                    <TouchableOpacity
                      onPress={async () => {
                        await communityRepository.deletePost( post.id, user.id );
                        setPosts( ( list ) => list.filter( ( p ) => p.id !== post.id ) );
                        useToastStore.getState().show( 'Post removed.', 'info' );
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Delete post"
                      style={styles.actionItem}
                    >
                      <Ionicons name="trash-outline" size={17} color={colors.danger} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      onPress={async () => {
                        await communityRepository.reportContent( {
                          reporterId: user.id,
                          targetType: 'post',
                          targetId: post.id,
                          reason: 'inappropriate',
                        } );
                        useToastStore.getState().show( 'Reported post for review.', 'info' );
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Report post"
                      style={styles.actionItem}
                    >
                      <Ionicons name="flag-outline" size={17} color={colors.textTertiary} />
                    </TouchableOpacity>
                  )}
                </View>

                {isExpanded && (
                  <View style={[ styles.commentsBox, { borderTopColor: colors.borderSubtle } ]}>
                    {comments.map( ( c ) => (
                      <View key={c.id} style={styles.commentRow}>
                        <Text style={[ styles.commentAuthor, { color: colors.text } ]}>
                          {c.author_display_name || `@${ c.author_username || 'student' }`}
                        </Text>
                        <Text style={[ styles.commentBody, { color: colors.textSecondary } ]}>{c.content}</Text>
                      </View>
                    ) )}
                    <View style={styles.commentInputRow}>
                      <TextInputField
                        value={commentDraft}
                        onChangeText={setCommentDraft}
                        placeholder="Add a constructive comment…"
                        containerStyle={{ flex: 1 }}
                      />
                      <Button title="Send" size="sm" onPress={() => void handleAddComment( post.id )} />
                    </View>
                  </View>
                )}
              </Card>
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
  feedList: { gap: Spacing.md },
  postCard: { padding: Spacing.base, gap: Spacing.sm },
  postHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  authorBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  authorName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  postMeta: { fontSize: Typography.fontSize.xs },
  postTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  postContent: { fontSize: Typography.fontSize.sm, lineHeight: 21 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: Spacing.xs, borderTopWidth: 1 },
  actionItem: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: TouchTarget.minimum, paddingHorizontal: Spacing.xs },
  actionText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  commentsBox: { gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1 },
  commentRow: { gap: 2 },
  commentAuthor: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  commentBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  commentInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
} );
