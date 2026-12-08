import assert from 'node:assert/strict';
import test from 'node:test';
import {
  toLocalDateKey,
  getCurrentLocalDate,
  getLocalDayBoundsUTC,
  isSameLocalDay,
  getLastNDaysLocal,
  getLocalWeekDates,
} from '../utils/dateUtils.ts';

test('toLocalDateKey formats UTC timestamp to correct local date in Asia/Kolkata (UTC+5:30)', () => {
  // 2026-11-06 at 19:00:00 UTC is 2026-11-07 at 00:30:00 IST
  const timestamp = '2026-11-06T19:00:00.000Z';
  const kolkataDate = toLocalDateKey(timestamp, 'Asia/Kolkata');
  assert.equal(kolkataDate, '2026-11-07');

  // In New York (UTC-5), that same timestamp is 2026-11-06 at 14:00:00 EST
  const newYorkDate = toLocalDateKey(timestamp, 'America/New_York');
  assert.equal(newYorkDate, '2026-11-06');
});

test('isSameLocalDay compares local calendar dates correctly across timezones', () => {
  // Session 1: Nov 6 at 19:30 UTC (Nov 7 01:00 in India, Nov 6 14:30 in NY)
  // Session 2: Nov 7 at 14:30 UTC (Nov 7 20:00 in India, Nov 7 09:30 in NY)
  const s1 = '2026-11-06T19:30:00.000Z';
  const s2 = '2026-11-07T14:30:00.000Z';

  assert.equal(isSameLocalDay(s1, s2, 'Asia/Kolkata'), true);
  assert.equal(isSameLocalDay(s1, s2, 'America/New_York'), false);
});

test('getLastNDaysLocal returns correct sequence of N days ending today', () => {
  const base = new Date('2026-11-07T12:00:00Z');
  const days = getLastNDaysLocal(7, base, 'UTC');
  assert.equal(days.length, 7);
  assert.equal(days[6], '2026-11-07');
  assert.equal(days[0], '2026-11-01');
});

test('getLocalWeekDates returns 7 days of the Monday-Sunday week', () => {
  // 2026-11-07 is a Saturday
  const saturday = new Date('2026-11-07T12:00:00Z');
  const week = getLocalWeekDates(saturday, 'UTC');
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-11-02'); // Monday
  assert.equal(week[5], '2026-11-07'); // Saturday
  assert.equal(week[6], '2026-11-08'); // Sunday
});
