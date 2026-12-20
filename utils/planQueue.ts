import type { StudyTask } from '../types';

export type PlanView = 'Today' | 'Upcoming' | 'Blocks';

function localDay(value: string) {
  const d = new Date(value);
  return d.getFullYear()*10000 + (d.getMonth()+1)*100 + d.getDate();
}

export function planQueue(tasks: StudyTask[], view: PlanView, today: string, selected: string) {
  const day = Number(selected.replaceAll('-', ''));
  const now = Number(today.replaceAll('-', ''));
  const pending = tasks.filter(t => !t.completed_at && !t.parent_task_id);
  const time = (t: StudyTask) => t.scheduled_start || t.due_at;
  return pending.filter(t => {
    const date = time(t);
    if (view === 'Blocks') return !!t.scheduled_start && localDay(t.scheduled_start) === day;
    if (view === 'Upcoming') return !!date && localDay(date) > now;
    if (!date) return day === now;
    return day === now ? localDay(date) <= now : localDay(date) === day;
  }).sort((a,b) => {
    const first = time(a);
    const second = time(b);
    const delta = (first ? Date.parse(first) : Infinity) - (second ? Date.parse(second) : Infinity);
    return (view === 'Today' && a.priority - b.priority) || delta || a.priority - b.priority;
  });
}
