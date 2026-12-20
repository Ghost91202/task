export type Period = 'Day' | 'Week' | 'Month' | 'Year';
export type DayLog = { blocks?: number; requests?: number; seconds?: number; mixed?: number; emergency?: number } & Record<string, number>;
export type History = Record<string, DayLog>;
export type Facts = {
  sessions: { id: string; start_time: string; duration_seconds: number }[];
  commitments: { started_at: string; completed: number }[];
  tasks: { due_at: string; completed_at: string | null }[];
  history: History | null;
};
export const localDay = (d: Date) =>
  [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');

export function periodStart(period: Period, now: Date, offset = 0) {
  const d = new Date(now.getFullYear(),now.getMonth(),now.getDate());
  if (period === 'Week') d.setDate(d.getDate() - (d.getDay()+6)%7 + 7*offset);
  if (period === 'Day') d.setDate(d.getDate()+offset);
  if (period === 'Month') d.setMonth(d.getMonth()+offset,1);
  if (period === 'Year') d.setFullYear(d.getFullYear()+offset,0,1);
  return d;
}

export function summarize(facts: Facts, period: Period, now: Date, offset: number, goalMinutes: number) {
  const start = periodStart(period,now,offset);
  const end = new Date(Math.min(+periodStart(period,now,offset+1),+now+1));
  const days = new Map<string,number>();
  for (const d = new Date(start); d < end; d.setDate(d.getDate()+1)) days.set(localDay(d),0);
  const seen = new Set<string>();
  const slots = Array<number>(24).fill(0);
  let seconds=0, longest=0, blocks=0, requests=0, granted=0, mixed=0, emergency=0, recorded=0;
  for (const session of facts.sessions) {
    const d = new Date(session.start_time);
    const n = session.duration_seconds;
    if (!(d>=start && d<end) || seen.has(session.id) || !Number.isFinite(n) || n<60 || n>86400) continue;
    seen.add(session.id);
    const key=localDay(d);
    days.set(key,(days.get(key)??0)+n);
    seconds+=n;
    longest=Math.max(longest,n);
  }
  const goal=goalMinutes*60;
  let streak=0, best=0, active=0, credit=0;
  for(const [key,n] of days){
    if(n>=600){ streak++; best=Math.max(best,streak); active++; } else streak=0;
    if(goal>0) credit+=Math.min(1,n/goal);
    const h=facts.history?.[key];
    if(!h) continue;
    recorded++;
    blocks+=h.blocks??0; requests+=h.requests??0; granted+=h.seconds??0;
    mixed+=h.mixed??0; emergency+=h.emergency??0;
    for(let i=0;i<24;i++) slots[i]+=h['h'+i]??0;
  }
  const inRange=(date:string)=>+new Date(date)>=+start && +new Date(date)<+end;
  const commitments=facts.commitments.filter(c=>inRange(c.started_at));
  const completed=commitments.filter(c=>c.completed===1).length;
  const tasks=facts.tasks.filter(t=>inRange(t.due_at));
  const done=tasks.filter(t=>t.completed_at && +new Date(t.completed_at)<+end).length;
  const components = [
    {name:'Daily goal',weight:30,value:goal>0 && seen.size ? credit/days.size : null},
    {name:'Days with 10+ minutes',weight:25,value:seen.size ? active/days.size : null},
    {name:'Completed countdowns',weight:20,value:commitments.length ? completed/commitments.length : null},
    {name:'Due tasks completed',weight:10,value:tasks.length ? done/tasks.length : null},
  ];
  const total=components.reduce((sum,c)=>sum+(c.value===null?0:c.weight),0);
  const score=total?Math.round(100*components.reduce((sum,c)=>sum+c.weight*(c.value??0),0)/total):null;
  return {start,end,days,seconds,longest,best,active,count:seen.size,blocks,requests,granted,mixed,emergency,recorded,
    peak:blocks ? slots.indexOf(Math.max(...slots)) : null, completed, attempts:commitments.length, components,score};
}
