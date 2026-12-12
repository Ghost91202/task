import assert from 'node:assert/strict';
import test from 'node:test';
import { openPersistentWebDatabase } from '../utils/persistentDatabase.ts';

test('a transient OPFS lock retries the durable database', async () => {
  const database = {};
  let attempts = 0;
  const result = await openPersistentWebDatabase(async () => {
    if (++attempts === 1) throw new Error('locked');
    return database;
  });
  assert.equal(result, database);
  assert.equal(attempts, 2);
});

test('persistent storage failure rejects the write path', async () => {
  await assert.rejects(openPersistentWebDatabase(async () => {
    throw new Error('unavailable');
  }), /Study storage is unavailable/);
});
