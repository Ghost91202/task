import {
  getPermissionHealth,
  isDigitalWellbeingModuleAvailable,
  openAccessibilitySettings,
  openNotificationSettings,
  openUsageAccessSettings,
  type AndroidPermissionHealth,
} from '../../modules/digital-wellbeing';

export type PermissionStatus =
  | 'not_requested'
  | 'granted'
  | 'denied'
  | 'restricted'
  | 'unavailable'
  | 'revoked'
  | 'unknown';

export type WellbeingPermissionId = 'usage_access' | 'accessibility' | 'notifications';

export type WellbeingCapabilityLevel = 1 | 2 | 3;

export const RESTRICTED_PERMISSION_MESSAGE =
  'Android is currently restricting this permission. You can continue using 7ask without enabling advanced app monitoring.';

export interface WellbeingPermissionDescriptor {
  id: WellbeingPermissionId;
  level: WellbeingCapabilityLevel;
  title: string;
  status: PermissionStatus;
  statusLabel: string;
  whyNeeded: string;
  featuresEnabled: string[];
  privacySummary: string;
  compatibilityNote?: string;
  openSettings: () => void;
}

export interface WellbeingPermissionHistory {
  requested: Partial<Record<WellbeingPermissionId, boolean>>;
  everGranted: Partial<Record<WellbeingPermissionId, boolean>>;
  dismissed: Partial<Record<WellbeingPermissionId, boolean>>;
}

export interface PermissionEvaluationInput {
  isAndroid: boolean;
  moduleAvailable: boolean;
  health: AndroidPermissionHealth | null;
  history: WellbeingPermissionHistory;
}

const STATUS_LABELS: Record<PermissionStatus, string> = {
  not_requested: 'Not requested',
  granted: 'Granted',
  denied: 'Denied',
  restricted: 'Restricted by Android',
  unavailable: 'Unavailable',
  revoked: 'Revoked',
  unknown: 'Unknown',
};

export function getPermissionStatusLabel(status: PermissionStatus): string {
  return STATUS_LABELS[status];
}

/**
 * Computes conservative permission status from real OS checks + whether the
 * user previously opened Settings or granted access. Android does not expose
 * a public API to distinguish all restricted-setting cases from user denial,
 * so we never invent a "restricted" claim without clear signals.
 */
export function resolvePermissionStatus(
  id: WellbeingPermissionId,
  input: PermissionEvaluationInput
): PermissionStatus {
  if (!input.isAndroid || !input.moduleAvailable) return 'unavailable';
  if (!input.health) return 'unknown';

  const { health, history } = input;
  const wasRequested = Boolean(history.requested[id]);
  const wasGranted = Boolean(history.everGranted[id]);

  if (id === 'accessibility') {
    if (!health.advancedAvailable) return 'unavailable';
    if (health.accessibilityEnabled && health.accessibilityConnected) return 'granted';
    if (health.accessibilityEnabled && !health.accessibilityConnected) return 'unknown';
    if (wasGranted) return 'revoked';
    if (wasRequested) return 'denied';
    return 'not_requested';
  }

  if (id === 'usage_access') {
    if (health.usageAccessEnabled) return 'granted';
    if (wasGranted) return 'revoked';
    if (wasRequested) return 'denied';
    return 'not_requested';
  }

  // notifications
  if (health.notificationEnabled) return 'granted';
  if (wasGranted) return 'revoked';
  if (wasRequested) return 'denied';
  return 'not_requested';
}

export function getActiveCapabilityLevel(
  input: PermissionEvaluationInput
): WellbeingCapabilityLevel {
  const usageStatus = resolvePermissionStatus('usage_access', input);
  const accessibilityStatus = resolvePermissionStatus('accessibility', input);
  if (
    accessibilityStatus === 'granted' &&
    Boolean(input.health?.advancedAvailable) &&
    Boolean(input.health?.accessibilityConsent)
  ) {
    return 3;
  }
  if (usageStatus === 'granted') {
    return 2;
  }
  return 1;
}

export function buildWellbeingPermissions(
  input: PermissionEvaluationInput
): WellbeingPermissionDescriptor[] {
  const usageStatus = resolvePermissionStatus('usage_access', input);
  const accessibilityStatus = resolvePermissionStatus('accessibility', input);

  return [
    {
      id: 'usage_access',
      level: 2,
      title: 'Usage Data Access',
      status: usageStatus,
      statusLabel: getPermissionStatusLabel(usageStatus),
      whyNeeded:
        'Optional permission to estimate daily screen time and show per-app usage inside 7ask. Usage Access alone cannot block other apps.',
      featuresEnabled: [
        'Daily screen-time summary',
        'Per-app usage duration for selected distractions',
        'Local usage limit reminders',
      ],
      privacySummary:
        'Usage statistics stay on this device and are never uploaded to Supabase or analytics services.',
      compatibilityNote:
        usageStatus === 'denied' || usageStatus === 'restricted'
          ? RESTRICTED_PERMISSION_MESSAGE
          : undefined,
      openSettings: openUsageAccessSettings,
    },
    {
      id: 'accessibility',
      level: 3,
      title: 'Advanced App Blocking (Accessibility)',
      status: accessibilityStatus,
      statusLabel: getPermissionStatusLabel(accessibilityStatus),
      whyNeeded:
        accessibilityStatus === 'unavailable'
          ? 'The standard build does not include an Accessibility service.'
          : 'Optional system-wide service used only when you explicitly turn on cross-app blocking for selected distractions.',
      featuresEnabled:
        accessibilityStatus === 'unavailable'
          ? ['Not included in Standard build']
          : [
              'Redirect selected distraction apps during active focus rules',
              'Respects strict protected-app exclusions (banking, UPI, system)',
            ],
      privacySummary:
        'Does not read screen text, messages, OTPs, passwords, or payment screens. Processes only package names you explicitly select.',
      compatibilityNote:
        accessibilityStatus === 'unavailable'
          ? 'Level 1 Standard Focus works fully without Accessibility permission.'
          : 'Some banking and UPI apps detect any enabled Accessibility Service. If conflicts occur, disable it in Android Settings.',
      openSettings: openAccessibilitySettings,
    },
  ];
}

export function buildNotificationPermission(
  input: PermissionEvaluationInput
): WellbeingPermissionDescriptor {
  const status = resolvePermissionStatus('notifications', input);
  return {
    id: 'notifications',
    level: 1,
    title: 'Notifications',
    status,
    statusLabel: getPermissionStatusLabel(status),
    whyNeeded: 'Delivers focus session completion alerts, gentle break reminders, and schedule nudges.',
    featuresEnabled: ['Timer completion alerts', 'Scheduled focus reminders', 'Daily goal nudges'],
    privacySummary: 'Reminder schedules are stored locally on your device.',
    openSettings: openNotificationSettings,
  };
}

export async function fetchCurrentPermissionHealth(): Promise<AndroidPermissionHealth | null> {
  if (!isDigitalWellbeingModuleAvailable) return null;
  try {
    return await getPermissionHealth();
  } catch {
    return null;
  }
}
