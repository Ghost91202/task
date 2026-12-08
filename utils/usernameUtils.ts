export const RESERVED_USERNAMES = new Set( [
  'admin',
  'administrator',
  'root',
  'support',
  'system',
  'focus',
  'moderator',
  'official',
  'help',
  'api',
  'app',
  'guest',
  'null',
  'undefined',
  'settings',
  'profile',
  'community',
  'learn',
  'insights',
  'home',
] );

export function normalizeUsername( input: string ): string {
  return input.trim().replace( /^@+/, '' ).toLowerCase();
}

export function validateUsernameFormat( rawInput: string ): {
  valid: boolean;
  normalized: string;
  reason: string | null;
} {
  const normalized = normalizeUsername( rawInput );
  if ( normalized.length < 3 || normalized.length > 24 ) {
    return { valid: false, normalized, reason: 'Username must be between 3 and 24 characters.' };
  }
  if ( !/^[a-z0-9._]+$/.test( normalized ) ) {
    return {
      valid: false,
      normalized,
      reason: 'Use only letters, numbers, underscores (_), and periods (.).',
    };
  }
  if ( normalized.startsWith( '.' ) || normalized.endsWith( '.' ) || normalized.includes( '..' ) ) {
    return {
      valid: false,
      normalized,
      reason: 'Username cannot start, end, or repeat consecutive periods.',
    };
  }
  if ( RESERVED_USERNAMES.has( normalized ) ) {
    return { valid: false, normalized, reason: 'That username is reserved.' };
  }
  return { valid: true, normalized, reason: null };
}
