// Centralized Connectivity Service
// Listens to network connectivity state changes and triggers background synchronization on reconnection.

import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { Platform } from 'react-native';

if ( Platform.OS === 'web' ) {
  // Prevent NetInfo from polling `HEAD /` on web route navigation.
  NetInfo.configure( { reachabilityShouldRun: () => false } );
}

type ConnectivityListener = ( isOnline: boolean ) => void;

function evaluateOnline( state: NetInfoState ): boolean {
  if ( Platform.OS === 'web' ) {
    const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    return browserOnline && state.isConnected !== false;
  }
  return Boolean( state.isConnected && state.isInternetReachable !== false );
}

class ConnectivityService {
  private isOnlineState: boolean = true;
  private listeners: Set<ConnectivityListener> = new Set();
  private unsubscribeNetInfo: ( () => void ) | null = null;
  private unsubscribeWindowEvents: ( () => void ) | null = null;

  init(): void {
    if ( this.unsubscribeNetInfo ) return;

    if ( Platform.OS === 'web' ) {
      this.isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
      if ( typeof window !== 'undefined' && typeof window.addEventListener === 'function' ) {
        const onOnline = () => {
          this.isOnlineState = true;
          this.notify( true );
        };
        const onOffline = () => {
          this.isOnlineState = false;
          this.notify( false );
        };
        window.addEventListener( 'online', onOnline );
        window.addEventListener( 'offline', onOffline );
        this.unsubscribeWindowEvents = () => {
          window.removeEventListener( 'online', onOnline );
          window.removeEventListener( 'offline', onOffline );
        };
      }
    }

    this.unsubscribeNetInfo = NetInfo.addEventListener( ( state: NetInfoState ) => {
      const isOnline = evaluateOnline( state );
      const changed = isOnline !== this.isOnlineState;
      this.isOnlineState = isOnline;

      if ( changed ) {
        console.log( `[Connectivity] Network state changed: ${ isOnline ? 'ONLINE' : 'OFFLINE' }` );
        this.notify( isOnline );
      }
    } );

    // Fetch initial state
    NetInfo.fetch().then( ( state: NetInfoState ) => {
      this.isOnlineState = evaluateOnline( state );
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
    if ( this.unsubscribeWindowEvents ) {
      this.unsubscribeWindowEvents();
      this.unsubscribeWindowEvents = null;
    }
    this.listeners.clear();
  }
}

export const connectivityService = new ConnectivityService();
