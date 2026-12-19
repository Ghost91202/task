import { readPage } from '../services/supabase/pageRpc';
import { cursorFor, pageBoundary } from '../utils/pageCursor';
import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { fetchWithCache, invalidateCachePrefix } from '../utils/queryCache';
import { isUuid } from '../utils/idUtils';
import { getCountryAliases, normalizeCountryName } from '../utils/worldGlobeMath';
import type {
  GroupRole,
  PostComment,
  PostType,
  PostVisibility,
  ReactionSummary,
  ReportReason,
  SocialNotification,
  SocialPost,
  StudyGroup,
} from '../types/social';

export type FeedFilter = 'community' | 'following' | 'friends' | 'group' | 'saved';

function sanitizeImageUrl( url?: string | null ): string | null {
  if ( !url ) return null;
  const trimmed = url.trim();
  if ( !trimmed ) return null;
  try {
    const parsed = new URL( trimmed );
    if ( parsed.protocol !== 'https:' ) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const POST_COLUMNS =
  'id,user_id,group_id,post_type,visibility,title,content,media_url,metadata,likes_count,comments_count,is_hidden,created_at,updated_at';

export const communityRepository = {
  async getFeed( params: {
    userId: string;
    filter: FeedFilter;
    groupId?: string | null;
    cursor?: string | null;
    limit?: number;
    force?: boolean;
  } ): Promise<{ posts: SocialPost[]; nextCursor: string | null }> {
    if ( !isSupabaseConfigured ) return { posts: [], nextCursor: null };
    const { data } = await fetchWithCache( {
        userId: params.userId,
        namespace: 'feed',
        paramsKey: `${ params.filter }:${ params.groupId || 'all' }:${ params.limit ?? 15 }:${ params.cursor ?? '' }`,
        staleTimeMs: 60_000,
        force: params.force,
        fetcher: () => this._fetchFeedPage( params ),
      } );
    return data;
  },

  async _fetchFeedPage( params: {
    userId: string;
    filter: FeedFilter;
    groupId?: string | null;
    cursor?: string | null;
    limit?: number;
  } ): Promise<{ posts: SocialPost[]; nextCursor: string | null }> {
    const limit = Math.min(50, Math.max(1, params.limit ?? 15));
    const { time, id } = pageBoundary(params.cursor);
    const page = await readPage<SocialPost[]>('get_feed_page', {
      p_filter: params.filter, p_group_id: params.groupId ?? null,
      p_before: time, p_id: id, p_limit: limit,
    });
    if (page) {
      return { posts: page, nextCursor: page.length === limit ? cursorFor(page[page.length - 1]) : null };
    }

    let query = supabase
      .from( 'posts' )
      .select( POST_COLUMNS )
      .eq( 'is_hidden', false )
      .order( 'created_at', { ascending: false } )
      .order( 'id', { ascending: true } )
      .limit( limit );

    if (time && id) query = query.or(`created_at.lt.${time},and(created_at.eq.${time},id.gt.${id})`);
    else if (time) query = query.lt('created_at', time);

    if ( params.filter === 'group' && params.groupId ) {
      query = query.eq( 'group_id', params.groupId );
    } else if ( params.filter === 'saved' ) {
      const { data: savedRows } = await supabase
        .from( 'saved_posts' )
        .select( 'post_id' )
        .eq( 'user_id', params.userId );
      const savedList = ( savedRows ?? [] ) as { post_id: string }[];
      if ( savedList.length === 0 ) return { posts: [], nextCursor: null };
      query = query.in( 'id', savedList.map( ( s ) => s.post_id ) );
    } else if ( params.filter === 'friends' ) {
      const { data: friendships } = await supabase
        .from( 'friendships' )
        .select( 'user_a, user_b' )
        .or( `user_a.eq.${ params.userId },user_b.eq.${ params.userId }` );
      const ids = ( friendships ?? [] ).map( ( f: { user_a: string; user_b: string } ) =>
        f.user_a === params.userId ? f.user_b : f.user_a
      );
      ids.push( params.userId );
      query = query.in( 'user_id', ids );
    } else if ( params.filter === 'following' ) {
      const { data: flw } = await supabase
        .from( 'follows' )
        .select( 'following_id' )
        .eq( 'follower_id', params.userId );
      const ids = ( flw ?? [] ).map( ( r: { following_id: string } ) => r.following_id );
      ids.push( params.userId );
      query = query.in( 'user_id', ids );
    } else {
      query = query.eq( 'visibility', 'public' );
    }

    const { data: rawPosts, error } = await query;
    if ( error ) throw new Error( error.message );
    const rows = ( rawPosts ?? [] ) as SocialPost[];
    if ( rows.length === 0 ) return { posts: [], nextCursor: null };

    // Exclude muted & explicitly hidden posts, and batch-load reactions, poll votes, and 1-comment preview
    const postIds = rows.map( ( r ) => r.id );
    const [ mutesRes, hiddenRes, likesRes, savesRes, reactRes, pollRes, previewCommentsRes ] = await Promise.all( [
      supabase.from( 'user_mutes' ).select( 'muted_id' ).eq( 'muter_id', params.userId ),
      supabase.from( 'hidden_posts' ).select( 'post_id' ).eq( 'user_id', params.userId ),
      supabase.from( 'post_likes' ).select( 'post_id' ).eq( 'user_id', params.userId ).in( 'post_id', postIds ),
      supabase.from( 'saved_posts' ).select( 'post_id' ).eq( 'user_id', params.userId ).in( 'post_id', postIds ),
      Promise.resolve( supabase.from( 'post_reactions' ).select( 'post_id,user_id,emoji' ).in( 'post_id', postIds ) ).then( ( r ) => r, () => ( { data: [] } ) ),
      Promise.resolve( supabase.from( 'post_poll_votes' ).select( 'post_id,user_id,option_index' ).in( 'post_id', postIds ) ).then( ( r ) => r, () => ( { data: [] } ) ),
      supabase
        .from( 'post_comments' )
        .select( 'id,post_id,user_id,parent_comment_id,content,created_at' )
        .in( 'post_id', postIds )
        .is( 'parent_comment_id', null )
        .order( 'created_at', { ascending: false } )
        .limit( Math.min( 30, postIds.length * 2 ) ),
    ] );
    if (mutesRes.error || hiddenRes.error) throw new Error('Feed preferences unavailable.');
    const mutedIds = new Set( ( mutesRes.data ?? [] ).map( ( m: { muted_id: string } ) => m.muted_id ) );
    const hiddenIds = new Set( ( hiddenRes.data ?? [] ).map( ( h: { post_id: string } ) => h.post_id ) );
    const likedIds = new Set( ( likesRes.data ?? [] ).map( ( l: { post_id: string } ) => l.post_id ) );
    const savedIds = new Set( ( savesRes.data ?? [] ).map( ( s: { post_id: string } ) => s.post_id ) );

    const previewRows = ( previewCommentsRes.data ?? [] ) as PostComment[];
    const authorIds = Array.from(
      new Set( [ ...rows.map( ( r ) => r.user_id ), ...previewRows.map( ( c ) => c.user_id ) ] )
    );
    const { data: authors } = await supabase
      .from( 'profiles' )
      .select( 'id, username, display_name, avatar_url' )
      .in( 'id', authorIds );
    const authorMap = new Map(
      ( ( authors ?? [] ) as { id: string; username: string | null; display_name: string | null; avatar_url: string | null }[] )
        .map( ( a ) => [ a.id, a ] )
    );

    // Group reactions per post
    const reactBuckets = new Map<string, Map<string, { count: number; mine: boolean }>>();
    for ( const r of ( reactRes.data ?? [] ) as { post_id: string; user_id: string; emoji: string }[] ) {
      let bucket = reactBuckets.get( r.post_id );
      if ( !bucket ) {
        bucket = new Map();
        reactBuckets.set( r.post_id, bucket );
      }
      const cur = bucket.get( r.emoji ) ?? { count: 0, mine: false };
      cur.count += 1;
      if ( r.user_id === params.userId ) cur.mine = true;
      bucket.set( r.emoji, cur );
    }

    // Group poll votes per post
    const pollCounts = new Map<string, number[]>();
    const myPollVote = new Map<string, number>();
    for ( const v of ( pollRes.data ?? [] ) as { post_id: string; user_id: string; option_index: number }[] ) {
      const counts = pollCounts.get( v.post_id ) ?? [ 0, 0, 0, 0 ];
      if ( v.option_index >= 0 && v.option_index < 10 ) {
        while ( counts.length <= v.option_index ) counts.push( 0 );
        counts[ v.option_index ] += 1;
      }
      pollCounts.set( v.post_id, counts );
      if ( v.user_id === params.userId ) myPollVote.set( v.post_id, v.option_index );
    }

    // Keep at most 1 latest comment preview per post
    const previewByPost = new Map<string, PostComment[]>();
    for ( const c of previewRows ) {
      if ( previewByPost.has( c.post_id ) ) continue;
      const cAuthor = authorMap.get( c.user_id );
      previewByPost.set( c.post_id, [
        {
          ...c,
          author_username: cAuthor?.username ?? null,
          author_display_name: cAuthor?.display_name ?? null,
        },
      ] );
    }

    const visible = rows
      .filter( ( p ) => !mutedIds.has( p.user_id ) && !hiddenIds.has( p.id ) )
      .map( ( p ) => {
        const author = authorMap.get( p.user_id );
        const rMap = reactBuckets.get( p.id );
        const reactions: ReactionSummary[] = rMap
          ? Array.from( rMap.entries() ).map( ( [ emoji, val ] ) => ( {
              emoji,
              count: val.count,
              reacted_by_me: val.mine,
            } ) )
          : [];
        return {
          ...p,
          author_username: author?.username ?? null,
          author_display_name: author?.display_name ?? null,
          author_avatar_url: author?.avatar_url ?? null,
          liked_by_me: likedIds.has( p.id ),
          saved_by_me: savedIds.has( p.id ),
          reactions,
          poll_votes: pollCounts.get( p.id ),
          my_poll_vote: myPollVote.has( p.id ) ? myPollVote.get( p.id )! : null,
          preview_comments: previewByPost.get( p.id ) ?? [],
        };
      } );

    return {
      posts: visible,
      nextCursor: rows.length === limit ? cursorFor(rows[ rows.length - 1 ]) : null,
    };
  },

  async uploadPostMedia( userId: string, file: Blob, ext: string = 'jpg', contentType: string = 'image/jpeg' ): Promise<string> {
    if ( !isSupabaseConfigured ) throw new Error( 'Connect your account to upload images.' );
    if ( file.size > 5 * 1024 * 1024 ) {
      throw new Error( 'Image must be 5 MB or smaller.' );
    }
    const allowed = new Set( [ 'image/jpeg', 'image/png', 'image/webp' ] );
    if ( !allowed.has( contentType ) ) {
      throw new Error( 'Only JPEG, PNG, and WebP images are supported.' );
    }
    const cleanExt = ext.replace( /[^a-z0-9]/gi, '' ).toLowerCase() || 'jpg';
    const path = `${ userId }/${ Crypto.randomUUID() }.${ cleanExt }`;
    const { error: uploadError } = await supabase.storage
      .from( 'post-media' )
      .upload( path, file, { contentType, upsert: false } );
    if ( uploadError ) throw new Error( uploadError.message );
    const { data } = supabase.storage.from( 'post-media' ).getPublicUrl( path );
    return data.publicUrl;
  },

  async createPost( params: {
    userId: string;
    postType: PostType;
    title?: string | null;
    content: string;
    mediaUrl?: string | null;
    visibility: PostVisibility;
    groupId?: string | null;
    metadata?: Record<string, unknown>;
  } ): Promise<SocialPost> {
    if ( !isSupabaseConfigured ) throw new Error( 'Sign in and connect to publish posts.' );
    const safeMediaUrl = sanitizeImageUrl( params.mediaUrl );
    if ( params.mediaUrl && params.mediaUrl.trim().length > 0 && !safeMediaUrl ) {
      throw new Error( 'Image URL must use https://.' );
    }
    const { data, error } = await supabase
      .from( 'posts' )
      .insert( {
        user_id: params.userId,
        post_type: params.postType,
        title: params.title?.trim() || null,
        content: params.content.trim(),
        media_url: safeMediaUrl,
        visibility: params.visibility,
        group_id: params.visibility === 'group' ? ( params.groupId ?? null ) : null,
        metadata: params.metadata ?? {},
      } )
      .select( '*' )
      .single();
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( params.userId, 'feed' );
    return data as SocialPost;
  },

  async deletePost( postId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'posts' ).delete().eq( 'id', postId ).eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'feed' );
  },

  async toggleLike( postId: string, userId: string, currentlyLiked: boolean ): Promise<void> {
    if ( currentlyLiked ) {
      const { error } = await supabase.from( 'post_likes' ).delete().eq( 'post_id', postId ).eq( 'user_id', userId );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase.from( 'post_likes' ).upsert( { post_id: postId, user_id: userId } );
      if ( error ) throw new Error( error.message );
    }
    invalidateCachePrefix( userId, 'feed' );
  },

  async toggleSave( postId: string, userId: string, currentlySaved: boolean ): Promise<void> {
    if ( currentlySaved ) {
      const { error } = await supabase.from( 'saved_posts' ).delete().eq( 'post_id', postId ).eq( 'user_id', userId );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase.from( 'saved_posts' ).upsert( { post_id: postId, user_id: userId } );
      if ( error ) throw new Error( error.message );
    }
    invalidateCachePrefix( userId, 'feed' );
  },

  async hidePost( postId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'hidden_posts' ).upsert( { post_id: postId, user_id: userId } );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'feed' );
  },

  async togglePostReaction( postId: string, userId: string, emoji: string, currentlyReacted: boolean ): Promise<void> {
    if ( currentlyReacted ) {
      const { error } = await supabase
        .from( 'post_reactions' )
        .delete()
        .eq( 'post_id', postId )
        .eq( 'user_id', userId )
        .eq( 'emoji', emoji );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase
        .from( 'post_reactions' )
        .upsert( { post_id: postId, user_id: userId, emoji } );
      if ( error ) throw new Error( error.message );
    }
    invalidateCachePrefix( userId, 'feed' );
  },

  async setUnifiedPostReaction(
    postId: string,
    userId: string,
    reactionType: 'like' | 'excited' | 'super_support' | 'mind_blown' | 'appreciate' | null,
    emoji: string,
    wasLiked: boolean,
    wasReactedEmoji: boolean
  ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase.rpc( 'set_unified_post_reaction', {
      p_post_id: postId,
      p_reaction_type: reactionType,
      p_emoji: emoji,
    } );
    if ( !error ) {
      invalidateCachePrefix( userId, 'feed' );
      return;
    }
    const missingRpc =
      error.code === '42883' ||
      error.code === 'PGRST202' ||
      error.message.toLowerCase().includes( 'does not exist' ) ||
      error.message.toLowerCase().includes( 'could not find' );
    if ( !missingRpc ) {
      throw new Error( error.message );
    }
    if ( reactionType === 'like' || reactionType === null ) {
      if ( reactionType === 'like' && !wasLiked ) {
        await this.toggleLike( postId, userId, false );
        return;
      }
      if ( reactionType === null && wasLiked ) {
        await this.toggleLike( postId, userId, true );
        return;
      }
    }
    await this.togglePostReaction( postId, userId, emoji, wasReactedEmoji );
  },

  async votePoll( postId: string, userId: string, optionIndex: number ): Promise<void> {
    const { error } = await supabase
      .from( 'post_poll_votes' )
      .insert( { post_id: postId, user_id: userId, option_index: optionIndex } );
    if ( error ) {
      if ( error.code === '23505' ) throw new Error( 'You have already voted in this poll.' );
      throw new Error( error.message );
    }
    invalidateCachePrefix( userId, 'feed' );
  },

  async getComments( postId: string, viewerId?: string, sort: 'latest' | 'oldest' | 'top' = 'oldest', limit = 40, offset = 0 ): Promise<PostComment[]> {
    if (!isSupabaseConfigured) return [];
    const fetcher = () => this.fetchCommentPage(postId, viewerId, sort, limit, offset);
    if (!viewerId) return fetcher();
    const { data } = await fetchWithCache({
      userId: viewerId, namespace: `comments:${postId}`, paramsKey: `${sort}:${limit}:${offset}`,
      staleTimeMs: 20_000, fetcher,
    });
    return data;
  },

  async fetchCommentPage(postId: string, viewerId: string | undefined, sort: string, limit: number, offset: number): Promise<PostComment[]> {
    const { data, error } = await supabase
      .from( 'post_comments' )
      .select( '*' )
      .eq( 'post_id', postId )
      .order( 'created_at', { ascending: sort !== 'latest' } )
      .order('id', { ascending: sort !== 'latest' })
      .range( offset, offset + limit - 1 );
    if ( error ) throw new Error( error.message );
    const list = ( data ?? [] ) as PostComment[];
    if ( list.length === 0 ) return [];
    const authorIds = Array.from( new Set( list.map( ( c ) => c.user_id ) ) );
    const commentIds = list.map( ( c ) => c.id );
    const [ profRes, reactRes ] = await Promise.all( [
      supabase.from( 'profiles' ).select( 'id, username, display_name, avatar_url' ).in( 'id', authorIds ),
      Promise.resolve( supabase.from( 'comment_reactions' ).select( 'comment_id, user_id, emoji' ).in( 'comment_id', commentIds ) ).then( ( r ) => r, () => ( { data: [] } ) ),
    ] );
    const map = new Map(
      ( ( profRes.data ?? [] ) as { id: string; username: string | null; display_name: string | null; avatar_url: string | null }[] ).map( ( p ) => [ p.id, p ] )
    );
    const reactBuckets = new Map<string, Map<string, { count: number; mine: boolean }>>();
    for ( const r of ( reactRes.data ?? [] ) as { comment_id: string; user_id: string; emoji: string }[] ) {
      let bucket = reactBuckets.get( r.comment_id );
      if ( !bucket ) {
        bucket = new Map();
        reactBuckets.set( r.comment_id, bucket );
      }
      const cur = bucket.get( r.emoji ) ?? { count: 0, mine: false };
      cur.count += 1;
      if ( viewerId && r.user_id === viewerId ) cur.mine = true;
      bucket.set( r.emoji, cur );
    }
    const hydrated = list.map( ( c ) => {
      const rMap = reactBuckets.get( c.id );
      return {
        ...c,
        author_username: map.get( c.user_id )?.username ?? null,
        author_display_name: map.get( c.user_id )?.display_name ?? null,
        author_avatar_url: map.get( c.user_id )?.avatar_url ?? null,
        reactions: rMap
          ? Array.from( rMap.entries() ).map( ( [ emoji, v ] ) => ( {
              emoji,
              count: v.count,
              reacted_by_me: v.mine,
            } ) )
          : [],
      };
    } );
    if ( sort === 'top' ) {
      return hydrated.sort( ( a, b ) => {
        const aScore = ( a.reactions ?? [] ).reduce( ( sum, r ) => sum + r.count, 0 );
        const bScore = ( b.reactions ?? [] ).reduce( ( sum, r ) => sum + r.count, 0 );
        return bScore - aScore;
      } );
    }
    return hydrated;
  },

  async toggleCommentReaction( commentId: string, userId: string, emoji: string, currentlyReacted: boolean ): Promise<void> {
    if ( currentlyReacted ) {
      const { error } = await supabase
        .from( 'comment_reactions' )
        .delete()
        .eq( 'comment_id', commentId )
        .eq( 'user_id', userId )
        .eq( 'emoji', emoji );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase
        .from( 'comment_reactions' )
        .upsert( { comment_id: commentId, user_id: userId, emoji } );
      if ( error ) throw new Error( error.message );
    }
    invalidateCachePrefix(userId, 'comments:');
  },

  async editComment( commentId: string, userId: string, content: string ): Promise<void> {
    const { error } = await supabase
      .from( 'post_comments' )
      .update( { content: content.trim(), edited_at: new Date().toISOString() } )
      .eq( 'id', commentId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, 'comments:');
    invalidateCachePrefix(userId, 'feed');
  },

  async deleteComment( commentId: string, userId: string ): Promise<void> {
    const { error } = await supabase
      .from( 'post_comments' )
      .delete()
      .eq( 'id', commentId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, 'comments:');
    invalidateCachePrefix(userId, 'feed');
  },

  async addComment( postId: string, userId: string, content: string, parentCommentId?: string | null ): Promise<PostComment> {
    const { data, error } = await supabase
      .from( 'post_comments' )
      .insert( {
        post_id: postId,
        user_id: userId,
        content: content.trim(),
        parent_comment_id: parentCommentId ?? null,
      } )
      .select( '*' )
      .single();
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, `comments:${postId}`);
    invalidateCachePrefix(userId, 'feed');
    return data as PostComment;
  },

  async reportContent( params: {
    reporterId: string;
    targetType: 'post' | 'comment' | 'profile' | 'group' | 'room';
    targetId: string;
    reason: ReportReason;
    details?: string;
  } ): Promise<void> {
    const { error } = await supabase.from( 'content_reports' ).insert( {
      reporter_id: params.reporterId,
      target_type: params.targetType,
      target_id: params.targetId,
      reason: params.reason,
      details: params.details ?? null,
    } );
    if ( error ) throw new Error( error.message );
  },

  // ─── Private Study Groups ──────────────────────────────────────────────────
  async getMyGroups( userId: string ): Promise<StudyGroup[]> {
    if ( !isSupabaseConfigured ) return [];
    const { data: memberships, error: memError } = await supabase
      .from( 'group_members' )
      .select( 'group_id, role' )
      .eq( 'user_id', userId );
    if ( memError ) throw new Error( memError.message );
    const memRows = ( memberships ?? [] ) as { group_id: string; role: GroupRole }[];
    if ( memRows.length === 0 ) return [];

    const { data: groups, error } = await supabase
      .from( 'groups' )
      .select( '*' )
      .in( 'id', memRows.map( ( m ) => m.group_id ) )
      .order( 'created_at', { ascending: false } );
    if ( error ) throw new Error( error.message );

    const roleMap = new Map( memRows.map( ( m ) => [ m.group_id, m.role ] ) );
    return ( ( groups ?? [] ) as StudyGroup[] ).map( ( g ) => ( { ...g, my_role: roleMap.get( g.id ) } ) );
  },

  async createGroup( name: string, description?: string ): Promise<string> {
    const { data, error } = await supabase.rpc( 'create_private_group', {
      p_name: name.trim(),
      p_description: description?.trim() || null,
    } );
    if ( error ) throw new Error( error.message );
    return String( data );
  },

  async joinGroupByCode( code: string ): Promise<string> {
    const { data, error } = await supabase.rpc( 'join_group_by_code', { p_code: code.trim() } );
    if ( error ) throw new Error( error.message );
    return String( data );
  },

  async getGroupDetails( groupId: string ): Promise<{
    group: StudyGroup | null;
    members: { group_id: string; user_id: string; role: GroupRole; joined_at: string; username?: string | null; display_name?: string | null }[];
    invitations: { id: string; invite_code: string; expires_at: string; revoked_at: string | null; use_count: number; max_uses: number }[];
  }> {
    const [ gRes, mRes, invRes ] = await Promise.all( [
      supabase.from( 'groups' ).select( '*' ).eq( 'id', groupId ).maybeSingle(),
      supabase.from( 'group_members' ).select( '*' ).eq( 'group_id', groupId ),
      supabase.from( 'group_invitations' ).select( '*' ).eq( 'group_id', groupId ).is( 'revoked_at', null ).order( 'created_at', { ascending: false } ),
    ] );
    const rawMembers = ( mRes.data ?? [] ) as { group_id: string; user_id: string; role: GroupRole; joined_at: string }[];
    let profMap = new Map<string, { username: string | null; display_name: string | null }>();
    if ( rawMembers.length > 0 ) {
      const { data: profs } = await supabase
        .from( 'profiles' )
        .select( 'id, username, display_name' )
        .in( 'id', rawMembers.map( ( m ) => m.user_id ) );
      profMap = new Map(
        ( ( profs ?? [] ) as { id: string; username: string | null; display_name: string | null }[] ).map( ( p ) => [ p.id, p ] )
      );
    }
    return {
      group: ( gRes.data as StudyGroup | null ) ?? null,
      members: rawMembers.map( ( m ) => ( {
        ...m,
        username: profMap.get( m.user_id )?.username ?? null,
        display_name: profMap.get( m.user_id )?.display_name ?? null,
      } ) ),
      invitations: ( invRes.data ?? [] ) as { id: string; invite_code: string; expires_at: string; revoked_at: string | null; use_count: number; max_uses: number }[],
    };
  },

  async createGroupInvitation( groupId: string, userId: string, expiresHours: number = 168 ): Promise<string> {
    const code = Crypto.randomUUID().replace( /-/g, '' ).slice( 0, 8 ).toUpperCase();
    const expiresAt = new Date( Date.now() + expiresHours * 3600 * 1000 ).toISOString();
    const { error } = await supabase.from( 'group_invitations' ).insert( {
      group_id: groupId,
      invited_by: userId,
      invite_code: code,
      expires_at: expiresAt,
    } );
    if ( error ) throw new Error( error.message );
    return code;
  },

  async revokeGroupInvitation( inviteId: string ): Promise<void> {
    const { error } = await supabase
      .from( 'group_invitations' )
      .update( { revoked_at: new Date().toISOString() } )
      .eq( 'id', inviteId );
    if ( error ) throw new Error( error.message );
  },

  async leaveGroup( groupId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'group_members' ).delete().eq( 'group_id', groupId ).eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
  },

  // ─── Social Notifications ──────────────────────────────────────────────────
  async getNotifications( userId: string, force = false ): Promise<SocialNotification[]> {
    if ( !isSupabaseConfigured ) return [];
    const { data } = await fetchWithCache( {
      userId,
      namespace: 'notifications',
      staleTimeMs: 30_000,
      force,
      fetcher: async () => {
        const { data: rows, error } = await supabase
          .from( 'social_notifications' )
          .select( '*' )
          .eq( 'user_id', userId )
          .order( 'created_at', { ascending: false } )
          .limit( 50 );
        if ( error ) throw new Error( error.message );
        return ( rows ?? [] ) as SocialNotification[];
      },
    } );
    return data;
  },

  async markNotificationsRead( userId: string ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase
      .from( 'social_notifications' )
      .update( { is_read: true } )
      .eq( 'user_id', userId )
      .eq( 'is_read', false );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'notifications' );
  },

  async setNotificationRead( userId: string, notificationId: string, isRead: boolean ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase
      .from( 'social_notifications' )
      .update( { is_read: isRead } )
      .eq( 'id', notificationId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'notifications' );
  },

  async deleteNotification( userId: string, notificationId: string ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase
      .from( 'social_notifications' )
      .delete()
      .eq( 'id', notificationId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'notifications' );
  },

  async clearAllNotifications( userId: string ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase
      .from( 'social_notifications' )
      .delete()
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'notifications' );
  },
};

export interface CommunityLeaderboardEntry {
  rank_position: number;
  user_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  score: number;
  level_num: number;
}

export interface WorldCountryCluster {
  country: string;
  active_users: number;
  active_rooms?: number;
  available_rooms?: number;
}

export interface WorldCityCluster {
  country: string;
  city: string;
  active_users: number;
  available_rooms?: number;
  active_rooms?: number;
}

export interface DiscoverableWorldRoom {
  id: string;
  created_by?: string;
  name: string;
  subject_name: string | null;
  visibility: string;
  goal_minutes: number;
  max_participants: number;
  member_count: number;
  host_username: string | null;
  host_display_name?: string | null;
  country?: string | null;
  city?: string | null;
  timer_phase?: string | null;
  session_started_at?: string | null;
}

export interface CommunityWorldActivity {
  updated_at: string;
  studying_now?: number;
  active_rooms_count?: number;
  available_rooms_count?: number;
  public_rooms_count?: number;
  global_rooms_count?: number;
  friends_studying_count?: number;
  usingLegacyFallback?: boolean;
  countries: WorldCountryCluster[];
  cities: WorldCityCluster[];
  rooms?: DiscoverableWorldRoom[];
}

export interface CountryStudyDetails {
  country: string;
  active_users: number;
  cities: { city: string; active_users: number }[];
  subjects: { subject: string; active_users: number }[];
  rooms: DiscoverableWorldRoom[];
}

const FALLBACK_COUNTRY_PROBES = [
  'India',
  'Indian',
  'United States',
  'USA',
  'United Kingdom',
  'UK',
  'Canada',
  'Germany',
  'Singapore',
  'Japan',
  'Australia',
  'United Arab Emirates',
];

function isRoomSessionLive( room: Pick<DiscoverableWorldRoom, 'timer_phase' | 'session_started_at'> ): boolean {
  return Boolean( room.session_started_at || room.timer_phase === 'focus' || room.timer_phase === 'break' );
}

export async function getCommunityLeaderboard(
  metric: 'focus' | 'xp',
  timeframe: 'today' | 'week' | 'month' | 'all',
  scope: 'global' | 'country' | 'city' | 'friends' = 'global',
  userId = 'guest_user',
  force = false
) {
  if ( !isSupabaseConfigured ) return [] as CommunityLeaderboardEntry[];
  const { data } = await fetchWithCache( {
    userId,
    namespace: 'leaderboard',
    paramsKey: `${ metric }:${ timeframe }:${ scope }`,
    staleTimeMs: 120_000,
    force,
    fetcher: async () => {
      const { data: rows, error } = await supabase.rpc( 'get_leaderboard', {
        p_metric: metric === 'xp' ? 'xp' : 'focus',
        p_scope: scope,
        p_timeframe: timeframe,
        p_group_id: null,
      } );
      if ( error ) throw new Error( error.message );
      return ( rows ?? [] ) as CommunityLeaderboardEntry[];
    },
  } );
  return data;
}

async function fetchAuthorizedRoomsSnapshot( userId: string ): Promise<Map<string, DiscoverableWorldRoom>> {
  const roomMap = new Map<string, DiscoverableWorldRoom>();
  if ( !isUuid( userId ) ) return roomMap;

  const [ discRes, memberRoomsRes ] = await Promise.all( [
    supabase.rpc( 'list_discoverable_focus_rooms', { p_visibility: 'all', p_subject: null } ),
    supabase
      .from( 'focus_rooms' )
      .select( 'id,created_by,name,subject_name,visibility,goal_minutes,max_participants,country,city,timer_phase,session_started_at,is_active,ends_at' )
      .eq( 'is_active', true ),
  ] );

  const nowMs = Date.now();
  const memberMetaMap = new Map<string, { country: string | null; city: string | null; timer_phase: string | null; session_started_at: string | null; visibility: string; is_active: boolean; ends_at: string | null }>();
  for ( const row of ( memberRoomsRes.data ?? [] ) as Array<{
    id: string;
    country?: string | null;
    city?: string | null;
    timer_phase?: string | null;
    session_started_at?: string | null;
    visibility?: string;
    is_active?: boolean;
    ends_at?: string | null;
    created_by?: string;
    name?: string;
    subject_name?: string | null;
    goal_minutes?: number;
    max_participants?: number;
  }> ) {
    if ( row.ends_at && Date.parse( row.ends_at ) <= nowMs ) continue;
    memberMetaMap.set( row.id, {
      country: normalizeCountryName( row.country ) ?? null,
      city: row.city?.trim() || null,
      timer_phase: row.timer_phase ?? null,
      session_started_at: row.session_started_at ?? null,
      visibility: row.visibility ?? 'private',
      is_active: row.is_active !== false,
      ends_at: row.ends_at ?? null,
    } );
    if ( row.visibility && row.visibility !== 'private' ) {
      roomMap.set( row.id, {
        id: row.id,
        created_by: row.created_by,
        name: row.name ?? 'Study Room',
        subject_name: row.subject_name ?? null,
        visibility: row.visibility,
        goal_minutes: row.goal_minutes ?? 25,
        max_participants: row.max_participants ?? 12,
        member_count: 1,
        host_username: null,
        country: normalizeCountryName( row.country ),
        city: row.city?.trim() || null,
        timer_phase: row.timer_phase ?? null,
        session_started_at: row.session_started_at ?? null,
      } );
    }
  }

  for ( const d of ( discRes.data ?? [] ) as DiscoverableWorldRoom[] ) {
    const meta = memberMetaMap.get( d.id );
    roomMap.set( d.id, {
      ...d,
      country: normalizeCountryName( d.country ?? meta?.country ) ?? null,
      city: ( d.city ?? meta?.city )?.trim() || null,
      timer_phase: d.timer_phase ?? meta?.timer_phase ?? null,
      session_started_at: d.session_started_at ?? meta?.session_started_at ?? null,
    } );
  }

  return roomMap;
}

export async function getCommunityWorldActivity( userId = 'guest_user', force = false ) {
  if ( !isSupabaseConfigured ) throw new Error( 'Connect an account to see community activity.' );
  const { data } = await fetchWithCache( {
    userId,
    namespace: 'world_activity',
    staleTimeMs: 25_000,
    force,
    fetcher: async () => {
      const [ worldRes, roomMap ] = await Promise.all( [
        supabase.rpc( 'get_world_activity' ),
        fetchAuthorizedRoomsSnapshot( userId ).catch( () => new Map<string, DiscoverableWorldRoom>() ),
      ] );

      if ( !worldRes.error && worldRes.data ) {
        const raw = worldRes.data as CommunityWorldActivity;
        const mergedMap = new Map<string, WorldCountryCluster>();
        for ( const item of raw.countries ?? [] ) {
          const clean = normalizeCountryName( item.country ) ?? item.country;
          const prev = mergedMap.get( clean );
          if ( prev ) {
            prev.active_users += item.active_users ?? 0;
            prev.active_rooms = ( prev.active_rooms ?? 0 ) + ( item.active_rooms ?? 0 );
            prev.available_rooms = ( prev.available_rooms ?? 0 ) + ( item.available_rooms ?? item.active_rooms ?? 0 );
          } else {
            mergedMap.set( clean, {
              country: clean,
              active_users: item.active_users ?? 0,
              active_rooms: item.active_rooms ?? 0,
              available_rooms: item.available_rooms ?? item.active_rooms ?? 0,
            } );
          }
        }
        return {
          ...raw,
          countries: Array.from( mergedMap.values() ),
          cities: ( raw.cities ?? [] ).map( ( c ) => ( {
            ...c,
            country: normalizeCountryName( c.country ) ?? c.country,
          } ) ),
          rooms: Array.from( roomMap.values() ),
        } as CommunityWorldActivity;
      }

      // If primary get_world_activity() RPC throws PostgreSQL 42809/0A000 before remote SQL migration is applied,
      // aggregate real live discoverable rooms + regional country details so Focus World never hides open rooms.
      const errMsg = worldRes.error?.message ?? '';
      if ( !/non-volatile|DELETE is not allowed/i.test( errMsg ) ) {
        throw new Error( errMsg || 'Community activity unavailable.' );
      }

      const countryResults = await Promise.allSettled(
        FALLBACK_COUNTRY_PROBES.map( ( probe ) =>
          supabase.rpc( 'get_country_study_details', { p_country: probe } ).then( ( res ) => ( { probe, res } ) )
        )
      );

      const countryStats = new Map<string, WorldCountryCluster>();
      const cityStats = new Map<string, WorldCityCluster>();
      let studyingNow = 0;

      for ( const item of countryResults ) {
        if ( item.status !== 'fulfilled' || item.value.res.error || !item.value.res.data ) continue;
        const details = item.value.res.data as CountryStudyDetails;
        const normCountry = normalizeCountryName( details.country || item.value.probe );
        if ( !normCountry ) continue;

        const existingCountry = countryStats.get( normCountry ) ?? {
          country: normCountry,
          active_users: 0,
          active_rooms: 0,
          available_rooms: 0,
        };
        if ( ( details.active_users ?? 0 ) > existingCountry.active_users ) {
          studyingNow += ( details.active_users ?? 0 ) - existingCountry.active_users;
          existingCountry.active_users = details.active_users ?? 0;
        }

        for ( const rm of details.rooms ?? [] ) {
          const prior = roomMap.get( rm.id );
          roomMap.set( rm.id, {
            ...prior,
            ...rm,
            country: normCountry,
            city: ( rm.city ?? prior?.city )?.trim() || null,
          } );
        }

        for ( const ct of details.cities ?? [] ) {
          const cleanCity = ct.city.trim();
          const cKey = `${ normCountry }:${ cleanCity.toLowerCase() }`;
          const prevCity = cityStats.get( cKey ) ?? {
            country: normCountry,
            city: cleanCity,
            active_users: 0,
            available_rooms: 0,
            active_rooms: 0,
          };
          prevCity.active_users = Math.max( prevCity.active_users, ct.active_users ?? 0 );
          cityStats.set( cKey, prevCity );
        }

        countryStats.set( normCountry, existingCountry );
      }

      const allRooms = Array.from( roomMap.values() );
      for ( const rm of allRooms ) {
        const cName = normalizeCountryName( rm.country );
        if ( cName ) {
          const prev = countryStats.get( cName ) ?? {
            country: cName,
            active_users: 0,
            active_rooms: 0,
            available_rooms: 0,
          };
          prev.available_rooms = ( prev.available_rooms ?? 0 ) + 1;
          if ( isRoomSessionLive( rm ) ) prev.active_rooms = ( prev.active_rooms ?? 0 ) + 1;
          countryStats.set( cName, prev );

          if ( rm.city ) {
            const cleanCity = rm.city.trim();
            const cKey = `${ cName }:${ cleanCity.toLowerCase() }`;
            const prevCity = cityStats.get( cKey ) ?? {
              country: cName,
              city: cleanCity,
              active_users: 0,
              available_rooms: 0,
              active_rooms: 0,
            };
            prevCity.available_rooms = ( prevCity.available_rooms ?? 0 ) + 1;
            if ( isRoomSessionLive( rm ) ) prevCity.active_rooms = ( prevCity.active_rooms ?? 0 ) + 1;
            cityStats.set( cKey, prevCity );
          }
        }
      }

      const countries = Array.from( countryStats.values() )
        .filter( ( c ) => c.active_users > 0 || ( c.available_rooms ?? 0 ) > 0 || ( c.active_rooms ?? 0 ) > 0 )
        .sort( ( a, b ) => ( b.active_users - a.active_users ) || ( ( b.available_rooms ?? 0 ) - ( a.available_rooms ?? 0 ) ) );

      return {
        updated_at: new Date().toISOString(),
        studying_now: studyingNow,
        available_rooms_count: allRooms.length,
        active_rooms_count: allRooms.filter( isRoomSessionLive ).length,
        public_rooms_count: allRooms.filter( ( r ) => r.visibility === 'public' ).length,
        global_rooms_count: allRooms.filter( ( r ) => !normalizeCountryName( r.country ) ).length,
        friends_studying_count: 0,
        usingLegacyFallback: true,
        countries,
        cities: Array.from( cityStats.values() ),
        rooms: allRooms,
      } as CommunityWorldActivity;
    },
  } );
  return data;
}

export async function getCountryStudyDetails( country: string, userId = 'guest_user' ): Promise<CountryStudyDetails> {
  if ( !isSupabaseConfigured ) {
    throw new Error( 'Regional activity is unavailable.' );
  }
  const canonical = normalizeCountryName( country ) ?? country.trim();
  const { data } = await fetchWithCache( {
    userId,
    namespace: 'country_details',
    paramsKey: canonical.toLowerCase(),
    staleTimeMs: 25_000,
    fetcher: async () => {
      const aliases = getCountryAliases( canonical );
      const [ rpcResults, ownedRooms ] = await Promise.all( [
        Promise.allSettled(
          aliases.map( ( alias ) => supabase.rpc( 'get_country_study_details', { p_country: alias } ) )
        ),
        fetchAuthorizedRoomsSnapshot( userId ).catch( () => new Map<string, DiscoverableWorldRoom>() ),
      ] );

      const roomMap = new Map<string, DiscoverableWorldRoom>();
      const cityMap = new Map<string, number>();
      const subjectMap = new Map<string, number>();
      let maxActiveUsers = 0;

      for ( const result of rpcResults ) {
        if ( result.status !== 'fulfilled' || result.value.error || !result.value.data ) continue;
        const payload = result.value.data as CountryStudyDetails;
        maxActiveUsers = Math.max( maxActiveUsers, payload.active_users ?? 0 );
        for ( const c of payload.cities ?? [] ) {
          cityMap.set( c.city, Math.max( cityMap.get( c.city ) ?? 0, c.active_users ) );
        }
        for ( const s of payload.subjects ?? [] ) {
          subjectMap.set( s.subject, Math.max( subjectMap.get( s.subject ) ?? 0, s.active_users ) );
        }
        for ( const rm of payload.rooms ?? [] ) {
          const localMeta = ownedRooms.get( rm.id );
          roomMap.set( rm.id, { ...localMeta, ...rm, country: canonical } );
        }
      }

      for ( const rm of ownedRooms.values() ) {
        if ( normalizeCountryName( rm.country ) === canonical && !roomMap.has( rm.id ) ) {
          roomMap.set( rm.id, rm );
        }
      }

      return {
        country: canonical,
        active_users: maxActiveUsers,
        cities: Array.from( cityMap.entries() ).map( ( [ city, active_users ] ) => ( { city, active_users } ) ),
        subjects: Array.from( subjectMap.entries() ).map( ( [ subject, active_users ] ) => ( { subject, active_users } ) ),
        rooms: Array.from( roomMap.values() ),
      } satisfies CountryStudyDetails;
    },
  } );
  return data;
}
