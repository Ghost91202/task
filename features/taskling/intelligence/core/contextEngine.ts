import { getTimeOfDayPeriod } from '../../../../utils/avatarEngine';
import { isSensitiveScreen } from '../safety/privacyGuard';

export interface IntelligenceContext {
  nowMs: number;
  hour: number;
  weekday: number;
  period: 'morning' | 'afternoon' | 'evening' | 'night';
  screen: string;
  isFocusActive: boolean;
  isBreakActive: boolean;
  isQuietHours: boolean;
  isSensitiveScreen: boolean;
  pendingTasksCount: number;
  pendingTaskTitles: string[];
  activeSubject?: string;
}

export function buildIntelligenceContext(input: {
  nowMs?: number;
  screen?: string;
  isFocusActive?: boolean;
  isBreakActive?: boolean;
  isQuietHours?: boolean;
  pendingTaskTitles?: string[];
  activeSubject?: string;
}): IntelligenceContext {
  const nowMs = input.nowMs ?? Date.now();
  const d = new Date(nowMs);
  const hour = d.getHours();
  const screen = input.screen ?? '/(tabs)';
  const pendingTaskTitles = (input.pendingTaskTitles ?? []).slice(0, 10);
  return {
    nowMs,
    hour,
    weekday: d.getDay(),
    period: getTimeOfDayPeriod(hour),
    screen,
    isFocusActive: Boolean(input.isFocusActive),
    isBreakActive: Boolean(input.isBreakActive),
    isQuietHours: Boolean(input.isQuietHours),
    isSensitiveScreen: isSensitiveScreen(screen),
    pendingTasksCount: pendingTaskTitles.length,
    pendingTaskTitles,
    activeSubject: input.activeSubject,
  };
}

export function getContextBucket(ctx: IntelligenceContext): string {
  if (ctx.isFocusActive) return 'focus_active';
  if (ctx.isBreakActive) return 'break_active';
  if (ctx.isQuietHours) return 'quiet_hours';
  return `${ctx.period}_${ctx.pendingTasksCount > 0 ? 'has_tasks' : 'clear'}`;
}
