import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPushMessage,
  chunkArray,
  collectInvalidTokens,
  computeNextAttemptIso,
  isQuietHoursNow,
  shouldSuppressNotification,
} from '../supabase/functions/send-push-notifications/batch.ts';

test('chunkArray splits deliveries into Expo-safe batches of 100', () => {
  const items = Array.from({ length: 205 }, (_, i) => i);
  const batches = chunkArray(items, 100);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 100);
  assert.equal(batches[1].length, 100);
  assert.equal(batches[2].length, 5);
});

test('isQuietHoursNow handles overnight quiet hours correctly', () => {
  const lateNightUtc = new Date('2026-12-21T23:15:00Z');
  const afternoonUtc = new Date('2026-12-21T14:00:00Z');
  assert.equal(isQuietHoursNow(true, '22:00', '07:00', 'UTC', lateNightUtc), true);
  assert.equal(isQuietHoursNow(true, '22:00', '07:00', 'UTC', afternoonUtc), false);
  assert.equal(isQuietHoursNow(false, '22:00', '07:00', 'UTC', lateNightUtc), false);
});

test('shouldSuppressNotification honors global, category, and quiet hour preferences', () => {
  assert.equal(
    shouldSuppressNotification('dm_message', { user_id: 'u1', notifications_enabled: false }, undefined),
    true,
  );
  assert.equal(
    shouldSuppressNotification('dm_message', { user_id: 'u1', notifications_enabled: true }, {
      user_id: 'u1',
      messages_enabled: false,
    }),
    true,
  );
  assert.equal(
    shouldSuppressNotification('group_message', { user_id: 'u1', notifications_enabled: true }, {
      user_id: 'u1',
      groups_enabled: false,
      messages_enabled: true,
    }),
    false,
  );
});

test('buildPushMessage redacts private bodies and sets thread identifiers', () => {
  const msg = buildPushMessage(
    {
      id: 'o1',
      event_id: 'e1',
      recipient_id: 'u1',
      event_type: 'dm_message',
      payload: {
        title: 'Alex',
        body: 'Secret study notes',
        entity_type: 'conversation',
        entity_id: 'c42',
      },
      attempts: 1,
    },
    'ExponentPushToken[abc]',
    { user_id: 'u1', preview_privacy: 'hide_sensitive' },
  );

  assert.equal(msg.body, 'New message');
  assert.equal(msg.threadId, 'conv_c42');
  assert.equal(msg.collapseId, 'conv_c42');
  assert.equal(msg.categoryId, '7ask_direct_message');
  assert.equal(msg.channelId, 'messages');
});

test('collectInvalidTokens maps batched Expo receipts back to exact recipient tokens', () => {
  const deliveries = [
    { recipientId: 'u1', pushToken: 'tok-1' },
    { recipientId: 'u2', pushToken: 'tok-2' },
    { recipientId: 'u3', pushToken: 'tok-3' },
  ];
  const receipts = [
    { status: 'ok' },
    { status: 'error', details: { error: 'DeviceNotRegistered' } },
    { status: 'error', details: { error: 'InvalidCredentials' } },
  ];
  assert.deepEqual(collectInvalidTokens(receipts, deliveries), [
    { recipientId: 'u2', pushToken: 'tok-2' },
    { recipientId: 'u3', pushToken: 'tok-3' },
  ]);
});

test('computeNextAttemptIso applies capped exponential backoff', () => {
  const base = Date.parse('2026-12-21T00:00:00Z');
  assert.equal(computeNextAttemptIso(1, base), '2026-12-21T00:02:00.000Z');
  assert.equal(computeNextAttemptIso(20, base), '2026-12-21T01:00:00.000Z');
});
