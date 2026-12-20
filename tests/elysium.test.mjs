import assert from 'node:assert/strict';
import test from 'node:test';
import { planQueue } from '../utils/planQueue.ts';

const today = '2026-12-20';
const tomorrow = '2026-12-21';
const tasks = [
  {id:'later',due_at:tomorrow+'T12:00:00',priority:1},
  {id:'late',due_at:'2026-12-19T23:55:00',priority:2},
  {id:'open',priority:3},
  {id:'block',scheduled_start:today+'T09:00:00',due_at:tomorrow+'T14:00:00',priority:1},
  {id:'child',parent_task_id:'open'},
  {id:'done',completed_at:today},
];
const ids = (view, date=today) => planQueue(tasks,view,today,date).map(t=>t.id);
test('Plan groups local dates, overdue items and unscheduled work without duplicating subtasks',()=>{
  assert.deepEqual(ids('Today'),['block','late','open']);
  assert.deepEqual(ids('Today',tomorrow),['later']);
  assert.deepEqual(ids('Upcoming'),['later']);
});
test('Blocks require a scheduled start on the chosen day',()=>{
  assert.deepEqual(ids('Blocks'),['block']);
  assert.deepEqual(ids('Blocks',tomorrow),[]);
});
