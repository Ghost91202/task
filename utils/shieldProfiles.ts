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
  level?: number;
  accessDaily?: number;
  accessMax?: number;
  accessRequests?: number;
  accessCooldown?: number;
  accessGroup?: boolean;
  mindfulSeconds?: number;
  groupDaily?: number;
  groupHourly?: number;
  openLimit?: number;
  manual?: boolean;
  blockBreaks?: boolean;
  goal?: string;
  style?: string;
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
  return { ...profile, apps: choices, limits, manual: !!profile.manual && choices.length > 0 };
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

export function needsShieldConsent(health: AndroidPermissionHealth | null) {
  return Boolean(health?.advancedAvailable && health.accessibilityEnabled && !health.accessibilityConsent);
}

export function shieldStatus(health: AndroidPermissionHealth | null, now: number) {
  if (!health) return 'Checking status';
  if (health.smartAvailable) {
    if (!health.usageAccessEnabled) return 'Usage access needed';
    if (!health.overlayAllowed) return 'Appear on top needed';
    if (!health.notificationEnabled) return 'Notifications needed';
    if (!health.smartEnabled) return 'Smart Shield off';
    if (!health.smartRunning) return 'Service disconnected';
    if ((health.breakUntil ?? 0) > now) return 'Shield paused';
    return health.filterCount ? 'Ready for active rules' : 'No verified targets';
  }
  if (needsShieldConsent(health)) return 'Review consent to resume blocking';
  if (!health.advancedAvailable || !health.accessibilityConsent) return 'Standard focus';
  if ((health.breakUntil ?? 0) > now) return 'Shield paused';
  if (!health.accessibilityEnabled) return 'Accessibility off';
  if (!health.accessibilityConnected) return 'Service disconnected';
  return health.filterCount ? 'Ready for active rules' : 'No verified targets';
}

export function verifiedTargets(health: AndroidPermissionHealth | null, apps: Choice[]) {
  const filtered = new Set(health?.filteredPackages ?? []);
  return apps.length > 0 && filtered.size === apps.length &&
    apps.every(app => filtered.has(app.packageName));
}

// The service validates installation stamps off the main thread after saving a profile.
// Wait briefly for the actual package set, including same-size profile switches.
export async function readShieldHealth(
  read: () => Promise<AndroidPermissionHealth>,
  apps: Choice[],
  current: () => boolean,
  delay: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))
) {
  let health = await read();
  for (const ms of [120, 300, 700, 1200]) {
    if (health.smartAvailable) {
      if (!current() || !health.smartEnabled || !apps.length ||
          (health.smartRunning && verifiedTargets(health, apps))) break;
      await delay(ms);
      if (!current()) break;
      health = await read();
      continue;
    }
    if (!current() || !health.advancedAvailable || !health.accessibilityEnabled ||
        !health.accessibilityConsent || (health.breakUntil ?? 0) > Date.now() ||
        !apps.length || (health.accessibilityConnected && verifiedTargets(health, apps))) break;
    await delay(ms);
    if (!current()) break;
    health = await read();
  }
  return health;
}

export function studyProtection(health: AndroidPermissionHealth | null, apps: Choice[], enabled: boolean, now: number) {
  const available = health?.smartAvailable
    ? Boolean(health.smartRunning && health.smartEnabled && health.overlayAllowed &&
        health.notificationEnabled && health.usageAccessEnabled && (health.breakUntil ?? 0) <= now)
    : Boolean(health?.advancedAvailable && health.accessibilityEnabled &&
    health.accessibilityConnected && health.accessibilityConsent && (health.breakUntil ?? 0) <= now);
  const ready = available && verifiedTargets(health, apps);
  const running = ready && (health?.studyUntil ?? 0) > now;
  const title = !available ? shieldStatus(health, now)
    : !apps.length ? 'Choose apps to block'
    : !ready ? 'Check selected apps'
    : running ? 'Study protection active'
    : enabled ? 'Ready for study' : 'Study blocking off';
  return { available, ready, running, title };
}

export const countdownPresets = [5, 15, 30, 45, 60, 120, 180, 240, 360, 720, 1440];

export function countdownDuration(value: string) {
  const minutes = Number(value);
  return /^\d+$/.test(value) && minutes >= 1 && minutes <= 1440 ? minutes * 60_000 : 0;
}

export function filterInstalledApps(
  apps: InstalledAppInfo[], selected: Set<string>, category: string, term: string
) {
  const query = term.trim().toLowerCase();
  const result = apps.filter(app => {
    if (!app.eligible || ![app.label, app.packageName].some(field => field.toLowerCase().includes(query))) return false;
    switch (category) {
      case 'All': return true;
      case 'Recommended': return app.recommended;
      case 'Selected': return selected.has(app.packageName);
      case 'Recent': return Boolean(app.lastUsed);
      case 'Frequent': return Boolean(app.launches);
      default: return app.category === category;
    }
  });
  return result.sort((a, b) => {
    const order = category === 'Recent' ? (b.lastUsed ?? 0) - (a.lastUsed ?? 0)
      : category === 'Frequent' ? (b.launches ?? 0) - (a.launches ?? 0) : 0;
    return order || a.label.localeCompare(b.label) || a.packageName.localeCompare(b.packageName);
  });
}
