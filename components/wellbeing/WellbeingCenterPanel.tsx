import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { Button } from '../ui/Button';
import { BottomSheet } from '../ui/BottomSheet';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';
import { ProgressRing } from '../ui/ProgressRing';
import { UnderlineTabs, type UnderlineTabOption } from '../ui/UnderlineTabs';
import { FortressInsights } from './FortressInsights';
import { AppIcon } from './AppIcon';
import { PermissionCard } from './PermissionCard';
import { ShieldSetup } from './ShieldSetup';
import {
  buildWellbeingPermissions,
  getActiveCapabilityLevel,
  type WellbeingPermissionHistory,
  type WellbeingPermissionId,
} from '../../services/permissions/wellbeingPermissions';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useTimerStore } from '../../stores/timerStore';
import { Alert } from '../../utils/appAlert';
import { wellbeingRepository } from '../../repositories/wellbeingRepository';
import { habitRepository } from '../../repositories/habitRepository';
import {
  loadShield,
  saveShield,
  refreshShieldReminders,
  applyProfile,
} from '../../repositories/shieldProfiles';
import {
  countdownDuration,
  defaultProfiles,
  icons,
  palette,
  nextWindow,
  readShieldHealth,
  studyProtection,
  needsShieldConsent,
  validWindow,
  withSelection,
  type ShieldProfile,
  type ShieldState,
  type WindowRule,
} from '../../utils/shieldProfiles';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { detectAppCategory, isRestrictionActiveAt } from '../../utils/digitalWellbeing';
import {
  getPermissionHealth,
  openAccessibilitySettings,
  openOverlaySettings,
  openNotificationSettings,
  setSmartShield,
  openUsageAccessSettings,
  setAccessibilityConsent,
  setDetoxUntil,
  todayUsage,
  pauseShield,
  emergencyExitFocus,
  getBlockedAttemptsCount,
  isDigitalWellbeingModuleAvailable,
  type AndroidPermissionHealth,
  type MostUsedAppSnapshot,
} from '../../modules/digital-wellbeing';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ActiveDetoxState {
  id: string;
  durationMinutes: number;
  startedAtMs: number;
  endsAtMs: number;
}

const detoxStorageKey = (userId: string) => `active_detox:${userId}`;
const permissionHistoryKey = (userId: string) => `wellbeing_perm_history:${userId}`;
const emptyHistory = (): WellbeingPermissionHistory => ({
  requested: {},
  everGranted: {},
  dismissed: {},
});

function buildActiveDetoxState(minutes: number): ActiveDetoxState {
  const now = Date.now();
  return {
    id: `detox_${now}`,
    durationMinutes: minutes,
    startedAtMs: now,
    endsAtMs: now + countdownDuration(String(minutes)),
  };
}

type ShieldTab = 'Overview' | 'Applications' | 'Profiles' | 'Schedules' | 'Insights';

const tabOptions: UnderlineTabOption<ShieldTab>[] = [
  { id: 'Overview', label: 'Overview' },
  { id: 'Applications', label: 'Apps' },
  { id: 'Profiles', label: 'Modes' },
  { id: 'Schedules', label: 'Schedule' },
  { id: 'Insights', label: 'Insights' },
];

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const allDays = [0, 1, 2, 3, 4, 5, 6];
const blankRule = (): WindowRule => ({
  id: '',
  start_time: '09:00',
  end_time: '11:00',
  days: allDays,
  enabled: true,
});

export function WellbeingCenterPanel({ userId }: { userId: string }) {
  const { colors, notificationsEnabled, hapticsEnabled } = useSettingsStore();
  const subjects = useSubjectStore((s) => s.subjects);
  const strict = useTimerStore((s) => s.strictFocusEnabled);
  const setStrict = useTimerStore((s) => s.setStrictFocusEnabled);
  const idle = useTimerStore((s) => s.status === 'idle');
  const [tab, setTab] = useState<ShieldTab>('Overview');
  const [setup, setSetup] = useState<'wizard' | 'picker' | 'consent' | null>(null);
  const [state, setState] = useState<ShieldState | null>(null);
  const [health, setHealth] = useState<AndroidPermissionHealth | null>(null);
  const [screen, setScreen] = useState<number | null>(null);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [top, setTop] = useState<MostUsedAppSnapshot[]>([]);
  const [name, setName] = useState('');
  const [rule, setRule] = useState(blankRule);
  const [minutes, setMinutes] = useState('45');
  const [error, setError] = useState('');
  const [detox, setDetox] = useState<ActiveDetoxState | null>(null);
  const [completed, setCompleted] = useState(0);
  const [permHistory, setPermHistory] = useState<WellbeingPermissionHistory>(emptyHistory);
  const [showPermissions, setShowPermissions] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const saving = useRef(false);
  const changingCountdown = useRef(false);
  const [goal, setGoal] = useState('');
  const [customAccess,setCustomAccess] = useState('');
  const [quickMinutes, setQuickMinutes] = useState('15');
  const refreshId = useRef(0);
  const lastWrittenUsage = useRef<Map<string, string>>(new Map());
  const active = state?.profiles.find((p) => p.id === state.active);
  const native = Platform.OS === 'android' && isDigitalWellbeingModuleAvailable;

  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    const current = () => refreshId.current === id;
    const status = await readShieldHealth(getPermissionHealth, active?.apps ?? [], current);
    if (!current()) return;
    setHealth(status);
    setNow(Date.now());
    setPermHistory((prev) => {
      const nextGranted = { ...prev.everGranted };
      let changed = false;
      if (status.usageAccessEnabled && !nextGranted.usage_access) {
        nextGranted.usage_access = true;
        changed = true;
      }
      if (status.accessibilityEnabled && status.accessibilityConnected && !nextGranted.accessibility) {
        nextGranted.accessibility = true;
        changed = true;
      }
      if (status.notificationEnabled && !nextGranted.notifications) {
        nextGranted.notifications = true;
        changed = true;
      }
      if (!changed) return prev;
      const updated: WellbeingPermissionHistory = { ...prev, everGranted: nextGranted };
      void AsyncStorage.setItem(permissionHistoryKey(userId), JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    if (!status.usageAccessEnabled) {
      setScreen(null);
      setUsage({});
      setTop([]);
      return;
    }
    const selected = active?.apps.map((app) => app.packageName) ?? [];
    const summary = await todayUsage(selected);
    if (!current()) return;
    setScreen(summary?.total ?? null);
    const rows = summary?.rows ?? [];
    setUsage(
      Object.fromEntries(rows.map((row) => [row.packageName, Math.floor(row.foregroundMillis / 60000)]))
    );
    setTop(rows.filter((row) => row.foregroundMillis >= 60000).slice(0, 4));
    const today = getCurrentLocalDate();
    for (const row of rows.filter(
      (item) => selected.includes(item.packageName) && item.foregroundMillis > 0
    )) {
      const mins = Math.floor(row.foregroundMillis / 60000);
      const signature = `${today}:${mins}:${row.launches}`;
      if (lastWrittenUsage.current.get(row.packageName) === signature) continue;
      lastWrittenUsage.current.set(row.packageName, signature);
      await wellbeingRepository
        .setUsageSnapshot(userId, {
          package_name: row.packageName,
          label: row.label,
          category: detectAppCategory(row.packageName),
          usage_minutes: mins,
          launches: row.launches,
          usage_date: today,
        })
        .catch(() => setError('Could not update local usage history.'));
    }
  }, [active, userId]);

  useEffect(() => {
    let mounted = true;
    void Promise.all([
      loadShield(userId),
      AsyncStorage.getItem(detoxStorageKey(userId)),
      AsyncStorage.getItem(permissionHistoryKey(userId)),
      wellbeingRepository.getDetoxSessions(userId),
    ])
      .then(([saved, session, savedHistory, sessions]) => {
        if (!mounted) return;
        setState(saved);
        setName(saved.profiles.find((row) => row.id === saved.active)?.name ?? '');
        setGoal(saved.profiles.find(row => row.id === saved.active)?.goal ?? '');
        setDetox(session ? JSON.parse(session) : null);
        if (savedHistory) {
          try {
            const parsed = JSON.parse(savedHistory) as Partial<WellbeingPermissionHistory>;
            setPermHistory({
              requested: parsed.requested ?? {},
              everGranted: parsed.everGranted ?? {},
              dismissed: parsed.dismissed ?? {},
            });
          } catch {
            // Keep default empty history if corrupted.
          }
        }
        setCompleted(sessions.filter((row) => row.completed).length);
      })
      .catch(() => setError('Unable to open local profiles.'));
    return () => {
      mounted = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!active) return;
    const invalidate = () => { refreshId.current++; };
    const read = () => void refresh().catch(() => setHealth(null));
    read();
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') read();
    });
    return () => {
      invalidate();
      listener.remove();
    };
  }, [active, refresh, idle, strict, tab, setup]);

  const finish = useCallback(
    async (session: ActiveDetoxState, success: boolean) => {
      if (changingCountdown.current) return;
      changingCountdown.current = true;
      try {
        setDetoxUntil(userId, 0);
        await wellbeingRepository.saveDetoxSession(userId, {
          id: session.id,
          duration_minutes: session.durationMinutes,
          completed: success,
          started_at: new Date(session.startedAtMs).toISOString(),
          ended_at: new Date(success ? session.endsAtMs : Date.now()).toISOString(),
        });
        await AsyncStorage.removeItem(detoxStorageKey(userId));
        setDetox(null);
        if (success) {
          setCompleted(value => value + 1);
          await habitRepository.markCompletedIfEligible(userId, { detoxCompletedToday: 1 });
        }
      } finally {
        changingCountdown.current = false;
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!detox) return;
    let cancelled = false;
    const tick = async () => {
      const status = await getPermissionHealth();
      if (cancelled || changingCountdown.current) return;
      const time = Date.now();
      // Reconcile clock corrections without re-enabling a revoked service.
      const end = status.detoxUntil || detox.endsAtMs;
      if (end <= time) {
        await finish(detox, true);
        return;
      }
      if (Math.abs(end - detox.endsAtMs) > 1000) {
        const adjusted = { ...detox, endsAtMs: end, startedAtMs: end - detox.durationMinutes * 60000 };
        setDetox(adjusted);
        await AsyncStorage.setItem(detoxStorageKey(userId), JSON.stringify(adjusted));
      }
      setHealth(status);
      setNow(time);
    };
    const timer = setTimeout(() => {
      void tick().catch(() => setError('Could not update countdown. Reopen Digital wellbeing to retry.'));
    }, Math.max(0, Math.min(15000, detox.endsAtMs - Date.now())));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [detox, finish, now, userId]);

  useEffect(() => {
    const time = Date.now();
    const ends = [health?.breakUntil, health?.studyUntil, ...Object.values(health?.quickUntil ?? {})]
      .filter((end): end is number => !!end && end > time);
    if (active?.schedules.some(item => item.enabled)) ends.push(time + 60000 - (time % 60000));
    const remaining = Math.min(...ends) - time;
    if (remaining <= 0 || remaining > 86400000) return;
    const timer = setTimeout(() => {
      setNow(Date.now());
      if (health?.breakUntil && health.breakUntil > time && health.breakUntil <= Date.now()) {
        void refresh().catch(() => setHealth(null));
      }
    }, remaining + 300);
    return () => clearTimeout(timer);
  }, [health, active, now, refresh]);

  const body = { color: colors.textSecondary, lineHeight: 20, fontSize: Typography.fontSize.sm };
  const caption = { color: colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 17 };
  const sectionTitle = { color: colors.text, fontWeight: '700' as const, fontSize: Typography.fontSize.base };
  const field = [
    styles.field,
    { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text },
  ];

  if (!state || !active) {
    return (
      <Card variant="outlined">
        <Text style={body}>{error || 'Opening local profiles…'}</Text>
      </Card>
    );
  }

  const profile = active;
  const snapshot = state;
  const upcoming = nextWindow(profile.schedules, new Date(now));
  const paused = (health?.breakUntil ?? 0) > now;
  const smart = !!health?.smartRunning && !!health.smartEnabled;
  const advanced = !!health?.advancedAvailable && !!health.accessibilityConsent;
  const { ready, running, available, title: status } = studyProtection(health, profile.apps, strict, now);
  const subjectName = profile.subject
    ? subjects.find(subject => subject.id === profile.subject)?.name ?? 'Unavailable subject'
    : 'Any subject';
  const countdownActive = ready && (health?.detoxUntil ?? 0) > now;
  const quickActive = ready && Object.values(health?.quickUntil ?? {}).some(end => end > now);
  const scheduled = ready && profile.schedules.some(item => isRestrictionActiveAt(item, new Date(now)));
  const locked = smart && (profile.level ?? 2) >= 3 &&
    (scheduled || countdownActive || quickActive || running);
  const manuallyBlocking = ready && !!health?.manualBlock;
  const statusColor = ready ? colors.accent : paused ? colors.warning : colors.textSecondary;
  const permInput = {
    isAndroid: Platform.OS === 'android',
    moduleAvailable: isDigitalWellbeingModuleAvailable,
    health,
    history: permHistory,
  };
  const capabilityLevel = getActiveCapabilityLevel(permInput);
  const permissionCards = buildWellbeingPermissions(permInput);

  const recordPermissionAction = (
    id: WellbeingPermissionId,
    field: 'requested' | 'dismissed',
    callback?: () => void
  ) => {
    setPermHistory((prev) => {
      const updated: WellbeingPermissionHistory = {
        ...prev,
        [field]: { ...prev[field], [id]: true },
      };
      void AsyncStorage.setItem(permissionHistoryKey(userId), JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    callback?.();
  };

  async function commit(next: ShieldState) {
    if (locked) {
      setError('This commitment is active. Request time from the blocked app or use Emergency exit.');
      throw new Error('Active commitment');
    }
    if (saving.current) throw new Error('Save in progress');
    saving.current = true;
    setError('');
    try {
      const saved = await saveShield(userId, next);
      setState(saved);
      const selected = saved.profiles.find((row) => row.id === saved.active)!;
      if (selected.id !== profile.id || selected.name !== profile.name) setName(selected.name);
      if (selected.id !== profile.id) {
        setRule(blankRule());
        setGoal(selected.goal ?? '');
      }
      void refreshShieldReminders(userId, notificationsEnabled).catch(() =>
        setError('Check Android notification permissions.')
      );
      return selected;
    } catch (problem) {
      setError('Could not apply this profile. Check the selection and try again.');
      throw problem;
    } finally {
      saving.current = false;
    }
  }

  function replace(next: ShieldProfile) {
    return commit({ ...snapshot, profiles: snapshot.profiles.map((p) => (p.id === next.id ? next : p)) });
  }

  const edit = (changes: Partial<ShieldProfile>) => void replace({ ...profile, ...changes }).catch(() => {});
  const change = (next: ShieldState) => {
    if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
    const apply = () => void commit(next).catch(() => {});
    if (next.active !== profile.id && (countdownActive || quickActive || manuallyBlocking || running || scheduled)) {
      Alert.alert('Switch the active group?',
        'Countdown and study rules will follow the new selection. Apps outside the new group lose their Quick Blocks. Only the new group’s schedules, limits and manual setting will apply.',
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Switch group', onPress: apply }]);
      return;
    }
    apply();
  };

  function create(duplicate: boolean, id: string) {
    const row = duplicate ? profile : defaultProfiles().profiles[4];
    change({
      active: id,
      profiles: [
        ...snapshot.profiles,
        { ...row, id, manual: false, name: duplicate ? `${row.name} copy` : 'Custom Profile' },
      ],
    });
  }

  async function toggleSmart(enable: boolean) {
    try {
      setError('');
      if (enable) {
        const checked = await applyProfile(userId, profile);
        if (!checked.apps.length || checked.apps.length !== profile.apps.length) {
          setError('Review the selected apps before starting Smart Shield.');
          return;
        }
      }
      if (!setSmartShield(userId, enable)) throw new Error();
      await refresh();
    } catch {
      setError('Could not change Smart Shield. Check Android permissions and retry.');
    }
  }

  async function startDetox(duration: number) {
    if (changingCountdown.current || detox || !countdownDuration(String(duration))) return;
    changingCountdown.current = true;
    const next = buildActiveDetoxState(duration);
    try {
      await wellbeingRepository.saveDetoxSession(userId, {
        id: next.id,
        duration_minutes: duration,
        completed: false,
      });
      await AsyncStorage.setItem(detoxStorageKey(userId), JSON.stringify(next));
      setNow(Date.now());
      setDetox(next);
      if (ready && !setDetoxUntil(userId, next.endsAtMs)) {
        setError('Countdown started without app blocking. Review Shield access.');
      }
      void refresh().catch(() => setHealth(null));
      if (hapticsEnabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setError('Could not start a local detox.');
    } finally {
      changingCountdown.current = false;
    }
  }

  return (
    <View style={styles.stack}>
      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: BorderRadius['2xl'],
          padding: Spacing.lg,
          alignItems: 'center',
          gap: Spacing.sm,
        }}
      >
        <ProgressRing
          size={76}
          strokeWidth={5}
          progress={manuallyBlocking || countdownActive || quickActive || scheduled || running ? 1 : ready ? 0.65 : 0.15}
          color={statusColor}
          backgroundColor={colors.surfaceSecondary}
        >
          <View
            style={{
              width: 54,
              height: 54,
              borderRadius: 27,
              backgroundColor: manuallyBlocking || countdownActive || quickActive || scheduled || running
                ? colors.accentLight
                : colors.surfaceSecondary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={manuallyBlocking || countdownActive || quickActive || scheduled || running ? 'shield-checkmark' : 'shield-outline'}
              size={26}
              color={statusColor}
            />
          </View>
        </ProgressRing>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, letterSpacing: 0.3 }}>
          {profile.name} · {health?.mixedWindow ? 'Limited' : manuallyBlocking || countdownActive || quickActive || scheduled ? 'Blocking' : running ? 'Studying' : paused ? 'Paused' : ready ? 'Ready' : 'Off'}
        </Text>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, textAlign: 'center', letterSpacing: -0.4 }}>
          {manuallyBlocking ? 'Manual blocking' : countdownActive ? 'Countdown active' : quickActive ? 'Quick Block active' : scheduled ? 'Schedule active' : status}
        </Text>
        <Text style={[body, { textAlign: 'center' }]}>
          {profile.apps.length} selected · {health?.filterCount ?? 0} verified by Android
          {running ? ' · Study rule active.' : ready && strict
            ? ' · Starts with a matching focus session.' : ' · Study blocking is inactive.'}
        </Text>

        {!locked && (advanced || smart) && !paused && (
          <Button
            size="sm"
            variant="secondary"
            title="Pause Distraction Shield"
            onPress={() => {
              emergencyExitFocus();
              void refresh();
            }}
            style={{ marginTop: 4 }}
          />
        )}
        {(advanced || smart) && paused && (
          <Button
            size="sm"
            title="Resume rules"
            onPress={() => {
              pauseShield(0);
              void refresh();
            }}
            style={{ marginTop: 4 }}
          />
        )}
      </View>

      {/* Soft 3-column Elysium stat row (real state only) */}
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        {[
          {
            label: 'Screen time',
            value: screen !== null ? `${Math.round(screen / 60000)}m` : 'Unavailable',
            color: colors.text,
          },
          { label: 'Selected apps', value: String(profile.apps.length), color: colors.accent },
          {
            label: 'Shield state',
            value: !native
              ? 'Timers only'
              : smart
                ? paused ? 'Paused' : 'Active'
                : ready ? 'Ready' : 'Setup',
            color: !native ? colors.textSecondary : statusColor,
          },
        ].map((stat) => (
          <View
            key={stat.label}
            style={{
              flex: 1,
              backgroundColor: colors.surface,
              borderRadius: BorderRadius.xl,
              paddingVertical: 14,
              paddingHorizontal: 10,
              alignItems: 'center',
              gap: 2,
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: '800', color: stat.color }} tabularNums numberOfLines={1}>
              {stat.value}
            </Text>
            <Text style={{ fontSize: 11, color: colors.textSecondary }} numberOfLines={1}>
              {stat.label}
            </Text>
          </View>
        ))}
      </View>

      {(health?.smartAvailable || (health && !health.smartAvailable && !health.advancedAvailable) || (available && !ready && profile.apps.length > 0) || (needsShieldConsent(health) && profile.apps.length > 0) || advanced || health?.accessibilityEnabled) && (
        <View style={{ backgroundColor: colors.surface, borderRadius: BorderRadius.xl, padding: Spacing.base, gap: Spacing.sm }}>
          {health?.smartAvailable && (
            <View style={styles.stack}>
              <Text style={sectionTitle}>Smart Shield · {smart ? paused ? 'Paused' : 'Running' : 'Off'}</Text>

              {health.windowAvailable && <View style={styles.stack}>
                <Text style={sectionTitle}>Window Shield · {health.windowConsent && health.accessibilityConnected ? smart && !paused ? 'Connected' : 'Idle' : 'Off'}</Text>

                {!health.windowConsent ? <Button title="Review Window Shield" onPress={() =>
                  Alert.alert('Allow window detection?', 'When Smart Shield runs, use Accessibility to match selected app events to window IDs and cover restricted panes. Android grants access to window content. 7ask does not read text or send window data. Turn it off here or in Android settings.', [
                    {text:'Cancel',style:'cancel'},
                    {text:'Agree and open settings',onPress:()=>{setAccessibilityConsent(true);void refresh();openAccessibilitySettings();}},
                  ])}/> : <>
                  {!health.accessibilityConnected && <Button title="Open Accessibility settings" onPress={openAccessibilitySettings}/>}
                  <Button title="Turn off Window Shield" variant="outline" onPress={()=>{setAccessibilityConsent(false);void refresh();}}/>
                </>}
              </View>}
              {health.mixedWindow && <Text style={[body,{color:colors.warning}]}>Multiple apps detected. Protection is limited to avoid covering allowed apps.</Text>}
              {locked && <Text style={body}>Commitment active · Open a restricted app to request temporary access. Your schedule stays in place.</Text>}
              {!health.usageAccessEnabled && <Button title="Allow usage access" onPress={openUsageAccessSettings} />}
              {!health.overlayAllowed && <Button title="Allow 7ask to appear on top" onPress={openOverlaySettings} />}
              {!health.notificationEnabled && <Button title="Enable the stop notification" onPress={openNotificationSettings} />}
              {!smart && !profile.apps.length && <Button title="Select apps" onPress={() => setTab('Applications')} />}
              <Button title={smart ? locked ? 'Emergency exit · Stop Shield' : 'Stop Smart Shield' : 'Start Smart Shield'}
                disabled={!smart && (!idle || !profile.apps.length || !health.usageAccessEnabled || !health.overlayAllowed || !health.notificationEnabled)}
                onPress={() => void toggleSmart(!smart)} />
              {health.smartEnabled && !smart && <Button title="Cancel protection" onPress={() => void toggleSmart(false)} />}
              <Text style={caption}>Stopping keeps your rules. If a payment app objects to overlays, stop Shield and revoke Appear on top in Android settings.</Text>
            </View>
          )}
          {health && !health.smartAvailable && !health.advancedAvailable && (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} />
              </View>
              <View style={{  gap: 2 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.text }}>
                  Voluntary Focus Timers Active
                </Text>

              </View>
            </View>
          )}
          {available && !ready && profile.apps.length > 0 && (
            <Button title="Reapply selected apps" onPress={() => {
              void applyProfile(userId, profile).then(() => refresh())
                .catch(() => setError('Check your selected apps and try again.'));
            }} />
          )}
          {needsShieldConsent(health) && profile.apps.length > 0 && (
            <Button
              title="Review Accessibility consent"
              onPress={() => setSetup('consent')}
            />
          )}
          {!health?.windowAvailable && (advanced || health?.accessibilityEnabled) && (
            <View style={[styles.compatBox, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary }]}>

              <View style={styles.actionRow}>
                <Button
                  size="sm"
                  title="Turn Off Advanced Protection"
                  variant="outline"
                  onPress={() => {
                    setAccessibilityConsent(false);
                    void refresh();
                  }}
                />
                <Button
                  size="sm"
                  title="Accessibility settings"
                  variant="ghost"
                  onPress={openAccessibilitySettings}
                />
              </View>
            </View>
          )}
        </View>
      )}

      <UnderlineTabs
        options={tabOptions}
        selectedId={tab}
        onSelect={(nextTab) => {
          setTab(nextTab);
          setNow(Date.now());
        }}
      />

      {!!error && (
        <View style={[styles.errorBanner, { borderColor: colors.warning, backgroundColor: colors.surfaceSecondary }]}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
          <Text style={[caption, { color: colors.warning, flex: 1 }]}>{error}</Text>
        </View>
      )}

      {tab === 'Insights' && <FortressInsights key={userId} owner={userId} />}
      {tab === 'Overview' && health?.smartAvailable && (
        <Card variant="outlined" style={styles.listCard}>
          <Text style={sectionTitle}>Before opening · {profile.name}</Text>
          <Text style={body}>Pause before every selected app, even outside a study session. Access uses your remaining time passes.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[0, 5, 10, 15, 30, 60].map(seconds => (
              <Chip key={seconds} label={seconds ? seconds + 's' : 'Off'}
                selected={(profile.mindfulSeconds ?? 0) === seconds}
                onPress={() => idle && edit({ mindfulSeconds: seconds })} />
            ))}
          </View>
          {([
            ['groupDaily', 'Daily minutes across all selected apps', [0, 15, 30, 60, 90, 120]],
            ['groupHourly', 'Minutes per clock hour across all selected apps', [0, 5, 10, 15, 30, 45]],
            ['openLimit', 'Openings per app each day', [0, 3, 5, 10, 15, 20]],
          ] as const).map(([key, title, presets]) => (
            <View key={key} style={styles.stack}>
              <Text style={sectionTitle}>{title}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {presets.map(value => (
                  <Chip key={value} label={value ? String(value) : 'Off'}
                    selected={(profile[key] ?? 0) === value}
                    onPress={() => idle && edit({ [key]: value })} />
                ))}
              </View>
            </View>
          ))}
          <Text style={caption}>Estimates use Android activity events. Switching screens inside an app can affect the count.</Text>
          <Text style={sectionTitle}>Commitment</Text>
          <Text style={body}>Choose a wait before access. Strict and Fortress lock profile edits during active commitments. Emergency exit stays available.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {['Flexible · 0s', 'Balanced · 5s', 'Strict · 15s', 'Fortress · 60s'].map((label, i) => (
              <Chip key={label} label={label} selected={(profile.level ?? 2) === i + 1}
                onPress={() => idle && edit({ level: i + 1 })} />
            ))}
          </View>
        </Card>
        )}
      {tab === 'Overview' && health?.smartAvailable && health.allowance && (
        <Card variant="outlined" style={styles.listCard}>
          <Text style={sectionTitle}>Time passes</Text>
          <Text style={body}>{health.allowance.requests} of {profile.accessRequests ?? 3} used · {Math.max(0,(profile.accessDaily ?? 900)-health.allowance.seconds)}s left today</Text>
          <Text style={caption}>Charged when granted, even if you leave early. All groups share today’s usage. Resets at local midnight. Changing groups changes the cap.</Text>
          {health.allowance.next > now && <Text style={caption}>Next request after {new Date(health.allowance.next).toLocaleTimeString()}</Text>}
          {([
            ['accessMax','Maximum per pass (seconds)',[30,60,120,300,600,900,1800],300],
            ['accessDaily','Daily budget (minutes)',[1,5,10,15,30,60],900],
            ['accessRequests','Requests per day',[1,2,3,5,10],3],
            ['accessCooldown','Cooldown after a pass (minutes)',[0,5,15,30,60],1800],
          ] as const).map(([key,label,values,fallback])=><View key={key} style={styles.stackTight}>
            <Text style={body}>{label}</Text>
            <View style={styles.chipRow}>{values.map(value=>{
              const n = key==='accessDaily'||key==='accessCooldown' ? value*60 : value;
              return <Chip key={value} disabled={locked} label={String(value)} selected={(profile[key]??fallback)===n} onPress={()=>edit({[key]:n})}/>;
            })}</View>
          </View>)}
          <TextInput style={field} editable={!locked} keyboardType="numeric" maxLength={4} placeholderTextColor={colors.textSecondary}
            placeholder={'Custom maximum · '+(profile.accessMax??300)+' seconds'} accessibilityLabel="Custom pass maximum in seconds"
            value={customAccess} onChangeText={setCustomAccess}/>
          {!!customAccess && <Button title="Save maximum" size="sm" disabled={locked || !/^\d+$/.test(customAccess) || +customAccess<30 || +customAccess>1800}
            onPress={()=>{edit({accessMax:+customAccess});setCustomAccess('');}}/>}
          <View style={styles.switchRow}><Text style={body}>Allow the whole group</Text>
            <Switch disabled={locked} value={!!profile.accessGroup} onValueChange={accessGroup=>edit({accessGroup})}/></View>
        </Card>
      )}
      {tab === 'Overview' && (
        <View style={styles.sectionStack}>
          {/* Selected Apps + Protection Settings Summary Row */}
          <View style={{ backgroundColor: colors.surface, borderRadius: BorderRadius.xl, padding: Spacing.base, gap: Spacing.md }}>
            <View style={styles.cardHeaderRow}>
              <Text style={sectionTitle}>Selected apps</Text>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setTab('Applications')}
              >
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.accent }}>
                  {profile.apps.length > 0 ? 'Manage' : 'Select apps'}
                </Text>
              </TouchableOpacity>
            </View>
            {profile.apps.length > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {profile.apps.slice(0, 6).map((app) => (
                  <AppIcon key={app.packageName} packageName={app.packageName} size={34} />
                ))}
                {profile.apps.length > 6 && (
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>
                      +{profile.apps.length - 6}
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <Text style={caption}>
                No apps selected yet. Choose distracting apps to pause during focus sessions.
              </Text>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setSettingsSheetOpen(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: Spacing.sm,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.borderSubtle,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="options-outline" size={18} color={colors.accent} />
                <View>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Protection settings</Text>
                  <Text style={caption}>
                    {strict ? 'Block during study on' : 'Study blocking off'} · {profile.name}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            </TouchableOpacity>
          </View>

          <BottomSheet
            visible={settingsSheetOpen}
            onClose={() => setSettingsSheetOpen(false)}
            title="Protection settings"
            subtitle={`${profile.name} · ${subjectName}`}
          >
            <View style={{ gap: Spacing.md, paddingBottom: Spacing.md }}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={sectionTitle}>Block during study</Text>
                  <Text style={caption}>{subjectName} · {profile.name}</Text>
                </View>
                <Switch
                  accessibilityLabel="Block during study"
                  value={strict}
                  disabled={!idle || !(health?.advancedAvailable || health?.smartAvailable)}
                  onValueChange={(value) => void setStrict(value, userId)}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={[sectionTitle, { flex: 1 }]}>Keep blocking during breaks</Text>
                <Switch
                  accessibilityLabel="Keep blocking during breaks"
                  value={!!profile.blockBreaks}
                  disabled={!strict || !idle}
                  onValueChange={(blockBreaks) => edit({ blockBreaks })}
                />
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={sectionTitle}>Manual blocking</Text>
                  <Text style={caption}>Block selected apps until switched off or paused.</Text>
                </View>
                <Switch
                  accessibilityLabel="Manual blocking"
                  value={!!profile.manual}
                  disabled={!ready && !profile.manual}
                  onValueChange={(manual) => edit({ manual })}
                />
              </View>
              <View style={styles.actionRow}>
                <Button
                  title="Edit apps"
                  variant="secondary"
                  size="sm"
                  disabled={!native}
                  onPress={() => {
                    setSettingsSheetOpen(false);
                    setSetup('picker');
                  }}
                />
                <Button
                  title="Refresh status"
                  variant="ghost"
                  size="sm"
                  onPress={() => void refresh()}
                />
              </View>
            </View>
          </BottomSheet>

          <View style={styles.metricGrid}>
            <View style={[styles.metricCard, { backgroundColor: colors.surface, borderRadius: BorderRadius.xl }]}>
              <Text style={caption}>Upcoming window</Text>
              <Text numberOfLines={2} style={[styles.metricSchedule, { color: colors.text }]}>
                {upcoming
                  ? upcoming.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
                  : 'None scheduled'}
              </Text>
              <Text style={caption}>{profile.schedules.filter((s) => s.enabled).length} enabled</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.surface, borderRadius: BorderRadius.xl }]}>
              <Text style={caption}>Completed countdowns</Text>
              <Text style={[styles.metricValue, { color: colors.text }]}>{completed}</Text>
              <Text style={caption}>{ready ? `${getBlockedAttemptsCount()} blocked today` : 'Timer mode'}</Text>
            </View>
          </View>

          {native ? (
            <View style={styles.sectionStack}>
              <Card variant="flat" style={styles.inlineNotice}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.accent} />
                <Text style={[caption, { flex: 1 }]}>
                  Level {capabilityLevel} active · Level 1 Standard Focus always works without Usage Access or Accessibility.
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={showPermissions ? 'Hide permission controls' : 'Manage permissions'}
                  onPress={() => setShowPermissions((value) => !value)}
                  style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: Spacing.xs }}
                >
                  <Text style={[caption, { color: colors.accent, fontWeight: '700' }]}>
                    {showPermissions ? 'Hide' : 'Permissions'}
                  </Text>
                </TouchableOpacity>
              </Card>

              <View style={styles.actionRow}>
                <View style={{ flex: 1 }}>
                  <Button title="Set up Distraction Shield" onPress={() => setSetup('wizard')} />
                </View>
                <Button
                  title={health?.usageAccessEnabled ? 'Usage access' : 'Screen time'}
                  variant="outline"
                  onPress={() =>
                    recordPermissionAction('usage_access', 'requested', openUsageAccessSettings)
                  }
                />
              </View>

              {(showPermissions || (!health?.usageAccessEnabled && !permHistory.dismissed.usage_access)) &&
                permissionCards.map((perm) => (
                  <PermissionCard
                    key={perm.id}
                    permission={perm}
                    onOpenSettings={() =>
                      recordPermissionAction(perm.id, 'requested', perm.openSettings)
                    }
                    onContinueWithout={() =>
                      recordPermissionAction(perm.id, 'dismissed')
                    }
                    continueLabel="Continue without"
                  />
                ))}
            </View>
          ) : (
            <Card variant="flat" style={styles.inlineNotice}>
              <Ionicons name="phone-portrait-outline" size={16} color={colors.textSecondary} />
              <Text style={[caption, { flex: 1 }]}>
                The native application picker and screen-time estimate require the Android build.
              </Text>
            </Card>
          )}

          {health?.usageAccessEnabled && top.length > 0 && (
            <Card variant="outlined" style={styles.listCard}>
              <View style={styles.cardHeaderRow}>
                <Text style={sectionTitle}>Most used today</Text>
                <Text style={caption}>On this device</Text>
              </View>
              {top.slice(0, 4).map((row, idx) => (
                <View
                  key={row.packageName}
                  style={[
                    styles.compactRow,
                    idx < Math.min(top.length, 4) - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <AppIcon packageName={row.packageName} size={32} />
                  <Text numberOfLines={1} style={[styles.rowLabel, { color: colors.text }]}>
                    {row.label}
                  </Text>
                  <Text style={[styles.rowValue, { color: colors.textSecondary }]}>
                    {Math.floor(row.foregroundMillis / 60000)}m
                  </Text>
                </View>
              ))}
            </Card>
          )}

          {ready && (
            <Card variant="flat" style={styles.breakCard}>
              <View style={{ flex: 1 }}>
                <Text style={sectionTitle}>{getBlockedAttemptsCount()} redirects today</Text>
                <Text style={caption}>Need a short pause? Active rules resume automatically.</Text>
              </View>
              <Button
                size="sm"
                disabled={locked}
                title={locked ? "Committed" : "5m break"}
                variant="outline"
                onPress={() => {
                  pauseShield(Date.now() + 300_000);
                  void refresh();
                }}
              />
            </Card>
          )}

          <Card variant="outlined" style={styles.listCard}>
            <View style={styles.cardHeaderRow}>
              <Text style={sectionTitle}>Independent countdown</Text>
              <Text style={caption}>{completed} completed</Text>
            </View>
            {detox ? (
              <View style={styles.stackTight}>
                <Text style={body}>
                  {Math.max(0, Math.ceil((detox.endsAtMs - now) / 60000))} min remaining · Ends {new Date(detox.endsAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
                <Text style={caption}>
                  {countdownActive ? 'Blocking the selected apps, even outside study sessions.' : 'Timer only. App blocking is inactive for this countdown.'}
                </Text>
                <ProgressBar
                  progress={Math.min(1, (now - detox.startedAtMs) / (detox.endsAtMs - detox.startedAtMs))}
                />
                <Button
                  size="sm"
                  disabled={locked}
                  title={locked ? "Commitment active" : "End countdown"}
                  variant="outline"
                  onPress={() => void finish(detox, false).catch(() => setError('Could not save history.'))}
                />
              </View>
            ) : (
              <View style={styles.stackTight}>
                <View style={styles.chipRow}>
                  {[15, 30, 60, 120].map((value) => (
                    <Chip
                      key={value}
                      label={value % 60 === 0 ? `${value / 60}h` : `${value}m`}
                      selected={String(value) === minutes}
                      onPress={() => setMinutes(String(value))}
                    />
                  ))}
                </View>
                <View style={styles.detoxInputRow}>
                  <TextInput
                    style={[field, styles.detoxField]}
                    accessibilityLabel="Custom countdown minutes"
                    keyboardType="numeric"
                    placeholder="Custom min (1–1440)"
                    placeholderTextColor={colors.textTertiary}
                    value={minutes}
                    onChangeText={setMinutes}
                  />
                  <Button
                    title={ready ? 'Start block' : 'Start timer'}
                    disabled={!countdownDuration(minutes)}
                    onPress={() => void startDetox(+minutes)}
                  />
                </View>
              </View>
            )}
          </Card>
        </View>
      )}

      {tab === 'Applications' && (
        <View style={styles.sectionStack}>
          <Card variant="outlined" style={styles.listCard}>
            <View style={styles.cardHeaderRow}>
              <Text style={sectionTitle}>Selected apps</Text>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.accent} />
            </View>
            <Text style={body}>
              Choose eligible installed apps. Known payment and essential apps are hidden.
              Leave out anything you use for banking or sign-in.
            </Text>
            <Button
              title="Choose installed apps"
              disabled={!native}
              onPress={() => setSetup('picker')}
            />
          </Card>

          <View style={styles.cardHeaderRow}>
            <Text style={sectionTitle}>Selected applications · {profile.apps.length}</Text>
            {!!profile.apps.length && !locked && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Remove all restrictions"
                onPress={() =>
                  Alert.alert(
                    'Remove restrictions?',
                    `Clear all ${profile.apps.length} selected apps from ${profile.name}?`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove all',
                        style: 'destructive',
                        onPress: () => edit(withSelection(profile, [])),
                      },
                    ]
                  )
                }
              >
                <Text style={[caption, { color: colors.warning, fontWeight: '600' }]}>
                  Remove restrictions
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {ready && (
            <Card variant="outlined" style={styles.listCard}>
              <Text style={sectionTitle}>Quick Block</Text>
              <Text style={caption}>Daily limits need Usage Access. Shield checks when a selected app opens or changes windows. An app already in use may stay open until its next window change.</Text>
              <Text style={caption}>Set minutes below, then tap Quick Block on an app. Other rules stay active.</Text>
              <TextInput style={field} accessibilityLabel="Quick Block minutes" keyboardType="numeric"
                value={quickMinutes} maxLength={4} onChangeText={setQuickMinutes} />
              {!countdownDuration(quickMinutes) && <Text style={caption}>Enter 1–1440 minutes.</Text>}
            </Card>
          )}
          {profile.apps.length === 0 ? (
            <Card variant="flat" style={styles.inlineNotice}>
              <Ionicons name="apps-outline" size={18} color={colors.textSecondary} />
              <Text style={[caption, { flex: 1 }]}>
                No apps selected yet. Newly installed apps stay unrestricted until you choose them.
              </Text>
            </Card>
          ) : (
            <Card variant="outlined" style={styles.appListCard}>
              {profile.apps.map((app, index) => {
                const pkg = app.packageName;
                const limit = profile.limits[pkg] || 0;
                const used = usage[pkg];
                const quickEnd = health?.quickUntil?.[pkg] ?? 0;
                return (
                  <View
                    key={pkg}
                    style={[
                      styles.selectedAppItem,
                      index < profile.apps.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.compactRow}>
                      <AppIcon packageName={pkg} size={36} />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={[styles.rowLabel, { color: colors.text }]}>
                          {app.label}
                        </Text>
                        <Text style={caption}>
                          {used != null ? `${used} min today` : 'Usage access optional'}
                          {limit ? ` · Limit ${limit}m` : ' · No daily limit'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${app.label}`}
                        style={styles.removeBtn}
                        onPress={() =>
                          edit(
                            withSelection(
                              profile,
                              profile.apps.filter((item) => item.packageName !== pkg)
                            )
                          )
                        }
                      >
                        <Ionicons name="close-outline" size={20} color={colors.textSecondary} />
                      </TouchableOpacity>
                    </View>
                    {!!limit && used != null && (
                      <ProgressBar progress={Math.min(1, used / limit)} />
                    )}
                    <View style={styles.chipRow}>
                      {[0, 15, 20, 30, 45, 60, 120].map((value) => (
                        <Chip
                          key={value}
                          label={value ? `${value}m` : 'No limit'}
                          selected={limit === value}
                          onPress={() => {
                            const nextLimits = { ...profile.limits };
                            if (value === 0) delete nextLimits[pkg];
                            else nextLimits[pkg] = value;
                            edit({ limits: nextLimits });
                          }}
                        />
                      ))}
                      {(ready || quickEnd > now) && (
                        <Chip
                          label={quickEnd > now ? 'End Quick Block · ' + Math.ceil((quickEnd - now) / 60000) + 'm'
                            : 'Quick Block · ' + quickMinutes + 'm'}
                          disabled={locked || (quickEnd <= now && !countdownDuration(quickMinutes))}
                          onPress={() => {
                            const until = quickEnd > now ? 0 : Date.now() + countdownDuration(quickMinutes);
                            void applyProfile(userId, profile, { [pkg]: until })
                              .then(result => {
                                if (!result.apps.some(app => app.packageName === pkg)) throw new Error();
                                return refresh();
                              })
                              .catch(() => setError('Could not change Quick Block.'));
                          }}
                        />
                      )}
                    </View>
                  </View>
                );
              })}
            </Card>
          )}
        </View>
      )}

      {tab === 'Profiles' && (
        <View style={styles.sectionStack}>
          <Text style={caption}>
            Only the selected profile is active. Switching changes its apps, limits, and schedules.
          </Text>
          <View style={styles.chipRow}>
            {snapshot.profiles.map((p) => (
              <Chip
                key={p.id}
                label={`${p.icon} ${p.name}`}
                selected={p.id === profile.id}
                onPress={() => change({ ...snapshot, active: p.id })}
              />
            ))}
          </View>

          <Card variant="outlined" style={styles.listCard}>
            <Text style={sectionTitle}>Edit profile</Text>
            <View style={styles.renameRow}>
              <TextInput
                style={[field, { flex: 1 }]}
                value={name}
                onChangeText={setName}
                maxLength={48}
                placeholder="Profile name"
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Profile name"
              />
              <Button
                size="sm"
                title="Rename"
                variant="outline"
                disabled={!name.trim() || name.trim() === profile.name}
                onPress={() => edit({ name: name.trim() })}
              />
            </View>

            <View style={styles.chipRow}>
              <Chip label="Create" onPress={() => create(false, String(Date.now()))} />
              <Chip label="Duplicate" onPress={() => create(true, String(Date.now()))} />
              <Chip
                label="Delete"
                disabled={snapshot.profiles.length === 1}
                onPress={() =>
                  Alert.alert('Delete this profile?', 'Switches to the first remaining profile.', [
                    { text: 'Cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        const profiles = snapshot.profiles.filter((p) => p.id !== profile.id);
                        change({ profiles, active: profiles[0].id });
                      },
                    },
                  ])
                }
              />
            </View>

            <Text style={caption}>Icon & accent</Text>
            <View style={styles.chipRow}>
              {icons.map((icon) => (
                <Chip key={icon} label={icon} selected={profile.icon === icon} onPress={() => edit({ icon })} />
              ))}
            </View>
            <View style={styles.chipRow}>
              {palette.map((color, i) => (
                <TouchableOpacity
                  key={color}
                  accessibilityRole="button"
                  accessibilityLabel={['Sage', 'Sky', 'Amber', 'Lilac', 'Rose'][i]}
                  accessibilityState={{ selected: profile.color === color }}
                  onPress={() => edit({ color })}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: color, borderColor: profile.color === color ? colors.text : 'transparent' },
                  ]}
                />
              ))}
            </View>
          </Card>

          <Card variant="outlined" style={styles.listCard}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={sectionTitle}>Use during focus sessions</Text>
                <Text style={caption}>Tie this profile to the timer’s focus switch.</Text>
              </View>
              <Switch
                value={strict}
                disabled={locked || !idle}
                onValueChange={(value) => void setStrict(value, userId)}
                trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                accessibilityLabel="Use during focus sessions"
              />
            </View>
            <Text style={caption}>Restriction screen style</Text>
            <View style={styles.chipRow}>
              {['Minimal', 'Calm', 'Playful', 'Professional', 'Deep Focus', 'Night'].map(style => (
                <Chip key={style} label={style} selected={(profile.style ?? 'Calm') === style}
                  onPress={() => edit({ style })} />
              ))}
            </View>
            <Text style={caption}>Study goal for scheduled sessions</Text>
            <TextInput style={field} value={goal} maxLength={80} onChangeText={setGoal}
              accessibilityLabel="Scheduled study goal" placeholder="Review two exam chapters"
              placeholderTextColor={colors.textTertiary} />
            <Button size="sm" title="Save goal" variant="outline" disabled={goal.trim() === (profile.goal ?? '')}
              onPress={() => edit({ goal: goal.trim() })} />
            <Text style={caption}>Subject filter</Text>
            <View style={styles.chipRow}>
              <Chip label="Any subject" selected={!profile.subject} onPress={() => edit({ subject: '' })} />
              {subjects.map((s) => (
                <Chip
                  key={s.id}
                  label={s.name}
                  selected={profile.subject === s.id}
                  onPress={() => edit({ subject: s.id })}
                />
              ))}
            </View>
            <Button title="Edit selected apps" variant="outline" onPress={() => setTab('Applications')} />
          </Card>
        </View>
      )}

      {tab === 'Schedules' && (
        <View style={styles.sectionStack}>
          <Text style={caption}>
            {profile.name} · Local time. Overnight windows start on the selected day and end the next
            morning.
          </Text>

          {profile.schedules.length > 0 && (
            <Card variant="outlined" style={styles.appListCard}>
              {profile.schedules.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.scheduleItem,
                    idx < profile.schedules.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.compactRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowLabel, { color: colors.text }]}>
                        {item.start_time} – {item.end_time}
                        {isRestrictionActiveAt(item) ? ' · Active now' : ''}
                      </Text>
                      <Text style={caption}>
                        {item.days.map((day) => weekdays[day]).join(' ')}
                      </Text>
                    </View>
                    <Switch
                      value={item.enabled}
                      onValueChange={() =>
                        edit({
                          schedules: profile.schedules.map((row) =>
                            row.id === item.id ? { ...row, enabled: !row.enabled } : row
                          ),
                        })
                      }
                      trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                      accessibilityLabel={`Toggle schedule ${item.start_time} to ${item.end_time}`}
                    />
                  </View>
                  <View style={styles.chipRow}>
                    <Chip label="Edit" onPress={() => setRule(item)} />
                    <Chip
                      label="Remove"
                      onPress={() => {
                        setRule(blankRule());
                        edit({ schedules: profile.schedules.filter((row) => row.id !== item.id) });
                      }}
                    />
                  </View>
                </View>
              ))}
            </Card>
          )}

          <Card variant="outlined" style={styles.listCard}>
            <View style={styles.chipRow}>
              <Chip label="Bedtime · 11 pm–7 am" onPress={() => setRule({ ...blankRule(), start_time: '23:00', end_time: '07:00' })} />
              <Chip label="Exam · weekdays" onPress={() => setRule({ ...blankRule(), days: [1,2,3,4,5], end_time: '12:00' })} />
            </View>
            <Text style={sectionTitle}>{rule.id ? 'Edit window' : 'Add schedule'}</Text>
            <View style={styles.chipRow}>
              <Chip label="Daily" onPress={() => setRule({ ...rule, days: allDays })} />
              <Chip label="Weekdays" onPress={() => setRule({ ...rule, days: [1, 2, 3, 4, 5] })} />
              <Chip label="Weekends" onPress={() => setRule({ ...rule, days: [0, 6] })} />
            </View>
            <View style={styles.chipRow}>
              {weekdays.map((day, i) => (
                <Chip
                  key={day}
                  label={day}
                  selected={rule.days.includes(i)}
                  onPress={() =>
                    setRule({
                      ...rule,
                      days: rule.days.includes(i)
                        ? rule.days.filter((d) => d !== i)
                        : [...rule.days, i].sort(),
                    })
                  }
                />
              ))}
            </View>
            <View style={styles.timeRow}>
              {(['start_time', 'end_time'] as const).map((key) => (
                <View key={key} style={{ flex: 1, gap: 4 }}>
                  <Text style={caption}>{key === 'start_time' ? 'Start (HH:mm)' : 'End (HH:mm)'}</Text>
                  <TextInput
                    style={field}
                    accessibilityLabel={key === 'start_time' ? 'Start HH:mm' : 'End HH:mm'}
                    value={rule[key]}
                    maxLength={5}
                    placeholder="09:00"
                    placeholderTextColor={colors.textTertiary}
                    onChangeText={(text) => setRule({ ...rule, [key]: text })}
                  />
                </View>
              ))}
            </View>
            {!validWindow(rule) && (
              <Text style={[caption, { color: colors.warning }]}>
                Select at least one day and two different times in HH:mm format.
              </Text>
            )}
            <Button
              title={rule.id ? 'Update window' : 'Add schedule'}
              disabled={!validWindow(rule)}
              onPress={() => {
                edit({
                  schedules: [
                    ...profile.schedules.filter((row) => row.id !== rule.id),
                    { ...rule, id: rule.id || String(Date.now()) },
                  ],
                });
                setRule(blankRule());
              }}
            />
          </Card>

          {native && (
            <Card variant="outlined" style={styles.switchCard}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowLabel, { color: colors.text }]}>Schedule reminders</Text>
                  <Text style={caption}>
                    Optional local notification when a focus window begins.
                  </Text>
                </View>
                <Switch
                  value={profile.reminders}
                  onValueChange={() => edit({ reminders: !profile.reminders })}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  accessibilityLabel="Schedule reminders"
                />
              </View>
              {profile.reminders && (!notificationsEnabled || !health?.notificationEnabled) && (
                <Text style={[caption, { color: colors.warning }]}>
                  Enable notifications in 7ask and Android settings to receive reminders.
                </Text>
              )}
            </Card>
          )}
        </View>
      )}

      {setup && (
        <ShieldSetup
          owner={userId}
          profile={profile}
          pickerOnly={setup === 'picker'}
          reviewConsent={setup === 'consent'}
          save={(apps) => replace(withSelection(profile, apps))}
          close={() => {
            setSetup(null);
            setTab('Overview');
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.md },
  sectionStack: { gap: Spacing.md },
  stackTight: { gap: Spacing.sm },
  heroCard: { gap: Spacing.sm, padding: Spacing.base },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  heroTitleCol: { flex: 1, gap: 2 },
  heroStatus: { fontSize: Typography.fontSize.xl, fontWeight: '700' },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 5,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusPillText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  compatBox: { borderWidth: 1, borderRadius: BorderRadius.md, padding: Spacing.sm, gap: Spacing.sm },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
  },
  metricGrid: { flexDirection: 'row', gap: Spacing.sm },
  metricCard: { flex: 1, gap: 3, padding: Spacing.md },
  metricValue: { fontSize: Typography.fontSize['2xl'], fontWeight: '700' },
  metricSchedule: { fontSize: Typography.fontSize.sm, fontWeight: '700', marginTop: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center' },
  inlineNotice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
  listCard: { gap: Spacing.sm },
  appListCard: { padding: 0, overflow: 'hidden' },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  compactRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  rowLabel: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  rowValue: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  breakCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs + 2, alignItems: 'center' },
  detoxInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  detoxField: { width: 92 },
  selectedAppItem: { padding: Spacing.md, gap: Spacing.sm },
  removeBtn: { width: TouchTarget.compact - 8, height: TouchTarget.compact - 8, alignItems: 'center', justifyContent: 'center' },
  renameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  colorSwatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
  switchCard: { gap: Spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  scheduleItem: { padding: Spacing.md, gap: Spacing.sm },
  timeRow: { flexDirection: 'row', gap: Spacing.sm },
  field: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, minHeight: TouchTarget.compact },
});
