import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const repoRoot = path.resolve(import.meta.dirname, '..');

const {
  REACTION_LEVELS,
  mapTapCountToReactionLevel,
  createMultiTapRecognizer,
} = await import(pathToFileURL(path.join(repoRoot, 'utils/reactionLevels.ts')).href);

const {
  BROWSING_PURPOSES,
  inferTaskEnergyLevel,
  shouldShowBrowsingReminder,
} = await import(pathToFileURL(path.join(repoRoot, 'utils/intentionalBrowsing.ts')).href);

test('mapTapCountToReactionLevel maps 2/3/4/5+ taps to distinct Reaction Levels', () => {
  assert.equal(mapTapCountToReactionLevel(1), null);
  assert.equal(mapTapCountToReactionLevel(2), 2);
  assert.equal(mapTapCountToReactionLevel(3), 3);
  assert.equal(mapTapCountToReactionLevel(4), 4);
  assert.equal(mapTapCountToReactionLevel(5), 5);
  assert.equal(mapTapCountToReactionLevel(8), 5);
  assert.equal(REACTION_LEVELS[2].label, 'Like');
  assert.equal(REACTION_LEVELS[3].label, 'Excited');
  assert.equal(REACTION_LEVELS[4].label, 'Super Support');
  assert.equal(REACTION_LEVELS[5].label, 'Mind Blown');
});

test('createMultiTapRecognizer resolves triple and five taps without premature double-tap', async () => {
  const resolved = [];
  const rec = createMultiTapRecognizer({
    windowMs: 150,
    onResolve: (level, count) => resolved.push({ level, count }),
  });

  // Triple tap should fire ONCE with level 3 (never level 2)
  rec.registerTap();
  rec.registerTap();
  rec.registerTap();
  await new Promise((r) => setTimeout(r, 190));
  assert.deepEqual(resolved, [{ level: 3, count: 3 }]);

  // Five taps should fire ONCE with level 5
  rec.registerTap();
  rec.registerTap();
  rec.registerTap();
  rec.registerTap();
  rec.registerTap();
  await new Promise((r) => setTimeout(r, 190));
  assert.deepEqual(resolved, [
    { level: 3, count: 3 },
    { level: 5, count: 5 },
  ]);
});

test('intentionalBrowsing classifies task energy levels and suppresses reminders during focus', () => {
  assert.ok(BROWSING_PURPOSES.length >= 5);
  assert.equal(inferTaskEnergyLevel({ priority: 1, estimated_minutes: 25 }), 'deep');
  assert.equal(inferTaskEnergyLevel({ priority: 2, estimated_minutes: 50 }), 'deep');
  assert.equal(inferTaskEnergyLevel({ priority: 3, estimated_minutes: 10 }), 'low');
  assert.equal(inferTaskEnergyLevel({ priority: 2, estimated_minutes: 25 }), 'medium');

  assert.equal(
    shouldShowBrowsingReminder({
      activeBrowsingSeconds: 900,
      limitMinutes: 10,
      dismissedLimitMinutes: null,
      focusSessionRunning: true,
    }),
    false
  );
  assert.equal(
    shouldShowBrowsingReminder({
      activeBrowsingSeconds: 610,
      limitMinutes: 10,
      dismissedLimitMinutes: null,
      focusSessionRunning: false,
    }),
    true
  );
});

test('Supabase migrations restore profile self-edit grants safely and harden study challenges', () => {
  const profileSql = readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261219000100_fix_profiles_update_grants.sql'),
    'utf8'
  );
  assert.match(profileSql, /'display_name'/);
  assert.match(profileSql, /'avatar_url'/);
  assert.match(profileSql, /ENABLE ROW LEVEL SECURITY/);
  assert.doesNotMatch(profileSql, /'subscription_tier'/);
  assert.doesNotMatch(profileSql, /'username_changed_at'/);

  const challengeSql = readFileSync(
    path.join(repoRoot, 'supabase/migrations/20261219000200_upgrade_challenges_reactions_comments.sql'),
    'utf8'
  );
  assert.match(challengeSql, /REVOKE UPDATE ON public\.study_challenge_participants/);
  assert.match(challengeSql, /CREATE TRIGGER focus_sessions_sync_study_challenges/);
  assert.match(challengeSql, /CREATE TABLE IF NOT EXISTS public\.post_reaction_levels/);
  assert.match(challengeSql, /is_helpful_answer/);
});
