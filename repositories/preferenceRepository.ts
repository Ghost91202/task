import {
  enqueueSync,
  getLocalPreferences,
  removeQueuedRecord,
  saveLocalPreferences,
} from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing, reportPublicSchemaError } from '../services/supabase/schemaStatus';
import type { UserPreferences } from '../types';
import { isUuid } from '../utils/idUtils';

function defaultPreferences( userId: string ): UserPreferences {
  return {
    user_id: userId,
    theme: 'system',
    haptics_enabled: true,
    notifications_enabled: true,
    keep_screen_awake: true,
    sound_enabled: false,
    selected_sound: 'rain',
    sound_volume: 0.5,
    updated_at: new Date().toISOString(),
  };
}

export const preferenceRepository = {
  async get( userId: string ): Promise<UserPreferences> {
    let preferences = await getLocalPreferences( userId );
    if ( isSupabaseConfigured && isUuid( userId ) && !isPublicSchemaMissing() ) {
      const { data, error } = await supabase
        .from( 'user_preferences' )
        .select( 'user_id,theme,haptics_enabled,notifications_enabled,keep_screen_awake,sound_enabled,selected_sound,sound_volume,updated_at' )
        .eq( 'user_id', userId )
        .maybeSingle();

      if ( error ) {
        if ( !reportPublicSchemaError( error ) ) {
          console.error( '[Preferences] Cloud load failed:', error.message );
        }
      } else if ( data ) {
        preferences = { ...data, user_id: userId } as UserPreferences;
        await saveLocalPreferences( preferences );
      } else {
        preferences ??= defaultPreferences( userId );
        await this.save( preferences );
      }
    }

    preferences ??= defaultPreferences( userId );
    return preferences;
  },

  async save( preferences: UserPreferences ): Promise<void> {
    await saveLocalPreferences( preferences );
    if ( !isSupabaseConfigured || !isUuid( preferences.user_id ) ) return;
    if ( isPublicSchemaMissing() ) {
      await enqueueSync( 'update', 'user_preferences', preferences );
      return;
    }

    try {
      const { error } = await supabase
        .from( 'user_preferences' )
        .upsert( preferences, { onConflict: 'user_id' } );
      if ( error ) throw error;
      await removeQueuedRecord(
        'user_preferences',
        preferences.user_id,
        preferences.user_id
      );
    } catch ( error ) {
      if ( !reportPublicSchemaError( error ) ) {
        console.error( '[Preferences] Cloud save failed; queued for sync:', error );
      }
      await enqueueSync( 'update', 'user_preferences', preferences );
    }
  },
};
