import type { TasklingAnimationState, TasklingAppEvent, TasklingEventType } from '../types/taskling';

type Action = {id?:string} & Pick<TasklingAppEvent,'type'|'screen'|'durationMinutes'|'requestedDurationMinutes'|'breakMinutes'>;
type Listener=(owner:string,event:Action)=>void;
const listeners=new Set<Listener>();
export function listenForActivity(fn:Listener){
  listeners.add(fn);
  return ()=>{ listeners.delete(fn); };
}
export function activity(owner:string,type:TasklingEventType,id?:string,minutes?:number){
  if(!owner)return;
  const event:Action={type,id:id?type+'_'+id:undefined};
  if(minutes && minutes>0){
    if(type==='FOCUS_COMPLETED') event.durationMinutes=minutes;
    if(type==='FOCUS_STARTED') event.requestedDurationMinutes=minutes;
    if(type==='BREAK_STARTED') event.breakMinutes=minutes;
  }
  for(const listener of listeners) {
    try { listener(owner,event); } catch { /* Optional reactions must never interrupt a saved action. */ }
  }
}
export const reaction: Partial<Record<TasklingEventType,TasklingAnimationState>>={
  TASK_CREATED:'writing',TASK_COMPLETED:'celebrating',HABIT_COMPLETED:'watering_plants',
  GOAL_ACHIEVED:'dancing',FOCUS_STARTED:'studying',FOCUS_COMPLETED:'celebrating',
  FOCUS_PAUSED:'stretching',BREAK_STARTED:'drinking_water',RESTRICTION_ACTIVATED:'meditating',
  PLAN_CREATED:'thinking',JOURNAL_SAVED:'writing',ROOM_JOINED:'waving',CHALLENGE_COMPLETED:'jumping',
};
export function screenGroup(path:string) {
  if(path==='/') return 'home';
  const first=path.split('/')[1];
  return ['tasks','timer','planner','rooms','journal','community','profile','insights','preferences','subjects','learn','wellbeing'].includes(first)?first:null;
}
