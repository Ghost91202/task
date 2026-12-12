import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { transferGuestProgress } from '../database/guestProgress.ts';

test('guest import keeps IDs, deduplicates only matching destination events, and tolerates retries', async () => {
  const db = new DatabaseSync(':memory:');
  const keys = {
    local_habit_completions: ['habit_id', 'completed_date'],
    local_xp_events: ['source_key'],
    local_user_achievements: ['achievement_id'],
  };
  try {
    for (const [table, columns] of Object.entries(keys)) {
      db.exec(`CREATE TABLE ${table}(id TEXT PRIMARY KEY, user_id TEXT NOT NULL,
        ${columns.map(k => k + ' TEXT NOT NULL').join(',')}, UNIQUE(user_id,${columns.join(',')}))`);
      const add = db.prepare(`INSERT INTO ${table} VALUES (${['?', '?', ...columns.map(() => '?')].join(',')})`);
      for (const [id, owner, event] of [
        ['new', 'guest_user', 'first'], ['duplicate', 'guest_user', 'second'],
        ['existing', 'member', 'second'], ['unrelated', 'other', 'first'],
      ]) add.run(id, owner, ...columns.map(() => event));
    }
    const tx = {runAsync: async (query, owner) => db.prepare(query).run(owner)};
    await transferGuestProgress(tx, 'member');
    await transferGuestProgress(tx, 'member');
    for (const table of Object.keys(keys)) {
      assert.deepEqual(db.prepare(`SELECT id,user_id FROM ${table} ORDER BY id`).all().map(Object.values),
        [['existing', 'member'], ['new', 'member'], ['unrelated', 'other']]);
    }
  } finally {
    db.close();
  }
});
