import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createMigratingSecureStorage } from './secureAuthStorage';

const authStorage =
  Platform.OS === 'web'
    ? AsyncStorage
    : createMigratingSecureStorage({
        secure: {
          getItem: (key) => SecureStore.getItemAsync(key),
          setItem: (key, value) => SecureStore.setItemAsync(key, value),
          removeItem: (key) => SecureStore.deleteItemAsync(key),
        },
        legacy: AsyncStorage,
      });

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

// Development-only ring buffer. Keep only the service and static REST resource.
// Storage keys, query strings, tokens and bodies never enter the trace.
let sequence = 0;
const requests: { id: number; operation: string; start: number; duration: number; status: number; bytes: number | null }[] = [];
export function requestTrace() {
  return requests.slice();
}

const tracedFetch: typeof fetch = async (input, init) => {
  const path = new URL(typeof input === 'string' ? input : 'url' in input ? input.url : input.href).pathname;
  const operation = /^\/rest\/v1\/(?:rpc\/)?([a-z_]+)$/.exec(path)?.[1]
    ?? /^\/(auth|storage|functions)\//.exec(path)?.[1] ?? 'other';
  const id = ++sequence;
  const start = performance.now();
  let response: Response | undefined;
  try {
    response = await fetch(input, init);
    return response;
  } finally {
    const size = response?.headers.get('content-length');
    requests.push({ id, operation, start, duration: performance.now() - start,
      status: response?.status ?? 0, bytes: size ? Number(size) : null });
    if (requests.length > 128) requests.shift();
  }
};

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
    global: __DEV__ ? { fetch: tracedFetch } : {},
    db: { timeout: 15_000 },
    auth: {
      storage: authStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
