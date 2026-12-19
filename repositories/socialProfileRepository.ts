import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import { validateUsernameFormat } from '../utils/usernameUtils';
import { fetchWithCache, invalidateCachePrefix } from '../utils/queryCache';
import type {
  ConnectionSummary,
  EditableSocialProfile,
  PendingSocialRequest,
  ProfileVisibilitySettings,
  PublicProfileData,
  UserPrivacySettings,
  UserSearchResult,
  StudyBuddyMatch,
} from '../types/social';

export function defaultVisibilitySettings( userId: string ): ProfileVisibilitySettings {
  return {
    user_id: userId,
    bio_visibility: 'everyone',
    location_visibility: 'only_me',
    subjects_visibility: 'followers',
    education_visibility: 'followers',
    focus_duration_visibility: 'followers',
    streak_visibility: 'everyone',
    achievements_visibility: 'everyone',
    level_xp_visibility: 'everyone',
    followers_visibility: 'followers',
    following_visibility: 'followers',
    journals_visibility: 'only_me',
    plans_visibility: 'friends',
    online_status_visibility: 'friends',
    activity_visibility: 'friends',
  };
}

export function defaultPrivacySettings( userId: string ): UserPrivacySettings {
  return {
    user_id: userId,
    who_can_follow: 'everyone',
    who_can_friend: 'everyone',
    who_can_invite_rooms: 'followers',
    who_can_invite_groups: 'friends',
    who_can_share_plans: 'friends',
    show_in_search: true,
    who_can_message: 'friends',
    allow_message_requests: true,
    show_read_receipts: true,
    show_typing_indicators: true,
    who_can_see_online: 'friends',
    who_can_see_last_seen: 'friends',
  };
}

export const socialProfileRepository = {
  async checkUsernameAvailability( raw: string ): Promise<{ valid: boolean; available: boolean; reason: string }> {
    const check = validateUsernameFormat( raw );
    if ( !check.valid ) {
      return { valid: false, available: false, reason: check.reason ?? 'Invalid username.' };
    }
    if ( !isSupabaseConfigured ) {
      return { valid: true, available: false, reason: 'Connect to check availability.' };
    }
    const { data, error } = await supabase.rpc( 'check_username_availability', { p_username: check.normalized } );
    if ( error ) {
      return { valid: true, available: false, reason: 'Could not check availability right now.' };
    }
    const result = data as { valid?: boolean; available?: boolean; reason?: string } | null;
    return {
      valid: Boolean( result?.valid ),
      available: Boolean( result?.available ),
      reason: result?.reason || 'Checked',
    };
  },

  async claimUsername( raw: string ): Promise<string> {
    const check = validateUsernameFormat( raw );
    if ( !check.valid ) throw new Error( check.reason ?? 'Invalid username.' );
    if ( !isSupabaseConfigured ) throw new Error( 'Cloud connection required to claim a username.' );
    const { data, error } = await supabase.rpc( 'claim_username', { p_username: check.normalized } );
    if ( error ) throw new Error( error.message );
    return String( data || check.normalized );
  },

  async searchUsers( query: string, _viewerId?: string ): Promise<UserSearchResult[]> {
    const link = query.trim().match(/^(?:https?:\/\/[^/]+\/u\/|focus:\/\/u\/)([a-z0-9._]+)\/?$/i);
    const clean = (link?.[1] ?? query.trim()).replace( /^@+/, '' );
    if ( clean.length < 2 || !isSupabaseConfigured ) return [];
    const { data, error } = await supabase.rpc( 'search_discoverable_users', { p_query: clean, p_limit: 20 } );
    if ( error ) throw new Error( error.message );
    return ( data as UserSearchResult[] ) ?? [];
  },

  async getPublicProfile( params: {
    userId?: string;
    username?: string;
    preview?: boolean;
    viewerId?: string;
    force?: boolean;
  } ): Promise<PublicProfileData | null> {
    if ( !isSupabaseConfigured ) return null;
    const key = `${ params.preview ? 'preview' : 'view' }:${ params.userId ?? '' }:${ params.username ?? '' }`;
    const { data } = await fetchWithCache( {
      userId: params.viewerId || 'anon_viewer',
      namespace: 'public_profile',
      paramsKey: key,
      staleTimeMs: 5 * 60 * 1000,
      force: params.force,
      fetcher: async () => {
        const { data: res, error } = params.preview
          ? await supabase.rpc( 'preview_my_profile' )
          : await supabase.rpc( 'get_public_profile', {
              p_target_id: params.userId ?? null,
              p_username: params.username ?? null,
            } );
        if ( error ) throw new Error( error.message );
        return ( res as PublicProfileData ) ?? null;
      },
    } );
    return data;
  },

  async getOwnEditableProfile( userId: string ): Promise<EditableSocialProfile> {
    const fallback: EditableSocialProfile = {
      username: null,
      display_name: null,
      bio: null,
      interests: [],
      education: null,
      city: null,
      country: null,
      avatar_url: null,
      cover_url: null,
      is_private: false,
      is_discoverable: true,
      leaderboard_opt_in: false,
      location_opt_in: false,
      visibility: defaultVisibilitySettings( userId ),
      privacy: defaultPrivacySettings( userId ),
    };
    if ( !isSupabaseConfigured ) return fallback;

    const [ profRes, visRes, privRes ] = await Promise.all( [
      supabase.from( 'profiles' ).select( '*' ).eq( 'id', userId ).maybeSingle(),
      supabase.from( 'profile_visibility_settings' ).select( '*' ).eq( 'user_id', userId ).maybeSingle(),
      supabase.from( 'user_privacy_settings' ).select( '*' ).eq( 'user_id', userId ).maybeSingle(),
    ] );
    const p = profRes.data as Record<string, unknown> | null;
    if ( !p ) return fallback;
    return {
      username: ( p.username as string | null ) ?? null,
      display_name: ( p.display_name as string | null ) ?? null,
      bio: ( p.bio as string | null ) ?? null,
      interests: Array.isArray( p.interests ) ? ( p.interests as string[] ) : [],
      education: ( p.education as string | null ) ?? null,
      city: ( p.city as string | null ) ?? null,
      country: ( p.country as string | null ) ?? null,
      avatar_url: ( p.avatar_url as string | null ) ?? null,
      cover_url: ( p.cover_url as string | null ) ?? null,
      is_private: Boolean( p.is_private ),
      study_buddy_opt_in: p.study_buddy_opt_in as boolean | undefined,
      study_preferences: ( p.study_preferences as EditableSocialProfile[ 'study_preferences' ] ) ?? {},
      is_minor: Boolean( p.is_minor ),
      passport_milestone_ids: Array.isArray( p.passport_milestone_ids ) ? ( p.passport_milestone_ids as string[] ) : [],
      passport_visibility: ( p.passport_visibility as EditableSocialProfile[ 'passport_visibility' ] ) ?? 'followers',
      is_discoverable: p.is_discoverable === undefined ? true : Boolean( p.is_discoverable ),
      leaderboard_opt_in: Boolean( p.leaderboard_opt_in ),
      location_opt_in: Boolean( p.location_opt_in ),
      visibility: ( visRes.data as ProfileVisibilitySettings ) ?? defaultVisibilitySettings( userId ),
      privacy: ( privRes.data as UserPrivacySettings ) ?? defaultPrivacySettings( userId ),
    };
  },

  async saveEditableProfile( userId: string, data: EditableSocialProfile ): Promise<void> {
    if ( !isSupabaseConfigured ) throw new Error( 'Sign in and connect to save public profile settings.' );
    const basePatch: Record<string, unknown> = {
      display_name: data.display_name,
      bio: data.bio,
      interests: data.interests,
      education: data.education,
      city: data.city,
      country: data.country,
      avatar_url: data.avatar_url,
      cover_url: data.cover_url,
      is_private: data.is_private,
      is_discoverable: data.is_discoverable,
      study_buddy_opt_in: data.study_buddy_opt_in,
      leaderboard_opt_in: data.leaderboard_opt_in,
      location_opt_in: data.location_opt_in,
      updated_at: new Date().toISOString(),
    };
    const extendedPatch = {
      ...basePatch,
      ...( data.study_preferences !== undefined ? { study_preferences: data.study_preferences } : {} ),
      ...( data.is_minor !== undefined ? { is_minor: data.is_minor } : {} ),
      ...( data.passport_milestone_ids !== undefined ? { passport_milestone_ids: data.passport_milestone_ids } : {} ),
      ...( data.passport_visibility !== undefined ? { passport_visibility: data.passport_visibility } : {} ),
    };
    let { error: profileError } = await supabase.from( 'profiles' ).update( extendedPatch ).eq( 'id', userId );
    if ( profileError && /column/i.test( profileError.message ) ) {
      ( { error: profileError } = await supabase.from( 'profiles' ).update( basePatch ).eq( 'id', userId ) );
    }
    if ( profileError && /permission denied/i.test( profileError.message ) ) {
      // Retry with only columns historically granted before 20261219000100_fix_profiles_update_grants.sql
      const safePatch: Record<string, unknown> = {
        bio: data.bio,
        interests: data.interests,
        education: data.education,
        city: data.city,
        country: data.country,
        cover_url: data.cover_url,
        is_private: data.is_private,
        is_discoverable: data.is_discoverable,
        study_buddy_opt_in: data.study_buddy_opt_in,
        leaderboard_opt_in: data.leaderboard_opt_in,
        location_opt_in: data.location_opt_in,
      };
      ( { error: profileError } = await supabase.from( 'profiles' ).update( safePatch ).eq( 'id', userId ) );
    }
    if ( profileError ) throw new Error( profileError.message );

    const { error: visError } = await supabase
      .from( 'profile_visibility_settings' )
      .upsert( { ...data.visibility, user_id: userId, updated_at: new Date().toISOString() }, { onConflict: 'user_id' } );
    if ( visError ) throw new Error( visError.message );

    const { error: privError } = await supabase
      .from( 'user_privacy_settings' )
      .upsert( { ...data.privacy, user_id: userId, updated_at: new Date().toISOString() }, { onConflict: 'user_id' } );
    if ( privError ) throw new Error( privError.message );
    invalidateCachePrefix( userId, 'own_profile' );
    invalidateCachePrefix( userId, 'public_profile' );
  },

  async followOrRequest( targetId: string, actorId = '' ): Promise<'following' | 'requested'> {
    const { data, error } = await supabase.rpc( 'send_follow_action', { p_target_id: targetId } );
    if ( error ) throw new Error( error.message );
    if ( actorId ) {
      invalidateCachePrefix( actorId, 'connections' );
      invalidateCachePrefix( actorId, 'public_profile' );
    }
    return data === 'requested' ? 'requested' : 'following';
  },

  async unfollow( userId: string, targetId: string ): Promise<void> {
    const { error } = await supabase.from( 'follows' ).delete().eq( 'follower_id', userId ).eq( 'following_id', targetId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'connections' );
    invalidateCachePrefix( userId, 'public_profile' );
  },

  async respondFollowRequest( requestId: string, accept: boolean, actorId = '' ): Promise<void> {
    const { error } = await supabase.rpc( 'respond_follow_request', { p_request_id: requestId, p_accept: accept } );
    if ( error ) throw new Error( error.message );
    if ( actorId ) {
      invalidateCachePrefix( actorId, 'connections' );
      invalidateCachePrefix( actorId, 'notifications' );
    }
  },

  async sendFriendRequest( targetId: string, actorId = '' ): Promise<void> {
    const { error } = await supabase.rpc('send_friend_request', { p_target: targetId });
    if ( error ) throw new Error( error.message );
    if ( actorId ) invalidateCachePrefix( actorId, 'connections' );
  },

  async respondFriendRequest( requestId: string, accept: boolean, actorId = '' ): Promise<void> {
    const { error } = await supabase.rpc( 'respond_friend_request', { p_request_id: requestId, p_accept: accept } );
    if ( error ) throw new Error( error.message );
    if ( actorId ) {
      invalidateCachePrefix( actorId, 'connections' );
      invalidateCachePrefix( actorId, 'notifications' );
    }
  },

  async removeFriend( userId: string, friendId: string ): Promise<void> {
    const [ a, b ] = userId < friendId ? [ userId, friendId ] : [ friendId, userId ];
    const { error } = await supabase.from( 'friendships' ).delete().eq( 'user_a', a ).eq( 'user_b', b );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix( userId, 'connections' );
    invalidateCachePrefix( userId, 'public_profile' );
  },

  async blockUser( targetId: string, actorId = '' ): Promise<void> {
    const { error } = await supabase.rpc( 'block_user', { p_target_id: targetId } );
    if ( error ) throw new Error( error.message );
    if ( actorId ) {
      invalidateCachePrefix( actorId, 'connections' );
      invalidateCachePrefix( actorId, 'public_profile' );
      invalidateCachePrefix( actorId, 'feed' );
      invalidateCachePrefix( actorId, 'stories' );
      invalidateCachePrefix( actorId, 'inbox' );
      invalidateCachePrefix(actorId, 'comments:');
    }
  },

  async unblockUser( userId: string, targetId: string ): Promise<void> {
    const { error } = await supabase.from( 'user_blocks' ).delete().eq( 'blocker_id', userId ).eq( 'blocked_id', targetId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, 'stories');
    invalidateCachePrefix(userId, 'feed');
    invalidateCachePrefix(userId, 'connections');
    invalidateCachePrefix(userId, 'public_profile');
  },

  async muteUser( userId: string, targetId: string ): Promise<void> {
    const { error } = await supabase.from( 'user_mutes' ).upsert( { muter_id: userId, muted_id: targetId } );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, 'stories');
    invalidateCachePrefix(userId, 'feed');
    invalidateCachePrefix(userId, 'connections');
    invalidateCachePrefix(userId, 'public_profile');
  },

  async unmuteUser( userId: string, targetId: string ): Promise<void> {
    const { error } = await supabase.from( 'user_mutes' ).delete().eq( 'muter_id', userId ).eq( 'muted_id', targetId );
    if ( error ) throw new Error( error.message );
    invalidateCachePrefix(userId, 'stories');
    invalidateCachePrefix(userId, 'feed');
    invalidateCachePrefix(userId, 'connections');
    invalidateCachePrefix(userId, 'public_profile');
  },

  async getConnectionsOverview( userId: string, force = false ): Promise<{
    followers: ConnectionSummary[];
    following: ConnectionSummary[];
    friends: ConnectionSummary[];
    followRequests: PendingSocialRequest[];
    friendRequests: PendingSocialRequest[];
    blocked: ConnectionSummary[];
  }> {
    if ( !isSupabaseConfigured ) {
      return { followers: [], following: [], friends: [], followRequests: [], friendRequests: [], blocked: [] };
    }
    const { data } = await fetchWithCache( {
      userId,
      namespace: 'connections',
      staleTimeMs: 2 * 60 * 1000,
      force,
      fetcher: async () => {
        const [ flwers, flwing, frnds, flwReqs, frndReqs, blks ] = await Promise.all( [
          supabase.from( 'follows' ).select( 'follower_id' ).eq( 'following_id', userId ),
          supabase.from( 'follows' ).select( 'following_id' ).eq( 'follower_id', userId ),
          supabase.from( 'friendships' ).select( 'user_a, user_b' ).or( `user_a.eq.${ userId },user_b.eq.${ userId }` ),
          supabase.from( 'follow_requests' ).select( '*' ).eq( 'target_id', userId ).eq( 'status', 'pending' ),
          supabase.from( 'friend_requests' ).select( '*' ).eq( 'target_id', userId ).eq( 'status', 'pending' ),
          supabase.from( 'user_blocks' ).select( 'blocked_id' ).eq( 'blocker_id', userId ),
        ] );

        const followerIds = ( flwers.data ?? [] ).map( ( r: { follower_id: string } ) => r.follower_id );
        const followingIds = ( flwing.data ?? [] ).map( ( r: { following_id: string } ) => r.following_id );
        const friendIds = ( frnds.data ?? [] ).map( ( r: { user_a: string; user_b: string } ) =>
          r.user_a === userId ? r.user_b : r.user_a
        );
        const blockedIds = ( blks.data ?? [] ).map( ( r: { blocked_id: string } ) => r.blocked_id );
        const flwReqRows = ( flwReqs.data ?? [] ) as PendingSocialRequest[];
        const frndReqRows = ( frndReqs.data ?? [] ) as PendingSocialRequest[];

        const allIds = Array.from( new Set( [
          ...followerIds,
          ...followingIds,
          ...friendIds,
          ...blockedIds,
          ...flwReqRows.map( ( r ) => r.requester_id ),
          ...frndReqRows.map( ( r ) => r.requester_id ),
        ] ) );

        const profileMap = new Map<string, ConnectionSummary>();
        if ( allIds.length > 0 ) {
          const { data: profs } = await supabase
            .from( 'profiles' )
            .select( 'id, username, display_name, avatar_url' )
            .in( 'id', allIds );
          for ( const row of ( profs ?? [] ) as ConnectionSummary[] ) {
            profileMap.set( row.id, row );
          }
        }

        const toSummaries = ( ids: string[] ): ConnectionSummary[] =>
          ids.map( ( id ) => profileMap.get( id ) ?? { id, username: null, display_name: 'Student', avatar_url: null } );

        return {
          followers: toSummaries( followerIds ),
          following: toSummaries( followingIds ),
          friends: toSummaries( friendIds ),
          blocked: toSummaries( blockedIds ),
          followRequests: flwReqRows.map( ( r ) => ( { ...r, requester: profileMap.get( r.requester_id ) } ) ),
          friendRequests: frndReqRows.map( ( r ) => ( { ...r, requester: profileMap.get( r.requester_id ) } ) ),
        };
      },
    } );
    return data;
  },

  async getStudyBuddyMatches( userId: string ): Promise<StudyBuddyMatch[]> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return [];
    const { data, error } = await supabase.rpc( 'list_study_buddy_matches' );
    if ( error ) {
      if ( /PGRST202|42883|does not exist/i.test( error.message ) ) return [];
      throw error;
    }
    return data ?? [];
  },
};
