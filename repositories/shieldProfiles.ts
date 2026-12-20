import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { configureShield, setAccessibilityConsent } from '../modules/digital-wellbeing';
import {
  defaultProfiles,
  validWindow,
  withSelection,
  type ShieldState,
  type ShieldProfile,
} from '../utils/shieldProfiles';

const key = (owner: string) => 'shield.v1:' + owner;

export async function loadShield(owner: string): Promise<ShieldState> {
  const raw = await AsyncStorage.getItem(key(owner));
  if (!raw) return defaultProfiles();
  const state = JSON.parse(raw) as ShieldState;
  if (!state.profiles.some((profile) => profile.id === state.active)) throw new Error('Invalid profile');
  return state;
}

export async function applyProfile(
  owner: string,
  profile: ShieldProfile,
  temporary: Record<string, number> = {}
) {
  const accepted = await configureShield(owner, {
    targets: Object.fromEntries(profile.apps.map((app) => [app.packageName, app.stamp])),
    limits: profile.limits,
    level: profile.level ?? 2,
    accessDaily: profile.accessDaily ?? 900,
    accessMax: profile.accessMax ?? 300,
    accessRequests: profile.accessRequests ?? 3,
    accessCooldown: profile.accessCooldown ?? 1800,
    accessGroup: !!profile.accessGroup,
    groupDaily: profile.groupDaily ?? 0,
    groupHourly: profile.groupHourly ?? 0,
    openLimit: profile.openLimit ?? 0,
    mindfulSeconds: profile.mindfulSeconds ?? 0,
    temporary,
    subject: profile.subject,
    style: profile.style ?? 'Calm',
    manual: !!profile.manual && profile.apps.length > 0,
    blockBreaks: !!profile.blockBreaks,
    schedules: profile.schedules.filter(validWindow).map((rule) => ({
      ...rule,
      timezone: 'LOCAL',
      name: profile.goal ? profile.name + ' · ' + profile.goal : profile.name,
    })),
  });
  return withSelection(
    profile,
    profile.apps.filter((app) => accepted.includes(app.packageName))
  );
}

export async function saveShield(owner: string, state: ShieldState) {
  const selected = state.profiles.find((profile) => profile.id === state.active);
  if (!selected) throw new Error('Missing active profile');
  try {
    const checked = await applyProfile(owner, selected);
    const next = { ...state, profiles: state.profiles.map((row) => (row.id === checked.id ? checked : row)) };
    await AsyncStorage.setItem(key(owner), JSON.stringify(next));
    return next;
  } catch (error) {
    setAccessibilityConsent(false);
    throw error;
  }
}

export async function clearShield(owner: string) {
  setAccessibilityConsent(false);
  await AsyncStorage.multiRemove([key(owner), 'active_detox:' + owner, '@strict_focus_enabled:' + owner]);
}

let reminders = Promise.resolve();
export function refreshShieldReminders(owner: string | null, enabled: boolean) {
  reminders = reminders
    .catch(() => {})
    .then(async () => {
      if (Platform.OS !== 'android') return;
      const notifications = await import('expo-notifications');
      const scheduled = await notifications.getAllScheduledNotificationsAsync();
      for (const item of scheduled) {
        if (item.identifier.startsWith('shield-window-')) {
          await notifications.cancelScheduledNotificationAsync(item.identifier);
        }
      }
      if (!owner || !enabled) return;
      const state = await loadShield(owner);
      const profile = state.profiles.find((row) => row.id === state.active);
      if (!profile?.reminders || !(await notifications.getPermissionsAsync()).granted) return;
      for (const rule of profile.schedules.filter((item) => item.enabled && validWindow(item))) {
        const [hour, minute] = rule.start_time.split(':').map(Number);
        for (const day of rule.days) {
          await notifications.scheduleNotificationAsync({
            identifier: `shield-window-${rule.id}-${day}`,
            content: {
              title: 'Focus time',
              body: 'Your planned focus window has started. Put distractions aside.',
            },
            trigger: {
              type: notifications.SchedulableTriggerInputTypes.WEEKLY,
              weekday: day + 1,
              hour,
              minute,
              channelId: 'default',
            },
          });
        }
      }
    });
  return reminders;
}
