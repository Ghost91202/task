import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FlowCard } from '../ui/FlowCard';
import { ProgressBar } from '../ui/ProgressBar';
import { AppIcon, clearAppIconCache } from './AppIcon';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  getInstalledApps,
  getPermissionHealth,
  observeAppChanges,
  openAccessibilitySettings,
  setAccessibilityConsent,
  type AndroidPermissionHealth,
  type InstalledAppInfo,
} from '../../modules/digital-wellbeing';
import { useTimerStore } from '../../stores/timerStore';
import { filterInstalledApps, readShieldHealth, verifiedTargets, shieldStatus, type Choice, type ShieldProfile } from '../../utils/shieldProfiles';
import { applyProfile } from '../../repositories/shieldProfiles';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const titles = [
  'Distraction Shield',
  'Discover apps',
  'Choose distractions',
  'Protected apps',
  'Choose a mode',
  'Permission setup',
  'Test protection',
  'Your setup',
];

const PROTECTED_GROUPS: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string }[] = [
  {
    icon: 'card-outline',
    title: 'Banking, UPI & wallets',
    detail: 'Known financial apps and detected UPI handlers are excluded. Check your selection before saving.',
  },
  {
    icon: 'call-outline',
    title: 'Phone & emergency calling',
    detail: 'Dialer, SMS, telecom, and emergency screens remain unrestricted.',
  },
  {
    icon: 'settings-outline',
    title: 'Settings & permissions',
    detail: 'Android Settings, permission screens, System UI, and package installer are protected.',
  },
  {
    icon: 'shield-checkmark-outline',
    title: 'Security, keyboards & launchers',
    detail: 'Password managers, authenticators, device admins, keyboards, home launchers, and 7ask itself.',
  },
];

const AppRow = React.memo(function AppRow({
  app,
  checked,
  toggle,
}: {
  app: InstalledAppInfo;
  checked: boolean;
  toggle: (app: InstalledAppInfo) => void;
}) {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const [scale] = useState(() => new Animated.Value(checked ? 1 : 0));

  useEffect(() => {
    const animation = Animated.timing(scale, {
      toValue: checked ? 1 : 0,
      duration: reducedMotion || systemReducedMotion ? 0 : 150,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [checked, reducedMotion, systemReducedMotion, scale]);

  return (
    <Pressable
      style={[
        styles.appRow,
        {
          borderBottomColor: colors.borderSubtle,
          backgroundColor: checked ? colors.accentLight : 'transparent',
        },
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={`${app.label}, ${app.category}${app.recommended ? ', recommended' : ''}`}
      onPress={() => toggle(app)}
    >
      <AppIcon packageName={app.packageName} size={38} />
      <View style={styles.appMeta}>
        <Text numberOfLines={1} style={[styles.appLabel, { color: colors.text }]}>
          {app.label}
        </Text>
        <Text numberOfLines={1} style={[styles.appSub, { color: colors.textSecondary }]}>
          {app.category}
          {app.restricted ? ' · In Shield' : ''}
          {app.usageMillis != null ? ' · ' + Math.floor(app.usageMillis / 60000) + 'm today' : ''}
        </Text>
        <Text numberOfLines={1} style={[styles.appSub, { color: colors.textSecondary }]}>
          {app.packageName}
        </Text>
      </View>
      <View
        style={[
          styles.checkbox,
          {
            borderColor: checked ? colors.accent : colors.border,
            backgroundColor: checked ? colors.accent : 'transparent',
          },
        ]}
      >
        <Animated.View style={{ transform: [{ scale }] }}>
          <Ionicons name="checkmark" size={16} color={colors.onAccent} />
        </Animated.View>
      </View>
    </Pressable>
  );
});

type Props = {
  owner: string;
  profile: ShieldProfile;
  pickerOnly: boolean;
  reviewConsent?: boolean;
  save: (apps: Choice[]) => Promise<ShieldProfile>;
  close: () => void;
};

export function ShieldSetup({ owner, profile, pickerOnly, reviewConsent = false, save, close }: Props) {
  const { colors, hapticsEnabled } = useSettingsStore();
  const [step, setStep] = useState(reviewConsent ? 5 : pickerOnly ? 1 : 0);
  const [health, setHealth] = useState<AndroidPermissionHealth | null>(null);
  const [advanced, setAdvanced] = useState(reviewConsent);
  const [checkedAt, setCheckedAt] = useState(Date.now);
  const [testAt, setTestAt] = useState(0);
  const [testPackage, setTestPackage] = useState('');
  const testApp = profile.apps.find((app) => app.packageName === testPackage) ?? profile.apps[0];
  const [apps, setApps] = useState<InstalledAppInfo[]>([]);
  const [choices, setChoices] = useState<Choice[]>(profile.apps);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [discovered, setDiscovered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const checkId = useRef(0);
  const studyEnabled = useTimerStore(s => s.strictFocusEnabled);
  const idle = useTimerStore(s => s.status === 'idle');
  const setStudy = useTimerStore(s => s.setStrictFocusEnabled);

  const check = useCallback(async () => {
    const request = ++checkId.current;
    try {
      const next = await readShieldHealth(getPermissionHealth, profile.apps, () => checkId.current === request);
      if (checkId.current !== request) return;
      setCheckedAt(Date.now());
      setHealth(next);
    } catch {
      if (checkId.current === request) setHealth(null);
    }
  }, [profile.apps]);

  const discover = useCallback(async () => {
    const request = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const rows = (await getInstalledApps()).filter((app) => app.eligible);
      if (request !== generation.current) return;
      setDiscovered(true);
      setApps(rows);
      setChoices((old) =>
        old.filter((choice) =>
          rows.some((row) => row.packageName === choice.packageName && row.stamp === choice.stamp)
        )
      );
    } catch {
      if (request === generation.current) {
        setError('Could not discover apps. Refresh to try again.');
      }
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const invalidate = () => { checkId.current++; };
    const initial = setTimeout(() => {
      void check();
      if (step === 2) void discover();
    }, 0);
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void check();
      if (step === 2) void discover();
    });
    const packages = step === 2 ? observeAppChanges(() => { clearAppIconCache(); void discover(); }) : undefined;
    return () => {
      invalidate();
      clearTimeout(initial);
      listener.remove();
      packages?.remove();
    };
  }, [check, discover, step]);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search?.trim().toLowerCase() ?? ''), 180);
    return () => clearTimeout(timer);
  }, [search]);

  const toggle = useCallback(
    (app: InstalledAppInfo) => {
      if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
      setChoices((old) =>
        old.some((item) => item.packageName === app.packageName)
          ? old.filter((item) => item.packageName !== app.packageName)
          : [...old, { packageName: app.packageName, label: app.label, stamp: app.stamp }]
      );
    },
    [hapticsEnabled]
  );

  const selected = useMemo(() => new Set(choices.map((item) => item.packageName)), [choices]);
  const categories = useMemo(
    () => ['All', 'Selected', ...(apps.some(app => app.usageMillis != null) ? ['Recent', 'Frequent'] : []), ...Array.from(new Set(apps.map((app) => app.category))).sort()],
    [apps]
  );
  const rows = useMemo(() => filterInstalledApps(apps, selected, category, term),
    [apps, selected, category, term]);

  const ready = Boolean(
    health?.advancedAvailable &&
      health.accessibilityConnected &&
      health.accessibilityEnabled &&
      health.accessibilityConsent &&
      verifiedTargets(health, profile.apps) &&
      (health.breakUntil ?? 0) <= checkedAt
  );

  const canGoBack = pickerOnly ? step > 1 : step > 0;

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const result = await save(choices);
      setChoices(result.apps);
      if (pickerOnly) close();
      else setStep(3);
    } catch {
      setError('Selection could not be saved. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (!ready || !testApp) return;
    const start = Date.now();
    setError('');
    try {
      const verified = await applyProfile(owner, profile, { [testApp.packageName]: start + 60_000 });
      if (!verified.apps.some((app) => app.packageName === testApp.packageName)) {
        setError('This installation could not be verified. Reopen the picker.');
        return;
      }
      setTestAt(start);
    } catch {
      setError('Test unavailable. Check the selected app and permissions.');
    }
  }

  const body = { color: colors.textSecondary, lineHeight: 22, fontSize: Typography.fontSize.sm };

  return (
    <Modal visible onRequestClose={close} animationType="fade">
      <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          {canGoBack ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              style={styles.iconButton}
              onPress={() => {
                setError('');
                setStep((s) => Math.max(pickerOnly ? 1 : 0, s - 1));
              }}
            >
              <Ionicons name="chevron-back" size={22} color={colors.text} />
            </TouchableOpacity>
          ) : (
            <View style={styles.iconButton} />
          )}
          <View style={styles.headerTitleWrap}>
            <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
              {titles[step]}
            </Text>
            {!pickerOnly && (
              <Text style={[styles.stepCaption, { color: colors.textSecondary }]}>
                Step {step + 1} of {titles.length} · {profile.name}
              </Text>
            )}
          </View>
          <Button size="sm" title="Close" variant="ghost" onPress={close} />
        </View>

        {!pickerOnly && <ProgressBar progress={(step + 1) / titles.length} />}

        {step === 2 ? (
          <View style={styles.pickerContainer}>
            <View style={styles.pickerSummaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.text }]}>
                {category === 'Recommended' ? 'Recommended Distractions' : 'Eligible applications'}
              </Text>
              <View style={[styles.countBadge, { backgroundColor: colors.accentLight }]}>
                <Text style={[styles.countBadgeText, { color: colors.accent }]}>
                  {choices.length} selected
                </Text>
              </View>
            </View>

            <View style={styles.chipBar}>
              <Chip
                label={category === 'Recommended' ? 'Add Other Applications' : 'Recommended'}
                selected={category === 'Recommended'}
                onPress={() => setCategory(category === 'Recommended' ? 'All' : 'Recommended')}
              />
              <Chip
                label="Search"
                selected={search !== null}
                onPress={() => {
                  if (search === null) setCategory('All');
                  setSearch(search === null ? '' : null);
                }}
              />
              <Chip label="Refresh" onPress={() => void discover()} />
            </View>

            {search !== null && (
              <View
                style={[
                  styles.searchWrap,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
                <TextInput
                  autoFocus
                  style={[styles.searchField, { color: colors.text }]}
                  placeholder="Search app name or package"
                  placeholderTextColor={colors.textTertiary}
                  value={search}
                  onChangeText={setSearch}
                />
                {search.length > 0 && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                    onPress={() => setSearch('')}
                  >
                    <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {category !== 'Recommended' && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryScroll}
                style={styles.categoryBar}
              >
                {categories.map((cat) => (
                  <Chip
                    key={cat}
                    label={cat}
                    selected={category === cat}
                    onPress={() => setCategory(cat)}
                  />
                ))}
              </ScrollView>
            )}

            <FlatList
              style={[styles.list, { borderColor: colors.borderSubtle, backgroundColor: colors.surface }]}
              data={rows}
              keyExtractor={(item) => item.packageName}
              initialNumToRender={10}
              maxToRenderPerBatch={12}
              windowSize={5}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <AppRow app={item} checked={selected.has(item.packageName)} toggle={toggle} />
              )}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Ionicons
                    name={busy ? 'hourglass-outline' : 'shield-checkmark-outline'}
                    size={28}
                    color={colors.textSecondary}
                  />
                  <Text style={[body, styles.emptyText]}>
                    {busy
                      ? 'Checking eligible installed apps…'
                      : 'No matching apps. Try All or clear your search. Protected apps stay hidden.'}
                  </Text>
                </View>
              }
            />

            <Text style={body}>Review your selection. Leave banking, payment and sign-in apps out.</Text>
            <View style={styles.bulkActions}>
              <Chip
                label={category === 'All' && !term ? 'Select all eligible' : 'Select shown'}
                disabled={busy || !rows.length}
                onPress={() => {
                  if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
                  const shown = new Set(rows.map(item => item.packageName));
                  const next = apps.filter(
                    (item) => shown.has(item.packageName) || selected.has(item.packageName)
                  );
                  setChoices(
                    next.map(({ packageName, label, stamp }) => ({ packageName, label, stamp }))
                  );
                }}
              />
              <Chip
                label="Clear selection"
                onPress={() => {
                  if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
                  setChoices([]);
                }}
              />
            </View>

            <Button
              title={busy ? 'Saving…' : `Save changes (${choices.length})`}
              disabled={busy || !discovered}
              onPress={() => void confirm()}
            />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {step === 0 && (
              <>
                <FlowCard variant="orbit" animated style={styles.heroCard}>
                  <View style={[styles.heroIcon, { backgroundColor: colors.accentLight }]}>
                    <Ionicons name="shield-outline" size={26} color={colors.accent} />
                  </View>
                  <Text style={[styles.heroHeading, { color: colors.text }]}>
                    Selective Distraction Shield
                  </Text>
                  <Text style={body}>
                    Put only the apps you explicitly pick aside during focus. Standard focus works offline
                    without Accessibility permission. Advanced app blocking is optional and restricted to
                    compatible internal builds.
                  </Text>
                </FlowCard>
                <Card variant="flat" style={styles.noteCard}>
                  <Ionicons name="lock-closed-outline" size={18} color={colors.accent} />
                  <Text style={[body, styles.noteText]}>
                    Only apps you select can be blocked. Keep payment and sign-in apps out of your selection.
                  </Text>
                </Card>
              </>
            )}

            {step === 1 && (
              <>
                <FlowCard variant="contour" animated style={styles.heroCard}>
                  <View style={[styles.heroIcon, { backgroundColor: colors.accentLight }]}>
                    <Ionicons name="apps-outline" size={26} color={colors.accent} />
                  </View>
                  <Text style={[styles.heroHeading, { color: colors.text }]}>
                    Find eligible apps locally
                  </Text>
                  <Text style={body}>
                    With your confirmation, 7ask checks launchable apps on this device using scoped Android
                    package queries. No inventory is uploaded to Supabase or analytics.
                  </Text>
                </FlowCard>
                <Card variant="outlined" style={styles.infoList}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>What is read locally</Text>
                  <Text style={body}>• Application name, package ID, category, and cached icon</Text>
                  <Text style={body}>• Eligibility, selection and today’s usage if you enabled Usage Access</Text>
                  <Text style={body}>• Newly installed apps stay unrestricted until you choose them</Text>
                </Card>
              </>
            )}

            {step === 3 && (
              <View style={styles.stackGap}>
                <Text style={body}>
                  7ask checks your selection for these protected apps.
                </Text>
                {PROTECTED_GROUPS.map((item) => (
                  <Card key={item.title} variant="outlined" style={styles.policyRow}>
                    <View style={[styles.policyIcon, { backgroundColor: colors.accentLight }]}>
                      <Ionicons name={item.icon} size={18} color={colors.accent} />
                    </View>
                    <View style={styles.policyTextWrap}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>{item.title}</Text>
                      <Text style={[body, { fontSize: Typography.fontSize.xs }]}>{item.detail}</Text>
                    </View>
                  </Card>
                ))}
                <Card variant="flat" style={styles.noteCard}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.warning} />
                  <Text style={[body, styles.noteText]}>
                    Android cannot identify every financial app. Leave out anything you use to pay or sign in. Some banks may require you to turn off Accessibility.
                  </Text>
                </Card>
              </View>
            )}

            {step === 4 && (
              <View style={styles.stackGap}>
                <Card variant="outlined" style={styles.modeCard}>
                  <View style={styles.modeHeader}>
                    <Ionicons name="leaf-outline" size={20} color={colors.accent} />
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Standard focus (Recommended)
                    </Text>
                  </View>
                  <Text style={body}>
                    Offline timers, schedules, local reminders, and optional screen-time insights. Needs
                    no Accessibility permission. After setup, start Smart Shield from Overview for app blocking. Keep Play Protect enabled.
                  </Text>
                  <Button
                    title="Use standard focus"
                    onPress={() => {
                      if (health?.accessibilityConsent || health?.accessibilityEnabled) {
                        setAccessibilityConsent(false);
                      }
                      setAdvanced(false);
                      setStep(5);
                    }}
                  />
                </Card>

                <Card variant="outlined" style={styles.modeCard}>
                  <View style={styles.modeHeader}>
                    <Ionicons name="shield-half-outline" size={20} color={colors.warning} />
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Advanced app restrictions
                    </Text>
                  </View>
                  <Text style={body}>
                    {health?.advancedAvailable
                      ? choices.length > 0
                        ? 'Uses Android Accessibility strictly for your confirmed targets to return Home during active rules.'
                        : 'Select at least one eligible app in step 3 to enable advanced restrictions.'
                      : 'The standard build excludes the Accessibility service.'}
                  </Text>
                  {health?.advancedAvailable && choices.length > 0 && (
                    <Button
                      title="Choose advanced restrictions"
                      variant="outline"
                      onPress={() => {
                        setAdvanced(true);
                        setStep(5);
                      }}
                    />
                  )}
                </Card>
              </View>
            )}

            {step === 5 &&
              (advanced ? (
                <View style={styles.stackGap}>
                  <Card variant="outlined" style={styles.modeCard}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Prominent Accessibility disclosure
                    </Text>
                    <Text style={body}>
                      Android Accessibility permission is system-wide. While enabled, 7ask listens only to
                      window changes for your selected packages and returns Home during active rules.
                    </Text>
                    <Text style={body}>
                      7ask never reads screen text, view hierarchies, messages, passwords, OTPs, or payment
                      information, and makes no network requests during app events.
                    </Text>
                  </Card>

                  <Card variant="flat" style={styles.noteCard}>
                    <Ionicons name="warning-outline" size={18} color={colors.warning} />
                    <Text style={[body, styles.noteText]}>
                      Payment and banking apps may refuse to run whenever an Accessibility Service is
                      enabled — even if paused. Keep Google Play Protect and Auto Blocker enabled. On
                      Samsung devices, check Settings → Accessibility → Installed apps.
                    </Text>
                  </Card>

                  <Button
                    title={health?.accessibilityEnabled ? 'I agree · Resume protection' : 'I agree · Open Accessibility settings'}
                    onPress={() => {
                      void applyProfile(owner, profile)
                        .then((valid) => {
                          if (!valid.apps.length) {
                            setError('Reopen the picker and confirm a supported app.');
                            return;
                          }
                          setAccessibilityConsent(true);
                          if (health?.accessibilityEnabled) {
                            setStep(6);
                          } else {
                            openAccessibilitySettings();
                          }
                        })
                        .catch(() => setError('Unable to verify this selection.'));
                    }}
                  />
                  <Button
                    title="Use standard focus instead"
                    variant="outline"
                    onPress={() => {
                      setAccessibilityConsent(false);
                      setAdvanced(false);
                    }}
                  />
                </View>
              ) : (
                <Card variant="outlined" style={styles.modeCard}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    No Accessibility permission needed
                  </Text>
                  <Text style={body}>
                    Standard focus runs completely offline without special permissions. You can optionally
                    turn on local schedule reminders in Schedules or screen time in Overview.
                  </Text>
                </Card>
              ))}

            {advanced && (step === 6 || step === 7) && (
              <Card variant="outlined" style={styles.modeCard}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Block during study</Text>
                <Text style={body}>
                  {studyEnabled ? 'On' : 'Off'} · {profile.apps.length} selected. Study blocking ends when you pause or finish the timer.
                </Text>
                <Button title={studyEnabled ? 'Turn off study blocking' : 'Use all selected apps during study'}
                  disabled={!idle || (!studyEnabled && !ready)}
                  variant={studyEnabled ? 'outline' : 'primary'}
                  onPress={() => void setStudy(!studyEnabled, owner)} />
              </Card>
            )}
            {step === 6 &&
              (advanced ? (
                <View style={styles.stackGap}>
                  <Card variant="outlined" style={styles.modeCard}>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      {shieldStatus(health, checkedAt)}
                    </Text>
                    <Text style={body}>
                      The optional test blocks one app for one minute. Open{' '}
                      {testApp?.label ?? 'it'}, and return here to inspect the result.
                    </Text>
                    <View style={styles.chipBar}>
                      {profile.apps.map((app) => (
                        <Chip
                          key={app.packageName}
                          label={app.label}
                          selected={app.packageName === testApp?.packageName}
                          disabled={testAt > 0}
                          onPress={() => setTestPackage(app.packageName)}
                        />
                      ))}
                    </View>
                    <Button title="Start 1-minute test" disabled={!ready || !testApp} onPress={() => void test()} />
                    <Button title="Recheck status" variant="outline" onPress={() => void check()} />
                  </Card>
                  {testAt > 0 && (
                    <Card variant="flat" style={styles.noteCard}>
                      <Ionicons
                        name={
                          health?.lastBlockPackage === testApp?.packageName &&
                          (health?.lastBlock ?? 0) >= testAt &&
                          (health?.lastBlock ?? 0) < testAt + 60_000
                            ? 'checkmark-circle-outline'
                            : 'time-outline'
                        }
                        size={18}
                        color={colors.accent}
                      />
                      <Text style={[body, styles.noteText]}>
                        {health?.lastBlockPackage === testApp?.packageName &&
                        (health?.lastBlock ?? 0) >= testAt &&
                        (health?.lastBlock ?? 0) < testAt + 60_000
                          ? 'Android accepted a Home action for this app. Verify the behavior on screen.'
                          : 'No Home action observed yet. Open the selected app and return here.'}
                      </Text>
                    </Card>
                  )}
                </View>
              ) : (
                <Card variant="outlined" style={styles.modeCard}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Voluntary focus check</Text>
                  <Text style={body}>
                    Start a focus timer and keep your selected apps closed. Standard focus does not
                    block or redirect other apps.
                  </Text>
                </Card>
              ))}

            {step === 7 && (
              <FlowCard variant="aurora" animated style={styles.heroCard}>
                <View style={[styles.heroIcon, { backgroundColor: colors.accentLight }]}>
                  <Ionicons name="checkmark-done-outline" size={26} color={colors.accent} />
                </View>
                <Text style={[styles.heroHeading, { color: colors.text }]}>
                  {shieldStatus(health, checkedAt)}
                </Text>
                <Text style={body}>
                  Profile: {profile.name} · {profile.apps.length} selected apps.
                </Text>
                <Text style={body}>
                  Accessibility:{' '}
                  {health
                    ? health.accessibilityEnabled
                      ? health.accessibilityConnected
                        ? 'Enabled and connected'
                        : 'Enabled, not connected'
                      : 'Off'
                    : 'Not checked'}
                  .
                </Text>
                <Text style={body}>
                  Keep Play Protect enabled. You can pause or change modes anytime in Focus → Wellbeing.
                </Text>
              </FlowCard>
            )}

            {step !== 4 && !(step === 5 && advanced && !health?.accessibilityConsent) && (
              <Button
                title={step === 1 ? 'Discover applications' : step === 7 ? 'Done' : 'Continue'}
                onPress={() => {
                  if (step === 7) {
                    close();
                    return;
                  }
                  setStep(step + 1);
                }}
              />
            )}
          </ScrollView>
        )}

        {!!error && (
          <View style={[styles.errorBar, { backgroundColor: colors.surfaceSecondary, borderColor: colors.warning }]}>
            <Ionicons name="alert-circle-outline" size={16} color={colors.warning} />
            <Text style={[styles.errorText, { color: colors.warning }]}>{error}</Text>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: Spacing.base, paddingBottom: Spacing.base, gap: Spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: TouchTarget.minimum },
  iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitleWrap: { flex: 1 },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  stepCaption: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  pickerContainer: { flex: 1, gap: Spacing.sm },
  pickerSummaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  summaryLabel: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  countBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.full },
  countBadgeText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  chipBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs + 2 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    minHeight: TouchTarget.compact,
  },
  searchField: { flex: 1, fontSize: Typography.fontSize.sm, paddingVertical: Spacing.sm },
  categoryBar: { flexGrow: 0 },
  categoryScroll: { gap: Spacing.xs + 2, paddingVertical: 2 },
  list: { flex: 1, borderWidth: 1, borderRadius: BorderRadius.lg, overflow: 'hidden' },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  appMeta: { flex: 1, gap: 2 },
  appLabel: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  appSub: { fontSize: Typography.fontSize.xs },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.sm },
  emptyText: { textAlign: 'center' },
  bulkActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs + 2 },
  scrollBody: { gap: Spacing.md, paddingVertical: Spacing.xs, paddingBottom: Spacing.xl },
  heroCard: { gap: Spacing.sm, padding: Spacing.lg },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroHeading: { fontSize: Typography.fontSize.xl, fontWeight: '700' },
  noteCard: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  noteText: { flex: 1 },
  infoList: { gap: Spacing.xs + 2 },
  stackGap: { gap: Spacing.sm },
  policyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, padding: Spacing.md },
  policyIcon: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  policyTextWrap: { flex: 1, gap: 2 },
  cardTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  modeCard: { gap: Spacing.sm },
  modeHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  errorText: { flex: 1, fontSize: Typography.fontSize.xs, fontWeight: '600' },
});
