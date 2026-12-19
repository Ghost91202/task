/**
 * Local text normalization, tokenization, and fuzzy Levenshtein matching.
 * Supports English and basic Hindi/Hinglish tokens.
 */

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'to', 'of', 'for', 'on', 'in', 'at', 'please', 'can', 'you', 'me', 'my', 'i',
]);

export function normalizeText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text: string, dropStopWords = true): string[] {
  const norm = normalizeText(text);
  if (!norm) return [];
  const raw = norm.split(' ').filter(Boolean);
  if (!dropStopWords) return raw;
  const filtered = raw.filter((t) => !STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : raw;
}

export function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;
  const dp: number[] = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const temp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[t.length];
}

export function fuzzySimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length, 1);
  return 1 - levenshtein(a, b) / maxLen;
}

export function fuzzyIncludesToken(tokens: string[], target: string, minSim = 0.78): boolean {
  const cleanTarget = target.toLowerCase();
  return tokens.some((tok) => tok === cleanTarget || fuzzySimilarity(tok, cleanTarget) >= minSim);
}
