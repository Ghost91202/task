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
}

export function serializeWidgetSnapshot( payload: WidgetSnapshotPayload ): string {
  return JSON.stringify( {
    defaultFocusMinutes: Math.max( 1, Math.round( payload.defaultFocusMinutes ) ),
    todayMinutes: Math.max( 0, Math.round( payload.todayMinutes ) ),
    dailyGoalMinutes: Math.max( 1, Math.round( payload.dailyGoalMinutes ) ),
    openTasksCount: Math.max( 0, Math.round( payload.openTasksCount ) ),
    nextTaskTitle: payload.nextTaskTitle.slice( 0, 80 ),
    nextExamTitle: payload.nextExamTitle.slice( 0, 80 ),
    nextExamDaysLeft: Math.round( payload.nextExamDaysLeft ),
    hidePrivateDetails: Boolean( payload.hidePrivateDetails ),
  } );
}

export function syncAndroidWidgets( payload: WidgetSnapshotPayload ): void {
  if ( Platform.OS !== 'android' ) return;
  try {
    updateWidgetSnapshot( JSON.parse( serializeWidgetSnapshot( payload ) ) as Record<string, unknown> );
  } catch { }
}
