import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { AnimatedProgressFill } from '../motion/MotionPrimitives';
import { useSettingsStore } from '../../stores/settingsStore';
import { formatShortDate } from '../../utils/timeUtils';
import {
  createMultiTapRecognizer,
  REACTION_LEVEL_LIST,
  REACTION_LEVELS,
  type ReactionLevel,
} from '../../utils/reactionLevels';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { SocialPost } from '../../types/social';

interface QuotedPostPayload {
  id?: string;
  author_name?: string;
  author_username?: string | null;
  content?: string;
  created_at?: string;
}

export interface CommunityPostProps {
  post: SocialPost;
  currentUserId: string;
  currentUserDisplayName?: string | null;
  isLast?: boolean;
  onPressAuthor: ( userId: string ) => void;
  onPressOptions: ( post: SocialPost, displayAuthor: string ) => void;
  onToggleLike: ( post: SocialPost ) => void;
  onToggleReaction: ( post: SocialPost, emoji: string ) => void;
  onPollVote: ( post: SocialPost, optionIndex: number ) => void;
  onPressComments: ( post: SocialPost ) => void;
  onToggleSave: ( post: SocialPost ) => void;
  onPressShare: ( post: SocialPost, displayAuthor: string ) => void;
}

function formatPostBadge( postType: SocialPost[ 'post_type' ] ): string | null {
  if ( postType === 'achievement' ) return 'Milestone';
  if ( postType === 'question' ) return 'Question';
  if ( postType === 'study_tip' ) return 'Study tip';
  if ( postType === 'poll' ) return 'Poll';
  if ( postType === 'shared_resource' ) return 'Resource';
  return null;
}

function extractQuotedPost( metadata: Record<string, unknown> | undefined ): QuotedPostPayload | null {
  if ( !metadata ) return null;
  const candidate = metadata.quoted_post ?? metadata.repost_of;
  if ( typeof candidate !== 'object' || candidate === null || Array.isArray( candidate ) ) {
    return null;
  }
  const obj = candidate as Record<string, unknown>;
  if ( typeof obj.content !== 'string' || !obj.content.trim() ) return null;
  return {
    id: typeof obj.id === 'string' ? obj.id : undefined,
    author_name: typeof obj.author_name === 'string' ? obj.author_name : undefined,
    author_username: typeof obj.author_username === 'string' ? obj.author_username : null,
    content: obj.content,
    created_at: typeof obj.created_at === 'string' ? obj.created_at : undefined,
  };
}

export const CommunityPost = React.memo( function CommunityPost( {
  post,
  currentUserId,
  currentUserDisplayName,
  isLast = false,
  onPressAuthor,
  onPressOptions,
  onToggleLike,
  onToggleReaction,
  onPollVote,
  onPressComments,
  onToggleSave,
  onPressShare,
}: CommunityPostProps ) {
  const { colors } = useSettingsStore();
  const reduceMotion = useReducedMotion();
  const [ expanded, setExpanded ] = useState( false );
  const [ activeBurstEmoji, setActiveBurstEmoji ] = useState( '❤️' );
  const [ activeBurstLabel, setActiveBurstLabel ] = useState( '' );
  const [ levelPickerOpen, setLevelPickerOpen ] = useState( false );
  const recognizerRef = useRef<ReturnType<typeof createMultiTapRecognizer> | null>( null );

  const likeScale = useSharedValue( 1 );
  const burstScale = useSharedValue( 0 );
  const burstOpacity = useSharedValue( 0 );

  useEffect( () => {
    return () => {
      recognizerRef.current?.cancel();
    };
  }, [] );

  useEffect( () => {
    if ( reduceMotion ) return;
    if ( post.liked_by_me ) {
      likeScale.value = withSequence(
        withSpring( 1.28, { damping: 12, stiffness: 360 } ),
        withSpring( 1, { damping: 14, stiffness: 300 } )
      );
    }
  }, [ likeScale, post.liked_by_me, reduceMotion ] );

  const likeAnimStyle = useAnimatedStyle( () => ( {
    transform: [ { scale: likeScale.value } ],
  } ) );

  const burstStyle = useAnimatedStyle( () => ( {
    opacity: burstOpacity.value,
    transform: [ { scale: burstScale.value } ],
  } ) );

  const triggerReactionBurst = ( level: ReactionLevel ) => {
    const meta = REACTION_LEVELS[ level ];
    setActiveBurstEmoji( meta.emoji );
    setActiveBurstLabel( meta.label );
    if ( level === 2 ) {
      if ( !post.liked_by_me ) onToggleLike( post );
    } else {
      const alreadyReacted = ( post.reactions ?? [] ).some( ( r ) => r.emoji === meta.emoji && r.reacted_by_me );
      if ( !alreadyReacted ) {
        onToggleReaction( post, meta.emoji );
      }
    }
    if ( reduceMotion ) return;
    burstScale.set(
      withSequence(
        withSpring( level >= 4 ? 1.32 : 1.15, { damping: 11, stiffness: 320 } ),
        withTiming( 1.42, { duration: 170 } ),
        withTiming( 0, { duration: 120 } )
      )
    );
    burstOpacity.set(
      withSequence(
        withTiming( 0.96, { duration: 70 } ),
        withTiming( 0.96, { duration: 290 } ),
        withTiming( 0, { duration: 220 } )
      )
    );
  };

  const handleContentPress = () => {
    if ( !recognizerRef.current ) {
      recognizerRef.current = createMultiTapRecognizer( {
        onResolve: ( level ) => {
          triggerReactionBurst( level );
        },
      } );
    }
    recognizerRef.current.registerTap();
  };

  const displayAuthor =
    post.author_display_name?.trim() ||
    ( post.author_username ? `@${ post.author_username }` : null ) ||
    ( post.user_id === currentUserId ? currentUserDisplayName || 'You' : 'Study Partner' );

  const typeBadge = formatPostBadge( post.post_type );
  const pollOptions = Array.isArray( post.metadata?.poll_options )
    ? ( post.metadata.poll_options as string[] ).filter( ( o ) => typeof o === 'string' && o.trim().length > 0 )
    : null;
  const quotedPost = extractQuotedPost( post.metadata as Record<string, unknown> | undefined );
  const isRepost = Boolean( post.metadata && ( post.metadata as Record<string, unknown> ).repost_author );
  const repostAuthor =
    typeof ( post.metadata as Record<string, unknown> | undefined )?.repost_author === 'string'
      ? String( ( post.metadata as Record<string, unknown> ).repost_author )
      : null;

  const totalVotes = ( post.poll_votes ?? [] ).reduce( ( sum, v ) => sum + v, 0 );
  const hasVoted = post.my_poll_vote !== null && post.my_poll_vote !== undefined;
  const previewComment = post.preview_comments?.[ 0 ];
  const isLongText = post.content.length > 260;

  return (
    <View
      style={[
        styles.postCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
          marginBottom: isLast ? 0 : Spacing.sm,
        },
      ]}
    >
      {isRepost && repostAuthor ? (
        <View style={styles.repostBanner}>
          <Ionicons name="repeat-outline" size={13} color={colors.textTertiary} />
          <Text style={[ styles.repostText, { color: colors.textTertiary } ]}>
            {repostAuthor} reposted
          </Text>
        </View>
      ) : null}

      <View style={styles.postHeader}>
        <TouchableOpacity
          onPress={() => onPressAuthor( post.user_id )}
          accessibilityRole="button"
          accessibilityLabel={`View profile for ${ displayAuthor }`}
          style={styles.authorBtn}
        >
          <Avatar name={displayAuthor} uri={post.author_avatar_url} size={38} />
          <View style={styles.authorInfo}>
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
          <Badge label={typeBadge} color={colors.accent} backgroundColor={colors.accentLight} />
        ) : null}

        <TouchableOpacity
          onPress={() => onPressOptions( post, displayAuthor )}
          accessibilityRole="button"
          accessibilityLabel="Post options"
          hitSlop={8}
          style={styles.optionsBtn}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        activeOpacity={1}
        onPress={handleContentPress}
        onLongPress={() => setLevelPickerOpen( ( prev ) => !prev )}
        delayLongPress={320}
        style={[
          styles.bodyWrap,
          post.post_type === 'achievement' && { backgroundColor: colors.accentLight, borderRadius: 16, padding: 14 },
          post.post_type === 'shared_resource' && { backgroundColor: colors.surfaceSecondary, borderRadius: 16, padding: 14 },
        ]}>
        {post.post_type === 'achievement' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Ionicons name="trophy" size={18} color={colors.highlight} />
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>Milestone reached</Text>
          </View>
        )}
        {post.post_type === 'question' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <Ionicons name="help-circle-outline" size={15} color={colors.accent} />
            <Text style={{ color: colors.accent, fontWeight: '600', fontSize: 12 }}>
              {post.comments_count > 0 ? `${ post.comments_count } ${ post.comments_count === 1 ? 'answer' : 'answers' }` : 'Needs an answer'}
            </Text>
          </View>
        )}
        {post.title ? (
          <Text style={[ styles.postTitle, { color: colors.text } ]}>{post.title}</Text>
        ) : null}

        {post.content ? (
          <View>
            <Text
              style={[ styles.postContent, { color: colors.text } ]}
              numberOfLines={isLongText && !expanded ? 5 : undefined}
            >
              {post.content}
            </Text>
            {isLongText ? (
              <TouchableOpacity
                onPress={() => setExpanded( ( v ) => !v )}
                accessibilityRole="button"
                hitSlop={6}
                style={styles.expandToggle}
              >
                <Text style={[ styles.expandLabel, { color: colors.accent } ]}>
                  {expanded ? 'Show less' : 'Read more'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {post.media_url && post.media_url.startsWith( 'https://' ) ? (
          <Image
            source={{ uri: post.media_url }}
            style={[ styles.postImage, { borderColor: colors.borderSubtle } ]}
            resizeMode="cover"
          />
        ) : null}

        <Animated.View pointerEvents="none" style={[ styles.heartBurst, burstStyle ]}>
          <Text style={styles.burstEmoji}>{activeBurstEmoji}</Text>
          {activeBurstLabel ? (
            <View style={[ styles.burstPill, { backgroundColor: colors.surface } ]}>
              <Text style={[ styles.burstLabel, { color: colors.text } ]}>{activeBurstLabel}</Text>
            </View>
          ) : null}
        </Animated.View>
      </TouchableOpacity>

      {levelPickerOpen ? (
        <View
          style={[
            styles.levelPicker,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          {REACTION_LEVEL_LIST.map( ( lvl ) => {
            const selected = lvl.level === 2
              ? Boolean( post.liked_by_me )
              : Boolean( ( post.reactions ?? [] ).some( ( r ) => r.emoji === lvl.emoji && r.reacted_by_me ) );
            return (
              <TouchableOpacity
                key={lvl.key}
                accessibilityRole="button"
                accessibilityLabel={`React with ${ lvl.label } (${ lvl.level } taps)`}
                accessibilityState={{ selected }}
                onPress={() => {
                  setLevelPickerOpen( false );
                  if ( lvl.level === 2 ) {
                    onToggleLike( post );
                  } else {
                    onToggleReaction( post, lvl.emoji );
                  }
                }}
                style={[
                  styles.levelBtn,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : 'transparent',
                    borderWidth: 1,
                  },
                ]}
              >
                <Text style={styles.levelEmoji}>{lvl.emoji}</Text>
                <Text style={[ styles.levelText, { color: selected ? colors.accent : colors.text } ]}>{lvl.label}</Text>
              </TouchableOpacity>
            );
          } )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="React with Appreciate"
            onPress={() => {
              setLevelPickerOpen( false );
              onToggleReaction( post, '👏' );
            }}
            style={[
              styles.levelBtn,
              {
                backgroundColor: ( post.reactions ?? [] ).some( ( r ) => r.emoji === '👏' && r.reacted_by_me )
                  ? colors.accentLight
                  : colors.surfaceSecondary,
                borderColor: ( post.reactions ?? [] ).some( ( r ) => r.emoji === '👏' && r.reacted_by_me )
                  ? colors.accent
                  : 'transparent',
                borderWidth: 1,
              },
            ]}
          >
            <Text style={styles.levelEmoji}>👏</Text>
            <Text style={[ styles.levelText, { color: colors.text } ]}>Appreciate</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {quotedPost ? (
        <TouchableOpacity
          disabled={!quotedPost.id}
          onPress={() => {
            if ( quotedPost.id ) {
              onPressComments( { ...post, id: quotedPost.id } );
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Open quoted post"
          style={[
            styles.quotedCard,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={[ styles.quotedAuthor, { color: colors.text } ]} numberOfLines={1}>
            {quotedPost.author_name || 'Study Partner'}
            {quotedPost.author_username ? (
              <Text style={{ color: colors.textTertiary, fontWeight: '500' }}>
                {' '}@{quotedPost.author_username}
              </Text>
            ) : null}
          </Text>
          <Text style={[ styles.quotedBody, { color: colors.textSecondary } ]} numberOfLines={3}>
            {quotedPost.content}
          </Text>
        </TouchableOpacity>
      ) : null}

      {post.post_type === 'poll' && pollOptions && pollOptions.length >= 2 ? (
        <View
          style={[
            styles.pollCard,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          {pollOptions.map( ( opt, idx ) => {
            const votes = post.poll_votes?.[ idx ] ?? 0;
            const pct = totalVotes > 0 ? Math.round( ( votes / totalVotes ) * 100 ) : 0;
            const isChosen = post.my_poll_vote === idx;

            return (
              <TouchableOpacity
                key={`${ post.id }-opt-${ idx }`}
                disabled={hasVoted}
                accessibilityRole="button"
                accessibilityLabel={
                  hasVoted ? `${ opt }: ${ pct }%` : `Vote for ${ opt }`
                }
                accessibilityState={{ selected: isChosen, disabled: hasVoted }}
                onPress={() => onPollVote( post, idx )}
                style={[
                  styles.pollOption,
                  {
                    borderColor: isChosen ? colors.accent : colors.borderSubtle,
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                {hasVoted ? (
                  <View style={styles.pollBarTrack}>
                    <AnimatedProgressFill
                      progress={pct / 100}
                      height={42}
                      color={isChosen ? colors.accentLight : colors.borderSubtle}
                      trackColor="transparent"
                    />
                  </View>
                ) : null}
                <View style={styles.pollOptionContent}>
                  <View style={styles.pollLabelRow}>
                    {isChosen ? (
                      <Ionicons name="checkmark-circle" size={15} color={colors.accent} />
                    ) : null}
                    <Text
                      style={[
                        styles.pollOptText,
                        { color: colors.text, fontWeight: isChosen ? '700' : '600' },
                      ]}
                      numberOfLines={2}
                    >
                      {opt}
                    </Text>
                  </View>
                  {hasVoted ? (
                    <Text
                      tabularNums
                      style={[
                        styles.pollPctText,
                        { color: isChosen ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {pct}%
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          } )}
          <Text style={[ styles.pollMeta, { color: colors.textTertiary } ]}>
            {totalVotes} vote{totalVotes === 1 ? '' : 's'}
            {hasVoted ? ' · Voted' : ' · Tap an option to vote'}
          </Text>
        </View>
      ) : null}

      {( post.reactions ?? [] ).some( ( r ) => r.count > 0 ) ? (
        <View style={styles.unifiedSummaryRow}>
          {( post.reactions ?? [] )
            .filter( ( r ) => r.count > 0 )
            .map( ( r ) => (
              <TouchableOpacity
                key={r.emoji}
                onPress={() => onToggleReaction( post, r.emoji )}
                accessibilityRole="button"
                accessibilityLabel={`${ r.emoji } ${ r.count }`}
                style={[
                  styles.unifiedChip,
                  {
                    backgroundColor: r.reacted_by_me ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: r.reacted_by_me ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={styles.unifiedEmoji}>{r.emoji}</Text>
                <Text
                  tabularNums
                  style={[
                    styles.unifiedCount,
                    { color: r.reacted_by_me ? colors.accent : colors.textSecondary },
                  ]}
                >
                  {r.count}
                </Text>
              </TouchableOpacity>
            ) )}
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={() => onToggleLike( post )}
          onLongPress={() => setLevelPickerOpen( ( v ) => !v )}
          delayLongPress={240}
          accessibilityRole="button"
          accessibilityLabel={`React or like post (${ post.likes_count }). Hold for more reactions`}
          accessibilityState={{ selected: Boolean( post.liked_by_me ) }}
          style={styles.actionItem}
        >
          <Animated.View style={likeAnimStyle}>
            <Ionicons
              name={post.liked_by_me ? 'heart' : 'heart-outline'}
              size={19}
              color={post.liked_by_me ? colors.danger : colors.textSecondary}
            />
          </Animated.View>
          <Text
            tabularNums
            style={[
              styles.actionText,
              { color: post.liked_by_me ? colors.danger : colors.textSecondary },
            ]}
          >
            {post.likes_count}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onPressComments( post )}
          accessibilityRole="button"
          accessibilityLabel={`Comments (${ post.comments_count })`}
          style={styles.actionItem}
        >
          <Ionicons name="chatbubble-outline" size={18} color={colors.textSecondary} />
          <Text tabularNums style={[ styles.actionText, { color: colors.textSecondary } ]}>
            {post.comments_count}
          </Text>
        </TouchableOpacity>

        <View style={styles.actionsSpacer} />

        <TouchableOpacity
          onPress={() => onToggleSave( post )}
          accessibilityRole="button"
          accessibilityLabel={post.saved_by_me ? 'Remove saved post' : 'Save post'}
          accessibilityState={{ selected: Boolean( post.saved_by_me ) }}
          style={styles.actionItem}
        >
          <Ionicons
            name={post.saved_by_me ? 'bookmark' : 'bookmark-outline'}
            size={18}
            color={post.saved_by_me ? colors.accent : colors.textSecondary}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onPressShare( post, displayAuthor )}
          accessibilityRole="button"
          accessibilityLabel="Share post"
          style={styles.actionItem}
        >
          <Ionicons name="share-outline" size={18} color={colors.textSecondary} />
        </TouchableOpacity>

        {post.post_type === 'question' && (
          <TouchableOpacity
            onPress={() => onPressComments( post )}
            accessibilityRole="button"
            accessibilityLabel="Answer question"
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: BorderRadius.full,
              backgroundColor: colors.accentLight,
              marginLeft: 4,
            }}
          >
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Answer →</Text>
          </TouchableOpacity>
        )}
      </View>

      {previewComment ? (
        <TouchableOpacity
          onPress={() => onPressComments( post )}
          accessibilityRole="button"
          accessibilityLabel="View all comments"
          style={[ styles.commentPreviewBox, { backgroundColor: colors.surfaceSecondary } ]}
        >
          <Text style={[ styles.commentPreviewText, { color: colors.textSecondary } ]} numberOfLines={2}>
            <Text style={{ fontWeight: '700', color: colors.text }}>
              {previewComment.author_display_name ||
                ( previewComment.author_username ? `@${ previewComment.author_username }` : 'Member' )}
            </Text>
            {'  '}
            {previewComment.content}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
} );

const styles = StyleSheet.create( {
  postCard: {
    borderRadius: BorderRadius.xl,
    borderWidth: 0,
    padding: Spacing.base,
    gap: Spacing.xs,
  },
  repostBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 46,
    marginBottom: -2,
  },
  repostText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  authorBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, minHeight: 44 },
  authorInfo: { flex: 1 },
  authorName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  postMeta: { fontSize: Typography.fontSize.xs },
  optionsBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', marginTop: 2 },
  bodyWrap: { position: 'relative', gap: 4 },
  heartBurst: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -48,
    marginTop: -44,
    width: 96,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  burstEmoji: { fontSize: 48 },
  burstPill: {
    borderRadius: BorderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  burstLabel: { fontSize: 10, fontWeight: '700' },
  levelPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 6,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  levelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  levelEmoji: { fontSize: 14 },
  levelText: { fontSize: 11, fontWeight: '700' },
  postContent: { fontSize: Typography.fontSize.sm, lineHeight: 21 },
  expandToggle: { alignSelf: 'flex-start', paddingVertical: 4 },
  expandLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  postImage: { width: '100%', height: 210, borderRadius: BorderRadius.md, borderWidth: 1, marginTop: 4 },
  quotedCard: {
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.sm,
    gap: 3,
    marginTop: 4,
  },
  quotedAuthor: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  quotedBody: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  pollCard: {
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.sm,
    gap: 6,
    marginTop: 4,
  },
  pollOption: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: 'center',
  },
  pollBarTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  pollOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    gap: Spacing.xs,
  },
  pollLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  pollOptText: { fontSize: Typography.fontSize.sm, flex: 1 },
  pollPctText: { fontSize: Typography.fontSize.xs, fontWeight: '800' },
  pollMeta: { fontSize: 11, marginTop: 2 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 2 },
  unifiedSummaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  unifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  unifiedEmoji: { fontSize: 13 },
  unifiedCount: { fontSize: 11, fontWeight: '700' },
  actionsSpacer: { flex: 1 },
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
