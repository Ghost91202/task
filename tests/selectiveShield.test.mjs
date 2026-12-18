import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateNativeBlockingRule, isRestrictionActiveAt } from '../utils/digitalWellbeing.ts';
import {
  defaultProfiles,
  nextWindow,
  validWindow,
  withSelection,
  shieldStatus,
} from '../utils/shieldProfiles.ts';

const selected = 'com.instagram.android';
const now = new Date(2026, 11, 14, 10, 30);
const rule = { id: 'weekday', name: 'Study', enabled: true, start_time: '09:00', end_time: '11:00', days: [1] };
const input = {
  packageName: selected,
  accessibilityConsent: true,
  nowMs: +now,
  blockedPackages: [selected],
  schedules: [rule],
  dailyLimits: {},
  dailyUsageMinutes: {},
  temporaryBlocks: {},
  temporaryExceptions: {},
  strictFocusUntil: 0,
  detoxUntil: 0,
};

test('missing and empty legacy scopes never act as wildcard schedules', () => {
  for (const package_names of [undefined, [], ['com.facebook.katana']]) {
    assert.equal(isRestrictionActiveAt({ ...rule, package_names }, now, selected), false);
    assert.equal(
      evaluateNativeBlockingRule({ ...input, schedules: [{ ...rule, package_names }] }).blocked,
      false
    );
  }
  assert.equal(
    evaluateNativeBlockingRule({ ...input, schedules: [{ ...rule, package_names: [selected] }] }).blocked,
    true
  );
});

test('an unselected or sensitive app cannot be targeted by another rule', () => {
  for (const name of [
    'com.phonepe.app',
    'net.one97.paytm',
    'in.org.npci.upiapp',
    'com.google.android.apps.nbu.paisa.user',
    'com.android.settings',
    'com.android.dialer',
    'com.google.android.apps.authenticator2',
    'some.unselected.app',
  ]) {
    const blockedPackages = name === 'some.unselected.app' ? [] : [name];
    assert.equal(
      evaluateNativeBlockingRule({
        ...input,
        packageName: name,
        blockedPackages,
        schedules: [{ ...rule, package_names: [name] }],
        dailyLimits: { [name]: 1 },
        dailyUsageMinutes: { [name]: 60 },
        temporaryBlocks: { [name]: +now + 60000 },
        strictFocusUntil: +now + 60000,
        detoxUntil: +now + 60000,
      }).blocked,
      false
    );
  }
});

test('profiles start empty, removal and reinstallation retire old limits', () => {
  const initial = defaultProfiles();
  assert.equal(initial.profiles.length, 5);
  assert.ok(initial.profiles.every((row) => !row.apps.length && !row.schedules.length));
  const choice = { label: 'Instagram', packageName: selected, stamp: '1' };
  const previous = { ...initial.profiles[0], apps: [choice], limits: { [selected]: 30 } };
  assert.deepEqual(withSelection(previous, [choice]).limits, previous.limits);
  assert.deepEqual(withSelection(previous, [{ ...choice, stamp: '2' }]).limits, {});
  assert.deepEqual(withSelection(previous, []).limits, {});
});

test('invalid times never create windows and next start wraps to the next week', () => {
  for (const start_time of ['11:00', '1:00', '24:00', '08:60'])
    assert.equal(validWindow({ ...rule, start_time }), false);
  assert.equal(validWindow({ ...rule, days: [] }), false);
  assert.equal(+nextWindow([rule], now), +new Date(2026, 11, 21, 9));
  assert.equal(nextWindow([{ ...rule, enabled: false }], now), undefined);
});

test('permission alone never reports readiness', () => {
  const health = { accessibilityEnabled: true, accessibilityConnected: true, filterCount: 1 };
  assert.equal(shieldStatus(health, +now), 'Standard focus');
  const opted = { ...health, advancedAvailable: true, accessibilityConsent: true };
  assert.equal(shieldStatus({ ...opted, breakUntil: +now + 1 }, +now), 'Shield paused');
  assert.equal(shieldStatus({ ...opted, accessibilityConnected: false }, +now), 'Service disconnected');
  assert.equal(shieldStatus({ ...opted, filterCount: 0 }, +now), 'No verified targets');
  assert.equal(shieldStatus(opted, +now), 'Ready for active rules');
});

test('standard builds exclude the service and the legacy upload path stays closed', () => {
  const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const builds = JSON.parse(source('eas.json')).build;
  for (const name of ['production', 'preview', 'development'])
    assert.equal(builds[name].env.SEVENASK_SHIELD, 'standard');
  assert.equal(builds['shield-internal'].env.SEVENASK_SHIELD, 'advanced');
  assert.doesNotMatch(source('repositories/wellbeingRepository.ts'), /enqueueSync|supabase/);
  assert.doesNotMatch(
    source('services/supabase/syncService.ts'),
    /from\( '(app_restrictions|restriction_schedules)'/
  );
  const service = source(
    'modules/digital-wellbeing/android/src/advanced/java/expo/modules/digitalwellbeing/FocusRestrictionAccessibilityService.kt'
  );
  assert.doesNotMatch(
    service,
    /startActivity|dispatchGesture|rootInActiveWindow|foregroundPackageName|event\.text/
  );
  assert.match(service, /if \(names.isEmpty\(\)\) 0 else AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED/);
});

test('plugin declares both LAUNCHER and HOME queries and excludes broad visibility/overlay permissions', () => {
  const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const plugin = source('plugins/withDigitalWellbeing.js');
  assert.match(plugin, /android\.intent\.category\.LAUNCHER/);
  assert.match(plugin, /android\.intent\.category\.HOME/);
  assert.doesNotMatch(plugin, /QUERY_ALL_PACKAGES|SYSTEM_ALERT_WINDOW/);

  const appConfig = JSON.parse(source('app.json')).expo.android;
  assert.ok(appConfig.blockedPermissions.includes('android.permission.QUERY_ALL_PACKAGES'));
  assert.ok(appConfig.blockedPermissions.includes('android.permission.SYSTEM_ALERT_WINDOW'));
});

test('expanded protected policy blocks banking, wallets, password managers, and Knox prefixes in JS & Kotlin', () => {
  const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const kotlinPolicy = source(
    'modules/digital-wellbeing/android/src/main/java/expo/modules/digitalwellbeing/ProtectedApplicationPolicy.kt'
  );
  assert.match(kotlinPolicy, /RoleManager\.ROLE_HOME/);
  assert.match(kotlinPolicy, /RoleManager\.ROLE_EMERGENCY/);
  assert.match(kotlinPolicy, /isExplicitlyProtected/);

  for (const name of [
    'com.sbi.lotusintouch',
    'com.snapwork.hdfc',
    'com.csam.icici.bank.imobile',
    'com.dreamplug.androidapp',
    'com.onepassword.android',
    'com.whatsapp',
    'com.samsung.android.knox.containercore',
    'com.google.android.gms',
  ]) {
    assert.equal(
      evaluateNativeBlockingRule({ ...input, packageName: name, blockedPackages: [name] }).blocked,
      false,
      `${name} must never be blockable`
    );
    assert.ok(kotlinPolicy.includes(name) || name.startsWith('com.samsung.android.knox'));
  }
});

test('standard setup avoids unsupported payment and Play Protect status claims', () => {
  const wizard = readFileSync(new URL('../components/wellbeing/ShieldSetup.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(wizard, /stays compatible|keeps payment apps working|Play Protect stays enabled/i);
  assert.match(wizard, /Keep Play Protect enabled/);
});
