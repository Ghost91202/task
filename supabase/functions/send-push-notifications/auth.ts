/**
 * Constant-time string comparison to avoid timing side-channels when verifying
 * bearer tokens in Edge Functions.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function extractBearerToken(authorization: string | null | undefined): string | null {
  if (typeof authorization !== "string") return null;
  const match = authorization.trim().match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export function isAuthorizedPushRequest(
  authorization: string | null | undefined,
  expectedSecret: string,
): boolean {
  if (!expectedSecret) return false;
  const token = extractBearerToken(authorization);
  if (!token) return false;
  return constantTimeEqual(token, expectedSecret);
}
