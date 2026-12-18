import type { SocialPost } from '../types/social';

/**
 * Filters out leftover test/gibberish posts (e.g., "bn", "dmd", "mnbmnbn")
 * from the live Community UI without deleting backend rows.
 */
export function isLikelyTestJunkPost(post: Pick<SocialPost, 'content' | 'post_type' | 'metadata'>): boolean {
  const hasPoll = Array.isArray(post.metadata?.poll_options) && post.metadata.poll_options.length > 0;
  const hasMedia = typeof post.metadata?.image_url === 'string' && post.metadata.image_url.length > 0;
  if (hasPoll || hasMedia) return false;

  const text = (post.content ?? '').trim();
  if (text.length === 0) return true;

  // Single short token without spaces (<= 4 chars, e.g. "bn", "dmd", "asdf")
  if (!/\s/.test(text) && text.length <= 4) return true;

  // Single token with no vowels or obvious keyboard mash (e.g. "mnbmnbn", "qwertyui")
  if (!/\s/.test(text) && text.length <= 14) {
    const lower = text.toLowerCase();
    if (!/[aeiouy]/.test(lower)) return true;
    if (/^(asdf|qwer|zxcv|mnb|bnm|test|aaa+|bbb+|xyz+)/.test(lower)) return true;
  }

  return false;
}
