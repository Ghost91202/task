import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './client';

export interface PostgresBinding {
  event: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  schema?: string;
  table: string;
  filter?: string;
  onChange: ( payload: RealtimePostgresChangesPayload<Record<string, unknown>> ) => void;
}

export interface ManagedChannelOptions {
  baseTopic: string;
  bindings: PostgresBinding[];
  onStatus?: ( status: string ) => void;
  retryDelaysMs?: number[];
}

const DEFAULT_RETRY_DELAYS = [ 1500, 4000, 8000 ];
let managedSeq = 1;

/**
 * Safely subscribes to Supabase Postgres changes using a unique monotonic channel generation
 * so rapid remounts, React Strict Mode double-invocations, or async removeChannel() teardowns
 * can never reuse an already-subscribed channel instance and throw "after subscribe()".
 */
export function subscribeManagedPostgresChannel( options: ManagedChannelOptions ): () => void {
  if ( !isSupabaseConfigured || options.bindings.length === 0 ) {
    return () => { };
  }

  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
  let activeChannel: RealtimeChannel | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;
  let disposed = false;

  const clearRetryTimer = () => {
    if ( retryTimer !== null ) {
      clearTimeout( retryTimer );
      retryTimer = null;
    }
  };

  const detachCurrentChannel = () => {
    const channel = activeChannel;
    activeChannel = null;
    if ( channel ) {
      void supabase.removeChannel( channel ).catch( () => { } );
    }
  };

  const connect = () => {
    if ( disposed ) return;
    detachCurrentChannel();

    const topic = `${ options.baseTopic }:g${ managedSeq++ }`;
    const channel = supabase.channel( topic );
    activeChannel = channel;

    for ( const binding of options.bindings ) {
      channel.on(
        'postgres_changes',
        {
          event: binding.event,
          schema: binding.schema ?? 'public',
          table: binding.table,
          ...( binding.filter ? { filter: binding.filter } : {} ),
        },
        ( payload ) => {
          if ( disposed || activeChannel !== channel ) return;
          binding.onChange( payload as RealtimePostgresChangesPayload<Record<string, unknown>> );
        }
      );
    }

    channel.subscribe( ( status ) => {
      if ( disposed || activeChannel !== channel ) return;
      if ( status === 'SUBSCRIBED' ) {
        retryAttempt = 0;
        clearRetryTimer();
      }
      options.onStatus?.( status );

      if ( ( status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ) && retryAttempt < delays.length && !retryTimer ) {
        const delayMs = delays[ retryAttempt++ ];
        retryTimer = setTimeout( () => {
          retryTimer = null;
          connect();
        }, delayMs * (0.75 + Math.random() * 0.5) );
      }
    } );
  };

  connect();

  return () => {
    if ( disposed ) return;
    disposed = true;
    clearRetryTimer();
    detachCurrentChannel();
  };
}
