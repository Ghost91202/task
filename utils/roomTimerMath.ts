import type { RoomTimerPhase } from '../types/messaging';

export interface AuthoritativeRoomClock {
  timer_phase: RoomTimerPhase;
  session_started_at?: string | null;
  paused_at?: string | null;
  remaining_seconds?: number | null;
  goal_minutes: number;
  break_minutes?: number;
  server_time?: string | null;
  client_received_at_ms?: number;
}

export interface DerivedRoomClockState {
  phase: RoomTimerPhase;
  remainingSeconds: number;
  totalSeconds: number;
  progress: number;
}

/**
 * Computes exact remaining seconds from authoritative server room timer state
 * without per-second Supabase network synchronization.
 */
export function deriveRoomClockState(
  clock: AuthoritativeRoomClock,
  nowMs: number = Date.now()
): DerivedRoomClockState {
  const focusTotal = Math.max( 60, ( clock.goal_minutes || 25 ) * 60 );
  const breakTotal = Math.max( 60, ( clock.break_minutes || 5 ) * 60 );
  const phase: RoomTimerPhase = clock.timer_phase === 'ready' ? 'idle' : ( clock.timer_phase || 'idle' );
  const totalSeconds = phase === 'break' ? breakTotal : focusTotal;

  if ( phase === 'idle' ) {
    return { phase: 'idle', remainingSeconds: focusTotal, totalSeconds: focusTotal, progress: 0 };
  }

  if ( phase === 'completed' ) {
    return { phase: 'completed', remainingSeconds: 0, totalSeconds, progress: 1 };
  }

  if ( phase === 'paused' ) {
    const rem = Math.max( 0, Math.min( totalSeconds, clock.remaining_seconds ?? totalSeconds ) );
    return {
      phase: 'paused',
      remainingSeconds: rem,
      totalSeconds,
      progress: totalSeconds > 0 ? Math.min( 1, Math.max( 0, ( totalSeconds - rem ) / totalSeconds ) ) : 0,
    };
  }

  // Running phase: 'focus' or 'break'
  const baseDuration = Math.max( 1, clock.remaining_seconds ?? totalSeconds );
  if ( !clock.session_started_at ) {
    return { phase, remainingSeconds: baseDuration, totalSeconds, progress: 0 };
  }

  const startedMs = Date.parse( clock.session_started_at );
  if ( !Number.isFinite( startedMs ) ) {
    return { phase, remainingSeconds: baseDuration, totalSeconds, progress: 0 };
  }

  const serverSkewMs =
    clock.server_time && clock.client_received_at_ms
      ? clock.client_received_at_ms - Date.parse( clock.server_time )
      : 0;
  const adjustedNowMs = nowMs - ( Number.isFinite( serverSkewMs ) ? serverSkewMs : 0 );
  const elapsedSeconds = Math.max( 0, Math.floor( ( adjustedNowMs - startedMs ) / 1000 ) );
  const remaining = Math.max( 0, baseDuration - elapsedSeconds );

  if ( remaining <= 0 ) {
    return { phase: 'completed', remainingSeconds: 0, totalSeconds, progress: 1 };
  }

  return {
    phase,
    remainingSeconds: remaining,
    totalSeconds,
    progress: totalSeconds > 0 ? Math.min( 1, Math.max( 0, ( totalSeconds - remaining ) / totalSeconds ) ) : 0,
  };
}

export function formatClockMMSS( totalSeconds: number ): string {
  const safe = Math.max( 0, Math.floor( totalSeconds ) );
  const mins = Math.floor( safe / 60 );
  const secs = safe % 60;
  return `${ String( mins ).padStart( 2, '0' ) }:${ String( secs ).padStart( 2, '0' ) }`;
}
