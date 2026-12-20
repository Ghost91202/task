import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

const reactNativeMockUrl = `data:text/javascript,${encodeURIComponent(`
export const Platform = { OS: 'android' };
`)}`;
const digitalWellbeingMockUrl = `data:text/javascript,${encodeURIComponent(`
export function updateWidgetSnapshot() {}
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-native') {
      return { url: reactNativeMockUrl, shortCircuit: true };
    }
    if (
      specifier.endsWith('/modules/digital-wellbeing') ||
      specifier === '../modules/digital-wellbeing'
    ) {
      return { url: digitalWellbeingMockUrl, shortCircuit: true };
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { applyHighContrast, EXPERIENCE_MODE_LIST, EXPERIENCE_MODES } = await import(
  '../theme/experienceModes.ts'
);
const { THEME_PALETTES } = await import('../theme/colors.ts');
const {
  AVATAR_LIST,
  AVATAR_PERSONAS,
  AVATAR_STATE_LABELS,
  computeBloomGrowthStage,
  getContextualPersonaGreeting,
  getTimeOfDayGreeting,
  resolveAvatarTransition,
  TAP_COOLDOWN_MS,
} = await import('../utils/avatarEngine.ts');
const { AGE_PROFILES, formatStreakCopy } = await import('../theme/ageProfiles.ts');
const { MOTION_PROFILES, LIST_STAGGER_MS } = await import('../theme/motion.ts');
const { STUDY_BUDDY_BOTS, getBotDeskSubtitle } = await import('../utils/studyBuddyBots.ts');
const { isLikelyTestJunkPost } = await import('../utils/communityModeration.ts');
const { serializeWidgetSnapshot } = await import('../utils/widgetSync.ts');

test('adaptive experience modes define student, professional, comfort, and minimal defaults', () => {
  assert.deepEqual(
    EXPERIENCE_MODE_LIST.map((m) => m.id),
    ['student', 'professional', 'comfort', 'minimal']
  );
  assert.equal(EXPERIENCE_MODES.comfort.defaultTextSize, 'large');
  assert.equal(EXPERIENCE_MODES.comfort.defaultHighContrast, true);
  assert.ok(EXPERIENCE_MODES.comfort.minTouchTarget >= 52);
  assert.equal(EXPERIENCE_MODES.minimal.defaultAvatarEnabled, false);
  assert.equal(EXPERIENCE_MODES.minimal.defaultReducedMotion, true);
  assert.equal(EXPERIENCE_MODES.professional.defaultDensity, 'compact');
  assert.equal(EXPERIENCE_MODES.student.showStreaks, true);
  assert.equal(EXPERIENCE_MODES.student.showExamShortcuts, true);
});

test('applyHighContrast boosts foreground and border contrast in light and dark modes', () => {
  const light = applyHighContrast(THEME_PALETTES.midnightSage.light, false);
  const dark = applyHighContrast(THEME_PALETTES.midnightSage.dark, true);
  assert.equal(light.text, '#091115');
  assert.equal(dark.text, '#FFFFFF');
  assert.notEqual(light.border, THEME_PALETTES.midnightSage.light.border);
  assert.notEqual(dark.border, THEME_PALETTES.midnightSage.dark.border);
});

test('avatar companion defines 6 personas and all 14 states', () => {
  assert.equal(AVATAR_LIST.length, 6);
  for (const id of ['zen', 'nova', 'mochi', 'atlas', 'bloom', 'pixel']) {
    assert.ok(AVATAR_PERSONAS[id]);
  }
  const states = Object.keys(AVATAR_STATE_LABELS);
  assert.equal(states.length, 14);
  for (const s of [
    'idle',
    'greeting',
    'thinking',
    'listening',
    'studying',
    'focusing',
    'sleeping',
    'celebrating',
    'encouraging',
    'reminding',
    'break_time',
    'loading',
    'offline',
    'error_recovery',
  ]) {
    assert.ok(states.includes(s));
  }
});

test('avatar FSM enforces quiet focus mode, cooldowns, and constructive non-guilt encouragement', () => {
  const base = {
    state: 'idle',
    lastInteractionMs: 0,
    stateEnteredMs: 0,
    isFocusActive: false,
    personaId: 'zen',
    hourOfDay: 10,
  };

  const tapDuringFocus = resolveAvatarTransition(
    { ...base, state: 'focusing', isFocusActive: true },
    { type: 'user_tapped', nowMs: 10_000 }
  );
  assert.equal(tapDuringFocus.shouldUpdate, false);
  assert.equal(tapDuringFocus.quiet, true);

  const rapidTap = resolveAvatarTransition(
    { ...base, lastInteractionMs: 10_000 },
    { type: 'user_tapped', nowMs: 10_000 + TAP_COOLDOWN_MS - 1 }
  );
  assert.equal(rapidTap.shouldUpdate, false);

  const done = resolveAvatarTransition(base, { type: 'focus_completed', nowMs: 20_000 });
  assert.equal(done.state, 'celebrating');

  const missed = resolveAvatarTransition(base, { type: 'goal_missed', nowMs: 30_000 });
  assert.equal(missed.state, 'encouraging');
  assert.doesNotMatch(missed.message.toLowerCase(), /fail|lazy|shame|bad|disappoint/);
});

test('widget snapshot serializes avatar, wellbeing, streak, and privacy fields safely', () => {
  const parsed = JSON.parse(
    serializeWidgetSnapshot({
      defaultFocusMinutes: 25,
      todayMinutes: 64.4,
      dailyGoalMinutes: 120,
      openTasksCount: 3,
      nextTaskTitle: 'Review organic chemistry notes',
      nextExamTitle: 'Finals',
      nextExamDaysLeft: 12,
      hidePrivateDetails: true,
      streakDays: 7,
      weeklyMinutes: 310,
      focusStatus: 'focusing',
      avatarId: 'nova',
      avatarName: 'Nova',
      avatarState: 'focusing',
      avatarMessage: 'Tracking your deep-work block.',
      screenTimeMinutes: 42,
      shieldStatus: 'Standard focus',
    })
  );
  assert.equal(parsed.todayMinutes, 64);
  assert.equal(parsed.streakDays, 7);
  assert.equal(parsed.weeklyMinutes, 310);
  assert.equal(parsed.focusStatus, 'focusing');
  assert.equal(parsed.avatarId, 'nova');
  assert.equal(parsed.screenTimeMinutes, 42);
  assert.equal(parsed.hidePrivateDetails, true);
});

test('plugin and Kotlin register all six native Android home screen widgets', () => {
  const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const plugin = source('plugins/withDigitalWellbeing.js');
  const kotlin = source(
    'modules/digital-wellbeing/android/src/main/java/expo/modules/digitalwellbeing/SevenAskWidgets.kt'
  );
  for (const name of [
    'QuickFocusWidgetProvider',
    'TodaysPlanWidgetProvider',
    'FocusProgressWidgetProvider',
    'ExamCountdownWidgetProvider',
    'AvatarCompanionWidgetProvider',
    'DigitalWellbeingWidgetProvider',
  ]) {
    assert.ok(plugin.includes(name), `plugin missing ${name}`);
    assert.ok(kotlin.includes(`class ${name}`), `kotlin missing ${name}`);
  }
});

test('time-of-day greetings always match device clock (fixes midnight Good morning bug)', () => {
  assert.equal(getTimeOfDayGreeting(0), 'Good night');
  assert.equal(getTimeOfDayGreeting(3), 'Good night');
  assert.equal(getTimeOfDayGreeting(8), 'Good morning');
  assert.equal(getTimeOfDayGreeting(14), 'Good afternoon');
  assert.equal(getTimeOfDayGreeting(19), 'Good evening');
  assert.equal(getTimeOfDayGreeting(22), 'Good night');

  const midnightBloom = getContextualPersonaGreeting('bloom', 0, 0);
  assert.match(midnightBloom, /^Good night\./);
  assert.doesNotMatch(midnightBloom, /Good morning/i);
  assert.match(midnightBloom, /Day 1 starts now/);

  for (const persona of AVATAR_LIST) {
    for (const line of persona.greetings) {
      assert.doesNotMatch(line, /good morning|good afternoon|good evening|good night/i);
    }
  }
});

test('Bloom growth stages progress seed -> sprout -> bud -> bloom from real streak & focus minutes', () => {
  assert.equal(computeBloomGrowthStage(0, 0).stage, 'seed');
  assert.equal(computeBloomGrowthStage(2, 80).stage, 'sprout'); // 60+80=140
  assert.equal(computeBloomGrowthStage(10, 200).stage, 'bud'); // 300+200=500
  assert.equal(computeBloomGrowthStage(20, 700).stage, 'bloom'); // 600+700=1300
});

test('age profiles enforce DPDP / Play Families child-safety defaults and warm streak copy', () => {
  assert.equal(AGE_PROFILES.junior.communityEnabled, false);
  assert.equal(AGE_PROFILES.junior.dmsEnabled, false);
  assert.equal(AGE_PROFILES.junior.publicLeaderboardEnabled, false);
  assert.equal(AGE_PROFILES.junior.adsEnabled, false);
  assert.equal(AGE_PROFILES.junior.behavioralTrackingEnabled, false);
  assert.equal(AGE_PROFILES.junior.parentLinkRequired, true);

  assert.equal(AGE_PROFILES.teen.communityEnabled, true);
  assert.equal(AGE_PROFILES.teen.publicFeedEnabled, false);
  assert.equal(AGE_PROFILES.teen.dmsEnabled, false);
  assert.equal(AGE_PROFILES.teen.publicLeaderboardEnabled, false);

  assert.equal(AGE_PROFILES.adult.communityEnabled, true);
  assert.equal(AGE_PROFILES.adult.dmsEnabled, true);
  assert.equal(formatStreakCopy(0), 'Day 1 starts now');
  assert.equal(formatStreakCopy(5), '5d streak');
});

test('silent study-buddy bots are explicitly labeled Bot with clock-aware desk lines', () => {
  assert.ok(STUDY_BUDDY_BOTS.length >= 3);
  for (const bot of STUDY_BUDDY_BOTS) {
    assert.equal(bot.roleLabel, 'Bot');
    assert.match(getBotDeskSubtitle(bot, 23), /night desk/i);
  }
  assert.deepEqual(MOTION_PROFILES.balanced.durations, {
    micro: 95,
    standard: 180,
    sheet: 260,
    celebration: 420,
  });
  assert.equal(LIST_STAGGER_MS, 40);
});

test('isLikelyTestJunkPost hides short gibberish test posts while keeping real study posts', () => {
  assert.equal(isLikelyTestJunkPost({ content: 'bn', post_type: 'study_tip', metadata: {} }), true);
  assert.equal(isLikelyTestJunkPost({ content: 'dmd', post_type: 'question', metadata: {} }), true);
  assert.equal(isLikelyTestJunkPost({ content: 'mnbmnbn', post_type: 'study_tip', metadata: {} }), true);
  assert.equal(
    isLikelyTestJunkPost({ content: 'Finished 2 Pomodoro rounds on Calculus today!', post_type: 'achievement', metadata: {} }),
    false
  );
  assert.equal(
    isLikelyTestJunkPost({ content: 'Poll', post_type: 'poll', metadata: { poll_options: ['Morning', 'Night'] } }),
    false
  );
});

test('profile opens from the stack and stays outside the swipe pager', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
  const layout = readFileSync(path.join(root, '(tabs)/_layout.tsx'), 'utf8');
  assert.doesNotMatch(layout, /name="profile"/);
  assert.match(layout, /tabBarPosition="bottom"/);
  assert.match(layout, /swipeEnabled: !skipMotion/);
  assert.match(readFileSync(path.join(root, 'profile/index.tsx'), 'utf8'), /export default function/);
  assert.match(layout, /<ElysiumTopBar/);
  assert.match(readFileSync(path.join(root, '../components/ui/ElysiumTopBar.tsx'), 'utf8'), /router\.push\(['"]\/profile['"]/);
});
