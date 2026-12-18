import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FlowCard } from '../ui/FlowCard';
import { ProgressBar } from '../ui/ProgressBar';
import { UnderlineTabs, type UnderlineTabOption } from '../ui/UnderlineTabs';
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
  defaultProfiles,
  icons,
  palette,
  nextWindow,
  shieldStatus,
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
const DETOX_PRESETS = [30, 60, 120, 240];

function buildActiveDetoxState(minutes: number): ActiveDetoxState {
  const now = Date.now();
  return {
    id: `detox_${now}`,
    durationMinutes: minutes,
    startedAtMs: now,
    endsAtMs: now + minutes * 60_000,
  };
}

type ShieldTab = 'Overview' | 'Applications' | 'Profiles' | 'Schedules';

const tabOptions: UnderlineTabOption<ShieldTab>[] = [
  { id: 'Overview', label: 'Overview' },
  { id: 'Applications', label: 'Apps' },
  { id: 'Profiles', label: 'Profiles' },
  { id: 'Schedules', label: 'Schedules' },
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
  const [setup, setSetup] = useState<'wizard' | 'picker' | null>(null);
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
  const [now, setNow] = useState(Date.now);
  const saving = useRef(false);
  const lastWrittenUsage = useRef<Map<string, string>>(new Map());
  const active = state?.profiles.find((p) => p.id === state.active);
  const native = Platform.OS === 'android' && isDigitalWellbeingModuleAvailable;

  const refresh = useCallback(async () => {
    const status = await getPermissionHealth();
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
        if (session) setDetox(JSON.parse(session));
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
    const read = () => void refresh().catch(() => setHealth(null));
    read();
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') read();
    });
    return () => listener.remove();
  }, [active, refresh]);

  const finish = useCallback(
    async (session: ActiveDetoxState, success: boolean) => {
      setDetox(null);
      setDetoxUntil(0);
      await wellbeingRepository.saveDetoxSession(userId, {
        id: session.id,
        duration_minutes: session.durationMinutes,
        completed: success,
        started_at: new Date(session.startedAtMs).toISOString(),
        ended_at: new Date().toISOString(),
      });
      await AsyncStorage.removeItem(detoxStorageKey(userId));
      if (success) {
        setCompleted((value) => value + 1);
        await habitRepository.markCompletedIfEligible(userId, { detoxCompletedToday: 1 });
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!detox) return;
    const timer = setTimeout(
      () => {
        if (Date.now() >= detox.endsAtMs)
          void finish(detox, true).catch(() => setError('Could not update detox history.'));
        else setNow(Date.now());
      },
      Math.max(0, Math.min(30000, detox.endsAtMs - Date.now()))
    );
    return () => clearTimeout(timer);
  }, [detox, finish, now]);

  useEffect(() => {
    const remaining = (health?.breakUntil ?? 0) - Date.now();
    if (remaining <= 0 || remaining > 86400000) return;
    const timer = setTimeout(() => void refresh(), remaining + 300);
    return () => clearTimeout(timer);
  }, [health, refresh]);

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
  const advanced = !!health?.advancedAvailable && !!health.accessibilityConsent;
  const ready = advanced && !paused && health?.accessibilityConnected && !!health.filterCount;
  const status = shieldStatus(health, now);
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
    if (saving.current) throw new Error('Save in progress');
    saving.current = true;
    setError('');
    try {
      const saved = await saveShield(userId, next);
      setState(saved);
      const selected = saved.profiles.find((row) => row.id === saved.active)!;
      if (selected.id !== profile.id || selected.name !== profile.name) setName(selected.name);
      if (selected.id !== profile.id) setRule(blankRule());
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
    void commit(next).catch(() => {});
  };

  function create(duplicate: boolean, id: string) {
    const row = duplicate ? profile : defaultProfiles().profiles[4];
    change({
      active: id,
      profiles: [
        ...snapshot.profiles,
        { ...row, id, name: duplicate ? `${row.name} copy` : 'Custom Profile' },
      ],
    });
  }

  async function startDetox(duration: number) {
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
      setDetoxUntil(next.endsAtMs);
      if (hapticsEnabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setError('Could not start a local detox.');
    }
  }

  return (
    <View style={styles.stack}>
      <FlowCard variant="contour" animated accentColor={profile.color} style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTitleCol}>
            <Text style={caption}>
              {profile.icon} {profile.name}
            </Text>
            <Text style={[styles.heroStatus, { color: colors.text }]}>{status}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: colors.surfaceSecondary, borderColor: statusColor }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusPillText, { color: statusColor }]}>
              {ready ? 'Active' : paused ? 'Paused' : 'Standard'}
            </Text>
          </View>
        </View>

        <Text style={body}>
          {profile.apps.length} selected · {ready ? health?.filterCount : 0} in native filter
          {!ready ? ' · Offline focus active, cross-app blocking off.' : ''}
        </Text>

        {advanced && !paused && (
          <Button
            size="sm"
            title="Pause Distraction Shield"
            onPress={() => {
              emergencyExitFocus();
              void refresh();
            }}
          />
        )}
        {advanced && paused && (
          <Button
            size="sm"
            title="Resume rules"
            onPress={() => {
              pauseShield(0);
              void refresh();
            }}
          />
        )}
        {(advanced || health?.accessibilityEnabled) && (
          <View style={[styles.compatBox, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary }]}>
            <Text style={caption}>
              Pausing rules may not resolve banking or UPI app conflicts while Accessibility remains on.
              Turn off 7ask Distraction Shield in Android Settings → Accessibility → Installed apps.
            </Text>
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
      </FlowCard>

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

      {tab === 'Overview' && (
        <View style={styles.sectionStack}>
          <View style={styles.metricGrid}>
            <Card variant="outlined" style={styles.metricCard}>
              <Text style={caption}>Today’s screen time</Text>
              <Text style={[styles.metricValue, { color: colors.text }]}>
                {screen === null ? '—' : `${Math.floor(screen / 60000)}m`}
              </Text>
              <Text style={caption}>{screen === null ? 'Usage access off' : 'Local estimate'}</Text>
            </Card>
            <Card variant="outlined" style={styles.metricCard}>
              <Text style={caption}>Upcoming window</Text>
              <Text numberOfLines={2} style={[styles.metricSchedule, { color: colors.text }]}>
                {upcoming
                  ? upcoming.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
                  : 'None scheduled'}
              </Text>
              <Text style={caption}>{profile.schedules.filter((s) => s.enabled).length} enabled</Text>
            </Card>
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
                title="5m break"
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
              <Text style={sectionTitle}>Digital detox</Text>
              <Text style={caption}>{completed} completed</Text>
            </View>
            {detox ? (
              <View style={styles.stackTight}>
                <Text style={body}>
                  {Math.max(0, Math.ceil((detox.endsAtMs - now) / 60000))} min remaining
                </Text>
                <ProgressBar
                  progress={Math.min(1, (now - detox.startedAtMs) / (detox.endsAtMs - detox.startedAtMs))}
                />
                <Button
                  size="sm"
                  title="End detox early"
                  variant="outline"
                  onPress={() => void finish(detox, false).catch(() => setError('Could not save history.'))}
                />
              </View>
            ) : (
              <View style={styles.stackTight}>
                <View style={styles.chipRow}>
                  {DETOX_PRESETS.map((value) => (
                    <Chip
                      key={value}
                      label={`${value}m`}
                      selected={String(value) === minutes}
                      onPress={() => setMinutes(String(value))}
                    />
                  ))}
                </View>
                <View style={styles.detoxInputRow}>
                  <TextInput
                    style={[field, styles.detoxField]}
                    accessibilityLabel="Detox minutes"
                    keyboardType="numeric"
                    placeholder="Minutes"
                    placeholderTextColor={colors.textTertiary}
                    value={minutes}
                    onChangeText={setMinutes}
                  />
                  <Button
                    title={ready ? 'Start detox' : 'Start voluntary detox'}
                    disabled={!/^\d+$/.test(minutes) || +minutes < 1 || +minutes > 1440}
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
              <Text style={sectionTitle}>Recommended Distractions</Text>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.accent} />
            </View>
            <Text style={body}>
              Open the local picker to select reviewed social apps or add other eligible distractions.
              Banking, UPI, authentication, calling, settings, launchers, and unreviewed apps are
              always excluded.
            </Text>
            <Button
              title="Add Other Applications"
              disabled={!native}
              onPress={() => setSetup('picker')}
            />
          </Card>

          <View style={styles.cardHeaderRow}>
            <Text style={sectionTitle}>Selected applications · {profile.apps.length}</Text>
            {!!profile.apps.length && (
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
                      {[0, 15, 30, 60, 120].map((value) => (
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
                      {ready && (
                        <Chip
                          label="Pause 15m"
                          onPress={() =>
                            void applyProfile(userId, profile, { [pkg]: Date.now() + 900_000 }).catch(
                              () => setError('Could not pause this app.')
                            )
                          }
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
                disabled={!idle}
                onValueChange={(value) => void setStrict(value, userId)}
                trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                accessibilityLabel="Use during focus sessions"
              />
            </View>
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
          save={(apps) => replace(withSelection(profile, apps))}
          close={() => {
            setSetup(null);
            void refresh();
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
