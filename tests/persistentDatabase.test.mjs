import assert from 'node:assert/strict';
import test from 'node:test';
import {
  openPersistentWebDatabase,
  StudyStorageTabConflictError,
  subscribeToStudyStorageTabConflict,
} from '../utils/persistentDatabase.ts';

test('a transient OPFS lock retries the durable database', async () => {
  const database = {};
  let attempts = 0;
  const result = await openPersistentWebDatabase(async () => {
    if (++attempts === 1) throw new Error('locked');
    return database;
  }, async () => {}, async () => {});
  assert.equal(result, database);
  assert.equal(attempts, 2);
});

test('persistent storage failure rejects the write path', async () => {
  await assert.rejects(openPersistentWebDatabase(async () => {
    throw new Error('unavailable');
  }, async () => {}, async () => {}), /Study storage is unavailable/);
});

test('multiple transient OPFS locks retry with progressive backoff before succeeding', async () => {
  const database = { ok: true };
  let attempts = 0;
  const result = await openPersistentWebDatabase(async () => {
    if (++attempts <= 3) throw new Error('locked');
    return database;
  }, async () => {}, async () => {});
  assert.equal(result, database);
  assert.equal(attempts, 4);
});

test('a second tab is rejected before it opens the OPFS database', async () => {
  let openAttempts = 0;
  let notifications = 0;
  const unsubscribe = subscribeToStudyStorageTabConflict(() => notifications++);
  const locks = {
    request: async (_name, _options, callback) => callback(null),
  };

  await assert.rejects(openPersistentWebDatabase(async () => {
    openAttempts++;
    return {};
  }, async () => {}, async () => {}, locks), error => {
    assert.ok(error instanceof StudyStorageTabConflictError);
    assert.match(error.message, /Close the other tab and reload this page/);
    return true;
  });
  unsubscribe();
  assert.equal(openAttempts, 0);
  assert.equal(notifications, 1);
});
