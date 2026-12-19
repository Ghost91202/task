import test from 'node:test';
import assert from 'node:assert/strict';
import {activity,listenForActivity,screenGroup,reaction} from '../utils/companionEvents.ts';

test('screen learning excludes private routes and never retains dynamic IDs',()=>{
  assert.equal(screenGroup('/messages/private-id'),null);
  assert.equal(screenGroup('/auth/login'),null);
  assert.equal(screenGroup('/journal/editor/private-id'),'journal');
  assert.equal(screenGroup('/rooms/id/chat'),'rooms');
});
test('events carry stable IDs, measured minutes and no content, then unsubscribe',()=>{
  const seen=[];
  const fail=listenForActivity(()=>{throw new Error('optional observer')});
  const off=listenForActivity((owner,event)=>seen.push([owner,event]));
  activity('owner','FOCUS_COMPLETED','s1',12);
  activity('','TASK_CREATED','t1');
  off();fail();
  activity('owner','HABIT_COMPLETED','h1');
  assert.deepEqual(seen,[['owner',{type:'FOCUS_COMPLETED',id:'FOCUS_COMPLETED_s1',durationMinutes:12}]]);
  assert.equal(reaction.FOCUS_COMPLETED,'celebrating');
});
