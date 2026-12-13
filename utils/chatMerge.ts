import type { ChatMessage } from '../types/messaging';

export const messageKey = (message: ChatMessage) =>
  message.sender_id + ':' + (message.client_message_id || message.id);

export const isPending = (message: ChatMessage) =>
  ['sending','retrying','failed'].includes(message.delivery_state ?? '');

export function mergeMessages(current: ChatMessage[], updates: ChatMessage[]) {
  const bySenderAndClient = new Map(current.map(row => [messageKey(row), row]));
  for (const row of updates) bySenderAndClient.set(messageKey(row), row);
  // Date.parse rounds to milliseconds. Break ties at Postgres precision first.
  const micros = (time: string) => (time.match(/\.\d{3}(\d{1,3})/)?.[1] ?? '').padEnd(3, '0');
  return Array.from(bySenderAndClient.values()).sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    micros(a.created_at).localeCompare(micros(b.created_at)) || a.id.localeCompare(b.id));
}
