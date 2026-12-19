import { Linking, Platform } from 'react-native';

export const FOCUS_SESSION_CATEGORY_ID = 'focus_active_session';
export const ALARM_CATEGORY_ID = '7ask_study_alarm';
export const TASK_REMINDER_CATEGORY_ID = '7ask_task_reminder';
export const HABIT_REMINDER_CATEGORY_ID = '7ask_habit_reminder';
export const MESSAGE_CATEGORY_ID = '7ask_direct_message';

export async function configureNotifications() {
  if ( Platform.OS === 'web' ) return;
  const notifications = await import( 'expo-notifications' );
  notifications.setNotificationHandler( {
    handleNotification: async ( notification ) => {
      try {
        const data = notification.request.content.data ?? {};
        if ( data.entityType === 'conversation' && typeof data.entityId === 'string' ) {
          const { useMessagingStore } = await import( '../stores/messagingStore' );
          if ( useMessagingStore.getState().activeConversationId === data.entityId ) {
            return {
              shouldShowBanner: false,
              shouldShowList: false,
              shouldPlaySound: false,
              shouldSetBadge: false,
            };
          }
        }
      } catch { }
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      };
    },
  } );

  if ( Platform.OS === 'android' ) {
    await notifications.setNotificationChannelAsync( 'default', {
      name: 'Study alerts & social',
      importance: notifications.AndroidImportance.HIGH,
    } );
    await notifications.setNotificationChannelAsync( 'reminders', {
      name: 'Tasks, exams & study reminders',
      importance: notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [ 0, 220, 140, 220 ],
      enableVibrate: true,
    } );
    await notifications.setNotificationChannelAsync( 'focus_timer', {
      name: 'Active focus timer',
      importance: notifications.AndroidImportance.LOW,
    } );
    await notifications.setNotificationChannelAsync( 'messages', {
      name: 'Direct & group messages',
      importance: notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [ 0, 180, 100, 180 ],
      enableVibrate: true,
    } );
    await notifications.setNotificationChannelAsync( 'alarms', {
      name: 'Study alarms',
      importance: notifications.AndroidImportance.MAX,
      sound: 'morning_rise.wav',
      vibrationPattern: [ 0, 320, 200, 320 ],
      enableVibrate: true,
      lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
    } );

    const { BUNDLED_SOUND_TONES } = await import( './soundCatalog' );
    for ( const tone of BUNDLED_SOUND_TONES ) {
      if ( tone.category === 'alarm' ) {
        await notifications.setNotificationChannelAsync( `alarms_v2_${ tone.id }`, {
          name: `Alarms · ${ tone.label }`,
          importance: notifications.AndroidImportance.MAX,
          sound: tone.fileName,
          vibrationPattern: [ 0, 320, 200, 320 ],
          enableVibrate: true,
          lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
        } );
      } else if ( tone.category === 'reminder' || tone.category === 'notification' ) {
        await notifications.setNotificationChannelAsync( `reminders_v2_${ tone.id }`, {
          name: `Reminders · ${ tone.label }`,
          importance: notifications.AndroidImportance.HIGH,
          sound: tone.fileName,
          vibrationPattern: [ 0, 220, 140, 220 ],
          enableVibrate: true,
        } );
      }
    }
    await notifications.setNotificationChannelAsync( 'alarms_silent_v2', {
      name: 'Alarms · Silent',
      importance: notifications.AndroidImportance.MAX,
      sound: null,
      enableVibrate: true,
    } );
    await notifications.setNotificationChannelAsync( 'reminders_silent_v2', {
      name: 'Reminders · Silent',
      importance: notifications.AndroidImportance.HIGH,
      sound: null,
      enableVibrate: true,
    } );
  }

  await notifications.setNotificationCategoryAsync( ALARM_CATEGORY_ID, [
    {
      identifier: 'snooze_alarm',
      buttonTitle: 'Snooze',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'dismiss_alarm',
      buttonTitle: 'Dismiss',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'start_focus_from_reminder',
      buttonTitle: 'Start Focus',
      options: { opensAppToForeground: true },
    },
  ] ).catch( () => { } );

  await notifications.setNotificationCategoryAsync( TASK_REMINDER_CATEGORY_ID, [
    {
      identifier: 'mark_task_complete',
      buttonTitle: 'Mark done',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'start_focus_from_reminder',
      buttonTitle: 'Start Focus',
      options: { opensAppToForeground: true },
    },
    {
      identifier: 'snooze_alarm',
      buttonTitle: 'Snooze',
      options: { opensAppToForeground: false },
    },
  ] ).catch( () => { } );

  await notifications.setNotificationCategoryAsync( HABIT_REMINDER_CATEGORY_ID, [
    {
      identifier: 'mark_habit_complete',
      buttonTitle: 'Complete',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'snooze_alarm',
      buttonTitle: 'Snooze',
      options: { opensAppToForeground: false },
    },
  ] ).catch( () => { } );

  await notifications.setNotificationCategoryAsync( FOCUS_SESSION_CATEGORY_ID, [
    {
      identifier: 'pause_focus',
      buttonTitle: 'Pause',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'resume_focus',
      buttonTitle: 'Resume',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'open_focus',
      buttonTitle: 'Open timer',
      options: { opensAppToForeground: true },
    },
  ] ).catch( () => { } );

  await notifications.setNotificationCategoryAsync( MESSAGE_CATEGORY_ID, [
    {
      identifier: 'reply_message',
      buttonTitle: 'Reply',
      textInput: { submitButtonTitle: 'Send', placeholder: 'Write a quick reply…' },
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'mark_message_read',
      buttonTitle: 'Mark read',
      options: { opensAppToForeground: false },
    },
    {
      identifier: 'mute_conversation',
      buttonTitle: 'Mute',
      options: { opensAppToForeground: false },
    },
  ] ).catch( () => { } );
}

export async function requestStudyNotifications() {
  if ( Platform.OS === 'web' ) return false;
  await configureNotifications();
  const notifications = await import( 'expo-notifications' );
  return ( await notifications.requestPermissionsAsync() ).granted;
}

export interface NotificationSystemStatus {
  platform: 'android' | 'ios' | 'web';
  notificationsGranted: boolean;
  canAskAgain: boolean;
  androidApiLevel: number | null;
  exactAlarmGuidance: string;
}

export async function getNotificationSystemStatus(): Promise<NotificationSystemStatus> {
  if ( Platform.OS === 'web' ) {
    return {
      platform: 'web',
      notificationsGranted: false,
      canAskAgain: false,
      androidApiLevel: null,
      exactAlarmGuidance: 'Local alarms and OS notification channels run on Android/iOS builds.',
    };
  }
  const notifications = await import( 'expo-notifications' );
  const perm = await notifications.getPermissionsAsync();
  const api = Platform.OS === 'android' && typeof Platform.Version === 'number' ? Platform.Version : null;
  const exactAlarmGuidance = api !== null && api >= 31
    ? 'On Android 12+, system battery optimization or Alarms & Reminders restrictions can delay alarms if the app is force-stopped. Keep battery unrestricted for reliable delivery.'
    : 'Notifications follow device battery and Do Not Disturb settings.';
  return {
    platform: Platform.OS === 'android' ? 'android' : 'ios',
    notificationsGranted: perm.granted,
    canAskAgain: perm.canAskAgain,
    androidApiLevel: api,
    exactAlarmGuidance,
  };
}

export async function openSystemNotificationSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch { }
}
