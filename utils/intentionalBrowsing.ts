export type BrowsingPurpose =
  | 'motivation'
  | 'partners'
  | 'resources'
  | 'progress'
  | 'short_break';

export interface BrowsingPurposeMeta {
  id: BrowsingPurpose;
  label: string;
  suggestedMinutes: number;
  emoji: string;
}

export const BROWSING_PURPOSES: BrowsingPurposeMeta[] = [
  { id: 'motivation', label: 'Find motivation', suggestedMinutes: 10, emoji: '✨' },
  { id: 'partners', label: 'Study partners', suggestedMinutes: 15, emoji: '🤝' },
  { id: 'resources', label: 'Find resources', suggestedMinutes: 15, emoji: '📚' },
  { id: 'progress', label: 'Share progress', suggestedMinutes: 5, emoji: '🚀' },
  { id: 'short_break', label: 'Short break', suggestedMinutes: 10, emoji: '☕' },
];

export type TaskEnergyLevel = 'all' | 'low' | 'medium' | 'deep';

/**
 * Classifies task energy level from priority and estimated duration so users
 * can match tasks to their current mental state without extra manual tagging.
 */
export function inferTaskEnergyLevel(task: {
  priority?: number | null;
  estimated_minutes?: number | null;
}): Exclude<TaskEnergyLevel, 'all'> {
  const mins = task.estimated_minutes ?? 25;
  const priority = task.priority ?? 2;
  if (mins >= 45 || priority === 1) return 'deep';
  if (mins <= 15 && priority >= 3) return 'low';
  return 'medium';
}

export function shouldShowBrowsingReminder(params: {
  activeBrowsingSeconds: number;
  limitMinutes: number | null;
  dismissedLimitMinutes: number | null;
  focusSessionRunning: boolean;
}): boolean {
  if (params.focusSessionRunning) return false;
  if (!params.limitMinutes || params.limitMinutes <= 0) return false;
  if (params.dismissedLimitMinutes === params.limitMinutes) return false;
  return params.activeBrowsingSeconds >= params.limitMinutes * 60;
}
