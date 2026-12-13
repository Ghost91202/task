export interface CacheEntry<T> {
  data: T;
  updatedAt: number;
  userId: string;
}

// Bound both key cardinality (searches/pages) and retention of stale data.
const MAX_ENTRIES = 160;
const MAX_AGE = 30 * 60_000;
const counts = { hits: 0, joins: 0, misses: 0, evictions: 0 };

export function cacheMetrics() {
  return { ...counts, entries: store.size, pending: inFlight.size };
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function buildCacheKey( userId: string, namespace: string, paramsKey = 'default' ): string {
  return `${ userId || 'guest_user' }::${ namespace }::${ paramsKey }`;
}

export function getCachedValue<T>( key: string, maxAgeMs?: number ): CacheEntry<T> | null {
  const entry = store.get( key ) as CacheEntry<T> | undefined;
  if ( !entry ) return null;
  if ( Date.now() - entry.updatedAt > MAX_AGE ) {
    store.delete( key );
    counts.evictions += 1;
    return null;
  }
  if ( maxAgeMs !== undefined && Date.now() - entry.updatedAt > maxAgeMs ) {
    return null;
  }
  store.delete( key );
  store.set( key, entry );
  return entry;
}

export function setCachedValue<T>( userId: string, key: string, data: T ): void {
  store.delete( key );
  if ( store.size >= MAX_ENTRIES ) {
    const oldest = store.keys().next();
    if ( !oldest.done ) store.delete( oldest.value );
    counts.evictions += 1;
  }
  store.set( key, {
    data,
    updatedAt: Date.now(),
    userId: userId || 'guest_user',
  } );
}

export function isCacheFresh( key: string, staleTimeMs: number ): boolean {
  const entry = getCachedValue( key );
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
  const existing = getCachedValue<T>( key );

  if ( !options.force && existing && Date.now() - existing.updatedAt < options.staleTimeMs ) {
    counts.hits += 1;
    return { data: existing.data, fromCache: true };
  }

  const inflight = inFlight.get( key ) as Promise<T> | undefined;
  if ( inflight ) {
    counts.joins += 1;
    const data = await inflight;
    return { data, fromCache: false };
  }

  counts.misses += 1;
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
