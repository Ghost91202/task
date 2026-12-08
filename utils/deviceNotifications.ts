import { Platform } from 'react-native';

export async function configureNotifications() {
  if (Platform.OS === 'web') return;
  const notifications = await import('expo-notifications');
  notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('default', {
      name: 'Study reminders', importance: notifications.AndroidImportance.HIGH,
    });
  }
}

export async function requestStudyNotifications() {
  if (Platform.OS === 'web') return false;
  await configureNotifications();
  const notifications = await import('expo-notifications');
  return (await notifications.requestPermissionsAsync()).granted;
}
