/**
 * Local constraint-based daily schedule generator for Personal Autopilot.
 * Uses only on-device learned focus/break durations, peak hour, and pending tasks.
 */

export interface AutopilotBlock {
  id: string;
  title: string;
  subject?: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  kind: 'focus' | 'break' | 'review';
  skipped?: boolean;
}

export function generateDailyAutopilotPlan(input: {
  tasks: { title: string; subject?: string }[];
  preferredFocusMinutes?: number;
  preferredBreakMinutes?: number;
  startHour?: number;
  availableMinutes?: number;
}): AutopilotBlock[] {
  const focusMins = Math.max(15, Math.min(90, Math.round(input.preferredFocusMinutes ?? 25)));
  const breakMins = Math.max(5, Math.min(25, Math.round(input.preferredBreakMinutes ?? 10)));
  const available = Math.max(30, Math.min(480, input.availableMinutes ?? 150));
  let cursorMins = (input.startHour ?? 9) * 60;
  let used = 0;
  const blocks: AutopilotBlock[] = [];

  const queue =
    input.tasks.length > 0
      ? input.tasks
      : [
          { title: 'Core Study Block', subject: 'Priority Subject' },
          { title: 'Practice & Recall', subject: 'Flashcards' },
        ];

  for (let i = 0; i < queue.length && used + focusMins <= available; i++) {
    const task = queue[i];
    blocks.push({
      id: `ap_focus_${i}`,
      title: task.title,
      subject: task.subject,
      startHour: Math.floor(cursorMins / 60) % 24,
      startMinute: cursorMins % 60,
      durationMinutes: focusMins,
      kind: 'focus',
    });
    cursorMins += focusMins;
    used += focusMins;

    if (used + breakMins <= available) {
      blocks.push({
        id: `ap_break_${i}`,
        title: 'Stretch & Hydrate Break',
        startHour: Math.floor(cursorMins / 60) % 24,
        startMinute: cursorMins % 60,
        durationMinutes: breakMins,
        kind: 'break',
      });
      cursorMins += breakMins;
      used += breakMins;
    }
  }

  if (used + 15 <= available) {
    blocks.push({
      id: 'ap_review_end',
      title: 'Quick Reflection & Tomorrow Check',
      startHour: Math.floor(cursorMins / 60) % 24,
      startMinute: cursorMins % 60,
      durationMinutes: 15,
      kind: 'review',
    });
  }

  return blocks;
}

export function formatBlockTime(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = String(minute).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}
