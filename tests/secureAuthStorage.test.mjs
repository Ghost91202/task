import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMigratingSecureStorage,
  sanitizeSecureKey,
} from '../services/supabase/secureAuthStorage.ts';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
  };
}

test('sanitizeSecureKey restricts keys to SecureStore-safe characters', () => {
  assert.equal(sanitizeSecureKey('sb-abc123-auth-token'), 'sb-abc123-auth-token');
  assert.equal(sanitizeSecureKey('auth/token:v1@user'), 'auth_token_v1_user');
});

test('migrating storage moves legacy AsyncStorage sessions to SecureStore once', async () => {
  const secure = makeMemoryStorage();
  const legacy = makeMemoryStorage({ 'sb-test-auth-token': '{"access_token":"jwt-123"}' });
  const storage = createMigratingSecureStorage({ secure, legacy, chunkSize: 100 });

  const value = await storage.getItem('sb-test-auth-token');
  assert.equal(value, '{"access_token":"jwt-123"}');
  assert.equal(legacy.map.has('sb-test-auth-token'), false);
  assert.equal(secure.map.get('sb-test-auth-token'), '{"access_token":"jwt-123"}');
});

test('migrating storage chunks large values and removes all chunks cleanly', async () => {
  const secure = makeMemoryStorage();
  const legacy = makeMemoryStorage();
  const storage = createMigratingSecureStorage({ secure, legacy, chunkSize: 10 });
  const large = 'abcdefghijklmnopqrstuvwxyz0123456789';

  await storage.setItem('sb-big', large);
  assert.equal(secure.map.get('sb-big__chunks'), '4');
  assert.equal(await storage.getItem('sb-big'), large);

  await storage.removeItem('sb-big');
  assert.equal(await storage.getItem('sb-big'), null);
  assert.equal(secure.map.size, 0);
});

test('migrating storage overwrites chunked value with short value without leaving stale chunks', async () => {
  const secure = makeMemoryStorage();
  const legacy = makeMemoryStorage();
  const storage = createMigratingSecureStorage({ secure, legacy, chunkSize: 8 });

  await storage.setItem('sb-session', 'a-very-long-session-token-value');
  await storage.setItem('sb-session', 'short');

  assert.equal(await storage.getItem('sb-session'), 'short');
  assert.equal(secure.map.has('sb-session__chunks'), false);
  assert.equal(secure.map.get('sb-session'), 'short');
});
