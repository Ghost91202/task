import {AppText as Text} from '../ui/AppText';
import React, {useEffect, useState} from 'react';
import {Alert, Platform, Switch, View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useSettingsStore} from '../../stores/settingsStore';
import {requestStudyNotifications} from '../../utils/deviceNotifications';

const reminders = [
  {id: 'study', label: 'Daily study', time: 'Daily at 18:00', hour: 18, message: 'Ready for a focus session? Open your timer to begin.'},
  {id: 'review', label: 'Flashcard review', time: 'Daily at 09:00', hour: 9, message: 'Open your review queue and practice your flashcards.'},
  {id: 'challenge', label: 'Challenge check-in', time: 'Saturday at 12:00', hour: 12, weekday: 7, message: 'Check your active challenges and plan your next session.'},
  {id: 'report', label: 'Weekly insights', time: 'Sunday at 19:00', hour: 19, weekday: 1, message: 'Review your focus time, subjects and achievements for the week.'},
] as const;

function preferenceKey(userId: string) { return `study_reminder_choices:${userId}`; }

async function readChoices(userId: string): Promise<string[]> {
  const saved: unknown = JSON.parse(await AsyncStorage.getItem(preferenceKey(userId)) ?? '[]');
  return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string') : [];
}

let pending = Promise.resolve();
export function restoreStudyReminders(userId: string | null, enabled: boolean) {
  const restore = async () => {
    if (Platform.OS === 'web') return;
    const notifications = await import('expo-notifications');
    const choices = enabled && userId ? await readChoices(userId) : [];
    const allowed = choices.length && (await notifications.getPermissionsAsync()).granted;
    for (const reminder of reminders) {
      const identifier = `study-routine-${reminder.id}`;
      await notifications.cancelScheduledNotificationAsync(identifier);
      if (!allowed || !choices.includes(reminder.id)) continue;
      const types = notifications.SchedulableTriggerInputTypes;
      await notifications.scheduleNotificationAsync({
        identifier, content: {title: reminder.label, body: reminder.message, sound: true, data: {routine: reminder.id}},
        trigger: 'weekday' in reminder
          ? {type: types.WEEKLY, weekday: reminder.weekday, hour: reminder.hour, minute: 0, channelId: 'default'}
          : {type: types.DAILY, hour: reminder.hour, minute: 0, channelId: 'default'},
      });
    }
  };
  pending = pending.catch(() => {}).then(restore);
  return pending;
}

export function StudyReminders({userId}: {userId: string}) {
  const {colors, notificationsEnabled} = useSettingsStore();
  const [choices, setChoices] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void readChoices(userId).then(value => {if (current) setChoices(value);}).catch(console.warn);
    return () => {current = false;};
  }, [userId]);
  if (Platform.OS === 'web' || !notificationsEnabled) return null;
  async function toggle(id: string, enable: boolean) {
    setBusy(true);
    try {
      if (enable && !await requestStudyNotifications()) {
        Alert.alert('Permission needed', 'Allow notifications in device settings to use reminders.');
        return;
      }
      const next = enable ? [...choices, id] : choices.filter(choice => choice !== id);
      await AsyncStorage.setItem(preferenceKey(userId), JSON.stringify(next));
      setChoices(next);
      await restoreStudyReminders(userId, true);
    } catch (error) { Alert.alert('Reminder unavailable', error instanceof Error ? error.message : 'Try again.'); }
    finally {setBusy(false);}
  }
  return <View>{reminders.map(item => <View key={item.id} style={{flexDirection: 'row', alignItems: 'center', paddingVertical: 8}}>
    <View style={{flex: 1}}>
      <Text style={{color: colors.text, fontWeight: '600'}}>{item.label}</Text>
      <Text style={{color: colors.textSecondary}}>{item.time}</Text>
    </View>
    <Switch accessibilityLabel={item.label} disabled={busy} value={choices.includes(item.id)}
      onValueChange={value => void toggle(item.id, value)} trackColor={{true: colors.accent}} />
  </View>)}</View>;
}

export async function removeReminderChoices(userId: string) {
  await AsyncStorage.removeItem(preferenceKey(userId));
}
