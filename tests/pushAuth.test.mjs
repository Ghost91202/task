import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  constantTimeEqual,
  extractBearerToken,
  isAuthorizedPushRequest,
} from '../supabase/functions/send-push-notifications/auth.ts';

test('constantTimeEqual matches identical strings and rejects mismatches', () => {
  assert.equal(constantTimeEqual('secret-key-123', 'secret-key-123'), true);
  assert.equal(constantTimeEqual('secret-key-123', 'secret-key-124'), false);
  assert.equal(constantTimeEqual('short', 'short-longer'), false);
  assert.equal(constantTimeEqual('', ''), true);
  assert.equal(constantTimeEqual('a', ''), false);
});

test('extractBearerToken parses strict Bearer tokens only', () => {
  assert.equal(extractBearerToken('Bearer my_secret_token'), 'my_secret_token');
  assert.equal(extractBearerToken('bearer my_secret_token'), 'my_secret_token');
  assert.equal(extractBearerToken('  Bearer   my_secret_token  '), 'my_secret_token');
  assert.equal(extractBearerToken('Basic my_secret_token'), null);
  assert.equal(extractBearerToken('Bearer '), null);
  assert.equal(extractBearerToken('Bearer token extra'), null);
  assert.equal(extractBearerToken('my_secret_token'), null);
  assert.equal(extractBearerToken(null), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('isAuthorizedPushRequest rejects suffix spoofing, missing headers, and empty secret', () => {
  const secret = 'test-push-secret-value';
  assert.equal(isAuthorizedPushRequest(`Bearer ${secret}`, secret), true);
  assert.equal(isAuthorizedPushRequest(`Bearer evil-prefix-${secret}`, secret), false);
  assert.equal(isAuthorizedPushRequest(secret, secret), false);
  assert.equal(isAuthorizedPushRequest(`Bearer ${secret}`, ''), false);
  assert.equal(isAuthorizedPushRequest(null, secret), false);
  assert.equal(isAuthorizedPushRequest(`Bearer wrong`, secret), false);
});

test('AndroidManifest and withDigitalWellbeing enforce allowBackup="false"', () => {
  const manifest = readFileSync(
    new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url),
    'utf8',
  );
  const plugin = readFileSync(
    new URL('../plugins/withDigitalWellbeing.js', import.meta.url),
    'utf8',
  );

  assert.match(manifest, /android:allowBackup="false"/);
  assert.doesNotMatch(manifest, /android:allowBackup="true"/);
  assert.match(plugin, /application\.\$\["android:allowBackup"\]\s*=\s*"false"/);
});
