// Centralized Connectivity Service
// Listens to network connectivity state changes and triggers background synchronization on reconnection.

import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

type ConnectivityListener = ( isOnline: boolean ) => void;

class ConnectivityService {
  private isOnlineState: boolean = true;
  private listeners: Set<ConnectivityListener> = new Set();
  private unsubscribeNetInfo: ( () => void ) | null = null;

  init(): void {
    if ( this.unsubscribeNetInfo ) return;

    this.unsubscribeNetInfo = NetInfo.addEventListener( ( state: NetInfoState ) => {
      const isOnline = Boolean( state.isConnected && state.isInternetReachable !== false );
      const changed = isOnline !== this.isOnlineState;
      this.isOnlineState = isOnline;

      if ( changed ) {
        console.log( `[Connectivity] Network state changed: ${ isOnline ? 'ONLINE' : 'OFFLINE' }` );
        this.notify( isOnline );
      }
    } );

    // Fetch initial state
    NetInfo.fetch().then( ( state: NetInfoState ) => {
      this.isOnlineState = Boolean( state.isConnected && state.isInternetReachable !== false );
      this.notify( this.isOnlineState );
    } ).catch( () => {} );
  }

  isOnline(): boolean {
    return this.isOnlineState;
  }

  subscribe( listener: ConnectivityListener ): () => void {
    this.listeners.add( listener );
    // Immediately notify current state
    listener( this.isOnlineState );
    return () => {
      this.listeners.delete( listener );
    };
  }

  private notify( isOnline: boolean ): void {
    this.listeners.forEach( ( listener ) => {
      try {
        listener( isOnline );
      } catch ( err ) {
        console.error( '[Connectivity] Error in listener:', err );
      }
    } );
  }

  cleanup(): void {
    if ( this.unsubscribeNetInfo ) {
      this.unsubscribeNetInfo();
      this.unsubscribeNetInfo = null;
    }
    this.listeners.clear();
  }
}

export const connectivityService = new ConnectivityService();
