import type { User } from '@supabase/supabase-js';
import { enqueueSync, removeQueuedRecord } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import type { UserProfile } from '../types';
import { isUuid } from '../utils/idUtils';

function createDefaultProfile( authUser: User ): UserProfile {
  const displayName = authUser.user_metadata?.full_name ?? authUser.user_metadata?.display_name;
  return {
    id: authUser.id,
    display_name: typeof displayName === 'string'
      ? displayName
      : authUser.email?.split( '@' )[ 0 ] ?? 'User',
    avatar_url: typeof authUser.user_metadata?.avatar_url === 'string'
      ? authUser.user_metadata.avatar_url
      : null,
    daily_goal_minutes: 120,
    weekly_goal_minutes: 600,
    preferred_focus_duration: 25,
    preferred_break_duration: 5,
    subscription_tier: 'free',
    created_at: authUser.created_at,
    updated_at: authUser.updated_at ?? authUser.created_at,
  };
}

export const profileRepository = {
  async getOrCreate( authUser: User ): Promise<UserProfile> {
    if ( !isSupabaseConfigured || !isUuid( authUser.id ) ) {
      throw new Error( 'A configured Supabase account is required to load a profile.' );
    }

    const defaults = createDefaultProfile( authUser );
    if ( isPublicSchemaMissing() ) return defaults;
    const { data, error } = await supabase
      .from( 'profiles' )
      .select( '*' )
      .eq( 'id', authUser.id )
      .maybeSingle();

    if ( error ) {
      if ( reportPublicSchemaError( error ) ) return defaults;
      throw new Error( `Could not load profile: ${ error.message }` );
    }
    if ( data ) return { ...defaults, ...data, id: authUser.id };

    const { data: created, error: createError } = await supabase
      .from( 'profiles' )
      .insert( {
        id: authUser.id,
        display_name: defaults.display_name,
        avatar_url: defaults.avatar_url,
      } )
      .select( '*' )
      .single();

    if ( createError?.code === '23505' ) {
      const { data: concurrent, error: reloadError } = await supabase
        .from( 'profiles' )
        .select( '*' )
        .eq( 'id', authUser.id )
        .maybeSingle();
      if ( reloadError ) {
        throw new Error( `Could not reload concurrently initialized profile: ${ reloadError.message }` );
      }
      if ( concurrent ) return { ...defaults, ...concurrent, id: authUser.id };
    }
    if ( createError ) {
      if ( reportPublicSchemaError( createError ) ) return defaults;
      throw new Error( `Could not initialize missing profile: ${ createError.message }` );
    }
    if ( !created ) throw new Error( 'Could not initialize missing profile: no profile row was returned.' );
    return { ...defaults, ...created, id: authUser.id };
  },

  async updateDailyGoal( profile: UserProfile, minutes: number ): Promise<void> {
    if ( !isSupabaseConfigured || !isUuid( profile.id ) ) return;
    if ( isPublicSchemaMissing() ) {
      await enqueueSync( 'update', 'profiles', {
        id: profile.id,
        user_id: profile.id,
        daily_goal_minutes: minutes,
      } );
      return;
    }
    try {
      const { data, error } = await supabase
        .from( 'profiles' )
        .update( { daily_goal_minutes: minutes } )
        .eq( 'id', profile.id )
        .select( 'id' )
        .maybeSingle();
      if ( error ) throw error;
      if ( !data ) throw new Error( 'The authenticated profile no longer exists.' );
      await removeQueuedRecord( 'profiles', profile.id, profile.id );
    } catch ( error ) {
      if ( !reportPublicSchemaError( error ) ) {
        console.error( '[Profile] Cloud goal update failed; queued for sync:', error );
      }
      await enqueueSync( 'update', 'profiles', {
        id: profile.id,
        user_id: profile.id,
        daily_goal_minutes: minutes,
      } );
    }
  },
};
