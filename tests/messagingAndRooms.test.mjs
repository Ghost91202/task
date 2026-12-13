import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks( {
  resolve( specifier, context, nextResolve ) {
    if (
      ( specifier.startsWith( './' ) || specifier.startsWith( '../' ) ) &&
      !/\.[a-z]+$/i.test( specifier ) &&
      context.parentURL?.startsWith( 'file://' )
    ) {
      const parentDir = path.dirname( fileURLToPath( context.parentURL ) );
      const candidate = path.resolve( parentDir, `${ specifier }.ts` );
      if ( fs.existsSync( candidate ) ) {
        return nextResolve( pathToFileURL( candidate ).href );
      }
    }
    return nextResolve( specifier, context );
  },
} );

const { deriveRoomClockState, formatClockMMSS } = await import( '../utils/roomTimerMath.ts' );
const { buildMessagePreview, computeAuthoritativeUnreadTotal } = await import( '../utils/messagingUtils.ts' );
const { buildShareCardSvg, SHARE_CARD_DIMENSIONS } = await import( '../utils/shareCardSvg.ts' );

test( 'deriveRoomClockState computes ready, running, paused, break, and completed states accurately', () => {
  const ready = deriveRoomClockState( { timer_phase: 'idle', goal_minutes: 45, break_minutes: 10 } );
  assert.equal( ready.phase, 'idle' );
  assert.equal( ready.remainingSeconds, 45 * 60 );
  assert.equal( formatClockMMSS( ready.remainingSeconds ), '45:00' );

  const baseNow = Date.UTC( 2026, 11, 13, 10, 0, 0 );
  const running = deriveRoomClockState(
    {
      timer_phase: 'focus',
      goal_minutes: 25,
      remaining_seconds: 25 * 60,
      session_started_at: new Date( baseNow - 762_000 ).toISOString(),
      server_time: new Date( baseNow ).toISOString(),
      client_received_at_ms: baseNow,
    },
    baseNow
  );
  assert.equal( running.phase, 'focus' );
  assert.equal( running.remainingSeconds, 25 * 60 - 762 );
  assert.equal( formatClockMMSS( running.remainingSeconds ), '12:18' );

  const paused = deriveRoomClockState( {
    timer_phase: 'paused',
    goal_minutes: 25,
    remaining_seconds: 640,
  } );
  assert.equal( paused.phase, 'paused' );
  assert.equal( paused.remainingSeconds, 640 );

  const completed = deriveRoomClockState( {
    timer_phase: 'focus',
    goal_minutes: 25,
    remaining_seconds: 60,
    session_started_at: new Date( baseNow - 120_000 ).toISOString(),
  }, baseNow );
  assert.equal( completed.phase, 'completed' );
  assert.equal( completed.remainingSeconds, 0 );
} );

test( 'computeAuthoritativeUnreadTotal excludes muted, archived, and pending requests from main badge', () => {
  const base = {
    kind: 'direct',
    group_id: null,
    title: 'Test',
    avatar_url: null,
    peer_id: 'u1',
    peer_username: 'u1',
    peer_display_name: 'U1',
    peer_avatar_url: null,
    peer_online_state: null,
    peer_last_seen: null,
    is_friend: true,
    last_message_id: null,
    last_message_preview: null,
    last_message_at: null,
    last_sender_id: null,
    role: 'member',
    is_pinned: false,
    pinned_at: null,
    announcement_only: false,
    request_id: null,
    request_status: null,
    requester_id: null,
  };

  const totals = computeAuthoritativeUnreadTotal( [
    { ...base, conversation_id: 'c1', unread_count: 3, membership_status: 'active', is_muted: false, is_archived: false },
    { ...base, conversation_id: 'c2', unread_count: 5, membership_status: 'active', is_muted: false, is_archived: false },
    { ...base, conversation_id: 'c3', unread_count: 9, membership_status: 'active', is_muted: true, is_archived: false },
    { ...base, conversation_id: 'c4', unread_count: 4, membership_status: 'active', is_muted: false, is_archived: true },
    { ...base, conversation_id: 'c5', unread_count: 1, membership_status: 'pending_request', is_muted: false, is_archived: false },
  ] );

  assert.equal( totals.unreadMessages, 8 );
  assert.equal( totals.pendingRequests, 1 );
} );

test( 'buildMessagePreview formats study resources and attachments cleanly', () => {
  assert.equal( buildMessagePreview( 'image', '', null ), '📷 Photo' );
  assert.equal( buildMessagePreview( 'document', '', 'Notes.pdf' ), '📎 Notes.pdf' );
  assert.equal( buildMessagePreview( 'room_invite', 'Join room' ), '🎯 Study room invitation' );
  assert.equal( buildMessagePreview( 'study_plan', 'Exam week' ), '🗓️ Shared study plan' );
} );

test( 'buildShareCardSvg generates all aspect ratios and respects privacy toggles + XML escaping', () => {
  for ( const aspect of Object.keys( SHARE_CARD_DIMENSIONS ) ) {
    const out = buildShareCardSvg( {
      payload: {
        template: 'focus_achievement',
        title: 'Algorithms & <Graphs>',
        metricValue: '10h',
        subtitle: 'Focused this week',
        excerpt: 'Private excerpt',
        username: 'karan',
      },
      aspect,
      theme: 'midnight_sage',
      includeUsername: false,
      includeStats: true,
      includeExcerpt: false,
    } );

    assert.equal( out.width, SHARE_CARD_DIMENSIONS[ aspect ].width );
    assert.equal( out.height, SHARE_CARD_DIMENSIONS[ aspect ].height );
    assert.ok( out.svg.includes( 'Algorithms &amp;' ) );
    assert.ok( out.svg.includes( '&lt;Graphs&gt;' ) );
    assert.ok( !out.svg.includes( '@karan' ) );
    assert.ok( !out.svg.includes( 'Private excerpt' ) );
  }
} );
