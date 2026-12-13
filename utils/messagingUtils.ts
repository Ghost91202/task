import type { ConversationSummary, MessageType } from '../types/messaging';

export function buildMessagePreview(
  messageType: MessageType,
  content: string,
  attachmentName?: string | null
): string {
  const clean = content.trim();
  if ( messageType === 'image' ) return clean ? clean.slice( 0, 120 ) : '📷 Photo';
  if ( messageType === 'document' ) return `📎 ${ attachmentName || 'Document' }`;
  if ( messageType === 'voice' ) return '🎤 Voice message';
  if ( messageType === 'poll' ) return clean ? `📊 ${ clean.slice( 0, 120 ) }` : '📊 Poll';
  if ( messageType === 'study_event' ) return clean ? `📅 ${ clean.slice( 0, 120 ) }` : '📅 Study event';
  if ( messageType === 'flashcard_deck' ) return '🃏 Flashcard deck';
  if ( messageType === 'task_share' ) return '✅ Shared study task';
  if ( messageType === 'goal_share' ) return '🎯 Shared study goal';
  if ( messageType === 'achievement_share' ) return '🏅 Achievement';
  if ( messageType === 'room_invite' ) return '🎯 Study room invitation';
  if ( messageType === 'study_plan' ) return '🗓️ Shared study plan';
  if ( messageType === 'journal' ) return '📔 Shared study journal';
  if ( messageType === 'challenge' ) return '🏆 Study challenge';
  return clean.slice( 0, 140 );
}

export function computeAuthoritativeUnreadTotal( conversations: ConversationSummary[] ): {
  unreadMessages: number;
  pendingRequests: number;
} {
  let unreadMessages = 0;
  let pendingRequests = 0;
  for ( const conv of conversations ) {
    if ( conv.membership_status === 'pending_request' ) {
      pendingRequests += 1;
      continue;
    }
    if ( conv.membership_status === 'active' && !conv.is_archived && !conv.is_muted ) {
      unreadMessages += Math.max( 0, conv.unread_count || 0 );
    }
  }
  return { unreadMessages, pendingRequests };
}
