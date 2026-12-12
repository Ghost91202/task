export type RoomRealtimeStatus =
  | 'CONNECTING'
  | 'SUBSCRIBED'
  | 'RECONNECTING'
  | 'CHANNEL_ERROR'
  | 'TIMED_OUT'
  | 'CLOSED'
  | 'UNKNOWN';

export interface ManagedRealtimeChannel {
  on(
    type: 'postgres_changes',
    config: {
      event: '*';
      schema: 'public';
      table: 'focus_room_members';
      filter: string;
    },
    callback: () => void
  ): ManagedRealtimeChannel;
  subscribe( callback?: ( status: string ) => void ): ManagedRealtimeChannel;
}

export interface RoomRealtimeManagerOptions {
  createChannel( topic: string ): ManagedRealtimeChannel;
  removeChannel( channel: ManagedRealtimeChannel ): Promise<void>;
  scheduleCleanup?( callback: () => void ): ReturnType<typeof setTimeout>;
  cancelCleanup?( handle: ReturnType<typeof setTimeout> ): void;
  retryDelaysMs?: number[];
  scheduleRetry?( callback: () => void, delayMs: number ): ReturnType<typeof setTimeout>;
  cancelRetry?( handle: ReturnType<typeof setTimeout> ): void;
}

interface RoomConsumer {
  reconcile: () => void;
  status: ( status: RoomRealtimeStatus ) => void;
}

interface RoomEntry {
  key: string;
  accountId: string;
  roomId: string;
  channel: ManagedRealtimeChannel;
  status: RoomRealtimeStatus;
  retryCount: number;
  consumers: Map<number, RoomConsumer>;
  cleanupHandle?: ReturnType<typeof setTimeout>;
  retryHandle?: ReturnType<typeof setTimeout>;
  disposed: boolean;
}

const DEFAULT_RETRY_DELAYS_MS = [ 1500, 4000, 8000 ];

function normalizeStatus( status: string ): RoomRealtimeStatus {
  if ( status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED' ) {
    return status;
  }
  return 'UNKNOWN';
}

export class RoomRealtimeManager {
  private readonly entries = new Map<string, RoomEntry>();
  private readonly options: RoomRealtimeManagerOptions;
  private nextConsumerId = 1;
  private nextChannelSeq = 1;

  constructor( options: RoomRealtimeManagerOptions ) {
    this.options = options;
  }

  private clearEntryTimers( entry: RoomEntry ): void {
    if ( entry.cleanupHandle !== undefined ) {
      ( this.options.cancelCleanup ?? clearTimeout )( entry.cleanupHandle );
      entry.cleanupHandle = undefined;
    }
    if ( entry.retryHandle !== undefined ) {
      ( this.options.cancelRetry ?? clearTimeout )( entry.retryHandle );
      entry.retryHandle = undefined;
    }
  }

  private attachChannel( entry: RoomEntry ): void {
    const channelSeq = this.nextChannelSeq++;
    const channel = this.options.createChannel(
      `focus-room-members:${ entry.accountId }:${ entry.roomId }:g${ channelSeq }`
    );
    entry.channel = channel;

    // Register all postgres_changes callbacks before subscribe(), once per channel generation.
    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'focus_room_members',
          filter: `room_id=eq.${ entry.roomId }`,
        },
        () => {
          if ( entry.disposed || this.entries.get( entry.key ) !== entry || entry.channel !== channel ) {
            return;
          }
          for ( const consumer of entry.consumers.values() ) {
            consumer.reconcile();
          }
        }
      )
      .subscribe( ( status ) => {
        if ( entry.disposed || this.entries.get( entry.key ) !== entry || entry.channel !== channel ) {
          return;
        }
        const normalized = normalizeStatus( status );
        entry.status = normalized;

        if ( normalized === 'SUBSCRIBED' ) {
          entry.retryCount = 0;
          if ( entry.retryHandle !== undefined ) {
            ( this.options.cancelRetry ?? clearTimeout )( entry.retryHandle );
            entry.retryHandle = undefined;
          }
        }

        for ( const consumer of entry.consumers.values() ) {
          consumer.status( normalized );
          if ( normalized === 'SUBSCRIBED' ) consumer.reconcile();
        }

        if ( ( normalized === 'CHANNEL_ERROR' || normalized === 'TIMED_OUT' ) && entry.consumers.size > 0 ) {
          const delays = this.options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
          if ( entry.retryCount < delays.length && entry.retryHandle === undefined ) {
            const delayMs = delays[ entry.retryCount++ ];
            entry.status = 'RECONNECTING';
            for ( const consumer of entry.consumers.values() ) {
              consumer.status( 'RECONNECTING' );
            }
            const scheduleRetry = this.options.scheduleRetry ?? ( ( cb, ms ) => setTimeout( cb, ms ) );
            entry.retryHandle = scheduleRetry( () => {
              entry.retryHandle = undefined;
              if ( entry.disposed || this.entries.get( entry.key ) !== entry || entry.consumers.size === 0 ) {
                return;
              }
              const oldChannel = entry.channel;
              void this.options.removeChannel( oldChannel );
              this.attachChannel( entry );
            }, delayMs );
          }
        }
      } );
  }

  subscribeRoom(
    accountId: string,
    roomId: string,
    reconcile: () => void,
    onStatus: ( status: RoomRealtimeStatus ) => void = () => { }
  ): () => void {
    const key = `${ accountId }:${ roomId }`;
    let entry = this.entries.get( key );

    if ( entry?.cleanupHandle !== undefined ) {
      ( this.options.cancelCleanup ?? clearTimeout )( entry.cleanupHandle );
      entry.cleanupHandle = undefined;
    }

    if ( !entry ) {
      entry = {
        key,
        accountId,
        roomId,
        channel: null as unknown as ManagedRealtimeChannel,
        status: 'CONNECTING',
        retryCount: 0,
        consumers: new Map(),
        disposed: false,
      };
      this.entries.set( key, entry );
      this.attachChannel( entry );
    } else {
      onStatus( entry.status );
    }

    const consumerId = this.nextConsumerId++;
    entry.consumers.set( consumerId, { reconcile, status: onStatus } );

    let released = false;
    const boundEntry = entry;
    return () => {
      if ( released ) return;
      released = true;
      const current = this.entries.get( key );
      if ( !current || current !== boundEntry ) return;
      current.consumers.delete( consumerId );

      if ( current.consumers.size === 0 ) {
        const scheduleCleanup = this.options.scheduleCleanup ??
          ( ( callback ) => setTimeout( callback, 0 ) );
        current.cleanupHandle = scheduleCleanup( () => {
          const latest = this.entries.get( key );
          if ( !latest || latest !== current || latest.consumers.size > 0 ) return;
          latest.disposed = true;
          this.clearEntryTimers( latest );
          this.entries.delete( key );
          void this.options.removeChannel( latest.channel );
        } );
      }
    };
  }

  reconnectRoom( accountId: string, roomId: string ): void {
    const key = `${ accountId }:${ roomId }`;
    const entry = this.entries.get( key );
    if ( !entry ) return;
    entry.disposed = true;
    this.clearEntryTimers( entry );
    this.entries.delete( key );
    entry.consumers.clear();
    void this.options.removeChannel( entry.channel );
  }

  unsubscribeAccount( accountId: string ): void {
    const prefix = `${ accountId }:`;
    for ( const [ key, entry ] of Array.from( this.entries.entries() ) ) {
      if ( !key.startsWith( prefix ) ) continue;
      entry.disposed = true;
      this.clearEntryTimers( entry );
      this.entries.delete( key );
      entry.consumers.clear();
      void this.options.removeChannel( entry.channel );
    }
  }

  getConsumerCount( accountId: string, roomId: string ): number {
    return this.entries.get( `${ accountId }:${ roomId }` )?.consumers.size ?? 0;
  }

  getEntryStatus( accountId: string, roomId: string ): RoomRealtimeStatus | null {
    return this.entries.get( `${ accountId }:${ roomId }` )?.status ?? null;
  }
}
