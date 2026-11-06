import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

function hasPublicSupabaseKey( key: string ): boolean {
  if ( key.startsWith( 'sb_secret_' ) ) return false;
  if ( key.startsWith( 'sb_publishable_' ) ) return true;

  const payload = key.split( '.' )[ 1 ];
  if ( !payload || typeof atob !== 'function' ) return false;

  try {
    const decodedPayload = atob( payload.replace( /-/g, '+' ).replace( /_/g, '/' ) );
    return JSON.parse( decodedPayload ).role === 'anon';
  } catch {
    return false;
  }
}

const hasValidSupabaseUrl =
  /^https:\/\/[^\s/]+(?:\/.*)?$/i.test( supabaseUrl ) ||
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:\/.*)?$/i.test( supabaseUrl );
export const isSupabaseConfigured = hasValidSupabaseUrl && hasPublicSupabaseKey( supabaseAnonKey );

if ( !isSupabaseConfigured ) {
  console.warn(
    '[Supabase] Cloud auth is disabled. Set a valid EXPO_PUBLIC_SUPABASE_URL and a public anon or publishable EXPO_PUBLIC_SUPABASE_ANON_KEY. Never use a service-role key in the app.'
  );
}

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : 'http://localhost:54321',
  isSupabaseConfigured ? supabaseAnonKey : 'local-development-placeholder',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
