import { fetchWithCache, invalidateCachePrefix } from '../utils/queryCache';
import { isPending, mergeMessages, messageKey } from '../utils/chatMerge';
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
  reconnectAndSync: ( userId: string, force?: boolean ) => Promise<void>;
  sendTypingSignal: ( conversationId: string, userId: string, displayName: string, showTyping: boolean, active?: boolean ) => void;
  markRead: ( userId: string, conversationId: string, messageId?: string | null ) => Promise<void>;
  markUnread: ( userId: string, conversationId: string ) => Promise<void>;
  toggleReaction: ( userId: string, conversationId: string, messageId: string, emoji: string ) => Promise<void>;
  reset: () => void;
}

let releaseInboxChannel: ( () => void ) | null = null;
let releaseConvChannel: ( () => void ) | null = null;
let typingChannel: RealtimeChannel | null = null;
let lastTypingBroadcastAt = 0;
let accountEpoch = 0;
let conversationEpoch = 0;
let inboxSequence = 0;
let inboxScope = '';
let inboxTimer: ReturnType<typeof setTimeout> | undefined;
let typingTeardown: Promise<unknown> = Promise.resolve();
let reconcileConversation: (() => Promise<void>) | null = null;
let loadingOlder = false;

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

    const sequence = ++inboxSequence;
    const scope = JSON.stringify([userId, filter, search?.trim() || '']);
    const full = filter === 'all' && !search?.trim();
    const apply = (rows: ConversationSummary[]) => {
      const totals = computeAuthoritativeUnreadTotal(rows);
      set(full ? {
        conversations: rows,
        totalUnreadMessages: totals.unreadMessages,
        pendingRequestCount: totals.pendingRequests,
      } : { conversations: rows });
    };
    if (get().subscribedUserId !== userId) {
      releaseInboxChannel?.();
      set({ subscribedUserId: userId });
      const refresh = () => {
        if (inboxTimer) return;
        inboxTimer = setTimeout(() => {
          inboxTimer = undefined;
          invalidateCachePrefix(userId, 'inbox');
          void get().loadInbox(userId);
        }, 150);
      };
      let joined = false;
      releaseInboxChannel = subscribeManagedPostgresChannel({
        baseTopic: `inbox-${userId}`,
        onStatus: status => {
          if (status !== 'SUBSCRIBED') return;
          if (joined) refresh();
          joined = true;
        },
        bindings: [
          { event: '*', table: 'conversation_members', filter: `user_id=eq.${userId}`, onChange: refresh },
          { event: '*', table: 'message_requests', filter: `recipient_id=eq.${userId}`, onChange: refresh },
        ],
      });
    }
    try {
      if (full && inboxScope !== scope && !get().conversations.length) {
        const cached = await messagingRepository.getCachedInbox(userId);
        if (sequence !== inboxSequence) return;
        if (cached.length) apply(cached);
        else set({ inboxLoading: true });
      }
      const result = await fetchWithCache({
        userId, namespace: 'inbox', paramsKey: scope, staleTimeMs: 30_000, force,
        fetcher: () => messagingRepository.fetchInbox(userId, filter, search),
      });
      if (sequence !== inboxSequence || (result.fromCache && inboxScope === scope)) return;
      inboxScope = scope;
      apply(result.data);
    } catch {
      // Keep the owner's local inbox available offline.
    } finally {
      if (sequence === inboxSequence) set({ inboxLoading: false });
    }
  },

  openConversation: async ( userId, conversationId ) => {
    if (get().activeConversationId === conversationId && reconcileConversation) {
      return reconcileConversation();
    }
    get().closeConversation();
    const epoch = conversationEpoch;
    const current = () => epoch === conversationEpoch;
    set({ activeConversationId: conversationId });
    const cached = await messagingRepository.getCachedMessages(userId, conversationId, 30);
    if (!current()) return;
    const pending = (get().messagesByConv[conversationId] ?? []).filter(isPending);
    set({ messagesByConv: { [conversationId]: mergeMessages(pending, cached) }, hasMoreByConv: {} });

    // Serialize snapshots with deltas: a slower page must never overwrite a
    // later edit. RLS is rechecked on every open, reconnect and changed ID.
    let tail = Promise.resolve();
    const sync = (ids?: string[]) => {
      tail = tail.then(async () => {
        if (!current()) return;
        const previous = get().messagesByConv[conversationId] ?? [];
        const res = await messagingRepository.fetchMessagesPage({
          userId, conversationId, messageIds: ids, limit: ids ? ids.length : 30,
        });
        if (!current()) return;
        const existing = get().messagesByConv[conversationId] ?? [];
        const replacing = new Set(ids ?? previous.map(m => m.id));
        const retained = existing.filter(m => isPending(m) || !replacing.has(m.id));
        const messages = mergeMessages(retained, res.messages);
        set({
          messagesByConv: { [conversationId]: messages },
          ...(ids ? {} : { hasMoreByConv: { [conversationId]: res.hasMore } }),
        });
        const known = new Set(previous.map(messageKey));
        const incoming = res.messages.some(m => m.sender_id !== userId && !known.has(messageKey(m)));
        const unread = get().conversations.find(c => c.conversation_id === conversationId)?.unread_count;
        const latest = messages.filter(m => !isPending(m)).at(-1);
        if (latest && (incoming || (!ids && unread !== 0))) {
          await get().markRead(userId, conversationId, latest.id);
        }
      }).catch(() => { /* Offline: keep the last visible page and pending sends. */ });
      return tail;
    };
    reconcileConversation = () => sync();
    const initial = sync();
    if (isSupabaseConfigured && isUuid(userId) && isUuid(conversationId)) {
      const changed = new Set<string>();
      let overflow = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const schedule = (ids: unknown[], reload = false) => {
        if (!current()) return;
        for (const id of ids) {
          if (typeof id === 'string' && isUuid(id)) changed.add(id);
          if (changed.size > 50) break;
        }
        overflow = overflow || reload || changed.size > 50;
        if (timer || (!overflow && !changed.size)) return;
        timer = setTimeout(() => {
          timer = undefined;
          void sync(overflow ? undefined : [...changed]);
          changed.clear();
          overflow = false;
        }, 100);
      };
      let joined = false;
      const detach = subscribeManagedPostgresChannel({
        baseTopic: `conv-live-${conversationId}`,
        onStatus: status => {
          if (status !== 'SUBSCRIBED') return;
          if (joined) schedule([], true);
          joined = true;
        },
        bindings: [{
          event: '*', table: 'messages', filter: `conversation_id=eq.${conversationId}`,
          onChange: payload => {
            const row = payload.eventType === 'DELETE' ? payload.old : payload.new;
            if (payload.eventType !== 'DELETE' ||
                get().messagesByConv[conversationId]?.some(m => m.id === row.id)) schedule([row.id]);
          },
        }],
      });
      releaseConvChannel = () => {
        clearTimeout(timer);
        detach();
      };
      await typingTeardown;
      if (!current()) return;
      const tChan = supabase.channel(`conv-typing:${conversationId}`, { config: { private: true } });
      tChan.on('broadcast', { event: 'message_change' }, ({payload}) => {
        if (!Array.isArray(payload?.ids)) return;
        const visible = new Set(get().messagesByConv[conversationId]?.map(m => m.id));
        schedule(payload.ids.slice(0, 50).filter((id: string) => visible.has(id)), payload.overflow === true);
      });
      tChan.on( 'broadcast', { event: 'typing' }, ( payload ) => {
        const body = payload.payload as { userId?: string; name?: string; active?: boolean } | undefined;
        if ( !current() || !body?.userId || !isUuid(body.userId) || body.userId === userId ) return;
        set( ( state ) => {
          const cur = { ...( state.typingByConv[ conversationId ] ?? {} ) };
          if ( body.active === false ) {
            delete cur[ body.userId! ];
          } else {
            cur[ body.userId! ] = {
              userId: body.userId!,
              name: typeof body.name === 'string' ? body.name.slice(0, 80) : 'Someone',
              expiresAt: Date.now() + 4500,
            };
          }
          return { typingByConv: { ...state.typingByConv, [ conversationId ]: cur } };
        } );
      } );
      tChan.subscribe();
      typingChannel = tChan;
    }

    await initial;
  },

  closeConversation: () => {
    conversationEpoch++;
    reconcileConversation = null;
    loadingOlder = false;
    const activeConv = get().activeConversationId;
    const activeUser = get().subscribedUserId;
    if ( typingChannel && activeUser && activeConv ) {
      try {
        void typingChannel.send( {
          type: 'broadcast',
          event: 'typing',
          payload: { userId: activeUser, active: false },
        } );
      } catch { }
    }
    set({ activeConversationId: null, typingByConv: {} });
    lastTypingBroadcastAt = 0;
    if ( releaseConvChannel ) {
      releaseConvChannel();
      releaseConvChannel = null;
    }
    if ( typingChannel ) {
      typingTeardown = supabase.removeChannel( typingChannel ).catch( () => { } );
      typingChannel = null;
    }
  },

  loadOlderMessages: async ( userId, conversationId ) => {
    const existing = get().messagesByConv[ conversationId ] ?? [];
    const oldest = existing.find(m => !isPending(m));
    if (!oldest || loadingOlder) return;
    const epoch = conversationEpoch;
    loadingOlder = true;
    try {
      const res = await messagingRepository.fetchMessagesPage( {
        userId,
        conversationId,
        beforeCreatedAt: oldest.created_at,
        beforeId: oldest.id,
        limit: 30,
      } );
      if (conversationEpoch !== epoch) return;
      set( ( state ) => {
        const current = state.messagesByConv[ conversationId ] ?? [];
        const seen = new Set( current.map(messageKey) );
        const older = res.messages.filter( ( m ) => !seen.has(messageKey(m)) );
        return {
          messagesByConv: {
            ...state.messagesByConv,
            [ conversationId ]: [ ...older, ...current ],
          },
          hasMoreByConv: { ...state.hasMoreByConv, [ conversationId ]: res.hasMore },
        };
      } );
    } catch { } finally {
      if (epoch === conversationEpoch) loadingOlder = false;
    }
  },

  sendMessage: async ( params ) => {
    const ownerEpoch = accountEpoch;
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
    try {
      await messagingRepository.queueLocalPendingMessage(params.userId, optimistic);
      if (ownerEpoch !== accountEpoch) throw new Error('Account changed.');
      const saved = await messagingRepository.submitMessage(params.userId, optimistic);
      if (ownerEpoch !== accountEpoch) return saved;
      set(state => ({
        messagesByConv: {
          ...state.messagesByConv,
          [params.conversationId]: mergeMessages(state.messagesByConv[params.conversationId] ?? [], [saved]),
        },
      }));
      invalidateCachePrefix(params.userId, 'inbox');
      void get().loadInbox(params.userId);
      return saved;
    } catch ( err ) {
      const errMsg = err instanceof Error ? err.message : 'Unable to send message';
      await messagingRepository.markLocalPendingFailed( params.userId, clientMessageId, errMsg ).catch(() => {});
      if (ownerEpoch !== accountEpoch) throw err;
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ params.conversationId ]: ( state.messagesByConv[ params.conversationId ] ?? [] ).map( ( m ) =>
            messageKey(m) === messageKey(optimistic) ? { ...m, delivery_state: 'failed' } : m
          ),
        },
      } ) );
      throw err;
    }
  },

  retryMessage: async ( userId, msg ) => {
    const ownerEpoch = accountEpoch;
    set( ( state ) => ( {
      messagesByConv: {
        ...state.messagesByConv,
        [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
          messageKey(m) === messageKey(msg) ? { ...m, delivery_state: 'retrying' } : m
        ),
      },
    } ) );
    try {
      const saved = await messagingRepository.submitMessage( userId, msg );
      if (ownerEpoch !== accountEpoch) return;
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
            messageKey(m) === messageKey(msg) ? saved : m
          ),
        },
      } ) );
    } catch ( err ) {
      await messagingRepository.markLocalPendingFailed(
        userId,
        msg.client_message_id,
        err instanceof Error ? err.message : 'Retry failed'
      );
      if (ownerEpoch !== accountEpoch) return;
      set( ( state ) => ( {
        messagesByConv: {
          ...state.messagesByConv,
          [ msg.conversation_id ]: ( state.messagesByConv[ msg.conversation_id ] ?? [] ).map( ( m ) =>
            messageKey(m) === messageKey(msg) ? { ...m, delivery_state: 'failed' } : m
          ),
        },
      } ) );
    }
  },

  reconnectAndSync: async (userId, force = true) => {
    if (!isSupabaseConfigured || !isUuid(userId)) return;
    const epoch = accountEpoch;
    const sent = await messagingRepository.retryPendingMessages(userId);
    if (epoch !== accountEpoch) return;
    if (force || sent) invalidateCachePrefix(userId, 'inbox');
    await get().loadInbox(userId);
    if (epoch === accountEpoch && (force || sent)) await reconcileConversation?.();
  },

  sendTypingSignal: ( _conversationId, userId, displayName, showTyping, active = true ) => {
    if ( !showTyping || !typingChannel || get().activeConversationId !== _conversationId ) return;
    const now = Date.now();
    if ( active && now - lastTypingBroadcastAt < 1800 ) return;
    lastTypingBroadcastAt = active ? now : 0;
    void typingChannel.send( {
      type: 'broadcast',
      event: 'typing',
      payload: { userId, name: displayName, active },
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
      if (get().activeConversationId === conversationId && get().subscribedUserId === userId) {
        set(state => ({
          messagesByConv: {
            ...state.messagesByConv,
            [conversationId]: (state.messagesByConv[conversationId] ?? []).map(m =>
              m.id === messageId && target ? { ...m, reactions: target.reactions } : m),
          },
        }));
      }
    }
  },

  reset: () => {
    accountEpoch++;
    inboxSequence++;
    inboxScope = '';
    get().closeConversation();
    clearTimeout(inboxTimer);
    inboxTimer = undefined;
    releaseInboxChannel?.();
    releaseInboxChannel = null;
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
