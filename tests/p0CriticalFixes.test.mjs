import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(import.meta.dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-native') {
      return {
        url: 'data:text/javascript,' + encodeURIComponent('export const Platform = { OS: "android" };'),
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('.') && !path.extname(specifier)) {
      const parentPath = context.parentURL ? new URL(context.parentURL).pathname : repoRoot;
      const resolved = path.resolve(path.dirname(parentPath), `${specifier}.ts`);
      if (fs.existsSync(resolved)) {
        return { url: pathToFileURL(resolved).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  BUNDLED_SOUND_TONES,
  DEFAULT_SOUND_PREFERENCES,
  getTonesForCategory,
  resolveNotificationSound,
} = await import(pathToFileURL(path.join(repoRoot, 'utils/soundCatalog.ts')).href);

test('bundled WAV sound catalog contains valid RIFF/WAVE files registered in app.json', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'app.json'), 'utf8'));
  const notifPlugin = (appJson.expo?.plugins ?? []).find(
    (p) => Array.isArray(p) && p[0] === 'expo-notifications'
  );
  assert.ok(notifPlugin, 'expo-notifications plugin config should exist');
  const configuredSounds = notifPlugin[1]?.sounds ?? [];
  assert.ok(configuredSounds.length >= 19, 'All 19 tones should be configured in app.json');

  assert.equal(getTonesForCategory('notification').length, 5);
  assert.equal(getTonesForCategory('reminder').length, 5);
  assert.equal(getTonesForCategory('alarm').length, 5);
  assert.equal(getTonesForCategory('focus').length, 4);

  for (const tone of BUNDLED_SOUND_TONES) {
    const filePath = path.join(repoRoot, 'assets', 'audio', tone.fileName);
    assert.equal(fs.existsSync(filePath), true, `Missing audio file ${tone.fileName}`);
    const header = fs.readFileSync(filePath).subarray(0, 12);
    assert.equal(header.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(header.subarray(8, 12).toString('ascii'), 'WAVE');
    assert.equal(configuredSounds.includes(`./assets/audio/${tone.fileName}`), true);
  }
});

test('resolveNotificationSound produces tone-scoped Android channel IDs and maps legacy modes', () => {
  const gentleAlarm = resolveNotificationSound('gentle', 'alarm');
  assert.equal(gentleAlarm.channelId, 'alarms_v2_soft_morning');
  assert.equal(gentleAlarm.soundValue, 'soft_morning.wav');

  const digitalAlarm = resolveNotificationSound('digital_alarm', 'alarm');
  assert.equal(digitalAlarm.channelId, 'alarms_v2_digital_alarm');
  assert.equal(digitalAlarm.soundValue, 'digital_alarm.wav');

  const silentReminder = resolveNotificationSound('silent', 'reminder');
  assert.equal(silentReminder.channelId, 'reminders_silent_v2');
  assert.equal(silentReminder.soundValue, false);

  assert.equal(DEFAULT_SOUND_PREFERENCES.alarmTone, 'morning_rise');
});

test('P0 migration preserves RLS and narrows grants without exposing auth.users', () => {
  const sql = fs.readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261219000300_p0_study_status_notifications_reactions.sql'),
    'utf8'
  );
  assert.equal(sql.includes('DISABLE ROW LEVEL SECURITY'), false);
  assert.equal(sql.includes("'study_status_preset'"), true);
  assert.equal(sql.includes('GRANT UPDATE (%I) ON public.profiles TO authenticated'), true);
  assert.equal(sql.includes('set_my_study_status'), true);
  assert.equal(sql.includes('set_unified_post_reaction'), true);
  assert.equal(sql.includes('GRANT SELECT, UPDATE (is_read), DELETE ON public.social_notifications'), true);
  assert.equal(sql.includes('REVOKE ALL ON FUNCTION public.set_my_study_status'), true);
  assert.equal(sql.includes('REVOKE ALL ON FUNCTION public.set_unified_post_reaction'), true);
});

test('Kotlin native Share Studio strips data URI prefix safely before Base64 decoding', () => {
  const kt = fs.readFileSync(
    path.join(
      repoRoot,
      'modules/digital-wellbeing/android/src/main/java/expo/modules/digitalwellbeing/DigitalWellbeingModule.kt'
    ),
    'utf8'
  );
  const matches = kt.match(/substringAfter\("base64,", base64Data\)/g) ?? [];
  assert.equal(matches.length, 2);
});
