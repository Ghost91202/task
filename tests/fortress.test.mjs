import test from 'node:test';
import assert from 'node:assert/strict';
import { readShieldHealth, studyProtection, shieldStatus } from '../utils/shieldProfiles.ts';

const apps = [{ packageName: 'com.instagram.android' }];
const health = {
  smartAvailable: true, smartEnabled: true, smartRunning: true,
  overlayAllowed: true, notificationEnabled: true, usageAccessEnabled: true,
  accessibilityEnabled: false, accessibilityConsent: false, advancedAvailable: false,
  filteredPackages: apps.map(a => a.packageName), filterCount: 1, studyUntil: 500,
};

test('Smart Shield is independent from Accessibility and study', () => {
  assert.equal(studyProtection(health, apps, true, 499).running, true);
  const after = studyProtection(health, apps, false, 500);
  assert.equal(after.running, false);
  assert.equal(after.ready, true);
  for (const key of ['smartEnabled', 'smartRunning', 'overlayAllowed', 'usageAccessEnabled', 'notificationEnabled']) {
    const missing = { ...health, [key]: false };
    assert.equal(studyProtection(missing, apps, true, 100).ready, false, key);
    assert.notEqual(shieldStatus(missing, 100), 'Ready for active rules');
  }
  assert.equal(studyProtection({ ...health, breakUntil: 101 }, apps, true, 100).ready, false);
});

test('same-size profile swaps wait for exact native targets', async () => {
  const stale = { ...health, filteredPackages: ['com.other'] };
  assert.equal(studyProtection(stale, apps, true, 100).ready, false);
  let n = 0;
  const result = await readShieldHealth(async () => ++n === 3 ? health : stale, apps, () => true, async () => {});
  assert.equal(result, health);
  assert.equal(n, 3);
});
