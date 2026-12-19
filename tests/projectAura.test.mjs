import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEME_PALETTES, Colors } from '../theme/colors.ts';
import { Typography } from '../theme/typography.ts';
import { EXPERIENCE_MODES } from '../theme/experienceModes.ts';
import {
  WELCOME_NARRATION_SCRIPT,
  registerVoiceProvider,
  speakCaption,
  stopVoiceNarration,
} from '../utils/voiceNarration.ts';

function relativeLuminance(hex) {
  const rgb = hex
    .replace('#', '')
    .match(/.{2}/g)
    .map((pair) => parseInt(pair, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('auraForest light and dark tokens meet WCAG AA text contrast', () => {
  const light = THEME_PALETTES.auraForest.light;
  const dark = THEME_PALETTES.auraForest.dark;

  assert.equal(light.background, '#F6F5EF');
  assert.equal(light.text, '#192C26');
  assert.equal(dark.background, '#111916');

  for (const [label, fg, bg] of [
    ['light text on bg', light.text, light.background],
    ['light textSecondary on bg', light.textSecondary, light.background],
    ['light textTertiary on bg', light.textTertiary, light.background],
    ['light onAccent on accent', light.onAccent, light.accent],
    ['light success on bg', light.success, light.background],
    ['light warning on bg', light.warning, light.background],
    ['light danger on bg', light.danger, light.background],
    ['dark text on bg', dark.text, dark.background],
    ['dark textSecondary on bg', dark.textSecondary, dark.background],
    ['dark textTertiary on bg', dark.textTertiary, dark.background],
    ['dark onAccent on accent', dark.onAccent, dark.accent],
    ['dark success on surface', dark.success, dark.surface],
    ['dark warning on surface', dark.warning, dark.surface],
    ['dark danger on surface', dark.danger, dark.surface],
  ]) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `${label} contrast ${ratio.toFixed(2)}:1 is below 4.5:1`);
  }
});

test('Colors defaults to auraForest while preserving legacy palettes', () => {
  assert.deepEqual(Colors.light, THEME_PALETTES.auraForest.light);
  assert.deepEqual(Colors.dark, THEME_PALETTES.auraForest.dark);
  for (const key of [
    'auraForest',
    'irisCalm',
    'midnightSage',
    'oceanBlue',
    'lavenderFocus',
    'warmMinimal',
    'forestRetreat',
    'amoledBlack',
  ]) {
    assert.ok(THEME_PALETTES[key], `Missing palette ${key}`);
  }
});

test('Typography exposes tabular numerals helper', () => {
  assert.deepEqual(Typography.tabularNums.fontVariant, ['tabular-nums']);
});

test('Experience modes expose Calm, Playful, Professional, Minimal without breaking keys', () => {
  assert.equal(EXPERIENCE_MODES.comfort.name, 'Calm');
  assert.equal(EXPERIENCE_MODES.student.name, 'Playful');
  assert.equal(EXPERIENCE_MODES.professional.name, 'Professional');
  assert.equal(EXPERIENCE_MODES.minimal.name, 'Minimal');
});

test('Tab layout consolidates primary bar to 5 destinations and hides legacy tabs', () => {
  const layout = fs.readFileSync(new URL('../app/(tabs)/_layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /name="index".*title: 'Today'/);
  assert.match(layout, /name="tasks".*title: 'Plan'/);
  assert.match(layout, /name="timer".*title: 'Focus'/);
  assert.match(layout, /name="subjects".*title: 'Study'/);
  assert.match(layout, /name="growth".*title: 'Growth'/);
  assert.match(layout, /name="taskling"[\s\S]*hidden: true/);
  assert.match(layout, /name="community"[\s\S]*hidden: true/);
  assert.ok(fs.existsSync(new URL('../app/(tabs)/growth.tsx', import.meta.url)));
});

test('Voice narration respects mute, runtime unavailability, and custom providers', async () => {
  registerVoiceProvider(null);
  const muted = await speakCaption(WELCOME_NARRATION_SCRIPT, { muted: true });
  assert.equal(muted.spoke, false);
  assert.equal(muted.reason, 'muted');

  const noEngine = await speakCaption(WELCOME_NARRATION_SCRIPT);
  assert.equal(noEngine.spoke, false);
  assert.equal(noEngine.provider, 'none');

  let spoken = '';
  let stopped = false;
  registerVoiceProvider({
    id: 'custom',
    isAvailable: () => true,
    async speak(text) {
      spoken = text;
      return { spoke: true, provider: 'custom' };
    },
    stop() {
      stopped = true;
    },
  });
  const ok = await speakCaption(WELCOME_NARRATION_SCRIPT);
  assert.equal(ok.spoke, true);
  assert.equal(ok.provider, 'custom');
  assert.equal(spoken, WELCOME_NARRATION_SCRIPT);
  stopVoiceNarration();
  assert.equal(stopped, true);
  registerVoiceProvider(null);
});
