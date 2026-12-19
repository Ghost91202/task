import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countdownDuration, countdownPresets, filterInstalledApps } from '../utils/shieldProfiles.ts';

test('countdown validates whole minutes and offers the required durations', () => {
  for (const value of [5, 15, 30, 45, 60, 120, 180, 360, 720, 1440]) {
    assert.ok(countdownPresets.includes(value));
    assert.equal(countdownDuration(String(value)), value * 60000);
  }
  assert.equal(countdownDuration('137'), 8220000);
  for (const invalid of ['1441', '0', '', '-1', 'Infinity', '1.2', '1e2', '5min'])
    assert.equal(countdownDuration(invalid), 0);
});

const app = { label: 'Reader', category: 'Education', eligible: true, recommended: false };
const apps = [
  { ...app, packageName: 'book.z', lastUsed: 90, launches: 2 },
  { ...app, packageName: 'book.a', lastUsed: 80, launches: 5 },
  { ...app, packageName: 'protected', eligible: false, recommended: true },
  { ...app, packageName: 'game', label: 'Arcade', category: 'Games' },
];
const search = (category, term = '') =>
  filterInstalledApps(apps, new Set(['book.z', 'protected']), category, term).map(row => row.packageName);

test('search includes non-social installed apps, distinguishes duplicate labels and hides protected apps', () => {
  assert.deepEqual(search('All'), ['game', 'book.a', 'book.z']);
  assert.deepEqual(search('All', '  READER '), ['book.a', 'book.z']);
  assert.deepEqual(search('All', 'book.Z'), ['book.z']);
  assert.deepEqual(search('Selected'), ['book.z']);
  assert.deepEqual(search('Games'), ['game']);
  assert.deepEqual(search('Recommended'), []);
});

test('usage sorting only includes apps with measured usage', () => {
  assert.deepEqual(search('Recent'), ['book.z', 'book.a']);
  assert.deepEqual(search('Frequent'), ['book.a', 'book.z']);
});

test('boot and pause preserve independent rules and consent never auto-enables', () => {
  const read = path => readFileSync(new URL('../modules/digital-wellbeing/android/src/' + path, import.meta.url), 'utf8');
  const boot = read('advanced/java/expo/modules/digitalwellbeing/FocusBootReceiver.kt');
  assert.doesNotMatch(boot, /Shield.reset|shield_break|shield_opt_in|remove\("detox_until"/);
  assert.match(boot, /Shield.countdown/);
  const bridge = read('main/java/expo/modules/digitalwellbeing/DigitalWellbeingModule.kt');
  const pause = bridge.slice(bridge.indexOf('Function("emergencyExitFocus")'), bridge.indexOf('Function("consumePendingBlockedFeedback")'));
  assert.match(pause, /shield_break/);
  assert.doesNotMatch(pause, /detox_until|strict_focus_until|setCountdown/);
  const config = read('advanced/res/xml/shield_service.xml');
  assert.match(config, /canRetrieveWindowContent="false"/);
  assert.match(config, /canPerformGestures="false"/);
});
