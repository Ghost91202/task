import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { localRevision } from '../database/localRevision';

// Existing screen state remains visible. Recheck time-sensitive summaries even
// if SQLite has not changed, and never mark an interrupted load as fresh.
export function useLocalRefresh(
  owner: string,
  refresh: ( isCurrent: () => boolean ) => Promise<void>,
) {
  const last = useRef<{ revision: string; at: number; refresh: typeof refresh } | null>( null );

  useFocusEffect( useCallback( () => {
    let active = true;
    const update = async () => {
      const revision = await localRevision( owner ).catch( () => null );
      if ( !active ) return;
      const prior = last.current;
      if ( prior && prior.revision === revision && prior.refresh === refresh &&
           performance.now() - prior.at < 30000 ) return;
      await refresh( () => active );
      if ( active && revision ) last.current = { revision, at: performance.now(), refresh };
    };
    void update().catch( () => { last.current = null; } );
    return () => { active = false; };
  }, [ owner, refresh ] ) );
}
