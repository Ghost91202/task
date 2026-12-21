import type { AdaptiveWorkspaceData as Data } from '../repositories/adaptiveRepository';
import type { ProfessionalTaskItem as Task } from '../types/roleIntelligence';
import type { FocusSession } from '../types';

export function saveTask(data:Data, owner:string, task:Task):Data {
  if(task.userId!==owner || !task.title.trim() || !Number.isFinite(task.estimatedMinutes) || task.estimatedMinutes<=0)
    throw Error('Check the task owner, title and estimate.');
  if(task.projectId && !data.projects.some(p=>p.id===task.projectId && p.userId===owner))
    throw Error('Select a project in this workspace.');
  if(task.dueDate && (!/^\d{4}-\d\d-\d\d$/.test(task.dueDate) || !Number.isFinite(Date.parse(task.dueDate)) || new Date(task.dueDate).toISOString().slice(0,10)!==task.dueDate))
    throw Error('Enter a valid date in YYYY-MM-DD format.');
  if(task.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.dueTime)) throw Error('Enter time as HH:mm.');
  const tasks=new Map(data.workTasks.filter(t=>t.userId===owner).map(t=>[t.id,t]));
  const queue=[...(task.dependsOn??[]),...(task.parentTaskId?[task.parentTaskId]:[])];
  const seen=new Set<string>();
  while(queue.length){
    const id=queue.pop();
    if(!id||seen.has(id))continue;
    if(id===task.id)throw Error('A task cannot depend on itself.');
    const other=tasks.get(id);
    if(!other || other.projectId!==task.projectId) throw Error('Select related tasks in the same project.');
    seen.add(id);
    queue.push(...(other.dependsOn??[]));
    if(other.parentTaskId)queue.push(other.parentTaskId);
  }
  if(task.milestoneId&&!data.projects.find(p=>p.id===task.projectId)?.milestones.some(m=>m.id===task.milestoneId))
    throw Error('Choose a milestone from the selected project.');
  if(task.kanbanStatus==='done' && task.dependsOn?.some(id=>tasks.get(id)?.kanbanStatus!=='done'))
    throw Error('Complete prerequisites first.');
  const prior=data.workTasks.find(t=>t.id===task.id);
  if(prior && prior.userId!==owner) throw Error('Wrong account.');
  if(prior && prior.projectId!==task.projectId && data.workTasks.some(t=>t.parentTaskId===task.id||t.dependsOn?.includes(task.id)))
    throw Error('Unlink related tasks before moving projects.');
  const saved={...task,actualMinutes:prior?.actualMinutes ?? task.actualMinutes};
  return {...data,workTasks:[saved,...data.workTasks.filter(t=>t.id!==task.id)],
    bigThree:data.bigThree.map(b=>b.linkedTaskId!==task.id?b:{...b,title:task.title,projectId:task.projectId,
      estimatedMinutes:task.estimatedMinutes,completed:task.kanbanStatus==='done',updatedAt:task.updatedAt})};
}

export function pinOutcome(data:Data,owner:string,id:string,date:string):Data {
  const task=data.workTasks.find(t=>t.id===id && t.userId===owner && !t.archived);
  if(!task) throw Error('Task unavailable.');
  const today=data.bigThree.filter(b=>b.date===date).sort((a,b)=>a.rank-b.rank);
  const rest=data.bigThree.filter(b=>b.date!==date);
  if(today.some(b=>b.linkedTaskId===id)) return {...data,bigThree:[...rest,...today.filter(b=>b.linkedTaskId!==id).map((b,i)=>({...b,rank:(i+1) as 1|2|3}))]};
  if(today.length>=3) throw Error('Remove one of today’s three priorities first.');
  return {...data,bigThree:[...data.bigThree,{userId:owner,id:date+'_'+id,date,rank:(today.length+1) as 1|2|3,
    linkedTaskId:id,title:task.title,estimatedMinutes:task.estimatedMinutes,actualMinutes:0,projectId:task.projectId,
    completed:task.kanbanStatus==='done',carriedForwardFrom:null,updatedAt:new Date().toISOString()}]};
}

export interface WorkLink {owner:string; taskId:string|null; projectId:string|null; objective:string; day:string; breakMinutes:number}
export function creditSession(data:Data,link:WorkLink,session:FocusSession):Data {
  if(session.user_id!==link.owner || session.status!=='completed' || !session.end_time || session.duration_seconds==null || !Number.isFinite(session.duration_seconds) || session.duration_seconds<=0 ||
    data.timeEntries.some(e=>e.sourceSessionId===session.id)) return data;
  const task=data.workTasks.find(t=>t.id===link.taskId && t.userId===link.owner);
  const project=data.projects.find(p=>p.id===link.projectId && p.userId===link.owner);
  if ((link.taskId && !task) || (link.projectId && !project) || (task && (task.projectId??null)!==link.projectId)) return data;
  const minutes=session.duration_seconds/60;
  const stamp=session.end_time;
  return {...data,
    workTasks:data.workTasks.map(t=>t===task?{...t,actualMinutes:t.actualMinutes+minutes,updatedAt:stamp}:t),
    bigThree:data.bigThree.map(b=>task && b.linkedTaskId===task.id && b.date===link.day?{...b,actualMinutes:b.actualMinutes+minutes,updatedAt:stamp}:b),
    timeEntries:[{id:'focus_'+session.id,userId:link.owner,sourceSessionId:session.id,workTaskId:task?.id??null,taskTitle:task?.title || link.objective || 'Deep work',
      projectId:project?.id??null,clientId:project?.clientId??null,billable:!!data.billingEnabled && !!project?.billableDefault,
      hourlyRate:data.billingEnabled ? project?.hourlyRate??0 : 0,startedAt:session.start_time,endedAt:stamp,durationMinutes:minutes,
      notes:link.objective,createdAt:stamp,updatedAt:stamp},...data.timeEntries]};
}

export function workOptions(data:Data|undefined,owner:string) {
  const projects=(data?.projects??[]).filter(p=>p.userId===owner&&!p.archived);
  const ids=new Set(projects.map(p=>p.id));
  const done=new Set(data?.workTasks.filter(t=>t.userId===owner&&t.kanbanStatus==='done').map(t=>t.id));
  const tasks=(data?.workTasks??[]).filter(t=>t.userId===owner&&!t.archived &&
    !['done','cancelled','blocked'].includes(t.kanbanStatus) && (t.dependsOn??[]).every(id=>done.has(id)) && (!t.projectId || ids.has(t.projectId)))
    .map(t=>({id:t.id,title:t.title,subject_id:t.projectId??null,estimated_minutes:t.estimatedMinutes,completed_at:null}));
  return {projects,tasks};
}

export function recommendWork(data:Data,owner:string,day:string,capacity:number,dismissed:string[]){
  const pinned=new Set(data.bigThree.filter(b=>b.date===day&&!b.completed&&b.userId===owner).map(b=>b.linkedTaskId));
  const eligible=new Set(workOptions(data,owner).tasks.map(t=>t.id));
  const weights={low:1,medium:2,high:3,critical:4};
  return data.workTasks.filter(t=>eligible.has(t.id)&&t.kanbanStatus!=='blocked'&&!dismissed.includes(t.id))
    .map(task=>{
      const urgent=!!task.dueDate && task.dueDate<=day;
      const fits=task.estimatedMinutes<=capacity;
      const score=Number(urgent)*12+Number(pinned.has(task.id))*8+weights[task.priority]*2+Number(fits)*3;
      const reason=[urgent?'Due today or overdue':task.dueDate?'Due '+task.dueDate:null,pinned.has(task.id)?'Big 3':null,
        task.priority+' priority',fits?'Fits this block':'Start with a shorter block'].filter(Boolean).join(' · ');
      return {task,score,reason};
    }).sort((a,b)=>b.score-a.score||a.task.id.localeCompare(b.task.id))[0];
}

export function addTemplate(data:Data,owner:string,project:Data['projects'][number],tasks:Task[],templateId:string){
  if(project.userId!==owner || tasks.some(t=>t.projectId!==project.id)) throw Error('Invalid template.');
  if(data.projects.some(p=>!p.archived && p.userId===owner && p.id.startsWith('proj_'+templateId+'_') &&
      /^\d+$/.test(p.id.slice(templateId.length+6)))) return data;
  return tasks.reduce((d,t)=>saveTask(d,owner,t),{...data,projects:[project,...data.projects]});
}

// A preview never changes deadlines or overwrites calendar events.
export function planWorkday(data:Data,owner:string,day:string,start:number,end:number,
  preferredMinutes:number,events:ReadonlyArray<{start:number;end:number}>,breakMinutes=5){
  if(![start,end,preferredMinutes,breakMinutes].every(Number.isFinite)||start>=end||preferredMinutes<=0||breakMinutes<0)return [];
  const busy=events.filter(e=>e.end>e.start&&e.end>start&&e.start<end).slice().sort((a,b)=>a.start-b.start);
  const slots:{taskId:string;title:string;start:number;end:number;reason:string}[]=[];
  let cursor=start;
  for(const event of [...busy,{start:end,end}]){
    const until=Math.min(event.start,end);
    while(cursor+5*60000<=until && slots.length<3){
      const capacity=Math.min(preferredMinutes,Math.floor((until-cursor)/60000));
      const next=recommendWork(data,owner,day,capacity,slots.map(s=>s.taskId));
      if(!next)return slots;
      const stop=cursor+Math.min(capacity,next.task.estimatedMinutes)*60000;
      slots.push({taskId:next.task.id,title:next.task.title,start:cursor,end:stop,reason:next.reason});
      cursor=stop+breakMinutes*60000;
    }
    cursor=Math.max(cursor,event.end);
  }
  return slots;
}
