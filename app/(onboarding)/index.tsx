import { AppText as Text } from '../../components/ui/AppText';
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../../components/ui/Button';
import { THEME_PALETTES, type ThemePalette } from '../../theme/colors';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { storage } from '../../utils/storage';
import {
  getPermissionHealth,
  isDigitalWellbeingModuleAvailable,
  openAccessibilitySettings,
  openBatteryOptimizationSettings,
  openUsageAccessSettings,
  setAccessibilityConsent,
  type AndroidPermissionHealth,
} from '../../modules/digital-wellbeing';
import {
  getOnboardingSkipDestination,
  ONBOARDING_REVISIT_STEPS,
  ONBOARDING_STEPS,
} from '../../utils/onboardingFlow';

const TOUR_FEATURES = [
  { icon: 'timer-outline', title: 'Focus', description: 'Pomodoro and stopwatch sessions, ambient sounds, and focus rooms.' },
  { icon: 'calendar-outline', title: 'Plan', description: 'Tasks, habits, exam timelines, schedules, and reminders.' },
  { icon: 'school-outline', title: 'Learn', description: 'Flashcards, spaced repetition, study notes, and learning tools.' },
  { icon: 'phone-portrait-outline', title: 'Digital wellbeing', description: 'App limits, distraction blocking, detox sessions, and usage insights.' },
  { icon: 'people-outline', title: 'Study together', description: 'Groups, messages, shared sessions, posts, and progress.' },
  { icon: 'analytics-outline', title: 'Track progress', description: 'Streaks, achievements, insights, and offline-first study history.' },
] as const;

const GOALS = [
  { id: 'study', label: 'Study better', desc: 'Organize subjects, flashcards & study blocks', icon: '📚' },
  { id: 'wellbeing', label: 'Reduce phone addiction', desc: 'Limit distracting apps & build calmer habits', icon: '🌿' },
  { id: 'productivity', label: 'Improve productivity', desc: 'Deep focus sessions & clear daily priorities', icon: '⚡' },
  { id: 'exam', label: 'Prepare for examinations', desc: 'Track syllabus topics & spaced repetition', icon: '🎓' },
  { id: 'discipline', label: 'Build discipline', desc: 'Consistent streaks, routines & daily goals', icon: '🌱' },
];

const TARGETS = [
  { minutes: 60, label: '1 hour / day', desc: 'Light & consistent' },
  { minutes: 120, label: '2 hours / day', desc: 'Standard balance (Recommended)' },
  { minutes: 180, label: '3 hours / day', desc: 'Committed study schedule' },
  { minutes: 240, label: '4 hours / day', desc: 'Intensive exam preparation' },
];

const CADENCES = [
  { focus: 25, shortBreak: 5, longBreak: 15, label: 'Classic Pomodoro', desc: '25m focus · 5m break · 15m long break' },
  { focus: 50, shortBreak: 10, longBreak: 20, label: 'Extended Block', desc: '50m focus · 10m break · 20m long break' },
  { focus: 90, shortBreak: 15, longBreak: 30, label: 'Deep Work', desc: '90m focus · 15m break · 30m long break' },
  { focus: 15, shortBreak: 3, longBreak: 10, label: 'Quick Sprint', desc: '15m focus · 3m break · 10m long break' },
];

const ONBOARDING_THEMES: ThemePalette[] = [ 'midnightSage', 'oceanBlue', 'lavenderFocus', 'warmMinimal', 'forestRetreat', 'amoledBlack' ];

export default function OnboardingScreen() {
  const router = useRouter();
  const { revisit } = useLocalSearchParams<{ revisit?: string }>();
  const isRevisit = revisit === '1';

  const { user, isGuest, setOnboardingCompleted, setGuestMode, updateDailyGoal } = useAuthStore();
  const {
    colors,
    themePalette,
    appearanceMode,
    setThemePalette,
    setAppearanceMode,
    updateTimerDefaults,
    toggleNotifications,
    notificationsEnabled,
  } = useSettingsStore();

  const activeUserId = user?.id || 'guest_user';
  const featureTourStep = ONBOARDING_STEPS.featureTour;
  const permissionsStep = ONBOARDING_STEPS.permissions;
  const readyStep = ONBOARDING_STEPS.ready;
  const totalSteps = isRevisit ? 5 : readyStep + 1;

  const [ step, setStep ] = useState( 0 );
  const [ selectedGoal, setSelectedGoal ] = useState( 'study' );
  const [ selectedTarget, setSelectedTarget ] = useState( user?.daily_goal_minutes || 120 );
  const [ selectedCadenceIndex, setSelectedCadenceIndex ] = useState( 0 );
  const [ enableAlerts, setEnableAlerts ] = useState( notificationsEnabled );
  const [ notificationsGranted, setNotificationsGranted ] = useState( false );
  const [ notificationsCanAskAgain, setNotificationsCanAskAgain ] = useState( true );
  const [ notificationPromptAttempted, setNotificationPromptAttempted ] = useState( false );
  const [ permissionHealth, setPermissionHealth ] = useState<AndroidPermissionHealth>( {
    accessibilityEnabled: false,
    accessibilityConnected: false,
    usageAccessEnabled: false,
    notificationEnabled: false,
    ignoringBatteryOptimizations: false,
    exactAlarmAccess: true,
  } );
  const notificationPromptInFlight = useRef( false );

  const requestNotifications = async () => {
    setEnableAlerts( true );
    if ( Platform.OS === 'web' || notificationsGranted ) return;
    if ( notificationPromptAttempted || !notificationsCanAskAgain ) {
      void Linking.openSettings().catch( () => { } );
      return;
    }
    if ( notificationPromptInFlight.current ) return;

    notificationPromptInFlight.current = true;
    setNotificationPromptAttempted( true );
    try {
      const { getNotificationSystemStatus, requestStudyNotifications } = await import( '../../utils/deviceNotifications' );
      await requestStudyNotifications();
      const status = await getNotificationSystemStatus();
      setNotificationsGranted( status.notificationsGranted );
      setNotificationsCanAskAgain( status.canAskAgain );
    } catch { }
    finally {
      notificationPromptInFlight.current = false;
    }
  };

  useEffect( () => {
    if ( isRevisit || step !== permissionsStep ) return;
    let active = true;

    const refreshPermissions = async () => {
      try {
        const [ notificationStatus, wellbeingStatus ] = await Promise.all( [
          Platform.OS === 'web'
            ? Promise.resolve( null )
            : import( '../../utils/deviceNotifications' ).then( ( module ) => module.getNotificationSystemStatus() ),
          Platform.OS === 'android' && isDigitalWellbeingModuleAvailable
            ? getPermissionHealth()
            : Promise.resolve( {
              accessibilityEnabled: false,
              accessibilityConnected: false,
              usageAccessEnabled: false,
              notificationEnabled: false,
              ignoringBatteryOptimizations: false,
              exactAlarmAccess: true,
            } ),
        ] );
        if ( !active ) return;
        setNotificationsGranted( notificationStatus?.notificationsGranted ?? false );
        setNotificationsCanAskAgain( notificationStatus?.canAskAgain ?? false );
        setPermissionHealth( wellbeingStatus );
      } catch { }
    };

    void refreshPermissions();
    const subscription = AppState.addEventListener( 'change', ( state ) => {
      if ( state === 'active' ) void refreshPermissions();
    } );
    return () => {
      active = false;
      subscription.remove();
    };
  }, [ isRevisit, permissionsStep, step ] );

  const applyPreferencesAndFinish = async ( asGuest: boolean ) => {
    const cadence = CADENCES[ selectedCadenceIndex ] ?? CADENCES[ 0 ];
    if ( !user && asGuest ) {
      await setGuestMode( true );
    }
    const targetOwnerId = user?.id || 'guest_user';
    await updateTimerDefaults(
      {
        defaultFocusMinutes: cadence.focus,
        defaultShortBreakMinutes: cadence.shortBreak,
        defaultLongBreakMinutes: cadence.longBreak,
      },
      targetOwnerId
    );
    await updateDailyGoal( selectedTarget );
    if ( enableAlerts !== notificationsEnabled ) {
      await toggleNotifications( targetOwnerId );
    }
    await setOnboardingCompleted();
    router.replace( '/(tabs)' );
  };

  const handleNext = async () => {
    if ( isRevisit && step === ONBOARDING_REVISIT_STEPS.last ) {
      await applyPreferencesAndFinish( isGuest || !user );
      return;
    }
    if ( !isRevisit && step === permissionsStep ) {
      if ( enableAlerts && !notificationsGranted && notificationsCanAskAgain && !notificationPromptAttempted ) {
        await requestNotifications();
      }
      setStep( step + 1 );
      return;
    }
    if ( step < ( isRevisit ? ONBOARDING_REVISIT_STEPS.last : readyStep ) ) {
      setStep( step + 1 );
    } else {
      await applyPreferencesAndFinish( true );
    }
  };

  const handleSkip = async () => {
    const destination = getOnboardingSkipDestination( step, isRevisit );
    if ( destination === 'close' ) {
      router.replace( '/(tabs)' );
      return;
    }
    if ( destination === 'permissions' ) {
      setStep( permissionsStep );
      return;
    }
    if ( !user ) await setGuestMode( true );
    await setOnboardingCompleted();
    router.replace( '/(tabs)' );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      {/* Top bar with step indicators & accessible Skip button */}
      <View style={styles.topBar}>
        {step > 0 ? (
          <TouchableOpacity
            onPress={() => setStep( step - 1 )}
            style={styles.topBtn}
            accessibilityRole="button"
            accessibilityLabel="Previous step"
          >
            <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : (
          <View style={styles.topBtn} />
        )}

        <View style={styles.stepIndicator}>
          {Array.from( { length: totalSteps }, ( _, i ) => i ).map( ( i ) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: i === step ? colors.accent : colors.surfaceSecondary,
                  width: i === step ? 22 : 8,
                },
              ]}
            />
          ) )}
        </View>

        <TouchableOpacity
          onPress={() => void handleSkip()}
          style={styles.topBtn}
          accessibilityRole="button"
          accessibilityLabel={isRevisit ? 'Close guide' : 'Skip onboarding'}
        >
          <Text style={[ styles.skipText, { color: colors.textSecondary } ]}>
            {isRevisit ? 'Done' : 'Skip'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {step === 0 && (
          <View style={styles.slide}>
            <View style={[ styles.heroBadge, { backgroundColor: colors.accentLight } ]}>
              <Text style={styles.heroEmoji}>🌱</Text>
            </View>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Calm Focus, Every Day
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Build deep concentration, protect your attention from distractions, and organize your studies in one offline-first workspace.
            </Text>
          </View>
        )}

        {step === ( isRevisit ? ONBOARDING_REVISIT_STEPS.goals : ONBOARDING_STEPS.goals ) && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              What brings you to 7ask?
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Choose your primary focus so we can highlight the most useful tools.
            </Text>

            <View style={styles.optionsList}>
              {GOALS.map( ( g ) => {
                const isSelected = selectedGoal === g.id;
                return (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => setSelectedGoal( g.id )}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? colors.surface : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={styles.optionIcon}>{g.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.optionLabel,
                          { color: isSelected ? colors.accent : colors.text },
                        ]}
                      >
                        {g.label}
                      </Text>
                      <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                        {g.desc}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.accent} />}
                  </TouchableOpacity>
                );
              } )}
            </View>
          </View>
        )}

        {step === ( isRevisit ? ONBOARDING_REVISIT_STEPS.dailyGoal : ONBOARDING_STEPS.dailyGoal ) && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Daily Focus Goal
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Set a realistic daily target. You can adjust this anytime in Profile.
            </Text>

            <View style={styles.optionsList}>
              {TARGETS.map( ( t ) => {
                const isSelected = selectedTarget === t.minutes;
                return (
                  <TouchableOpacity
                    key={t.minutes}
                    onPress={() => setSelectedTarget( t.minutes )}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? colors.surface : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.optionLabel,
                          { color: isSelected ? colors.accent : colors.text },
                        ]}
                      >
                        {t.label}
                      </Text>
                      <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                        {t.desc}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.accent} />}
                  </TouchableOpacity>
                );
              } )}
            </View>
          </View>
        )}

        {step === ( isRevisit ? ONBOARDING_REVISIT_STEPS.cadence : ONBOARDING_STEPS.cadence ) && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Focus & Break Rhythm
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Pick your preferred Pomodoro cadence. Long breaks trigger automatically after 4 sessions.
            </Text>

            <View style={styles.optionsList}>
              {CADENCES.map( ( cadence, index ) => {
                const isSelected = selectedCadenceIndex === index;
                return (
                  <TouchableOpacity
                    key={cadence.label}
                    onPress={() => setSelectedCadenceIndex( index )}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? colors.surface : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.optionLabel, { color: isSelected ? colors.accent : colors.text } ]}>
                        {cadence.label}
                      </Text>
                      <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                        {cadence.desc}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.accent} />}
                  </TouchableOpacity>
                );
              } )}
            </View>
          </View>
        )}

        {step === ( isRevisit ? ONBOARDING_REVISIT_STEPS.theme : ONBOARDING_STEPS.theme ) && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Theme & Reminders
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Preview Midnight Sage or switch palettes and appearance anytime.
            </Text>

            <View style={styles.modeRow}>
              {( [ 'system', 'light', 'dark' ] as const ).map( ( mode ) => {
                const active = appearanceMode === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => void setAppearanceMode( mode, activeUserId )}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: active ? colors.accent : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600', fontSize: 13 }}>
                      {mode.charAt( 0 ).toUpperCase() + mode.slice( 1 )}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <View style={styles.themeGrid}>
              {ONBOARDING_THEMES.map( ( key ) => {
                const pal = THEME_PALETTES[ key ];
                const selected = themePalette === key;
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => void setThemePalette( key, activeUserId )}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.themeChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: selected ? colors.accent : colors.border,
                        borderWidth: selected ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={styles.swatchPair}>
                      <View style={[ styles.miniSwatch, { backgroundColor: pal.dark.surface } ]} />
                      <View style={[ styles.miniSwatch, { backgroundColor: pal.light.accent } ]} />
                    </View>
                    <Text style={[ styles.themeName, { color: colors.text } ]} numberOfLines={1}>
                      {pal.name}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <TouchableOpacity
              onPress={() => setEnableAlerts( ( prev ) => !prev )}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: enableAlerts }}
              style={[
                styles.optionCard,
                {
                  width: '100%',
                  marginTop: Spacing.md,
                  backgroundColor: enableAlerts ? colors.surface : colors.surfaceSecondary,
                  borderColor: enableAlerts ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Ionicons
                name={enableAlerts ? 'notifications' : 'notifications-off-outline'}
                size={22}
                color={enableAlerts ? colors.accent : colors.textSecondary}
                style={{ marginRight: Spacing.md }}
              />
              <View style={{ flex: 1 }}>
                <Text style={[ styles.optionLabel, { color: colors.text } ]}>
                  Timer & Study Reminders
                </Text>
                <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                  {enableAlerts ? 'Enabled — gentle alerts for sessions & deadlines' : 'Off — stay completely silent'}
                </Text>
              </View>
              <Ionicons
                name={enableAlerts ? 'checkbox' : 'square-outline'}
                size={22}
                color={enableAlerts ? colors.accent : colors.textTertiary}
              />
            </TouchableOpacity>
          </View>
        )}

        {!isRevisit && step === featureTourStep && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>A study space for the whole routine</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Start with one tool and explore the rest whenever you need it.
            </Text>
            <View style={styles.tourList}>
              {TOUR_FEATURES.map( ( feature ) => (
                <View key={feature.title} style={styles.tourRow}>
                  <View style={[ styles.tourIconWrap, { backgroundColor: colors.accentLight } ]}>
                    <Ionicons name={feature.icon} size={20} color={colors.accent} />
                  </View>
                  <View style={styles.tourCopy}>
                    <Text style={[ styles.optionLabel, { color: colors.text } ]}>{feature.title}</Text>
                    <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>{feature.description}</Text>
                  </View>
                </View>
              ) )}
            </View>
          </View>
        )}

        {!isRevisit && step === permissionsStep && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>Choose what 7ask can do</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              These are optional. You can use the study tools without enabling Digital Wellbeing.
            </Text>

            <View style={styles.permissionList}>
              <View style={[ styles.permissionGroup, { borderBottomColor: colors.borderSubtle } ]}>
                <Text style={[ styles.optionLabel, { color: colors.text } ]}>Study reminders</Text>
                <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                  Allow notifications for timers, deadlines, and reminders.
                </Text>
                <View style={styles.permissionActionRow}>
                  <Text style={[ styles.permissionStatus, { color: notificationsGranted ? colors.success : colors.textSecondary } ]}>
                    {notificationsGranted ? 'System access allowed' : enableAlerts ? 'Selected' : 'Off'}
                  </Text>
                  {!notificationsGranted && Platform.OS !== 'web' && (
                    <Button
                      title={notificationPromptAttempted || !notificationsCanAskAgain ? 'Open app settings' : 'Allow notifications'}
                      onPress={() => void requestNotifications()}
                      variant="outline"
                      size="sm"
                    />
                  )}
                  {notificationsGranted && !enableAlerts && (
                    <Button title="Turn on reminders" onPress={() => setEnableAlerts( true )} variant="outline" size="sm" />
                  )}
                </View>
              </View>

              {Platform.OS === 'android' && isDigitalWellbeingModuleAvailable && (
                <>
                  <View style={[ styles.permissionGroup, { borderBottomColor: colors.borderSubtle } ]}>
                    <Text style={[ styles.optionLabel, { color: colors.text } ]}>Step 1 — Screen-Time Access</Text>
                    <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                      Usage Access measures real foreground app usage and supports daily app limits.
                    </Text>
                    <View style={styles.permissionActionRow}>
                      <Text style={[ styles.permissionStatus, { color: permissionHealth.usageAccessEnabled ? colors.success : colors.textSecondary } ]}>
                        {permissionHealth.usageAccessEnabled ? 'Enabled' : 'Not enabled (optional)'}
                      </Text>
                      <Button
                        title={permissionHealth.usageAccessEnabled ? 'Manage' : 'Enable'}
                        onPress={openUsageAccessSettings}
                        variant="outline"
                        size="sm"
                      />
                    </View>
                  </View>

                  <View style={[ styles.permissionGroup, { borderBottomColor: colors.borderSubtle } ]}>
                    <Text style={[ styles.optionLabel, { color: colors.text } ]}>Step 2 — Distraction Shield</Text>
                    <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                      7ask needs Accessibility access only to identify the foreground app and enforce rules you configure. It does not read screen text, passwords, messages, or private content.
                    </Text>
                    <View style={styles.permissionActionRow}>
                      <Text style={[ styles.permissionStatus, { color: permissionHealth.accessibilityEnabled ? colors.success : colors.textSecondary } ]}>
                        {permissionHealth.accessibilityEnabled
                          ? permissionHealth.accessibilityConnected ? 'Enabled' : 'Enabled, not connected'
                          : 'Setup required (optional)'}
                      </Text>
                      <Button
                        title={permissionHealth.accessibilityEnabled ? 'Manage' : 'Agree & Enable'}
                        onPress={() => {
                          setAccessibilityConsent( true );
                          openAccessibilitySettings();
                        }}
                        variant="outline"
                        size="sm"
                      />
                    </View>
                    {!permissionHealth.accessibilityEnabled && (
                      <Button
                        title="Restricted settings? Open App Info"
                        onPress={() => {
                          import( '../../modules/digital-wellbeing' ).then( ( m ) => m.openAppInfoSettings() );
                        }}
                        variant="ghost"
                        size="sm"
                      />
                    )}
                  </View>

                  <View style={[ styles.permissionGroup, { borderBottomColor: colors.borderSubtle } ]}>
                    <Text style={[ styles.optionLabel, { color: colors.text } ]}>Step 3 — Background Reliability</Text>
                    <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                      Allow unrestricted battery use to help timers and wellbeing limits run reliably in the background.
                    </Text>
                    <View style={styles.permissionActionRow}>
                      <Text style={[ styles.permissionStatus, { color: permissionHealth.ignoringBatteryOptimizations ? colors.success : colors.textSecondary } ]}>
                        {permissionHealth.ignoringBatteryOptimizations ? 'Unrestricted' : 'Battery optimized'}
                      </Text>
                      <Button
                        title={permissionHealth.ignoringBatteryOptimizations ? 'Manage' : 'Review'}
                        onPress={openBatteryOptimizationSettings}
                        variant="outline"
                        size="sm"
                      />
                    </View>
                  </View>

                  <View style={[ styles.permissionGroup, { borderBottomColor: colors.borderSubtle } ]}>
                    <Text style={[ styles.optionLabel, { color: colors.text } ]}>Step 4 — Test Protection</Text>
                    <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                      Once Distraction Shield is enabled, open Focus → Wellbeing → Apps to select a nonessential app and run a short voluntary test restriction.
                    </Text>
                  </View>
                </>
              )}

              {Platform.OS === 'android' && !isDigitalWellbeingModuleAvailable && (
                <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                  App blocking and screen-time access are available in the Android install build.
                </Text>
              )}

              {Platform.OS !== 'android' && (
                <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                  App blocking and screen-time access are Android-only. Your other study tools remain available.
                </Text>
              )}
            </View>
          </View>
        )}

        {!isRevisit && step === readyStep && (
          <View style={styles.slide}>
            <View style={[ styles.heroBadge, { backgroundColor: colors.accentLight } ]}>
              <Text style={styles.heroEmoji}>✨</Text>
            </View>
            <Text style={[ styles.title, { color: colors.text } ]}>
              You&apos;re Ready
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Start immediately offline as a guest, or sign in to sync across devices and join Focus Rooms.
            </Text>

            <View style={styles.authButtons}>
              <Button
                title="Continue as Guest"
                onPress={() => void applyPreferencesAndFinish( true )}
                variant="primary"
                size="lg"
                style={styles.fullWidth}
              />
              <Button
                title="Sign In / Create Account"
                onPress={async () => {
                  await storage.setPendingOnboardingDailyGoal( selectedTarget );
                  await setOnboardingCompleted();
                  router.push( '/(auth)/login' );
                }}
                variant="outline"
                size="md"
                style={styles.fullWidth}
              />
            </View>
          </View>
        )}
      </ScrollView>

      {( isRevisit || step < readyStep ) && (
        <View style={styles.bottomBar}>
          <Button
            title={isRevisit && step === 4 ? 'Save & Return' : 'Continue'}
            onPress={() => void handleNext()}
            variant="primary"
            size="lg"
            style={styles.fullWidth}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    minHeight: 52,
  },
  topBtn: {
    minWidth: 56,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  skipText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  contentContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
  },
  slide: {
    alignItems: 'center',
    width: '100%',
  },
  heroBadge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  heroEmoji: {
    fontSize: 44,
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: Spacing.xl,
    maxWidth: 320,
  },
  optionsList: {
    width: '100%',
    gap: Spacing.sm,
  },
  tourList: {
    width: '100%',
    gap: Spacing.sm,
  },
  tourRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  tourIconWrap: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourCopy: {
    flex: 1,
  },
  permissionList: {
    width: '100%',
  },
  permissionGroup: {
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  permissionActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  permissionStatus: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    flex: 1,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    padding: Spacing.base,
    borderRadius: BorderRadius.xl,
    borderWidth: 1.5,
  },
  optionIcon: {
    fontSize: 22,
    marginRight: Spacing.md,
  },
  optionLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  optionDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  modeRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
    marginBottom: Spacing.md,
  },
  modeBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    width: '100%',
  },
  themeChip: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 54,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  swatchPair: {
    flexDirection: 'row',
    gap: 4,
  },
  miniSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  themeName: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    flex: 1,
  },
  bottomBar: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xl,
    paddingTop: Spacing.sm,
  },
  fullWidth: {
    width: '100%',
  },
  authButtons: {
    width: '100%',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
} );
