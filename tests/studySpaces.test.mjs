import test from 'node:test';
import assert from 'node:assert/strict';
import {emptySpaces,pruneSpaces,spaceStats} from '../utils/studySpaces.ts';
test('retention removes expired labels without removing sessions or touching other owners',()=>{
  const data=emptySpaces();
  data.sessions.a={label:'Home',time:1};
  assert.deepEqual(pruneSpaces(data,91*86400000).sessions,{});
  assert.ok(data.sessions.a);
  assert.deepEqual(emptySpaces().sessions,{});
});
test('only unique completed tagged focus sessions contribute to space comparisons',()=>{
  const d=emptySpaces();
  d.sessions.a=d.sessions.b={label:'Library',time:1};
  const s={id:'a',status:'completed',session_type:'focus',duration_seconds:90,start_time:'2026-12-19T12:15:00'};
  const [r]=spaceStats(d,[s,s,{...s,id:'b',session_type:'break'},{...s,id:'c'}],[{session_id:'a'},{session_id:'c'}]);
  assert.deepEqual([r.seconds,r.count,r.hours[12],r.interruptions],[90,1,1,1]);
});
