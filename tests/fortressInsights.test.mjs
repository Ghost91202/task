import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,periodStart,localDay} from '../utils/fortressInsights.ts';
const now=new Date(2026,0,5,12);
const empty={sessions:[],tasks:[],commitments:[],history:null};
test('local period boundaries including Monday, month and year',()=>{
  assert.equal(localDay(periodStart('Week',now)), '2026-01-05');
  assert.equal(localDay(periodStart('Week',now,-1)), '2025-12-29');
  assert.equal(localDay(periodStart('Month',new Date(2024,2,31),-1)), '2024-02-01');
  assert.equal(localDay(periodStart('Year',now,-1)), '2025-01-01');
  assert.equal(summarize(empty,'Year',now,-2,30).days.size,366);
});
test('no score without evidence, no duplicate or future sessions, capped daily goal',()=>{
  assert.equal(summarize(empty,'Day',now,0,60).score,null);
  const s={id:'a',duration_seconds:7200,start_time:new Date(2026,0,5,7).toISOString()};
  const r=summarize({...empty,sessions:[s,s,{...s,id:'b',start_time:new Date(2026,0,5,15).toISOString()}]},'Day',now,0,60);
  assert.equal(r.count,1); assert.equal(r.score,100); assert.equal(r.recorded,0);
});
test('period logging, absent permission, incomplete commitments and missing days',()=>{
 const r=summarize({...empty,history:{'2026-01-05':{blocks:2,h9:2,seconds:30,requests:1}},
 commitments:[{started_at:now.toISOString(),completed:0}]},'Week',now,0,30);
 assert.equal(r.peak,9); assert.equal(r.granted,30);assert.equal(r.score,0);
 assert.equal(r.components[0].value,null);
});
test('midnight divides local dates and study, task and pass totals remain independent',()=>{
 const edge=new Date(2026,2,9,0,0,0);
 const yesterday=new Date(+edge-60000).toISOString();
 const data={...empty,sessions:[{id:'s',start_time:yesterday,duration_seconds:60}],
   tasks:[{due_at:yesterday,completed_at:edge.toISOString()}],
   history:{'2026-03-08':{requests:1,seconds:120},'2026-03-09':{requests:2,seconds:90}}};
 const last=summarize(data,'Day',edge,-1,1);
 const today=summarize(data,'Day',edge,0,1);
 assert.deepEqual([last.seconds,last.requests,last.granted,last.components[3].value],[60,1,120,0]);
 assert.deepEqual([today.seconds,today.requests,today.granted,today.score],[0,2,90,null]);
 assert.equal(summarize(data,'Week',edge,-1,1).days.size,7);
 assert.equal(summarize(data,'Month',edge,0,1).granted,210);
});
