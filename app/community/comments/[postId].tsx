import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import { AppText as Text } from '../../../components/ui/AppText';
import { Avatar } from '../../../components/ui/Avatar';
import { Chip } from '../../../components/ui/Chip';
import { EmojiPickerSheet } from '../../../components/social/EmojiPickerSheet';
import { ReactionBar } from '../../../components/social/ReactionBar';
import { useToastStore } from '../../../components/ui/Toast';
import { communityRepository } from '../../../repositories/communityRepository';
import { isSupabaseConfigured, supabase } from '../../../services/supabase/client';
import { useAuthStore } from '../../../stores/authStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import { clearDraft, loadDraft, saveDraft } from '../../../utils/draftStorage';
import { Alert } from '../../../utils/appAlert';
import { formatShortDate } from '../../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../../theme/spacing';
import { Typography } from '../../../theme/typography';
import type { PostComment, SocialPost } from '../../../types/social';

type CommentSort = 'oldest' | 'latest' | 'top';

const QUICK_SUPPORT_REPLIES = [
  'Keep Going! 💪',
  'Proud of You! 🌟',
  "Let's Study Together! 🤝",
  'Great Progress! 🔥',
  'Helpful! ✅',
];

export default function PostCommentsScreen() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? '';

  const [ post, setPost ] = useState<SocialPost | null>( null );
  const [ comments, setComments ] = useState<PostComment[]>( [] );
  const [ sort, setSort ] = useState<CommentSort>( 'oldest' );
  const [ hasMore, setHasMore ] = useState( false );
  const [ draft, setDraft ] = useState( '' );
  const [ replyTarget, setReplyTarget ] = useState<PostComment | null>( null );
  const [ editingComment, setEditingComment ] = useState<PostComment | null>( null );
  const [ expandedThreads, setExpandedThreads ] = useState<Set<string>>( new Set() );
  const [ emojiOpen, setEmojiOpen ] = useState( false );
  const [ sending, setSending ] = useState( false );

  const inputRef = useRef<ComponentRef<typeof TextInput>>( null );
  const flatListRef = useRef<FlatList<PostComment>>( null );

  const loadComments = useCallback( async ( offset = 0 ) => {
    if ( !postId || !isSupabaseConfigured ) return;
    try {
      if ( offset === 0 ) {
        const { data: postRow } = await supabase
          .from( 'posts' )
          .select( 'id,user_id,group_id,post_type,visibility,title,content,media_url,metadata,likes_count,comments_count,is_hidden,created_at,updated_at' )
          .eq( 'id', postId )
          .maybeSingle();
        if ( postRow ) setPost( postRow as SocialPost );
      }
      const page = await communityRepository.getComments( postId, userId, sort, 40, offset );
      setHasMore( page.length === 40 );
      setComments( ( prev ) => ( offset === 0 ? page : [ ...prev, ...page ] ) );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to load comments.', 'error' );
    }
  }, [ postId, sort, userId ] );

  useFocusEffect(
    useCallback( () => {
      void loadComments( 0 );
    }, [ loadComments ] )
  );

  // Restore draft
  useEffect( () => {
    if ( !postId || !userId ) return;
    void loadDraft<{ text?: string }>( 'post_comment', userId, postId ).then( ( d ) => {
      if ( d?.text ) setDraft( d.text );
    } );
  }, [ postId, userId ] );

  useEffect( () => {
    if ( !postId || !userId || editingComment ) return;
    const t = setTimeout( () => {
      void saveDraft( 'post_comment', userId, postId, { text: draft } );
    }, 350 );
    return () => clearTimeout( t );
  }, [ draft, editingComment, postId, userId ] );

  // Organize top-level comments & replies (capping visual depth to 1 level + View replies toggle)
  const { topLevel, repliesByParent } = useMemo( () => {
    const map = new Map<string, PostComment[]>();
    const roots: PostComment[] = [];
    const byId = new Map( comments.map( ( c ) => [ c.id, c ] ) );

    const resolveRootId = ( c: PostComment ): string | null => {
      let cur: PostComment | undefined = c;
      let steps = 0;
      while ( cur?.parent_comment_id && steps < 10 ) {
        const parent = byId.get( cur.parent_comment_id );
        if ( !parent ) return cur.parent_comment_id;
        if ( !parent.parent_comment_id ) return parent.id;
        cur = parent;
        steps += 1;
      }
      return cur?.parent_comment_id ?? null;
    };

    for ( const c of comments ) {
      if ( !c.parent_comment_id ) {
        roots.push( c );
      } else {
        const rootId = resolveRootId( c ) ?? c.parent_comment_id;
        const arr = map.get( rootId ) ?? [];
        arr.push( c );
        map.set( rootId, arr );
      }
    }
    return { topLevel: roots, repliesByParent: map };
  }, [ comments ] );

  const handleSubmit = async () => {
    if ( !postId || !userId || !draft.trim() || sending ) return;
    const content = draft.trim();

    if ( editingComment ) {
      setSending( true );
      try {
        await communityRepository.editComment( editingComment.id, userId, content );
        setComments( ( prev ) =>
          prev.map( ( c ) => ( c.id === editingComment.id ? { ...c, content, edited_at: new Date().toISOString() } : c ) )
        );
        setEditingComment( null );
        setDraft( '' );
      } catch ( err ) {
        useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to edit comment.', 'error' );
      } finally {
        setSending( false );
      }
      return;
    }

    const tempId = `opt-${ Crypto.randomUUID() }`;
    const parentId = replyTarget?.id ?? null;
    const optimistic: PostComment = {
      id: tempId,
      post_id: postId,
      user_id: userId,
      parent_comment_id: parentId,
      content,
      created_at: new Date().toISOString(),
      author_display_name: user?.display_name ?? 'You',
      author_username: user?.username ?? null,
      reactions: [],
      pending: true,
    };

    setComments( ( prev ) => [ ...prev, optimistic ] );
    if ( parentId ) {
      setExpandedThreads( ( prev ) => new Set( [ ...prev, parentId ] ) );
    }
    setDraft( '' );
    setReplyTarget( null );
    void clearDraft( 'post_comment', userId, postId );
    setSending( true);

    try {
      const saved = await communityRepository.addComment( postId, userId, content, parentId );
      setComments( ( prev ) =>
        prev.map( ( c ) =>
          c.id === tempId
            ? {
              ...saved,
              author_display_name: user?.display_name ?? null,
              author_username: user?.username ?? null,
              reactions: [],
            }
            : c
        )
      );
      setPost( ( prev ) => ( prev ? { ...prev, comments_count: prev.comments_count + 1 } : prev ) );
      setTimeout( () => flatListRef.current?.scrollToEnd( { animated: true } ), 120 );
    } catch {
      setComments( ( prev ) => prev.map( ( c ) => ( c.id === tempId ? { ...c, pending: false, failed: true } : c ) ) );
      useToastStore.getState().show( 'Comment failed to post. Tap it to retry.', 'error' );
    } finally {
      setSending( false );
    }
  };

  const handleToggleCommentReaction = async ( comment: PostComment, emoji: string ) => {
    if ( !userId || comment.pending || comment.failed ) return;
    const mine = Boolean( comment.reactions?.some( ( r ) => r.emoji === emoji && r.reacted_by_me ) );
    setComments( ( prev ) =>
      prev.map( ( c ) => {
        if ( c.id !== comment.id ) return c;
        const next = [ ...( c.reactions ?? [] ) ];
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
        return { ...c, reactions: next };
      } )
    );
    try {
      await communityRepository.toggleCommentReaction( comment.id, userId, emoji, mine );
    } catch { }
  };

  const renderComment = ( item: PostComment, isReply: boolean ) => {
    const authorLabel =
      item.author_display_name || ( item.author_username ? `@${ item.author_username }` : 'Study Partner' );
    const isMine = item.user_id === userId;

    return (
      <View
        key={item.id}
        style={[
          styles.commentRow,
          isReply && [ styles.replyRow, { borderLeftColor: colors.border } ],
        ]}
      >
        <TouchableOpacity onPress={() => router.push( `/profile/public?userId=${ item.user_id }` as never )}>
          <Avatar name={authorLabel} uri={item.author_avatar_url} size={isReply ? 26 : 32} />
        </TouchableOpacity>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.commentMetaRow}>
            <Text style={[ styles.commentAuthor, { color: colors.text } ]}>{authorLabel}</Text>
            <Text style={[ styles.commentTime, { color: colors.textTertiary } ]}>
              {formatShortDate( item.created_at )}
              {item.edited_at ? ' · edited' : ''}
              {item.pending ? ' · sending' : item.failed ? ' · failed' : ''}
            </Text>
          </View>
          <Text style={[ styles.commentBody, { color: colors.text } ]}>{item.content}</Text>

          <View style={styles.commentActions}>
            <ReactionBar
              compact
              reactions={item.reactions}
              onToggleReaction={( emoji ) => void handleToggleCommentReaction( item, emoji )}
            />
            <TouchableOpacity
              onPress={() => {
                setReplyTarget( item );
                setEditingComment( null );
                inputRef.current?.focus();
              }}
              hitSlop={6}
            >
              <Text style={[ styles.actionLink, { color: colors.accent } ]}>Reply</Text>
            </TouchableOpacity>
            {isMine && !item.pending && (
              <>
                <TouchableOpacity
                  onPress={() => {
                    setEditingComment( item );
                    setReplyTarget( null );
                    setDraft( item.content );
                    inputRef.current?.focus();
                  }}
                  hitSlop={6}
                >
                  <Text style={[ styles.actionLink, { color: colors.textSecondary } ]}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    Alert.alert( 'Delete comment?', 'This removes your comment.', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => {
                          void communityRepository.deleteComment( item.id, userId ).then( () => {
                            setComments( ( prev ) => prev.filter( ( c ) => c.id !== item.id ) );
                          } );
                        },
                      },
                    ] );
                  }}
                  hitSlop={6}
                >
                  <Text style={[ styles.actionLink, { color: colors.danger } ]}>Delete</Text>
                </TouchableOpacity>
              </>
            )}
            {!isMine && (
              <TouchableOpacity
                onPress={() => {
                  void communityRepository.reportContent( {
                    reporterId: userId,
                    targetType: 'comment',
                    targetId: item.id,
                    reason: 'inappropriate',
                  } );
                  useToastStore.getState().show( 'Comment reported.', 'info' );
                }}
                hitSlop={6}
              >
                <Text style={[ styles.actionLink, { color: colors.textTertiary } ]}>Report</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.title, { color: colors.text } ]}>
          Comments {post ? `(${ post.comments_count })` : ''}
        </Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 6 : 0}
      >
        <FlatList
          ref={flatListRef}
          data={topLevel}
          keyExtractor={( item ) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={[ styles.listContent, { paddingBottom: Spacing.xl } ]}
          ListHeaderComponent={
            <View style={{ gap: Spacing.sm, marginBottom: Spacing.sm }}>
              {post && (
                <View style={[ styles.postContext, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
                  {post.title ? <Text style={[ styles.postTitle, { color: colors.text } ]}>{post.title}</Text> : null}
                  <Text style={[ styles.postExcerpt, { color: colors.textSecondary } ]} numberOfLines={3}>
                    {post.content}
                  </Text>
                </View>
              )}
              <View style={styles.sortRow}>
                {( [
                  { id: 'oldest', label: 'Oldest' },
                  { id: 'latest', label: 'Latest' },
                  { id: 'top', label: 'Top' },
                ] as { id: CommentSort; label: string }[] ).map( ( s ) => (
                  <Chip key={s.id} label={s.label} selected={sort === s.id} onPress={() => setSort( s.id )} />
                ) )}
              </View>
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity onPress={() => void loadComments( comments.length )} style={styles.loadMoreBtn}>
                <Text style={[ styles.actionLink, { color: colors.accent } ]}>Load more comments</Text>
              </TouchableOpacity>
            ) : undefined
          }
          ListEmptyComponent={
            <Text style={[ styles.emptyText, { color: colors.textSecondary } ]}>
              No comments yet. Share a constructive thought below.
            </Text>
          }
          renderItem={( { item } ) => {
            const replies = repliesByParent.get( item.id ) ?? [];
            const isThreadExpanded = expandedThreads.has( item.id ) || replies.length <= 2;
            const visibleReplies = isThreadExpanded ? replies : replies.slice( 0, 1 );

            return (
              <View style={[ styles.threadCard, { borderBottomColor: colors.borderSubtle } ]}>
                {renderComment( item, false )}
                {visibleReplies.map( ( r ) => renderComment( r, true ) )}
                {replies.length > 2 && !expandedThreads.has( item.id ) && (
                  <TouchableOpacity
                    onPress={() => setExpandedThreads( ( prev ) => new Set( [ ...prev, item.id ] ) )}
                    style={styles.viewRepliesBtn}
                  >
                    <Text style={[ styles.actionLink, { color: colors.accent } ]}>
                      View {replies.length - 1} more {replies.length - 1 === 1 ? 'reply' : 'replies'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
        />

        {( replyTarget || editingComment ) && (
          <View style={[ styles.replyBanner, { backgroundColor: colors.surfaceSecondary, borderTopColor: colors.borderSubtle } ]}>
            <Text style={[ styles.replyBannerText, { color: colors.textSecondary } ]} numberOfLines={1}>
              {editingComment
                ? 'Editing your comment'
                : `Replying to ${ replyTarget?.author_display_name || `@${ replyTarget?.author_username || 'student' }` }`}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setReplyTarget( null );
                setEditingComment( null );
                if ( editingComment ) setDraft( '' );
              }}
              accessibilityLabel="Cancel"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.quickRepliesRow,
            { backgroundColor: colors.background, borderTopColor: colors.borderSubtle },
          ]}
        >
          {QUICK_SUPPORT_REPLIES.map( ( phrase ) => (
            <TouchableOpacity
              key={phrase}
              accessibilityRole="button"
              accessibilityLabel={`Insert quick reply: ${ phrase }`}
              onPress={() => {
                setDraft( ( prev ) => ( prev.trim() ? `${ prev.trim() } ${ phrase }` : phrase ) );
                inputRef.current?.focus();
              }}
              style={[
                styles.quickReplyChip,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={[ styles.quickReplyText, { color: colors.text } ]}>{phrase}</Text>
            </TouchableOpacity>
          ) )}
        </ScrollView>

        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.borderSubtle,
            },
          ]}
        >
          <TouchableOpacity onPress={() => setEmojiOpen( true )} accessibilityLabel="Insert emoji" style={styles.iconBtn}>
            <Ionicons name="happy-outline" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={setDraft}
            placeholder={replyTarget ? 'Write a reply…' : 'Add a constructive comment…'}
            placeholderTextColor={colors.textTertiary}
            multiline
            maxLength={2000}
            style={[ styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary } ]}
          />
          <TouchableOpacity
            onPress={() => void handleSubmit()}
            disabled={!draft.trim() || sending}
            accessibilityLabel="Send comment"
            style={[ styles.sendBtn, { backgroundColor: draft.trim() ? colors.accent : colors.surfaceSecondary } ]}
          >
            <Ionicons name="send" size={18} color={draft.trim() ? colors.onAccent : colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <EmojiPickerSheet
        visible={emojiOpen}
        onClose={() => setEmojiOpen( false )}
        onSelect={( emoji ) => setDraft( ( prev ) => `${ prev }${ emoji }` )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '700', textAlign: 'center' },
  listContent: { padding: Spacing.md, gap: Spacing.sm, flexGrow: 1 },
  postContext: { padding: Spacing.sm, borderRadius: BorderRadius.md, borderWidth: 1, gap: 4 },
  postTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  postExcerpt: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  sortRow: { flexDirection: 'row', gap: Spacing.xs },
  threadCard: { paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, gap: Spacing.sm },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  replyRow: { marginLeft: 32, paddingLeft: Spacing.sm, borderLeftWidth: 2 },
  commentMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  commentAuthor: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  commentTime: { fontSize: 11 },
  commentBody: { fontSize: Typography.fontSize.sm, lineHeight: 19 },
  commentActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap', marginTop: 2 },
  actionLink: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  viewRepliesBtn: { marginLeft: 32, paddingVertical: 4 },
  loadMoreBtn: { alignSelf: 'center', paddingVertical: Spacing.sm },
  emptyText: { textAlign: 'center', padding: Spacing.xl, fontSize: Typography.fontSize.sm },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  replyBannerText: { fontSize: Typography.fontSize.xs, flex: 1 },
  quickRepliesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickReplyChip: {
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  quickReplyText: { fontSize: 11, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xs,
    borderTopWidth: 1,
    gap: 6,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    fontSize: Typography.fontSize.sm,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
