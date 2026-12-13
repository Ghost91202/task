import { supabase } from './client';

type PageRpc = 'get_feed_page' | 'get_message_page' | 'get_reward_summary';
const retryAfter = new Map<PageRpc, number>();

// During rolling deployment, probe missing functions infrequently. Never
// interpret an authorization, network or SQL execution error as a missing RPC.
export async function readPage<T>(name: PageRpc, args: Record<string, unknown> = {}): Promise<T | undefined> {
  if ((retryAfter.get(name) ?? 0) > Date.now()) return undefined;
  const { data, error } = await supabase.rpc(name, args);
  if (error?.code === 'PGRST202') {
    retryAfter.set(name, Date.now() + 600_000);
    return undefined;
  }
  if (error) throw new Error(error.message);
  return data as T;
}
