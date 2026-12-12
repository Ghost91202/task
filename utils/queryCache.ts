export interface CacheEntry<T> {
  data: T;
  updatedAt: number;
  userId: string;
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function buildCacheKey( userId: string, namespace: string, paramsKey = 'default' ): string {
  return `${ userId || 'guest_user' }::${ namespace }::${ paramsKey }`;
}

export function getCachedValue<T>( key: string, maxAgeMs?: number ): CacheEntry<T> | null {
  const entry = store.get( key ) as CacheEntry<T> | undefined;
  if ( !entry ) return null;
  if ( maxAgeMs !== undefined && Date.now() - entry.updatedAt > maxAgeMs ) {
    return null;
  }
  return entry;
}

export function setCachedValue<T>( userId: string, key: string, data: T ): void {
  store.set( key, {
    data,
    updatedAt: Date.now(),
    userId: userId || 'guest_user',
  } );
}

export function isCacheFresh( key: string, staleTimeMs: number ): boolean {
  const entry = store.get( key );
  if ( !entry ) return false;
  return Date.now() - entry.updatedAt < staleTimeMs;
}

/**
 * Fetch with stale-while-revalidate & in-flight request deduplication.
 * Prevents redundant Supabase calls when switching tabs or remounting screens.
 */
export async function fetchWithCache<T>( options: {
  userId: string;
  namespace: string;
  paramsKey?: string;
  staleTimeMs: number;
  force?: boolean;
  fetcher: () => Promise<T>;
} ): Promise<{ data: T; fromCache: boolean }> {
  const key = buildCacheKey( options.userId, options.namespace, options.paramsKey );
  const existing = store.get( key ) as CacheEntry<T> | undefined;

  if ( !options.force && existing && Date.now() - existing.updatedAt < options.staleTimeMs ) {
    return { data: existing.data, fromCache: true };
  }

  const inflight = inFlight.get( key ) as Promise<T> | undefined;
  if ( inflight ) {
    const data = await inflight;
    return { data, fromCache: false };
  }

  const req = options
    .fetcher()
    .then( ( data ) => {
      if ( inFlight.get( key ) === req ) setCachedValue( options.userId, key, data );
      return data;
    } )
    .finally( () => {
      if ( inFlight.get( key ) === req ) inFlight.delete( key );
    } );

  inFlight.set( key, req );
  const freshData = await req;
  return { data: freshData, fromCache: false };
}

export function invalidateCachePrefix( userId: string, namespacePrefix: string ): void {
  const prefix = `${ userId || 'guest_user' }::${ namespacePrefix }`;
  for ( const key of new Set( [ ...store.keys(), ...inFlight.keys() ] ) ) {
    if ( key.startsWith( prefix ) ) {
      store.delete( key );
      inFlight.delete( key );
    }
  }
}

export function clearAccountCache( userId?: string ): void {
  if ( !userId ) {
    store.clear();
    inFlight.clear();
    return;
  }
  const prefix = `${ userId }::`;
  for ( const key of store.keys() ) {
    if ( key.startsWith( prefix ) ) {
      store.delete( key );
    }
  }
  for ( const key of inFlight.keys() ) {
    if ( key.startsWith( prefix ) ) {
      inFlight.delete( key );
    }
  }
}
