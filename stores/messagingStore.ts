import { create } from 'zustand';
import * as Crypto from 'expo-crypto';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { subscribeManagedPostgresChannel } from '../services/supabase/managedChannel';
import { computeAuthoritativeUnreadTotal, messagingRepository } from '../repositories/messagingRepository';
import { isUuid } from '../utils/idUtils';
import type {
  ChatMessage,
  ConversationSummary,
  InboxFilter,
  MessageType,
} from '../types/messaging';

interface TypingEntry {
  userId: string;
  name: string;
  expiresAt: number;
}

interface MessagingState {
  conversations: ConversationSummary[];
  messagesByConv: Record<string, ChatMessage[]>;
  hasMoreByConv: Record<string, boolean>;
  typingByConv: Record<string, Record<string, TypingEntry>>;
  totalUnreadMessages: number;
  pendingRequestCount: number;
  activeConversationId: string | null;
  inboxLoading: boolean;
  subscribedUserId: string | null;

  loadInbox: ( userId: string, filter?: InboxFilter | 'archived', search?: string, force?: boolean ) => Promise<void>;
  openConversation: ( userId: string, conversationId: string ) => Promise<void>;
  closeConversation: () => void;
  loadOlderMessages: ( userId: string, conversationId: string ) => Promise<void>;
  sendMessage: ( params: {
    userId: string;
    senderName?: string | null;
    conversationId: string;
    content: string;
    messageType?: MessageType;
    replyTo?: ChatMessage[ 'reply_preview' ] | null;
    forwardedFromMessageId?: string | null;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
    attachmentMime?: string | null;
    attachmentSizeBytes?: number | null;
    metadata?: Record<string, unknown>;
  } ) => Promise<ChatMessage>;
  retryMessage: ( userId: string, msg: ChatMessage ) => Promise<void>;
  reconnectAndSync: ( userId: string ) => Promise<void>;
  sendTypingSignal: ( conversationId: string, userId: string, displayName: string, showTyping: boolean ) => void;
  markRead: ( userId: string, conversationId: string, messageId?: string | null ) => Promise<void>;
  markUnread: ( userId: string, conversationId: string ) => Promise<void>;
  toggleReaction: ( userId: string, conversationId: string, messageId: string, emoji: string ) => Promise<void>;
  reset: () => void;
}

let releaseInboxChannel: ( () => void ) | null = null;
let releaseConvChannel: ( () => void ) | null = null;
let typingChannel: RealtimeChannel | null = null;
let lastTypingBroadcastAt = 0;
let convChannelSeq = 1;

export const useMessagingStore = create<MessagingState>( ( set, get ) => ( {
  conversations: [],
  messagesByConv: {},
  hasMoreByConv: {},
  typingByConv: {},
  totalUnreadMessages: 0,
  pendingRequestCount: 0,
  activeConversationId: null,
  inboxLoading: false,
  subscribedUserId: null,

  loadInbox: async ( userId, filter = 'all', search, force = false ) => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      set( { conversations: [], totalUnreadMessages: 0, pendingRequestCount: 0 } );
      return;
    }

    // Cache-first immediate hydration
    if ( filter === 'all' && !search?.trim() && get().conversations.length === 0 ) {
      const cached = await messagingRepository.getCachedInbox( userId );
      if ( cached.length > 0 ) {
        const totals = computeAuthoritativeUnreadTotal( cached );
        set( {
          conversations: cached,
          totalUnreadMessages: totals.unreadMessages,
          pendingRequestCount: totals.pendingRequests,
        } );
      } else {
        set( { inboxLoading: true } );
      }
    } else if ( force ) {
      set( { inboxLoading: true } );
    }

    try {
      const fresh = await messagingRepository.fetchInbox( userId, filter, search );
      if ( filter === 'all' && !search?.trim() ) {
        const totals = computeAuthoritativeUnreadTotal( fresh );
        set( {
          conversations: fresh,
          totalUnreadMessages: totals.unreadMessages,
          pendingRequestCount: totals.pendingRequests,
        } );
      } else {
        set( { conversations: fresh } );
      }

      if ( get().subscribedUserId !== userId ) {
        if ( releaseInboxChannel ) {
          releaseInboxChannel();
          releaseInboxChannel = null;
        }
        set( { subscribedUserId: userId } );
        releaseInboxChannel = subscribeManagedPostgresChannel( {
          baseTopic: `inbox-${ userId }`,
          bindings: [
            {
              event: '*',
              schema: 'public',
              table: 'conversation_members',
              filter: `user_id=eq.${ userId }`,
              onChange: () => {
                void get().loadInbox( userId, 'all', undefined, false );
              },
            },
            {
              event: '*',
              schema: 'public',
              table: 'message_requests',
              filter: `recipient_id=eq.${ userId }`,
              onChange: () => {
                void get().loadInbox( userId, 'all', undefined, false );
              },
            },
          ],
        } );
      }
    } catch {
      // Preserve cached inbox while offline
    } finally {
      set( { inboxLoading: false } );
    }
  },

  openConversation: async ( userId, conversationId ) => {
    set( { activeConversationId: conversationId } );

    // 1. Render cached messages immediately
    const cached = await messagingRepository.getCachedMessages( userId, conversationId, 40 );
    if ( cached.length > 0 ) {
      set( ( state ) => ( {
        messagesByConv: { ...state.messagesByConv, [ conversationId ]: cached },
      } ) );
    }

    // 2. Subscribe to scoped conversation Realtime + ephemeral typing broadcast BEFORE subscribe()
    if ( releaseConvChannel ) {
      releaseConvChannel();
      releaseConvChannel = null;
    }
    if ( typingChannel ) {
      void supabase.removeChannel( typingChannel ).catch( () => { } );
      typingChannel = null;
    }

    if ( isSupabaseConfigured && isUuid( userId ) ) {
      releaseConvChannel = subscribeManagedPostgresChannel( {
        baseTopic: `conv-live-${ conversationId }`,
        bindings: [
          {
            event: '*',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${ conversationId }`,
            onChange: () => {
              void messagingRepository.fetchMessagesPage( { userId, conversationId, limit: 30 } ).then( ( res ) => {
                set( ( state ) => {
                  const existing = state.messagesByConv[ conversationId ] ?? [];
                  const pending = existing.filter( ( m ) => m.delivery_state === 'sending' || m.delivery_state === 'failed' );
                  const byClientId = new Map<string, ChatMessage>();
                  for ( const m of res.messages ) byClientId.set( m.client_message_id || m.id, m );
                  for ( const p of pending ) {
                    if ( !byClientId.has( p.client_message_id ) ) byClientId.set( p.client_message_id, p );
                  }
                  return {
                    messagesByConv: {
                      ...state.messagesByConv,
                      [ conversationId ]: Array.from( byClientId.values() ).sort(
                        ( a, b ) => Date.parse( a.created_at ) - Date.parse( b.created_at )
                      ),
                    },
                  };
                } );
                void get().markRead( userId, conversationId, res.messages[ res.messages.length - 1 ]?.id ?? null );
              } );
            },
          },
          {
            event: '*',
            schema: 'public',
            table: 'message_reactions',
            onChange: () => {
              if ( get().activeConversationId !== conversationId ) return;
              void messagingRepository.fetchMessagesPage( { userId, conversationId, limit: 30 } ).then( ( res ) => {
                set( ( state ) => ( {
                  messagesByConv: { ...state.messagesByConv, [ conversationId ]: res.messages },
                } ) );
              } );
            },
          },
        ],
      } );

      const tChan = supabase.channel( `conv-typing:${ conversationId }:g${ convChannelSeq++ }` );
      tChan.on( 'broadcast', { event: 'typing' }, ( payload ) => {
        const body = payload.payload as { userId?: string; name?: string; active?: boolean } | undefined;
        if ( !body?.userId || body.userId === userId ) return;
        set( ( state ) => {
          const cur = { ...( state.typingByConv[ conversationId ] ?? {} ) };
          if ( body.active === false ) {
            delete cur[ body.userId! ];
          } else {
            cur[ body.userId! ] = {
              userId: body.userId!,
              name: body.name || 'Someone',
              expiresAt: Date.now() + 4500,
            };
          }
          return { typingByConv: { ...state.typingByConv, [ conversationId ]: cur } };
        } );
      } );
      tChan.subscribe();
      typingChannel = tChan;
    }

    // 3. Reconcile latest messages from server
    try {
      const res = await messagingRepository.fetchMessagesPage( { userId, conversationId, limit: 30 } );
      set( ( state ) => {
        const existing = state.messagesByConv[ conversationId ] ?? [];
        const pending = existing.filter( ( m ) => m.delivery_state === 'sending' || m.delivery_state === 'failed' );
        const map = new Map<string, ChatMessage>();
        for ( const m of res.messages ) map.set( m.client_message_id || m.id, m );
        for ( const p of pending ) {
          if ( !map.has( p.client_message_id ) ) map.set( p.client_message_id, p );
        }
        return {
          messagesByConv: {
            ...state.messagesByConv,
            [ conversationId ]: Array.from( map.values() ).sort(
              ( a, b ) => Date.parse( a.created_at ) - Date.parse( b.created_at )
            ),
          },
          hasMoreByConv: { ...state.hasMoreByConv, [ conversationId ]: res.hasMore },
        };
      } );

      const latest = res.messages[ res.messages.length - 1 ];
      await get().markRead( userId, conversationId, latest?.id ?? null );
    } catch { }
  },

  closeConversation: () => {
    set( { activeConversationId: null } );
    if ( releaseConvChannel ) {
      releaseConvChannel();
      releaseConvChannel = null;
    }
    if ( typingChannel ) {
      void supabase.removeChannel( typingChannel ).catch( () => { } );
      typingChannel = null;
    }
  },

  loadOlderMessages: async ( userId, conversationId ) => {
    const existing = get().messagesByConv[ conversationId ] ?? [];
    const oldest = existing[ 0 ];
    if ( !oldest ) return;
    try {
      const res = await messagingRepository.fetchMessagesPage( {
        userId,
        conversationId,
        beforeCreatedAt: oldest.created_at,
        limit: 30,
      } );
      set( ( state ) => {
        const current = state.messagesByConv[ conversationId ] ?? [];
        const seen = new Set( current.map( ( m ) => m.client_message_id || m.id ) );
        const older = res.messages.filter( ( m ) => !seen.has( m.client_message_id || m.id ) );
        return {
          messagesByConv: {
            ...state.messagesByConv,
            [ conversationId ]: [ ...older, ...current ],
          },
          hasMoreByConv: { ...state.hasMoreByConv, [ conversationId ]: res.hasMore },
        };
      } );
    } catch { }
  },

  sendMessage: async ( params ) => {
    const clientMessageId = Crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const optimistic: ChatMessage = {
      id: clientMessageId,
      conversation_id: params.conversationId,
      sender_id: params.userId,
      client_message_id: clientMessageId,
      message_type: params.messageType ?? 'text',
      content: params.content.trim(),
      reply_to_message_id: params.replyTo?.id ?? null,
      reply_preview: params.replyTo ?? null,
      forwarded_from_message_id: params.forwardedFromMessageId ?? null,
      attachment_url: params.attachmentUrl ?? null,
      attachment_name: params.attachmentName ?? null,
      attachment_mime: params.attachmentMime ?? null,
      attachment_size_bytes: params.attachmentSizeBytes ?? null,
      metadata: params.metadata ?? {},
      edited_at: null,
      deleted_for_everyone_at: null,
      deleted_by: null,
      created_at: nowIso,
      sender_display_name: params.senderName ?? 'You',
      reactions: [],
      delivery_state: 'sending',
    };

    set( ( state ) => ( {
      messagesByConv: {
        ...state.messagesByConv,
        [ params.conversationId ]: [ ...( state.messagesByConv[ params.conversationId ] ?? [] ), optimistic ],
      },
    } ) );
    await messagingRepository.queueLocalPendingMessage( params.userId, optimistic );

    try {
      const saved = await messagingRepository.submitMessage( params.userId, optimistic );
      set( ( state ) => {
        const list = state.messagesByConv[ params.conversationId ] ?? [];
        const deduped = new Map<string, ChatMessage>();
        for ( const item of list ) {
          const key = item.client_message_id || item.id;
          deduped.set( key, key === saved.client_message_id ? saved : item );
        }
        deduped.set( saved.client_message_id, saved );
        return {
          messagesByConv: {
            ...state.messagesByConv,
            [ params.conversationId ]: Array.from( deduped.values() ).sort(
              ( a, b ) => Date.parse( a.created_at ) - Date.parse( b.created_at )
            ),
          },
        };
      } );
      void get().loadInbox( params.userId, 'all', undefined, false );
      return saved;
    } catch ( err ) {
      const errMsg = err instanceof Error ? err.message : 'Unable to send message';
      await messagingRepository.markLocalPendingFailed( params.userId, clientMessageId, errMsg );
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ params.conversationId ]: ( state.messagesByConv[ params.conversationId ] ?? [] ).map( ( m ) =>
            m.client_message_id === clientMessageId ? { ...m, delivery_state: 'failed' } : m
          ),
        },
      } ) );
      throw err;
    }
  },

  retryMessage: async ( userId, msg ) => {
    set( ( state ) => ( {
      messagesByConv: {
        ...state.messagesByConv,
        [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
          m.client_message_id === msg.client_message_id ? { ...m, delivery_state: 'retrying' } : m
        ),
      },
    } ) );
    try {
      const saved = await messagingRepository.submitMessage( userId, msg );
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
            m.client_message_id === msg.client_message_id ? saved : m
          ),
        },
      } ) );
    } catch ( err ) {
      await messagingRepository.markLocalPendingFailed(
        userId,
        msg.client_message_id,
        err instanceof Error ? err.message : 'Retry failed'
      );
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
            m.client_message_id === msg.client_message_id ? { ...m, delivery_state: 'failed' } : m
          ),
        },
      } ) );
    }
  },

  reconnectAndSync: async ( userId ) => {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return;
    await messagingRepository.retryPendingMessages( userId );
    await get().loadInbox( userId, 'all', undefined, true );
    const activeId = get().activeConversationId;
    if ( activeId ) {
      const res = await messagingRepository.fetchMessagesPage( { userId, conversationId: activeId, limit: 30 } );
      set( ( state ) => ( {
        messagesByConv: { ...state.messagesByConv, [ activeId ]: res.messages },
      } ) );
    }
  },

  sendTypingSignal: ( conversationId, userId, displayName, showTyping ) => {
    if ( !showTyping || !typingChannel ) return;
    const now = Date.now();
    if ( now - lastTypingBroadcastAt < 2000 ) return;
    lastTypingBroadcastAt = now;
    void typingChannel.send( {
      type: 'broadcast',
      event: 'typing',
      payload: { userId, name: displayName, active: true },
    } );
  },

  markRead: async ( userId, conversationId, messageId ) => {
    set( ( state ) => {
      const nextConvs = state.conversations.map( ( c ) =>
        c.conversation_id === conversationId ? { ...c, unread_count: 0 } : c
      );
      const totals = computeAuthoritativeUnreadTotal( nextConvs );
      return {
        conversations: nextConvs,
        totalUnreadMessages: totals.unreadMessages,
        pendingRequestCount: totals.pendingRequests,
      };
    } );
    try {
      await messagingRepository.markConversationRead( conversationId, messageId );
    } catch { }
  },

  markUnread: async ( userId, conversationId ) => {
    set( ( state ) => {
      const nextConvs = state.conversations.map( ( c ) =>
        c.conversation_id === conversationId ? { ...c, unread_count: Math.max( 1, c.unread_count ) } : c
      );
      const totals = computeAuthoritativeUnreadTotal( nextConvs );
      return {
        conversations: nextConvs,
        totalUnreadMessages: totals.unreadMessages,
        pendingRequestCount: totals.pendingRequests,
      };
    } );
    try {
      await messagingRepository.markConversationUnread( conversationId );
    } catch { }
  },

  toggleReaction: async ( userId, conversationId, messageId, emoji ) => {
    const list = get().messagesByConv[ conversationId ] ?? [];
    const target = list.find( ( m ) => m.id === messageId );
    const alreadyReacted = Boolean( target?.reactions.some( ( r ) => r.emoji === emoji && r.reacted_by_me ) );

    set( ( state ) => ( {
      messagesByConv: {
        ...state.messagesByConv,
        [ conversationId ]: ( state.messagesByConv[ conversationId ] ?? [] ).map( ( m ) => {
          if ( m.id !== messageId ) return m;
          const next = [ ...m.reactions ];
          const idx = next.findIndex( ( r ) => r.emoji === emoji );
          if ( alreadyReacted ) {
            if ( idx >= 0 ) {
              const updatedCount = next[ idx ].count - 1;
              if ( updatedCount <= 0 ) next.splice( idx, 1 );
              else next[ idx ] = { ...next[ idx ], count: updatedCount, reacted_by_me: false };
            }
          } else {
            if ( idx >= 0 ) {
              next[ idx ] = { ...next[ idx ], count: next[ idx ].count + 1, reacted_by_me: true };
            } else {
              next.push( { emoji, count: 1, reacted_by_me: true } );
            }
          }
          return { ...m, reactions: next };
        } ),
      },
    } ) );

    try {
      await messagingRepository.toggleReaction( messageId, userId, emoji, alreadyReacted );
    } catch {
      const res = await messagingRepository.fetchMessagesPage( { userId, conversationId, limit: 30 } );
      set( ( state ) => ( {
        messagesByConv: { ...state.messagesByConv, [ conversationId ]: res.messages },
      } ) );
    }
  },

  reset: () => {
    if ( releaseInboxChannel ) {
      releaseInboxChannel();
      releaseInboxChannel = null;
    }
    if ( releaseConvChannel ) {
      releaseConvChannel();
      releaseConvChannel = null;
    }
    if ( typingChannel ) {
      void supabase.removeChannel( typingChannel ).catch( () => { } );
      typingChannel = null;
    }
    set( {
      conversations: [],
      messagesByConv: {},
      hasMoreByConv: {},
      typingByConv: {},
      totalUnreadMessages: 0,
      pendingRequestCount: 0,
      activeConversationId: null,
      inboxLoading: false,
      subscribedUserId: null,
    } );
  },
} ) );
