import { readPage } from '../services/supabase/pageRpc';
import { pageBoundary } from '../utils/pageCursor';
import { messageKey, mergeMessages } from '../utils/chatMerge';
import { acknowledgeMessages, saveInbox, saveMessages } from '../database/chatCacheSql';
import * as Crypto from 'expo-crypto';
import { accountTransaction, getDb } from '../database/localDb';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import type {
  ChatMessage,
  ConversationSummary,
  InboxFilter,
  MessageDeliveryState,
  MessageType,
} from '../types/messaging';
import type { ReactionSummary } from '../types/social';

const ALLOWED_ATTACHMENT_MIMES = new Set( [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
] );

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

interface RawMessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  message_type: MessageType;
  content: string;
  reply_to_message_id: string | null;
  forwarded_from_message_id: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size_bytes: number | null;
  metadata: Record<string, unknown> | null;
  edited_at: string | null;
  deleted_for_everyone_at: string | null;
  deleted_by: string | null;
  created_at: string;
}

import { buildMessagePreview, computeAuthoritativeUnreadTotal } from '../utils/messagingUtils';

export { buildMessagePreview, computeAuthoritativeUnreadTotal };

export const messagingRepository = {
  async getCachedInbox( userId: string ): Promise<ConversationSummary[]> {
    if ( !userId || userId === 'guest_user' ) return [];
    try {
      const db = await getDb();
      const [ rows, drafts ] = await Promise.all( [
        db.getAllAsync<{ payload_json: string }>(
          'SELECT payload_json FROM local_inbox_conversations WHERE user_id = ? ORDER BY is_pinned DESC, last_message_at DESC',
          userId
        ),
        db.getAllAsync<{ conversation_id: string; draft_text: string }>(
          'SELECT conversation_id, draft_text FROM local_message_drafts WHERE user_id = ?',
          userId
        ),
      ] );
      const draftMap = new Map(
        drafts
          .filter( ( d ) => d.draft_text.trim().length > 0 )
          .map( ( d ) => [ d.conversation_id, d.draft_text ] )
      );
      return rows
        .map<ConversationSummary | null>( ( r ) => {
          try {
            const parsed = JSON.parse( r.payload_json ) as ConversationSummary;
            const dText = draftMap.get( parsed.conversation_id );
            return {
              ...parsed,
              has_draft: Boolean( dText ),
              draft_preview: dText ?? null,
            };
          } catch {
            return null;
          }
        } )
        .filter( ( x ): x is ConversationSummary => x !== null );
    } catch {
      return [];
    }
  },

  async fetchInbox(
    userId: string,
    filter: InboxFilter | 'archived' = 'all',
    search?: string
  ): Promise<ConversationSummary[]> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return [];
    const { data, error } = await supabase.rpc( 'get_inbox_summaries', {
      p_filter: filter,
      p_search: search?.trim() || null,
    } );
    if ( error ) throw new Error( error.message );
    const summaries = ( data ?? [] ) as ConversationSummary[];

    const db = await getDb();
    const drafts = await db.getAllAsync<{ conversation_id: string; draft_text: string }>(
      'SELECT conversation_id, draft_text FROM local_message_drafts WHERE user_id = ?',
      userId
    );
    const draftMap = new Map(
      drafts
        .filter( ( d ) => d.draft_text.trim().length > 0 )
        .map( ( d ) => [ d.conversation_id, d.draft_text ] )
    );

    const hydrated = summaries.map( ( item ) => {
      const dText = draftMap.get( item.conversation_id );
      return {
        ...item,
        has_draft: Boolean( dText ),
        draft_preview: dText ?? null,
      };
    } );

    // Cache full 'all' unfiltered snapshot into SQLite for instant startup rendering
    if ( filter === 'all' && !search?.trim() ) {
      const bindings = { $user: userId, $batch: JSON.stringify( hydrated ) };
      await accountTransaction( async tx => {
        await tx.runAsync(
          `DELETE FROM local_inbox_conversations WHERE user_id=$user AND conversation_id NOT IN
            (SELECT json_extract(value,'$.conversation_id') FROM json_each($batch))`, bindings );
        if ( hydrated.length ) await tx.runAsync( saveInbox, { ...bindings, $now: new Date().toISOString() } );
      } );
    }

    return hydrated;
  },

  async getCachedMessages( userId: string, conversationId: string, limit = 40 ): Promise<ChatMessage[]> {
    if ( !userId || !conversationId ) return [];
    try {
      const db = await getDb();
      const [ cachedRows, pendingRows ] = await Promise.all( [
        db.getAllAsync<{ payload_json: string }>(
          'SELECT payload_json FROM local_messages WHERE user_id = ? AND conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
          userId,
          conversationId,
          limit
        ),
        db.getAllAsync<{ payload_json: string; status: string }>(
          'SELECT payload_json, status FROM local_pending_messages WHERE user_id = ? AND conversation_id = ? ORDER BY created_at ASC',
          userId,
          conversationId
        ),
      ] );

      const merged = new Map<string, ChatMessage>();
      for ( const row of cachedRows.reverse() ) {
        try {
          const msg = JSON.parse( row.payload_json ) as ChatMessage;
          merged.set( messageKey( msg ), msg );
        } catch { }
      }
      for ( const row of pendingRows ) {
        try {
          const msg = JSON.parse( row.payload_json ) as ChatMessage;
          if ( !merged.has( messageKey( msg ) ) ) {
            merged.set( messageKey( msg ), {
              ...msg,
              delivery_state: row.status === 'failed' ? 'failed' : 'sending',
            } );
          }
        } catch { }
      }
      return mergeMessages( [], Array.from( merged.values() ) );
    } catch {
      return [];
    }
  },

  async fetchMessagesPage( params: {
    userId: string;
    conversationId: string;
    beforeCreatedAt?: string | null;
    beforeId?: string;
    messageIds?: string[];
    limit?: number;
  } ): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
    const { userId, conversationId, beforeCreatedAt, beforeId, messageIds } = params;
    const limit = Math.min( 50, Math.max( 1, params.limit ?? 30 ) );
    if ( !isSupabaseConfigured || !isUuid( userId ) || !isUuid( conversationId ) ) {
      return { messages: [], hasMore: false };
    }

    const { time, id } = pageBoundary( beforeId ? beforeCreatedAt + '|' + beforeId : beforeCreatedAt );
    const persist = async ( messages: ChatMessage[] ) => {
      const bindings = { $user: userId, $batch: JSON.stringify( messages ) };
      await accountTransaction( async tx => {
        // Replace only the authoritative window. Never prune pending sends.
        if ( messageIds ) {
          await tx.runAsync( `DELETE FROM local_messages WHERE user_id=$user AND conversation_id=$conversation
            AND id IN (SELECT value FROM json_each($ids))
            AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each($batch))`,
            { ...bindings, $conversation: conversationId, $ids: JSON.stringify( messageIds ) } );
        } else if ( !time ) {
          await tx.runAsync( `DELETE FROM local_messages WHERE user_id=$user AND conversation_id=$conversation
            AND ($start IS NULL OR (created_at,id)>=($start,$id))
            AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each($batch))`,
            {
              ...bindings, $conversation: conversationId,
              $start: messages.length === limit ? messages[ 0 ].created_at : null, $id: messages[ 0 ]?.id ?? null
            } );
        }
        if ( !messages.length ) return;
        await tx.runAsync( saveMessages, bindings );
        await tx.runAsync( acknowledgeMessages, { ...bindings, $conversation: conversationId } );
      } );
      return { messages, hasMore: messages.length === limit };
    };
    const page = await readPage<ChatMessage[]>( 'get_message_page', {
      p_conversation_id: conversationId, p_before: time, p_id: id, p_limit: limit, p_ids: messageIds ?? null,
    } );
    if ( page ) return persist( page );

    let query = supabase
      .from( 'messages' )
      .select( '*' )
      .eq( 'conversation_id', conversationId )
      .order( 'created_at', { ascending: false } )
      .order( 'id', { ascending: false } )
      .limit( limit );

    if ( messageIds ) query = query.in( 'id', messageIds );
    if ( time && id ) query = query.or( `created_at.lt.${ time },and(created_at.eq.${ time },id.lt.${ id })` );
    else if ( time ) query = query.lt( 'created_at', time );

    const { data, error } = await query;
    if ( error ) throw new Error( error.message );

    const rows = ( ( data ?? [] ) as RawMessageRow[] ).reverse();
    if ( rows.length === 0 ) return persist( [] );

    const fetchedMessageIds = rows.map( ( r ) => r.id );
    const senderIds = Array.from( new Set( rows.map( ( r ) => r.sender_id ) ) );
    const replyIds = Array.from( new Set( rows.map( ( r ) => r.reply_to_message_id ).filter( Boolean ) as string[] ) );

    const [ profRes, reactRes, receiptRes, starredRes, pinnedRes, replyRes ] = await Promise.all( [
      supabase.from( 'profiles' ).select( 'id,username,display_name,avatar_url' ).in( 'id', senderIds ),
      supabase.from( 'message_reactions' ).select( 'message_id,user_id,emoji' ).in( 'message_id', fetchedMessageIds ),
      supabase.from( 'message_receipts' ).select( 'message_id,user_id,delivered_at,read_at' ).in( 'message_id', fetchedMessageIds ),
      supabase.from( 'starred_messages' ).select( 'message_id' ).eq( 'user_id', userId ).in( 'message_id', fetchedMessageIds ),
      supabase.from( 'pinned_messages' ).select( 'message_id' ).eq( 'conversation_id', conversationId ).in( 'message_id', fetchedMessageIds ),
      replyIds.length > 0
        ? supabase.from( 'messages' ).select( 'id,sender_id,content,message_type' ).in( 'id', replyIds )
        : Promise.resolve( { data: [] } ),
    ] );

    const profMap = new Map(
      ( ( profRes.data ?? [] ) as { id: string; username: string | null; display_name: string | null; avatar_url: string | null }[] )
        .map( ( p ) => [ p.id, p ] )
    );

    const reactionsByMsg = new Map<string, ReactionSummary[]>();
    const reactionBuckets = new Map<string, Map<string, { count: number; mine: boolean; userIds: string[] }>>();
    for ( const r of ( reactRes.data ?? [] ) as { message_id: string; user_id: string; emoji: string }[] ) {
      let msgMap = reactionBuckets.get( r.message_id );
      if ( !msgMap ) {
        msgMap = new Map();
        reactionBuckets.set( r.message_id, msgMap );
      }
      const cur = msgMap.get( r.emoji ) ?? { count: 0, mine: false, userIds: [] };
      cur.count += 1;
      if ( r.user_id === userId ) cur.mine = true;
      cur.userIds.push( r.user_id );
      msgMap.set( r.emoji, cur );
    }
    for ( const [ msgId, map ] of reactionBuckets.entries() ) {
      reactionsByMsg.set(
        msgId,
        Array.from( map.entries() ).map( ( [ emoji, val ] ) => ( {
          emoji,
          count: val.count,
          reacted_by_me: val.mine,
          user_ids: val.userIds,
        } ) )
      );
    }

    const receiptsByMsg = new Map<string, { delivered: boolean; read: boolean }>();
    for ( const rc of ( receiptRes.data ?? [] ) as { message_id: string; user_id: string; delivered_at: string | null; read_at: string | null }[] ) {
      if ( rc.user_id === userId ) continue;
      const cur = receiptsByMsg.get( rc.message_id ) ?? { delivered: false, read: false };
      if ( rc.delivered_at ) cur.delivered = true;
      if ( rc.read_at ) cur.read = true;
      receiptsByMsg.set( rc.message_id, cur );
    }

    const starredSet = new Set( ( starredRes.data ?? [] ).map( ( s: { message_id: string } ) => s.message_id ) );
    const pinnedSet = new Set( ( pinnedRes.data ?? [] ).map( ( p: { message_id: string } ) => p.message_id ) );
    const replyMap = new Map(
      ( ( replyRes.data ?? [] ) as { id: string; sender_id: string; content: string; message_type: MessageType }[] )
        .map( ( rp ) => [ rp.id, rp ] )
    );

    const hydrated: ChatMessage[] = rows.map( ( row ) => {
      const sender = profMap.get( row.sender_id );
      const rc = receiptsByMsg.get( row.id );
      // Never fabricate delivered/read without actual receipt evidence
      let deliveryState: MessageDeliveryState = 'sent';
      if ( row.sender_id === userId ) {
        if ( rc?.read ) deliveryState = 'read';
        else if ( rc?.delivered ) deliveryState = 'delivered';
      }
      const rawReply = row.reply_to_message_id ? replyMap.get( row.reply_to_message_id ) : undefined;
      const replySender = rawReply ? profMap.get( rawReply.sender_id ) : undefined;

      return {
        ...row,
        metadata: row.metadata ?? {},
        sender_username: sender?.username ?? null,
        sender_display_name: sender?.display_name ?? null,
        sender_avatar_url: sender?.avatar_url ?? null,
        reactions: reactionsByMsg.get( row.id ) ?? [],
        is_starred: starredSet.has( row.id ),
        is_pinned: pinnedSet.has( row.id ),
        delivery_state: deliveryState,
        reply_preview: rawReply
          ? {
            id: rawReply.id,
            sender_name: replySender?.display_name || ( replySender?.username ? `@${ replySender.username }` : 'Message' ),
            content: rawReply.content,
            message_type: rawReply.message_type,
          }
          : null,
      };
    } );

    return persist( hydrated );
  },

  async startOrGetDirectConversation( targetUserId: string ): Promise<{ conversationId: string; status: string }> {
    if ( !isSupabaseConfigured ) throw new Error( 'Connect your account to message study partners.' );
    const { data, error } = await supabase.rpc( 'start_or_get_direct_conversation', {
      p_target_user_id: targetUserId,
    } );
    if ( error ) throw new Error( error.message );
    const parsed = data as { conversation_id: string; status: string };
    return { conversationId: parsed.conversation_id, status: parsed.status };
  },

  async ensureGroupConversation( groupId: string ): Promise<string> {
    if ( !isSupabaseConfigured ) throw new Error( 'Connect your account to open group chat.' );
    const { data, error } = await supabase.rpc( 'ensure_group_conversation', {
      p_group_id: groupId,
    } );
    if ( error ) throw new Error( error.message );
    return String( data );
  },

  async respondMessageRequest( requestId: string, action: 'accept' | 'decline' | 'block' ): Promise<void> {
    const { error } = await supabase.rpc( 'respond_message_request', {
      p_request_id: requestId,
      p_action: action,
    } );
    if ( error ) throw new Error( error.message );
  },

  async queueLocalPendingMessage( userId: string, optimisticMsg: ChatMessage ): Promise<void> {
    await accountTransaction( async ( tx ) => {
      await tx.runAsync(
        `INSERT OR REPLACE INTO local_pending_messages
         (user_id, client_message_id, conversation_id, payload_json, status, attempts, last_error, created_at)
         VALUES (?, ?, ?, ?, 'pending', 0, NULL, ?)`,
        userId,
        optimisticMsg.client_message_id,
        optimisticMsg.conversation_id,
        JSON.stringify( optimisticMsg ),
        optimisticMsg.created_at
      );
    } );
  },

  async markLocalPendingFailed( userId: string, clientMessageId: string, errorMessage: string ): Promise<void> {
    await accountTransaction( async ( tx ) => {
      await tx.runAsync(
        `UPDATE local_pending_messages SET status = 'failed', attempts = attempts + 1, last_error = ?
         WHERE user_id = ? AND client_message_id = ?`,
        errorMessage,
        userId,
        clientMessageId
      );
    } );
  },

  async submitMessage( userId: string, msg: ChatMessage ): Promise<ChatMessage> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      throw new Error( 'Offline — message saved to retry queue.' );
    }
    const { data: session } = await supabase.auth.getSession();
    if ( session.session?.user.id !== userId || msg.sender_id !== userId ) throw new Error( 'Account changed.' );
    const { data, error } = await supabase.rpc( 'send_conversation_message', {
      p_conversation_id: msg.conversation_id,
      p_client_message_id: msg.client_message_id,
      p_message_type: msg.message_type,
      p_content: msg.content,
      p_reply_to_message_id: msg.reply_to_message_id ?? null,
      p_forwarded_from_message_id: msg.forwarded_from_message_id ?? null,
      p_attachment_url: msg.attachment_url ?? null,
      p_attachment_name: msg.attachment_name ?? null,
      p_attachment_mime: msg.attachment_mime ?? null,
      p_attachment_size_bytes: msg.attachment_size_bytes ?? null,
      p_metadata: msg.metadata ?? {},
    } );
    if ( error ) throw new Error( error.message );
    const row = data as RawMessageRow;
    const saved: ChatMessage = {
      ...msg,
      ...row,
      metadata: row.metadata ?? msg.metadata ?? {},
      delivery_state: 'sent',
    };

    await accountTransaction( async ( tx ) => {
      await tx.runAsync(
        'DELETE FROM local_pending_messages WHERE user_id = ? AND client_message_id = ?',
        userId,
        saved.client_message_id
      );
      await tx.runAsync(
        `INSERT OR REPLACE INTO local_messages
         (user_id, id, conversation_id, client_message_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        userId,
        saved.id,
        saved.conversation_id,
        saved.client_message_id,
        JSON.stringify( saved ),
        saved.created_at
      );
    } );

    return saved;
  },

  async retryPendingMessages( userId: string ): Promise<number> {
    if ( !isSupabaseConfigured || !isUuid( userId ) ) return 0;
    const db = await getDb();
    const pendingRows = await db.getAllAsync<{ payload_json: string }>(
      'SELECT payload_json FROM local_pending_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 25',
      userId
    );
    let sentCount = 0;
    for ( const row of pendingRows ) {
      try {
        const msg = JSON.parse( row.payload_json ) as ChatMessage;
        await this.submitMessage( userId, msg );
        sentCount += 1;
      } catch ( err ) {
        try {
          const msg = JSON.parse( row.payload_json ) as ChatMessage;
          await this.markLocalPendingFailed(
            userId,
            msg.client_message_id,
            err instanceof Error ? err.message : 'Send failed'
          );
        } catch { }
      }
    }
    return sentCount;
  },

  async editMessage( messageId: string, content: string ): Promise<void> {
    const { error } = await supabase.rpc( 'edit_conversation_message', {
      p_message_id: messageId,
      p_content: content.trim(),
    } );
    if ( error ) throw new Error( error.message );
  },

  async deleteMessage( messageId: string, scope: 'self' | 'everyone' ): Promise<void> {
    const { error } = await supabase.rpc( 'delete_conversation_message', {
      p_message_id: messageId,
      p_scope: scope,
    } );
    if ( error ) throw new Error( error.message );
  },

  async markConversationRead( conversationId: string, messageId?: string | null ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    const { error } = await supabase.rpc( 'mark_conversation_read', {
      p_conversation_id: conversationId,
      p_message_id: messageId ?? null,
    } );
    if ( error ) throw new Error( error.message );
  },

  async markConversationUnread( conversationId: string ): Promise<void> {
    if ( !isSupabaseConfigured ) return;
    await supabase.rpc( 'mark_conversation_unread', {
      p_conversation_id: conversationId,
    } );
  },

  async toggleReaction( messageId: string, userId: string, emoji: string, currentlyReacted: boolean ): Promise<void> {
    if ( currentlyReacted ) {
      const { error } = await supabase
        .from( 'message_reactions' )
        .delete()
        .eq( 'message_id', messageId )
        .eq( 'user_id', userId )
        .eq( 'emoji', emoji );
      if ( error ) throw new Error( error.message );
    } else {
      const { error } = await supabase
        .from( 'message_reactions' )
        .upsert( { message_id: messageId, user_id: userId, emoji } );
      if ( error ) throw new Error( error.message );
    }
  },

  async toggleStarMessage( messageId: string, userId: string, currentlyStarred: boolean ): Promise<void> {
    if ( currentlyStarred ) {
      await supabase.from( 'starred_messages' ).delete().eq( 'message_id', messageId ).eq( 'user_id', userId );
    } else {
      await supabase.from( 'starred_messages' ).upsert( { message_id: messageId, user_id: userId } );
    }
  },

  async togglePinMessage( conversationId: string, messageId: string, userId: string, currentlyPinned: boolean ): Promise<void> {
    if ( currentlyPinned ) {
      await supabase.from( 'pinned_messages' ).delete().eq( 'conversation_id', conversationId ).eq( 'message_id', messageId );
    } else {
      await supabase.from( 'pinned_messages' ).upsert( { conversation_id: conversationId, message_id: messageId, pinned_by: userId } );
    }
  },

  async updateConversationPref(
    conversationId: string,
    userId: string,
    patch: { is_pinned?: boolean; is_muted?: boolean; is_archived?: boolean; is_priority?: boolean }
  ): Promise<void> {
    const payload: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
    if ( patch.is_pinned !== undefined ) {
      payload.pinned_at = patch.is_pinned ? new Date().toISOString() : null;
    }
    const { error } = await supabase
      .from( 'conversation_members' )
      .update( payload )
      .eq( 'conversation_id', conversationId )
      .eq( 'user_id', userId );
    if ( error ) throw new Error( error.message );
  },

  async clearLocalConversationHistory( userId: string, conversationId: string ): Promise<void> {
    await accountTransaction( async ( tx ) => {
      await tx.runAsync( 'DELETE FROM local_messages WHERE user_id = ? AND conversation_id = ?', userId, conversationId );
    } );
    if ( isSupabaseConfigured && isUuid( userId ) ) {
      await supabase
        .from( 'conversation_members' )
        .update( { cleared_before_at: new Date().toISOString() } )
        .eq( 'conversation_id', conversationId )
        .eq( 'user_id', userId );
    }
  },

  async uploadAttachment(
    userId: string,
    file: Blob,
    filename: string,
    mimeType: string
  ): Promise<{ url: string; name: string; mime: string; size: number }> {
    if ( !isSupabaseConfigured ) throw new Error( 'Connect your account to upload attachments.' );
    if ( file.size > MAX_ATTACHMENT_BYTES ) {
      throw new Error( 'Attachments must be 10 MB or smaller.' );
    }
    if ( !ALLOWED_ATTACHMENT_MIMES.has( mimeType ) ) {
      throw new Error( 'Unsupported attachment type. Allowed: JPEG, PNG, WebP, PDF, TXT, Markdown.' );
    }
    const cleanName = filename.replace( /[^a-zA-Z0-9._-]/g, '_' ).slice( 0, 80 ) || 'attachment';
    const path = `${ userId }/${ Crypto.randomUUID() }_${ cleanName }`;
    const { error } = await supabase.storage
      .from( 'message-attachments' )
      .upload( path, file, { contentType: mimeType, upsert: false } );
    if ( error ) throw new Error( error.message );
    const { data: signed } = await supabase.storage
      .from( 'message-attachments' )
      .createSignedUrl( path, 60 * 60 * 24 * 7 );
    return {
      url: signed?.signedUrl || path,
      name: filename,
      mime: mimeType,
      size: file.size,
    };
  },

  async saveDraft( userId: string, conversationId: string, draftText: string, replyTo?: ChatMessage[ 'reply_preview' ] | null ): Promise<void> {
    if ( !userId || !conversationId ) return;
    await accountTransaction( async ( tx ) => {
      if ( !draftText.trim() && !replyTo ) {
        await tx.runAsync( 'DELETE FROM local_message_drafts WHERE user_id = ? AND conversation_id = ?', userId, conversationId );
      } else {
        await tx.runAsync(
          `INSERT OR REPLACE INTO local_message_drafts (user_id, conversation_id, draft_text, reply_to_json, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          userId,
          conversationId,
          draftText,
          replyTo ? JSON.stringify( replyTo ) : null,
          new Date().toISOString()
        );
      }
    } );
  },

  async loadDraft( userId: string, conversationId: string ): Promise<{ text: string; replyTo: ChatMessage[ 'reply_preview' ] | null }> {
    if ( !userId || !conversationId ) return { text: '', replyTo: null };
    try {
      const db = await getDb();
      const row = await db.getFirstAsync<{ draft_text: string; reply_to_json: string | null }>(
        'SELECT draft_text, reply_to_json FROM local_message_drafts WHERE user_id = ? AND conversation_id = ?',
        userId,
        conversationId
      );
      if ( !row ) return { text: '', replyTo: null };
      let replyTo: ChatMessage[ 'reply_preview' ] | null = null;
      if ( row.reply_to_json ) {
        try {
          replyTo = JSON.parse( row.reply_to_json ) as ChatMessage[ 'reply_preview' ];
        } catch { }
      }
      return { text: row.draft_text, replyTo };
    } catch {
      return { text: '', replyTo: null };
    }
  },
};
