import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(import.meta.dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.includes('modules/digital-wellbeing')) {
      return {
        url: 'data:text/javascript,' + encodeURIComponent(`
          export const isDigitalWellbeingModuleAvailable = true;
          export const getPermissionHealth = async () => ({});
          export const openAccessibilitySettings = () => {};
          export const openNotificationSettings = () => {};
          export const openUsageAccessSettings = () => {};
        `),
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('.') && !path.extname(specifier)) {
      const parentPath = context.parentURL ? new URL(context.parentURL).pathname : repoRoot;
      const resolved = path.resolve(path.dirname(parentPath), `${specifier}.ts`);
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  isSqliteBusyError,
  classifyDataError,
  runWithSqliteRetry,
  createSerializedWriteQueue,
} = await import(pathToFileURL(path.join(repoRoot, 'database/sqliteQueue.ts')).href);

const {
  RESTRICTED_PERMISSION_MESSAGE,
  resolvePermissionStatus,
  getActiveCapabilityLevel,
  buildWellbeingPermissions,
} = await import(
  pathToFileURL(path.join(repoRoot, 'services/permissions/wellbeingPermissions.ts')).href
);

test('isSqliteBusyError detects Error code 5, SQLITE_BUSY, and locked messages', () => {
  assert.equal(isSqliteBusyError(new Error('Error code 5: database is locked')), true);
  assert.equal(isSqliteBusyError({ code: 5, message: 'busy' }), true);
  assert.equal(isSqliteBusyError({ code: 'SQLITE_BUSY', message: 'busy' }), true);
  assert.equal(isSqliteBusyError({ code: 'SQLITE_LOCKED', message: 'table locked' }), true);
  assert.equal(isSqliteBusyError(new Error('database table is locked')), true);
  assert.equal(isSqliteBusyError(new Error('Network request failed')), false);
  assert.equal(isSqliteBusyError({ status: 401, message: 'JWT expired' }), false);
});

test('classifyDataError separates local SQLite busy from remote failures', () => {
  const busy = classifyDataError('local_write', new Error('Error code 5: database is locked'));
  assert.equal(busy.kind, 'sqlite_busy');
  assert.equal(busy.retryable, true);

  const auth = classifyDataError('remote', { status: 401, message: 'JWT expired' });
  assert.equal(auth.kind, 'remote_auth');
  assert.equal(auth.retryable, false);

  const timeout = classifyDataError('remote', new Error('Request timed out'));
  assert.equal(timeout.kind, 'remote_timeout');
  assert.equal(timeout.retryable, true);

  const network = classifyDataError('remote', new Error('Network request failed'));
  assert.equal(network.kind, 'remote_network');
  assert.equal(network.retryable, true);

  const conflict = classifyDataError('local_write', new Error('UNIQUE constraint failed'));
  assert.equal(conflict.kind, 'sync_conflict');
  assert.equal(conflict.retryable, false);
});

test('runWithSqliteRetry retries SQLITE_BUSY with bounded exponential backoff and jitter', async () => {
  let attempts = 0;
  const delays = [];
  const result = await runWithSqliteRetry(
    async () => {
      attempts++;
      if (attempts < 3) throw new Error('Error code 5: database is locked');
      return 'ok';
    },
    {
      maxAttempts: 4,
      baseDelayMs: 10,
      maxDelayMs: 100,
      jitterRatio: 0.5,
      random: () => 0.4,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );
  assert.equal(result, 'ok');
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [12, 24]);
});

test('runWithSqliteRetry does not retry non-lock errors and stops at maxAttempts', async () => {
  let nonBusyAttempts = 0;
  await assert.rejects(
    runWithSqliteRetry(
      async () => {
        nonBusyAttempts++;
        throw new Error('UNIQUE constraint failed');
      },
      { maxAttempts: 4, sleep: async () => {} }
    )
  );
  assert.equal(nonBusyAttempts, 1);

  let busyAttempts = 0;
  await assert.rejects(
    runWithSqliteRetry(
      async () => {
        busyAttempts++;
        throw new Error('Error code 5: database is locked');
      },
      { maxAttempts: 3, sleep: async () => {} }
    )
  );
  assert.equal(busyAttempts, 3);
});

test('createSerializedWriteQueue serializes concurrent writes and recovers from thrown errors', async () => {
  const queue = createSerializedWriteQueue();
  let active = 0;
  let maxConcurrent = 0;
  const order = [];

  const runOp = (name, delayMs, shouldThrow = false) =>
    queue.enqueue(async () => {
      active++;
      maxConcurrent = Math.max(maxConcurrent, active);
      order.push(`start:${name}`);
      await new Promise((r) => setTimeout(r, delayMs));
      active--;
      order.push(`end:${name}`);
      if (shouldThrow) throw new Error(`boom:${name}`);
      return name;
    });

  const [r1, r2, r3] = await Promise.allSettled([
    runOp('session_end', 15, false),
    runOp('sync_batch', 10, true),
    runOp('task_create', 5, false),
  ]);

  assert.equal(maxConcurrent, 1);
  assert.equal(queue.getPendingCount(), 0);
  assert.equal(r1.status, 'fulfilled');
  assert.equal(r2.status, 'rejected');
  assert.equal(r3.status, 'fulfilled');
  assert.deepEqual(order, [
    'start:session_end',
    'end:session_end',
    'start:sync_batch',
    'end:sync_batch',
    'start:task_create',
    'end:task_create',
  ]);
});

test('permission service separates Level 1/2/3 and reports exact restricted message', () => {
  const baseHealth = {
    accessibilityEnabled: false,
    accessibilityConnected: false,
    accessibilityConsent: false,
    advancedAvailable: false,
    usageAccessEnabled: false,
    notificationEnabled: true,
    ignoringBatteryOptimizations: false,
    exactAlarmAccess: true,
  };

  const standardInput = {
    isAndroid: true,
    moduleAvailable: true,
    health: baseHealth,
    history: { requested: { usage_access: true }, everGranted: {}, dismissed: {} },
  };

  assert.equal(resolvePermissionStatus('accessibility', standardInput), 'unavailable');
  assert.equal(resolvePermissionStatus('usage_access', standardInput), 'denied');
  assert.equal(getActiveCapabilityLevel(standardInput), 1);

  const cards = buildWellbeingPermissions(standardInput);
  const usageCard = cards.find((c) => c.id === 'usage_access');
  assert.ok(usageCard);
  assert.equal(usageCard.compatibilityNote, RESTRICTED_PERMISSION_MESSAGE);

  const revokedInput = {
    isAndroid: true,
    moduleAvailable: true,
    health: baseHealth,
    history: { requested: { usage_access: true }, everGranted: { usage_access: true }, dismissed: {} },
  };
  assert.equal(resolvePermissionStatus('usage_access', revokedInput), 'revoked');

  const level2Input = {
    isAndroid: true,
    moduleAvailable: true,
    health: { ...baseHealth, usageAccessEnabled: true },
    history: { requested: {}, everGranted: {}, dismissed: {} },
  };
  assert.equal(getActiveCapabilityLevel(level2Input), 2);

  const level3Input = {
    isAndroid: true,
    moduleAvailable: true,
    health: {
      ...baseHealth,
      usageAccessEnabled: true,
      advancedAvailable: true,
      accessibilityEnabled: true,
      accessibilityConnected: true,
      accessibilityConsent: true,
    },
    history: { requested: {}, everGranted: {}, dismissed: {} },
  };
  assert.equal(getActiveCapabilityLevel(level3Input), 3);
});
