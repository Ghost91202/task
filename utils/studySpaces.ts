import type { FocusSession, FocusInterruption } from '../types';

export type Spaces = {
  selected: string;
  custom: string[];
  retention: number;
  areas: Record<string,string>;
  sessions: Record<string,{label:string; time:number}>;
};
export const emptySpaces = (): Spaces => ({selected:'', custom:[], retention:90, areas:{}, sessions:{}});
export function pruneSpaces(data: Spaces, now: number) {
  const cutoff = now - data.retention * 86400000;
  return {...data, sessions:Object.fromEntries(Object.entries(data.sessions).filter(([,v]) => v.time >= cutoff))};
}
export function spaceStats(data: Spaces, sessions: FocusSession[], events: FocusInterruption[]) {
  const groups = new Map<string,{label:string; seconds:number; count:number; interruptions:number; hours:number[]}>();
  const counts = new Map<string,number>();
  for (const event of events) counts.set(event.session_id,(counts.get(event.session_id) ?? 0)+1);
  const seen = new Set<string>();
  for (const s of sessions) {
    const label = data.sessions[s.id]?.label;
    if (!label || s.status !== 'completed' || s.session_type === 'break' || seen.has(s.id) || !s.duration_seconds || s.duration_seconds < 0) continue;
    seen.add(s.id);
    const row = groups.get(label) ?? {label,seconds:0,count:0,interruptions:0,hours:Array(24).fill(0)};
    row.seconds += s.duration_seconds;
    row.count++;
    row.interruptions += counts.get(s.id) ?? 0;
    row.hours[new Date(s.start_time).getHours()]++;
    groups.set(label,row);
  }
  return [...groups.values()].sort((a,b) => b.seconds-a.seconds);
}
