import test from 'node:test';
import assert from 'node:assert/strict';
import {workOptions,saveTask,creditSession,pinOutcome,recommendWork,addTemplate} from '../utils/workLedger.ts';
const owner='owner',day='2026-12-20';
const project={userId:owner,id:'proj_dev_100',name:'Backend',billableDefault:true,hourlyRate:10};
const task={id:'t',userId:owner,projectId:project.id,title:'Fix login',estimatedMinutes:25,actualMinutes:0,kanbanStatus:'todo',priority:'high'};
const empty={projects:[],workTasks:[],bigThree:[],timeEntries:[]};
const data=addTemplate(empty,owner,project,[task],'dev');
const session={id:'s',status:'completed',user_id:owner,end_time:'2026-12-20T12:00:00Z',duration_seconds:1500};
const link={owner,taskId:'t',projectId:project.id,day};
test('work picker excludes other accounts and archived project links',()=>{
 assert.deepEqual(workOptions(data,'other'),{projects:[],tasks:[]});
 assert.deepEqual(workOptions({...data,projects:[{...project,archived:true}]},owner),{projects:[],tasks:[]});
 assert.equal(workOptions(data,owner).tasks[0].subject_id,project.id);
 assert.throws(()=>saveTask(data,owner,{...task,projectId:'subject'}));
});
test('repeated template actions preserve one project and one starter task',()=>{
 assert.equal(addTemplate(data,owner,{...project,id:'proj_dev_101'},[{...task,projectId:'proj_dev_101'}],'dev'),data);
});
test('completed focus survives JSON round trip and updates pinned work once',()=>{
 const pinned=pinOutcome(data,owner,'t',day);
 const credited=creditSession(JSON.parse(JSON.stringify(pinned)),link,session);
 assert.equal(credited.workTasks[0].actualMinutes,25);
 assert.equal(credited.bigThree[0].actualMinutes,25);
 assert.equal(credited.timeEntries[0].projectId,project.id);
 assert.equal(credited.timeEntries[0].billable,false);
 assert.equal(creditSession({...pinned,billingEnabled:true},link,session).timeEntries[0].billable,true);
 assert.equal(creditSession(credited,link,session),credited);
 assert.equal(saveTask(credited,owner,{...task,kanbanStatus:'done'}).bigThree[0].completed,true);
});
test('invalid durations, mismatched owners and invalid task links never credit time',()=>{
 for(const duration_seconds of [null,NaN,-1,0,Infinity])assert.equal(creditSession(data,link,{...session,duration_seconds}),data);
 for(const patch of [{owner:'other'},{taskId:'missing'},{projectId:null}])assert.equal(creditSession(data,{...link,...patch},session),data);
});
test('recommendations respect priority, capacity, dismissal and blocked tasks',()=>{
 const d=saveTask(data,owner,{...task,id:'b',dueDate:day,priority:'low'});
 assert.equal(recommendWork(d,owner,day,25,[]).task.id,'b');
 assert.equal(recommendWork(d,owner,day,25,['b']).task.id,'t');
 assert.match(recommendWork(data,owner,day,15,[]).reason,/shorter/);
 assert.equal(recommendWork(saveTask(data,owner,{...task,kanbanStatus:'blocked'}),owner,day,25,[]),undefined);
});
test('prerequisites prevent early credit selection and dependency cycles',()=>{
 const child={...task,id:'child',dependsOn:['t']};
 const waiting=saveTask(data,owner,child);
 assert.deepEqual(workOptions(waiting,owner).tasks.map(t=>t.id),['t']);
 assert.throws(()=>saveTask(waiting,owner,{...task,dependsOn:['child']}));
 assert.throws(()=>saveTask(waiting,owner,{...child,kanbanStatus:'done'}));
 assert.throws(()=>saveTask(waiting,owner,{...child,milestoneId:'missing'}));
 const ready=saveTask(waiting,owner,{...task,kanbanStatus:'done'});
 assert.equal(workOptions(ready,owner).tasks[0].id,'child');
});
test('day preview preserves existing commitments and breaks without changing deadlines',async()=>{
 const {planWorkday}=await import('../utils/workLedger.ts');
 const d=saveTask(data,owner,{...task,id:'second'});
 const before=JSON.stringify(d);
 const minute=60000;
 const plan=planWorkday(d,owner,day,0,60*minute,25,[{start:20*minute,end:40*minute}]);
 assert.deepEqual(plan.map(p=>[p.start/minute,p.end/minute]),[[0,20],[40,60]]);
 const clear=planWorkday(d,owner,day,0,60*minute,25,[]);
 assert.equal(clear[1].start-clear[0].end,5*minute);
 assert.equal(JSON.stringify(d),before);
});
test('grade and degree context survive technology keywords, interests never grant access',async()=>{
 const {learningPath,rankInterest,checkRoomOrGroupAccess,classifyContentDomain}=await import('../utils/domainAccess.ts');
 const user={persona:'student',subtype:'school',jobRole:'software_developer'};
 assert.equal(learningPath('Class 10 CBSE Mathematics').grade,'10');
 assert.equal(classifyContentDomain('Grade 7 Python'),'school_k12');
 assert.equal(classifyContentDomain('BCA semester 2 Python'),'college_study');
 assert.equal(rankInterest(user,'Backend Python',['Python']).relevant,false);
 assert.equal(checkRoomOrGroupAccess({user,targetTitle:'Backend Python'}).allowed,false);
});
