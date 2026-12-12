function parseMinutes( hhmm: string, fallback: number ): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec( hhmm.trim() );
  if ( !m ) return fallback;
  return Number( m[ 1 ] ) * 60 + Number( m[ 2 ] );
}

export function isWithinQuietWindow(
  now: Date,
  quietEnabled: boolean,
  startHHMM: string,
  endHHMM: string
): boolean {
  if ( !quietEnabled ) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  const start = parseMinutes( startHHMM, 22 * 60 );
  const end = parseMinutes( endHHMM, 7 * 60 );
  if ( start === end ) return false;
  if ( start < end ) {
    return current >= start && current < end;
  }
  // Overnight quiet window (e.g., 22:00 to 07:00)
  return current >= start || current < end;
}

export interface SocialAlertEvaluation {
  suppressed: boolean;
  reason: string | null;
}

export function evaluateSocialAlertSuppression( params: {
  now?: Date;
  notificationsEnabled: boolean;
  socialCategoryEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  offlineFocusActive: boolean;
} ): SocialAlertEvaluation {
  if ( params.offlineFocusActive ) {
    return {
      suppressed: true,
      reason: 'Social alerts are paused while your Offline Focus timer is active.',
    };
  }
  if ( !params.notificationsEnabled || !params.socialCategoryEnabled ) {
    return {
      suppressed: true,
      reason: 'Social notifications are currently muted in Settings.',
    };
  }
  if (
    isWithinQuietWindow(
      params.now ?? new Date(),
      params.quietHoursEnabled,
      params.quietHoursStart,
      params.quietHoursEnd
    )
  ) {
    return {
      suppressed: true,
      reason: `Quiet hours (${ params.quietHoursStart } – ${ params.quietHoursEnd }) are active.`,
    };
  }
  return { suppressed: false, reason: null };
}
