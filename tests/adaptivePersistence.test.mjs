import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {creditSession,pinOutcome} from '../utils/workLedger.ts';

test('adaptive repository serializes writes, rereads disk, and isolates accounts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'work-test-'));
 const shim=`import {readFile,writeFile} from 'node:fs/promises';
 const path=key=>${JSON.stringify(dir)}+'/'+encodeURIComponent(key);
 export default {
   async getItem(key){try{return await readFile(path(key),'utf8')}catch(e){if(e.code==='ENOENT')return null;throw e}},
   async setItem(key,value){await writeFile(path(key),value)}
 };`;
 const hook=registerHooks({resolve(id,context,next){
   if(id==='@react-native-async-storage/async-storage')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(shim)};
   if(id.startsWith('../')&&!id.endsWith('.ts'))return next(id+'.ts',context);
   return next(id,context);
 }});
 try{
   const api=await import('../repositories/adaptiveRepository.ts');
   const userId='test',day='2026-12-20';
   const project={userId,id:'p',name:'App'};
   const task={userId,id:'t',projectId:'p',title:'Review',estimatedMinutes:25,actualMinutes:0,kanbanStatus:'todo'};
   await assert.rejects(api.upsertProject('other',project));
   await Promise.all([api.upsertProject(userId,project),api.upsertWorkTask(userId,task)]);
   await api.updateAdaptiveData(userId,d=>pinOutcome(d,userId,'t',day));
   const complete=d=>creditSession(d,{owner:userId,taskId:'t',projectId:'p',day},{id:'s',user_id:userId,status:'completed',end_time:'2026-12-20T12:00:00Z',duration_seconds:1500});
   await Promise.all([api.updateAdaptiveData(userId,complete),api.updateAdaptiveData(userId,complete)]);
   const fresh=await import('../repositories/adaptiveRepository.ts?restarted');
   const reread=await fresh.loadAdaptiveData(userId);
   assert.equal(reread.timeEntries.length,1);
   assert.equal(reread.workTasks[0].actualMinutes,25);
   assert.equal(reread.bigThree[0].actualMinutes,25);
   const updated=await fresh.toggleBigThreeItem(userId,reread.bigThree[0].id);
   assert.equal(updated.workTasks[0].kanbanStatus,'done');
   assert.deepEqual((await fresh.loadAdaptiveData('other')).workTasks,[]);
 } finally {hook.deregister();rmSync(dir,{recursive:true,force:true})}
});
