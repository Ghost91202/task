import * as Crypto from 'expo-crypto';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import type {
  GroupInvitation,
  GroupMember,
  GroupRole,
  PostComment,
  PostType,
  PostVisibility,
  ReportReason,
  SocialNotification,
  SocialPost,
  StudyGroup,
} from '../types/social';

export type FeedFilter = 'community' | 'following' | 'friends' | 'group';

export const communityRepository = {
  async getFeed( params: {
    userId: string;
    filter: FeedFilter;
    groupId?: string | null;
    cursor?: string | null;
    limit?: number;
  } ): Promise<{ posts: SocialPost[]; nextCursor: string | null }> {
    if ( !isSupabaseConfigured ) return { posts: [], nextCursor: null };
    const limit = params.limit ?? 15;

    let query = supabase
      .from( 'posts' )
      .select( '*' )
      .eq( 'is_hidden', false )
      .order( 'created_at', { ascending: false } )
      .limit( limit );

    if ( params.cursor ) {
      query = query.lt( 'created_at', params.cursor );
    }

    if ( params.filter === 'group' && params.groupId ) {
      query = query.eq( 'group_id', params.groupId );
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

    // Exclude muted & explicitly hidden posts
    const [ mutesRes, hiddenRes, likesRes, savesRes ] = await Promise.all( [
      supabase.from( 'user_mutes' ).select( 'muted_id' ).eq( 'muter_id', params.userId ),
      supabase.from( 'hidden_posts' ).select( 'post_id' ).eq( 'user_id', params.userId ),
      supabase.from( 'post_likes' ).select( 'post_id' ).eq( 'user_id', params.userId ).in( 'post_id', rows.map( ( r ) => r.id ) ),
      supabase.from( 'saved_posts' ).select( 'post_id' ).eq( 'user_id', params.userId ).in( 'post_id', rows.map( ( r ) => r.id ) ),
    ] );
    const mutedIds = new Set( ( mutesRes.data ?? [] ).map( ( m: { muted_id: string } ) => m.muted_id ) );
    const hiddenIds = new Set( ( hiddenRes.data ?? [] ).map( ( h: { post_id: string } ) => h.post_id ) );
    const likedIds = new Set( ( likesRes.data ?? [] ).map( ( l: { post_id: string } ) => l.post_id ) );
    const savedIds = new Set( ( savesRes.data ?? [] ).map( ( s: { post_id: string } ) => s.post_id ) );

    const authorIds = Array.from( new Set( rows.map( ( r ) => r.user_id ) ) );
    const { data: authors } = await supabase
      .from( 'profiles' )
      .select( 'id, username, display_name, avatar_url' )
      .in( 'id', authorIds );
    const authorMap = new Map(
      ( ( authors ?? [] ) as { id: string; username: string | null; display_name: string | null; avatar_url: string | null }[] )
        .map( ( a ) => [ a.id, a ] )
    );

    const visible = rows
      .filter( ( p ) => !mutedIds.has( p.user_id ) && !hiddenIds.has( p.id ) )
      .map( ( p ) => {
        const author = authorMap.get( p.user_id );
        return {
          ...p,
          author_username: author?.username ?? null,
          author_display_name: author?.display_name ?? null,
          author_avatar_url: author?.avatar_url ?? null,
          liked_by_me: likedIds.has( p.id ),
          saved_by_me: savedIds.has( p.id ),
        };
      } );

    return {
      posts: visible,
      nextCursor: rows.length === limit ? rows[ rows.length - 1 ].created_at : null,
    };
  },

  async createPost( params: {
    userId: string;
    postType: PostType;
    title?: string | null;
    content: string;
    visibility: PostVisibility;
    groupId?: string | null;
    metadata?: Record<string, unknown>;
  } ): Promise<SocialPost> {
    if ( !isSupabaseConfigured ) throw new Error( 'Sign in and connect to publish posts.' );
    const { data, error } = await supabase
      .from( 'posts' )
      .insert( {
        user_id: params.userId,
        post_type: params.postType,
        title: params.title?.trim() || null,
        content: params.content.trim(),
        visibility: params.visibility,
        group_id: params.visibility === 'group' ? ( params.groupId ?? null ) : null,
        metadata: params.metadata ?? {},
      } )
      .select( '*' )
      .single();
    if ( error ) throw new Error( error.message );
    return data as SocialPost;
  },

  async deletePost( postId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'posts' ).delete().eq( 'id', postId ).eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
  },

  async toggleLike( postId: string, userId: string, currentlyLiked: boolean ): Promise<void> {
    if ( currentlyLiked ) {
      const { error } = await supabase.from( 'post_likes' ).delete().eq( 'post_id', postId ).eq( 'user_id', userId );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase.from( 'post_likes' ).upsert( { post_id: postId, user_id: userId } );
      if ( error ) throw new Error( error.message );
    }
  },

  async toggleSave( postId: string, userId: string, currentlySaved: boolean ): Promise<void> {
    if ( currentlySaved ) {
      const { error } = await supabase.from( 'saved_posts' ).delete().eq( 'post_id', postId ).eq( 'user_id', userId );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase.from( 'saved_posts' ).upsert( { post_id: postId, user_id: userId } );
      if ( error ) throw new Error( error.message );
    }
  },

  async hidePost( postId: string, userId: string ): Promise<void> {
    const { error } = await supabase.from( 'hidden_posts' ).upsert( { post_id: postId, user_id: userId } );
    if ( error ) throw new Error( error.message );
  },

  async getComments( postId: string ): Promise<PostComment[]> {
    if ( !isSupabaseConfigured ) return [];
    const { data, error } = await supabase
      .from( 'post_comments' )
      .select( '*' )
      .eq( 'post_id', postId )
      .order( 'created_at', { ascending: true } )
      .limit( 100 );
    if ( error ) throw new Error( error.message );
    const list = ( data ?? [] ) as PostComment[];
    if ( list.length === 0 ) return [];
    const authorIds = Array.from( new Set( list.map( ( c ) => c.user_id ) ) );
    const { data: profs } = await supabase.from( 'profiles' ).select( 'id, username, display_name' ).in( 'id', authorIds );
    const map = new Map(
      ( ( profs ?? [] ) as { id: string; username: string | null; display_name: string | null }[] ).map( ( p ) => [ p.id, p ] )
    );
    return list.map( ( c ) => ( {
      ...c,
      author_username: map.get( c.user_id )?.username ?? null,
      author_display_name: map.get( c.user_id )?.display_name ?? null,
    } ) );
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
  async getNotifications( userId: string ): Promise<SocialNotification[]> {
    if ( !isSupabaseConfigured ) return [];
    const { data, error } = await supabase
      .from( 'social_notifications' )
      .select( '*' )
      .eq( 'user_id', userId )
      .order( 'created_at', { ascending: false } )
      .limit( 50 );
    if ( error ) throw new Error( error.message );
    return ( data ?? [] ) as SocialNotification[];
  },

  async markNotificationsRead( userId: string ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    await supabase.from( 'social_notifications' ).update( { is_read: true } ).eq( 'user_id', userId ).eq( 'is_read', false );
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

export interface CommunityWorldActivity {
  updated_at: string;
  countries: {country: string; active_users: number}[];
  cities: {country: string; city: string; active_users: number}[];
}

export async function getCommunityLeaderboard(metric: 'focus' | 'xp', timeframe: 'today' | 'week' | 'month' | 'all') {
  if (!isSupabaseConfigured) return [] as CommunityLeaderboardEntry[];
  const {data,error} = await supabase.rpc('get_leaderboard', {
    p_metric: metric === 'xp' ? 'xp' : 'focus', p_scope: 'global', p_timeframe: timeframe, p_group_id: null,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as CommunityLeaderboardEntry[];
}

export async function getCommunityWorldActivity() {
  if (!isSupabaseConfigured) throw new Error('Connect an account to see community activity.');
  const {data,error} = await supabase.rpc('get_world_activity');
  if (error) throw new Error(error.message);
  return data as CommunityWorldActivity;
}
