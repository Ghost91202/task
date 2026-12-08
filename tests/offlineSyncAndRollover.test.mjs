import assert from 'node:assert/strict';
import test from 'node:test';
import {
  toLocalDateKey,
  getCurrentLocalDate,
  getLocalDayBoundsUTC,
  getYesterdayLocalDate,
  isSameLocalDay,
} from '../utils/dateUtils.ts';

test('getLocalDayBoundsUTC accurately computes 24-hour UTC window for local day in UTC+5:30', () => {
  const bounds = getLocalDayBoundsUTC('2026-11-07', 'Asia/Kolkata');
  
  // 00:00:00 IST on Nov 7 is 18:30:00 UTC on Nov 6
  // 23:59:59.999 IST on Nov 7 is 18:29:59.999 UTC on Nov 7
  const startObj = new Date(bounds.startUTC);
  const endObj = new Date(bounds.endUTC);
  
  assert.ok(bounds.endMs > bounds.startMs);
  const durationHours = (bounds.endMs - bounds.startMs + 1) / (1000 * 3600);
  assert.equal(Math.round(durationHours), 24);

  // When formatted back into IST, start and end must belong strictly to Nov 7
  assert.equal(toLocalDateKey(startObj, 'Asia/Kolkata'), '2026-11-07');
  assert.equal(toLocalDateKey(endObj, 'Asia/Kolkata'), '2026-11-07');
});

test('Session timestamp just after local midnight belongs to today, not yesterday', () => {
  // Session at 00:15 AM IST on Nov 7 (18:45 UTC Nov 6)
  const sessionStart = '2026-11-06T18:45:00.000Z';
  const bounds = getLocalDayBoundsUTC('2026-11-07', 'Asia/Kolkata');
  
  const sessionTime = new Date(sessionStart).getTime();
  assert.ok(sessionTime >= bounds.startMs && sessionTime <= bounds.endMs);
  assert.equal(toLocalDateKey(sessionStart, 'Asia/Kolkata'), '2026-11-07');
});

test('Session timestamp just before local midnight belongs to yesterday, not today', () => {
  // Session at 23:45 PM IST on Nov 6 (18:15 UTC Nov 6)
  const sessionStart = '2026-11-06T18:15:00.000Z';
  const boundsToday = getLocalDayBoundsUTC('2026-11-07', 'Asia/Kolkata');
  
  const sessionTime = new Date(sessionStart).getTime();
  assert.ok(sessionTime < boundsToday.startMs);
  assert.equal(toLocalDateKey(sessionStart, 'Asia/Kolkata'), '2026-11-06');
});

test('getYesterdayLocalDate accurately yields previous calendar day string', () => {
  const today = getCurrentLocalDate('UTC');
  const yesterday = getYesterdayLocalDate('UTC');
  
  const [tY, tM, tD] = today.split('-').map(Number);
  const [yY, yM, yD] = yesterday.split('-').map(Number);
  
  const todayMs = Date.UTC(tY, tM - 1, tD);
  const yesterdayMs = Date.UTC(yY, yM - 1, yD);
  
  assert.equal(todayMs - yesterdayMs, 24 * 3600 * 1000);
});
