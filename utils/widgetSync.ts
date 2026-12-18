import { Platform } from 'react-native';
import { updateWidgetSnapshot } from '../modules/digital-wellbeing';

export interface WidgetSnapshotPayload {
  defaultFocusMinutes: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
  openTasksCount: number;
  nextTaskTitle: string;
  nextExamTitle: string;
  nextExamDaysLeft: number;
  hidePrivateDetails?: boolean;
  streakDays?: number;
  weeklyMinutes?: number;
  focusStatus?: 'idle' | 'focusing' | 'paused' | 'break';
  avatarId?: string;
  avatarName?: string;
  avatarState?: string;
  avatarMessage?: string;
  screenTimeMinutes?: number;
  shieldStatus?: string;
}

export function serializeWidgetSnapshot(payload: WidgetSnapshotPayload): string {
  return JSON.stringify({
    defaultFocusMinutes: Math.max(1, Math.round(payload.defaultFocusMinutes)),
    todayMinutes: Math.max(0, Math.round(payload.todayMinutes)),
    dailyGoalMinutes: Math.max(1, Math.round(payload.dailyGoalMinutes)),
    openTasksCount: Math.max(0, Math.round(payload.openTasksCount)),
    nextTaskTitle: payload.nextTaskTitle.slice(0, 80),
    nextExamTitle: payload.nextExamTitle.slice(0, 80),
    nextExamDaysLeft: Math.round(payload.nextExamDaysLeft),
    hidePrivateDetails: Boolean(payload.hidePrivateDetails),
    streakDays: Math.max(0, Math.round(payload.streakDays ?? 0)),
    weeklyMinutes: Math.max(0, Math.round(payload.weeklyMinutes ?? 0)),
    focusStatus: payload.focusStatus ?? 'idle',
    avatarId: (payload.avatarId ?? 'zen').slice(0, 24),
    avatarName: (payload.avatarName ?? 'Zen').slice(0, 24),
    avatarState: (payload.avatarState ?? 'idle').slice(0, 24),
    avatarMessage: (payload.avatarMessage ?? '').slice(0, 120),
    screenTimeMinutes:
      typeof payload.screenTimeMinutes === 'number' && Number.isFinite(payload.screenTimeMinutes)
        ? Math.max(0, Math.round(payload.screenTimeMinutes))
        : -1,
    shieldStatus: (payload.shieldStatus ?? 'Standard focus').slice(0, 40),
  });
}

export function syncAndroidWidgets(payload: WidgetSnapshotPayload): void {
  if (Platform.OS !== 'android') return;
  try {
    updateWidgetSnapshot(JSON.parse(serializeWidgetSnapshot(payload)) as Record<string, unknown>);
  } catch { }
}
