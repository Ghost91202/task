import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeUsername,
  validateUsernameFormat,
  RESERVED_USERNAMES,
} from '../utils/usernameUtils.ts';
import {
  getCountryCoords,
  projectOrthographic,
} from '../utils/worldGlobeMath.ts';
import {
  isWithinQuietWindow,
  evaluateSocialAlertSuppression,
} from '../utils/socialNotifications.ts';
import {
  fetchWithCache,
  invalidateCachePrefix,
  clearAccountCache,
} from '../utils/queryCache.ts';
import {
  computeGoalRollup,
  getPeriodKeysForDate,
} from '../utils/plannerHierarchy.ts';
import {
  formatDueStatus,
  formatHumanDate,
  formatMinutes,
  formatWeekRangeLabel,
  stripMarkdownPreview,
  toWholeFocusMinutes,
} from '../utils/timeUtils.ts';

test('normalizeUsername strips @ prefix and lowercases input', () => {
  assert.equal(normalizeUsername('  @@Karan.Codes '), 'karan.codes');
});

test('validateUsernameFormat enforces length, characters, periods, and reserved names', () => {
  assert.equal(validateUsernameFormat('ab').valid, false);
  assert.equal(validateUsernameFormat('a'.repeat(25)).valid, false);
  assert.equal(validateUsernameFormat('karan codes').valid, false);
  assert.equal(validateUsernameFormat('.karan').valid, false);
  assert.equal(validateUsernameFormat('karan.').valid, false);
  assert.equal(validateUsernameFormat('karan..codes').valid, false);
  assert.equal(validateUsernameFormat('admin').valid, false);
  assert.equal(RESERVED_USERNAMES.has('community'), true);

  const ok = validateUsernameFormat('@Karan.Codes_9');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'karan.codes_9');
  assert.equal(ok.reason, null);
});

test('worldGlobeMath resolves known and unknown countries and projects front/back hemispheres', () => {
  const india = getCountryCoords('India');
  assert.ok(india.lat > 10 && india.lon > 70);

  const custom = getCountryCoords('Atlantis');
  assert.ok(custom.lat >= -35 && custom.lat <= 55);

  const front = projectOrthographic({ lat: 20, lon: 78 }, 78, 20, 132, 132, 100);
  assert.equal(front.visible, true);
  assert.ok(Math.abs(front.x - 132) < 1 && Math.abs(front.y - 132) < 1);

  const back = projectOrthographic({ lat: 20, lon: -102 }, 78, 20, 132, 132, 100);
  assert.equal(back.visible, false);
});

test('socialNotifications detects overnight quiet windows and Offline Focus suppression', () => {
  const lateNight = new Date('2026-12-09T23:30:00');
  const afternoon = new Date('2026-12-09T14:00:00');

  assert.equal(isWithinQuietWindow(lateNight, true, '22:00', '07:00'), true);
  assert.equal(isWithinQuietWindow(afternoon, true, '22:00', '07:00'), false);
  assert.equal(isWithinQuietWindow(lateNight, false, '22:00', '07:00'), false);

  const offlineBlocked = evaluateSocialAlertSuppression({
    now: afternoon,
    notificationsEnabled: true,
    socialCategoryEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    offlineFocusActive: true,
  });
  assert.equal(offlineBlocked.suppressed, true);

  const allowed = evaluateSocialAlertSuppression({
    now: afternoon,
    notificationsEnabled: true,
    socialCategoryEnabled: true,
    quietHoursEnabled: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    offlineFocusActive: false,
  });
  assert.equal(allowed.suppressed, false);
});

test('queryCache deduplicates concurrent requests, serves fresh cache, and isolates accounts', async () => {
  clearAccountCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return { items: [calls] };
  };

  const [a, b] = await Promise.all([
    fetchWithCache({ userId: 'u1', namespace: 'feed', staleTimeMs: 60_000, fetcher }),
    fetchWithCache({ userId: 'u1', namespace: 'feed', staleTimeMs: 60_000, fetcher }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a.data, { items: [1] });
  assert.deepEqual(b.data, { items: [1] });

  const cached = await fetchWithCache({ userId: 'u1', namespace: 'feed', staleTimeMs: 60_000, fetcher });
  assert.equal(cached.fromCache, true);
  assert.equal(calls, 1);

  const otherUser = await fetchWithCache({ userId: 'u2', namespace: 'feed', staleTimeMs: 60_000, fetcher });
  assert.equal(otherUser.fromCache, false);
  assert.equal(calls, 2);

  invalidateCachePrefix('u1', 'feed');
  const reloaded = await fetchWithCache({ userId: 'u1', namespace: 'feed', staleTimeMs: 60_000, fetcher });
  assert.equal(reloaded.fromCache, false);
  assert.equal(calls, 3);

  clearAccountCache('u1');
  clearAccountCache('u2');
});

test('plannerHierarchy rolls up child goal tasks and focus minutes cleanly', () => {
  const keys = getPeriodKeysForDate(new Date('2026-12-09T12:00:00'));
  assert.equal(keys.year, '2026');
  assert.equal(keys.quarter, '2026-Q4');
  assert.equal(keys.month, '2026-12');

  const annual = {
    id: 'g-annual',
    user_id: 'u1',
    parent_goal_id: null,
    level: 'annual',
    title: 'Full Stack Prep',
    description: null,
    category: 'study',
    subject_id: null,
    period_key: '2026',
    target_minutes: 120,
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
  const monthly = {
    ...annual,
    id: 'g-month',
    parent_goal_id: 'g-annual',
    level: 'monthly',
    title: 'React Native',
    period_key: '2026-12',
    target_minutes: 60,
  };
  const tasks = [
    {
      id: 't1',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: null,
      goal_id: 'g-month',
      title: 'Auth screens',
      details: null,
      due_at: null,
      priority: 2,
      estimated_minutes: 45,
      completed_at: '2026-12-09T10:00:00Z',
      sort_order: 0,
      created_at: '2026-12-09T09:00:00Z',
      updated_at: '2026-12-09T10:00:00Z',
    },
    {
      id: 't2',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: null,
      goal_id: 'g-month',
      title: 'Navigation polish',
      details: null,
      due_at: null,
      priority: 2,
      estimated_minutes: 45,
      completed_at: null,
      sort_order: 1,
      created_at: '2026-12-09T09:00:00Z',
      updated_at: '2026-12-09T09:00:00Z',
    },
  ];
  const sessions = [
    {
      id: 's1',
      user_id: 'u1',
      subject_id: null,
      task_id: 't1',
      start_time: '2026-12-09T09:00:00Z',
      end_time: '2026-12-09T10:00:00Z',
      duration_seconds: 3600,
      status: 'completed',
      session_type: 'focus',
      focus_mode: 'pomodoro',
      productivity_rating: null,
      notes: null,
      created_at: '2026-12-09T10:00:00Z',
      synced: 1,
    },
  ];

  const annualStats = computeGoalRollup(annual, [annual, monthly], tasks, sessions);
  assert.equal(annualStats.totalTasks, 2);
  assert.equal(annualStats.completedTasks, 1);
  assert.equal(annualStats.focusedMinutes, 60);
  // 50% tasks done (0.5) & 60/120 target min (0.5) -> 0.5
  assert.ok(Math.abs(annualStats.progressRatio - 0.5) < 0.001);
});

test('Phase 1 date, focus duration, and journal markdown preview helpers format cleanly', () => {
  assert.equal(toWholeFocusMinutes(119), 1);
  assert.equal(toWholeFocusMinutes(120), 2);
  assert.equal(formatMinutes(45), '45m');
  assert.equal(formatMinutes(90), '1h 30m');

  assert.equal(formatHumanDate('2026-12-12'), 'Sat, 12 Dec');
  const nowRef = new Date('2026-12-12T12:00:00');
  assert.equal(formatDueStatus('2026-12-09', nowRef), 'Overdue since Wed');
  assert.equal(formatDueStatus('2026-12-12', nowRef), 'Due today');
  assert.equal(formatWeekRangeLabel('2026-12-12'), '7–13 Dec');
  assert.equal(
    stripMarkdownPreview('# Heading\n- [x] Done **bold** and _italic_'),
    'Heading Done bold and italic'
  );
});

test('a response issued before sign-out cannot repopulate a cleared account cache', async () => {
  const options = { userId: 'cache-race', namespace: 'profile', staleTimeMs: 60000 };
  let finish;
  const old = fetchWithCache({ ...options, fetcher: () => new Promise(resolve => { finish = resolve; }) });
  clearAccountCache(options.userId);
  finish('old profile');
  await old;
  const current = await fetchWithCache({ ...options, fetcher: async () => 'current profile' });
  assert.equal(current.data, 'current profile');
});
