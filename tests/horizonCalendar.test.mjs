import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  freshSchedule,
  validate,
  span,
  decodeSchedule,
  encodeSchedule,
  shift,
  activeOn,
  nextDay,
  distribute,
  origins,
  replaceBlock,
  sumPlan,
  itemDays,
  occurs,
  checkBlock,
} from '../utils/horizon.ts';
const start = '2028-01-31';
const rule = (opts = {}) => ({
  ...freshSchedule(start),
  kind: 'repeat',
  end: '',
  ...opts,
});
test('Calendar counters survive leap days, DST and ISO year boundaries', () => {
  assert.equal(span('weekly', '2021-01-01').period, '2020-W53');
  assert.equal(span('monthly', '2028-02-01').end, '2028-02-29');
  assert.equal(span('quarterly', '2027-12-31').end, '2027-12-31');
  assert.equal(shift('2026-03-08', 1), '2026-03-09');
  assert.equal(shift('2026-12-31', 1), '2027-01-01');
});
test('Monthly and annual repeats keep original anchor and count', () => {
  const s = rule({ frequency: 'monthly', count: 3 });
  assert.equal(nextDay(s, '2028-02-01'), '2028-02-29');
  assert.equal(nextDay(s, '2028-03-01'), '2028-03-31');
  assert.equal(nextDay(s, '2028-04-01'), undefined);
  assert.equal(
    nextDay(rule({ frequency: 'yearly', start: '2028-02-29' }), '2032-01-01'),
    '2032-02-29',
  );
});
test('Custom recurrence and moved occurrence persist without duplicating original', () => {
  const s = rule({
    frequency: 'custom',
    weekdays: [1, 3],
    every: 2,
    count: 3,
    exceptions: { [start]: { state: 'move', to: '2028-02-01' } },
  });
  const r = decodeSchedule(encodeSchedule(s));
  assert.deepEqual(r, s);
  assert.deepEqual(origins(r, '2028-02-01'), [start]);
  assert.equal(activeOn(r, start), false);
  assert.equal(occurs(r, '2028-02-07'), false);
  assert.equal(occurs(r, '2028-02-14'), true);
  assert.equal(occurs(r, '2028-02-16'), false);
  assert.equal(activeOn({ ...s, paused: true }, '2028-02-14'), false);
});
test('Specific dates, open deadlines, invalid schedules and legacy rows', () => {
  const s = rule({ kind: 'dates', dates: [start, '2029-01-01'] });
  assert.equal(nextDay(s, shift(start, 1)), '2029-01-01');
  assert.equal(activeOn(rule({ kind: 'flexible' }), '2032-03-31'), true);
  for (const raw of ['hz1:{', 'FREQ=DAILY', null, 'hz1:{}'])
    assert.equal(decodeSchedule(raw), undefined);
  assert.throws(() => validate(rule({ every: 0 })));
  assert.throws(() => validate(rule({ end: '2028-02-30' })));
  assert.throws(() => validate(rule({ time: '24:00' })));
});
test('Distribution previews preserve inputs, avoid exams and surface shortfall', () => {
  const s = rule({
    kind: 'range',
    end: shift(start, 19),
    total: 1800,
    minimum: 15,
    target: 60,
  });
  const before = JSON.stringify(s);
  const busy = [{ id: 'exam', day: start, at: 540, minutes: 80 }];
  const p = distribute(s, start, busy);
  assert.equal(p.blocks[0].at, 620);
  assert.equal(p.blocks.length, 20);
  assert.equal(p.remaining, 600);
  assert.equal(JSON.stringify(s), before);
  assert.equal(
    distribute({ ...s, strategy: 'manual' }, start, []).blocks.length,
    0,
  );
  assert.equal(
    distribute({ ...s, strategy: 'available' }, start, busy).blocks[0].day,
    shift(start, 1),
  );
  assert.equal(distribute(rule({ count: 2 }), start, []).remaining, 0);
  assert.throws(() => checkBlock({ ...busy[0], at: 1430 }, []));
});
test('Locked and completed work survives rescheduling, collisions rejected', () => {
  const blocks = ['a', 'b', 'c'].map((id, i) => ({
    id,
    day: start,
    at: 540 + i * 60,
    minutes: 60,
    locked: i === 0,
    done: i === 1,
  }));
  const s = rule({ blocks });
  for (const id of ['a', 'b'])
    assert.throws(() => replaceBlock(s, id, shift(start, 1), 540, []));
  assert.throws(() => replaceBlock(s, 'c', start, 565, []));
  const updated = replaceBlock(s, 'c', shift(start, 1), 540, []);
  assert.equal(updated.blocks[2].day, shift(start, 1));
  assert.deepEqual(updated.blocks.slice(0, 2), blocks.slice(0, 2));
  assert.equal(s.blocks[2].day, start);
});
test('Multi-year tasks count once per ancestor and focus stays independent', () => {
  const item = {
    id: 'one',
    goal: 'day',
    actual: 90,
    done: false,
    rule: rule({ kind: 'range', end: '2031-01-01' }),
  };
  assert.equal(itemDays(item, '2028-01-01', '2028-12-31').size, 336);
  assert.deepEqual(
    sumPlan(
      'year',
      [
        { id: 'day', parent_goal_id: 'week' },
        { id: 'week', parent_goal_id: 'year' },
      ],
      [item, item],
    ),
    { count: 1, completed: 0, minutes: 90 },
  );
});
test('SQLite additive indexes preserve legacy task and goal on repeat migration', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(
      "CREATE TABLE local_study_tasks(user_id,goal_id,recurrence_rule); CREATE TABLE local_long_term_goals(user_id,category,period_key,parent_goal_id); INSERT INTO local_study_tasks VALUES('owner','g','old'); INSERT INTO local_long_term_goals VALUES('owner','study','2026',null)",
    );
    const sql = readFileSync('database/localDb.ts', 'utf8').match(
      /CREATE INDEX IF NOT EXISTS idx_horizon_[^;]+;/g,
    );
    assert.equal(sql.length, 3);
    for (let i = 0; i < 2; i++) db.exec(sql.join('\n'));
    assert.equal(
      db.prepare('select recurrence_rule from local_study_tasks').get()
        .recurrence_rule,
      'old',
    );
    assert.equal(
      db.prepare('select period_key from local_long_term_goals').get()
        .period_key,
      '2026',
    );
  } finally {
    db.close();
  }
});
