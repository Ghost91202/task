/**
 * Strict local safety & privacy guard for Tasklings 2.0.
 * Zero external calls. Prevents arbitrary code/SQL/command execution and blocks
 * access to private communications or sensitive device data.
 */

const DANGEROUS_PATTERNS = [
  /(?:^|;)\s*(drop|delete|alter|truncate)\s+(table|database|schema)\b/i,
  /;\s*(drop|delete|alter|truncate|insert|update)\s+/i,
  /\b(eval|function|require|import)\s*\(/i,
  /<script\b/i,
  /\b(rm\s+-rf|chmod|sudo|bash|sh\s+-c|powershell|cmd\.exe)\b/i,
  /\b(password|passwd|credit\s*card|cvv|otp|private\s*key|api\s*key|secret\s*key)\b/i,
];

export interface InputValidationResult {
  safe: boolean;
  reason?: string;
  sanitized: string;
}

export function validateUserUtterance(raw: string): InputValidationResult {
  const trimmed = String(raw ?? '').trim().slice(0, 400);
  if (!trimmed) {
    return { safe: false, reason: 'Empty input', sanitized: '' };
  }
  for (const pattern of DANGEROUS_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        safe: false,
        reason: 'Blocked unsafe or sensitive instruction pattern.',
        sanitized: '',
      };
    }
  }
  return { safe: true, sanitized: trimmed };
}

export function isSensitiveScreen(screen: string): boolean {
  const lower = (screen || '').toLowerCase();
  return (
    lower.includes('/messages') ||
    lower.includes('/journal/editor') ||
    lower.includes('/(auth)') ||
    lower.includes('password') ||
    lower.includes('reset-password')
  );
}

export function sanitizeStoredText(text: string, maxLen = 240): string {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
