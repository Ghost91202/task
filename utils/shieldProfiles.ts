import type { InstalledAppInfo, AndroidPermissionHealth } from '../modules/digital-wellbeing';

export type Choice = Pick<InstalledAppInfo, 'packageName' | 'label' | 'stamp'>;
export type WindowRule = {
  id: string;
  start_time: string;
  end_time: string;
  days: number[];
  enabled: boolean;
};
export type ShieldProfile = {
  id: string;
  name: string;
  icon: string;
  color: string;
  subject: string;
  apps: Choice[];
  limits: Record<string, number>;
  schedules: WindowRule[];
  reminders: boolean;
};
export type ShieldState = { active: string; profiles: ShieldProfile[] };
export const palette = ['#83CDB2', '#8AB9E5', '#EDB375', '#C0ACF0', '#D996A5'];
export const icons = ['🌿', '📚', '🎯', '🌙', '☕'];

export function defaultProfiles(): ShieldState {
  const profiles = ['Social Detox', 'Deep Study', 'Exam Mode', 'Night Routine', 'Custom Profile'].map(
    (name, i) => ({
      name,
      id: String(i),
      icon: icons[i],
      color: palette[i],
      subject: '',
      apps: [],
      limits: {},
      schedules: [],
      reminders: false,
    })
  );
  return { active: '0', profiles };
}

export function withSelection(profile: ShieldProfile, apps: Choice[]): ShieldProfile {
  const limits: Record<string, number> = {};
  const previous = new Map(profile.apps.map((app) => [app.packageName, app.stamp]));
  const choices = apps.map(({ packageName, label, stamp }) => {
    if (previous.get(packageName) === stamp && profile.limits[packageName]) {
      limits[packageName] = profile.limits[packageName];
    }
    return { packageName, label, stamp };
  });
  return { ...profile, apps: choices, limits };
}

export function validWindow(rule: WindowRule) {
  const valid = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  return (
    valid.test(rule.start_time) &&
    valid.test(rule.end_time) &&
    rule.start_time !== rule.end_time &&
    rule.days.length > 0 &&
    rule.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  );
}

export function nextWindow(rules: WindowRule[], now = new Date()) {
  let earliest: Date | undefined;
  for (const rule of rules.filter((item) => item.enabled && validWindow(item))) {
    const [hours, minutes] = rule.start_time.split(':').map(Number);
    for (const day of rule.days) {
      const date = new Date(now);
      date.setDate(now.getDate() + ((day - now.getDay() + 7) % 7));
      date.setHours(hours, minutes, 0, 0);
      if (date <= now) date.setDate(date.getDate() + 7);
      if (!earliest || date < earliest) earliest = date;
    }
  }
  return earliest;
}

export function shieldStatus(health: AndroidPermissionHealth | null, now: number) {
  if (!health) return 'Checking status';
  if (!health.advancedAvailable || !health.accessibilityConsent) return 'Standard focus';
  if ((health.breakUntil ?? 0) > now) return 'Shield paused';
  if (!health.accessibilityEnabled) return 'Accessibility off';
  if (!health.accessibilityConnected) return 'Service disconnected';
  return health.filterCount ? 'Ready for active rules' : 'No verified targets';
}
