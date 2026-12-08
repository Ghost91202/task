import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Modal,
  TextInput,
  Alert,
  Share,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SOUND_TRACKS } from '../../constants/focusModes';
import { sessionRepository } from '../../repositories/sessionRepository';
import { wellbeingRepository } from '../../repositories/wellbeingRepository';
import type { AppBlockEntry, AppCategory, AppRestrictionSchedule, ThemePreference } from '../../types';
import { THEME_PALETTES, ACCENT_COLOR_OPTIONS, type ThemePalette, type AppearanceMode, type TextSizePreference } from '../../theme/colors';
import { getInstalledApps, getTemporaryBlockExpiry } from '../../utils/digitalWellbeing';
import {
  getDailyUsage,
  hasAccessibilityAccess,
  hasUsageAccess,
  isDigitalWellbeingModuleAvailable,
  openAccessibilitySettings,
  openUsageAccessSettings,
  setAccessibilityConsent,
  setBlockingRules,
} from '../../modules/digital-wellbeing';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { getSyncQueueStatus, type SyncQueueStatus } from '../../database/localDb';
import { syncPendingChanges } from '../../services/supabase/syncService';
import { syncManager } from '../../services/sync/syncManager';
import { isSupabaseConfigured } from '../../services/supabase/client';
import { isPublicSchemaMissing } from '../../services/supabase/schemaStatus';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, isGuest, signOut, updateDailyGoal } = useAuthStore();
  const {
    theme,
    themePalette,
    appearanceMode,
    customAccentColor,
    textSize,
    reducedMotion,
    colors,
    hapticsEnabled,
    notificationsEnabled,
    keepScreenAwake,
    selectedSound,
    isPlayingSound,
    setTheme,
    setThemePalette,
    setAppearanceMode,
    setCustomAccentColor,
    setTextSize,
    toggleReducedMotion,
    toggleHaptics,
    toggleNotifications,
    toggleKeepScreenAwake,
    setSelectedSound,
    toggleAudioPlayback,
  } = useSettingsStore();
  const [ editProfileModal, setEditProfileModal ] = useState( false );
  const [ dailyGoalInput, setDailyGoalInput ] = useState(
    String( user?.daily_goal_minutes || 120 )
  );

  const [ privacyModalVisible, setPrivacyModalVisible ] = useState( false );
  const [ termsModalVisible, setTermsModalVisible ] = useState( false );
  const [ focusLockModalVisible, setFocusLockModalVisible ] = useState( false );
  const [ wellbeingModalVisible, setWellbeingModalVisible ] = useState( false );
  const [ wellbeingSummary, setWellbeingSummary ] = useState( {
    blockedApps: 0,
    activeSchedules: 0,
    trackedMinutes: 0,
    completedDetox: 0,
  } );
  const [ wellbeingApps, setWellbeingApps ] = useState<{ label: string; packageName: string }[]>( [] );
  const [ wellbeingBlockedApps, setWellbeingBlockedApps ] = useState<AppBlockEntry[]>( [] );
  const [ wellbeingLimitDrafts, setWellbeingLimitDrafts ] = useState<Record<string, string>>( {} );
  const [ wellbeingSchedules, setWellbeingSchedules ] = useState<AppRestrictionSchedule[]>( [] );
  const [ wellbeingAccessibilityEnabled, setWellbeingAccessibilityEnabled ] = useState( false );
  const [ wellbeingUsageAccessEnabled, setWellbeingUsageAccessEnabled ] = useState( false );
  const [ wellbeingNotificationsAllowed, setWellbeingNotificationsAllowed ] = useState( false );
  const [ wellbeingScheduleStart, setWellbeingScheduleStart ] = useState( '09:00' );
  const [ wellbeingScheduleEnd, setWellbeingScheduleEnd ] = useState( '12:00' );
  const [ wellbeingScheduleDays, setWellbeingScheduleDays ] = useState<number[]>( [ 1, 2, 3, 4, 5 ] );
  const [ wellbeingScheduleApps, setWellbeingScheduleApps ] = useState<string[]>( [] );
  const [ wellbeingCustomPackage, setWellbeingCustomPackage ] = useState( '' );
  const [ wellbeingCustomCategory, setWellbeingCustomCategory ] = useState<AppCategory>( 'custom' );
  const [ syncStatus, setSyncStatus ] = useState<SyncQueueStatus>( {
    pending: 0,
    blocked: 0,
    nextRetryAt: null,
  } );
  const [ isSyncing, setIsSyncing ] = useState( false );
  const [ schemaMissing, setSchemaMissing ] = useState( isPublicSchemaMissing() );

  const userId = user?.id || 'guest_user';
  const refreshSyncStatus = useCallback( async () => {
    setSchemaMissing( isPublicSchemaMissing() );
    try {
      setSyncStatus( await getSyncQueueStatus( userId ) );
    } catch ( error ) {
      console.error( '[Sync] Could not load queue status:', error );
    }
  }, [ userId ] );

  const loadWellbeingOverview = useCallback( async () => {
    try {
      const [ summary, blockedApps, schedules, installedApps, accessibilityEnabled, usageAccessEnabled, notificationsAllowed ] = await Promise.all( [
        wellbeingRepository.getWellbeingSummary( userId ),
        wellbeingRepository.getBlockedApps( userId ),
        wellbeingRepository.getSchedules( userId ),
        getInstalledApps(),
        hasAccessibilityAccess(),
        hasUsageAccess(),
        Platform.OS === 'web'
          ? Promise.resolve( false )
          : import( 'expo-notifications' ).then( ( Notifications ) =>
            Notifications.getPermissionsAsync().then( ( permission ) => permission.granted )
          ).catch( () => false ),
      ] );

      setBlockingRules(
        blockedApps.filter( ( app ) => app.is_active ).map( ( app ) => app.package_name ),
        schedules,
        Object.fromEntries(
          blockedApps
            .filter( ( app ) => app.is_active && app.daily_limit_minutes !== null )
            .map( ( app ) => [ app.package_name, app.daily_limit_minutes! ] ),
        ),
        Object.fromEntries(
          blockedApps
            .filter( ( app ) => app.is_active && app.temporary_until !== null && app.temporary_until > Date.now() )
            .map( ( app ) => [ app.package_name, app.temporary_until! ] ),
        ),
      );

      const appOptions = new Map( installedApps.map( ( app ) => [ app.packageName, app ] ) );
      blockedApps.forEach( ( app ) => appOptions.set( app.package_name, { label: app.label, packageName: app.package_name } ) );

      const activeApps = blockedApps.filter( ( app ) => app.is_active );
      if ( usageAccessEnabled && activeApps.length > 0 ) {
        const usageSnapshots = await getDailyUsage( activeApps.map( ( app ) => app.package_name ) );
        const today = new Date();
        const usageDate = [ today.getFullYear(), String( today.getMonth() + 1 ).padStart( 2, '0' ), String( today.getDate() ).padStart( 2, '0' ) ].join( '-' );
        await Promise.all( usageSnapshots.map( ( snapshot ) => {
          const app = activeApps.find( ( item ) => item.package_name === snapshot.packageName );
          if ( !app ) return Promise.resolve();
          return wellbeingRepository.setUsageSnapshot( userId, {
            package_name: snapshot.packageName,
            label: app.label,
            category: app.category,
            usage_minutes: Math.floor( snapshot.foregroundMillis / 60000 ),
            launches: snapshot.launches,
            usage_date: usageDate,
          } );
        } ) );
      }

      setWellbeingSummary( usageAccessEnabled
        ? await wellbeingRepository.getWellbeingSummary( userId )
        : summary );
      setWellbeingBlockedApps( blockedApps );
      setWellbeingLimitDrafts( Object.fromEntries(
        blockedApps.map( ( app ) => [
          app.package_name,
          app.daily_limit_minutes === null ? '' : String( app.daily_limit_minutes ),
        ] ),
      ) );
      setWellbeingSchedules( schedules );
      setWellbeingApps( Array.from( appOptions.values() ) );
      setWellbeingAccessibilityEnabled( accessibilityEnabled );
      setWellbeingUsageAccessEnabled( usageAccessEnabled );
      setWellbeingNotificationsAllowed( notificationsAllowed );
    } catch ( error ) {
      console.error( '[Wellbeing] Could not load digital wellbeing overview:', error );
    }
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      void refreshSyncStatus();
      void loadWellbeingOverview();
    }, [ refreshSyncStatus, loadWellbeingOverview ] )
  );

  const handleAddWellbeingApp = async () => {
    const packageName = wellbeingCustomPackage.trim();
    if ( !packageName ) {
      Alert.alert( 'Missing app', 'Enter a package name or choose a suggested app.' );
      return;
    }

    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label: packageName,
      category: wellbeingCustomCategory,
      enabled: true,
    } );
    setWellbeingCustomPackage( '' );
    await loadWellbeingOverview();
  };

  const handleToggleWellbeingApp = async ( packageName: string, label: string ) => {
    const existing = wellbeingBlockedApps.find( ( item ) => item.package_name === packageName );
    if ( !existing ) {
      await wellbeingRepository.saveBlockedApp( userId, {
        package_name: packageName,
        label,
        category: 'custom',
        enabled: true,
      } );
    } else {
      await wellbeingRepository.saveBlockedApp( userId, {
        package_name: existing.package_name,
        label: existing.label,
        category: existing.category,
        enabled: !existing.is_active,
      } );
    }
    await loadWellbeingOverview();
  };

  const handleSaveDailyLimit = async ( packageName: string, label: string, value: string ) => {
    const trimmed = value.trim();
    const minutes = trimmed ? Number( trimmed ) : null;
    if ( minutes !== null && ( !Number.isInteger( minutes ) || minutes < 1 || minutes > 1440 ) ) {
      Alert.alert( 'Invalid daily limit', 'Enter a whole number from 1 to 1440 minutes.' );
      return;
    }

    const existing = wellbeingBlockedApps.find( ( app ) => app.package_name === packageName );
    if ( minutes === null && !existing ) return;

    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label,
      category: existing?.category ?? 'custom',
      enabled: minutes !== null || existing?.is_active === true,
      daily_limit_minutes: minutes,
    } );
    await loadWellbeingOverview();
  };

  const handleTemporaryBlock = async ( packageName: string, label: string, durationMinutes: number ) => {
    const existing = wellbeingBlockedApps.find( ( app ) => app.package_name === packageName );
    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label,
      category: existing?.category ?? 'custom',
      enabled: true,
      temporary_until: getTemporaryBlockExpiry( durationMinutes ),
    } );
    await loadWellbeingOverview();
  };

  const handleSaveSchedule = async () => {
    const validTime = ( value: string ) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test( value );
    if ( !validTime( wellbeingScheduleStart ) || !validTime( wellbeingScheduleEnd ) ) {
      Alert.alert( 'Check the time', 'Enter both times in 24-hour HH:MM format.' );
      return;
    }
    if ( wellbeingScheduleDays.length === 0 ) {
      Alert.alert( 'Choose days', 'Select at least one day for this schedule.' );
      return;
    }
    if ( wellbeingScheduleApps.length === 0 ) {
      Alert.alert( 'Choose apps', 'Select at least one app for this schedule.' );
      return;
    }

    await wellbeingRepository.saveSchedule( userId, {
      name: 'Study restriction',
      start_time: wellbeingScheduleStart,
      end_time: wellbeingScheduleEnd,
      days: wellbeingScheduleDays,
      package_names: wellbeingScheduleApps,
      enabled: true,
      timezone: 'LOCAL',
    } );
    await loadWellbeingOverview();
  };

  const handleToggleWellbeingSchedule = async ( schedule: AppRestrictionSchedule ) => {
    await wellbeingRepository.saveSchedule( userId, {
      id: schedule.id,
      name: schedule.name,
      start_time: schedule.start_time,
      end_time: schedule.end_time,
      days: schedule.days,
      package_names: schedule.package_names,
      enabled: !schedule.enabled,
      timezone: schedule.timezone,
    } );
    await loadWellbeingOverview();
  };

  const handleDeleteWellbeingSchedule = ( schedule: AppRestrictionSchedule ) => {
    Alert.alert( 'Remove schedule?', schedule.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await wellbeingRepository.removeSchedule( userId, schedule.id );
          await loadWellbeingOverview();
        },
      },
    ] );
  };

  const handleOpenAccessibilitySettings = () => {
    if ( !isDigitalWellbeingModuleAvailable ) {
      Alert.alert( 'Android development build required', 'App restrictions are available only in the Android development build, not Expo Go or web.' );
      return;
    }
    if ( wellbeingAccessibilityEnabled ) {
      Alert.alert(
        'Turn off app restrictions?',
        'Focus will stop checking foreground app identifiers immediately. Android Settings will open so you can also turn off the Accessibility service.',
        [
          { text: 'Keep enabled', style: 'cancel' },
          { text: 'Turn off and open Settings', style: 'destructive', onPress: () => {
            setAccessibilityConsent( false );
            openAccessibilitySettings();
          } },
        ],
      );
      return;
    }
    Alert.alert(
      'Enable app restrictions',
      'Focus reads only the foreground app package name to compare it with your selected apps and saved schedule. It does not read screen text or content. When a selected app is opened during an active restriction window, Android returns you to the Home screen. You can turn this service off in Android settings at any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'I agree, open Android settings', onPress: () => {
          setAccessibilityConsent( true );
          openAccessibilitySettings();
        } },
      ],
    );
  };

  const handleOpenUsageAccessSettings = () => {
    if ( !isDigitalWellbeingModuleAvailable ) {
      Alert.alert( 'Android development build required', 'Usage tracking is available only in the Android development build, not Expo Go or web.' );
      return;
    }
    Alert.alert(
      'Enable usage access',
      'Usage access lets Focus read daily foreground time for apps you selected. These snapshots are stored locally on this device. You can revoke access in Android settings at any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Android settings', onPress: openUsageAccessSettings },
      ],
    );
  };

  const handleRequestNotificationPermission = async () => {
    try {
      const Notifications = await import( 'expo-notifications' );
      const permission = await Notifications.requestPermissionsAsync();
      setWellbeingNotificationsAllowed( permission.granted );
    } catch ( error ) {
      Alert.alert(
        'Notification permission unavailable',
        error instanceof Error ? error.message : 'Open Android app settings to review notification access.'
      );
    }
  };

  const handleSyncNow = async () => {
    setIsSyncing( true );
    try {
      await syncManager.syncNow( userId, true );
      setSchemaMissing( isPublicSchemaMissing() );
      if ( isPublicSchemaMissing() ) {
        Alert.alert(
          'Supabase Database Setup Required',
          'The configured project does not expose the app tables. Apply the SQL files in supabase/migrations/ in filename order to this project, then retry. Your local data is being kept.'
        );
      }
    } catch ( error: unknown ) {
      Alert.alert(
        'Sync Failed',
        error instanceof Error ? error.message : 'Unable to synchronize pending changes.'
      );
    } finally {
      setIsSyncing( false );
      await refreshSyncStatus();
    }
  };

  const handleExportData = async () => {
    try {
      const allSessions = await sessionRepository.getAll( userId );
      const json = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          user: user?.display_name,
          totalSessions: allSessions.length,
          sessions: allSessions,
        },
        null,
        2
      );

      await Share.share( {
        title: 'Minimalist Focus - Study Export',
        message: json,
      } );
    } catch {
      Alert.alert( 'Export Error', 'Unable to export statistics data.' );
    }
  };

  const handleSaveGoal = async () => {
    const mins = parseInt( dailyGoalInput, 10 );
    if ( isNaN( mins ) || mins < 15 || mins > 720 ) {
      Alert.alert( 'Invalid Goal', 'Please enter a daily goal between 15 and 720 minutes.' );
      return;
    }
    await updateDailyGoal( mins );
    setEditProfileModal( false );
  };

  const handleSignOutPrompt = () => {
    Alert.alert( 'Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
            router.replace( '/(auth)/login' );
          } catch ( error: unknown ) {
            Alert.alert(
              'Sign Out Failed',
              error instanceof Error ? error.message : 'Unable to sign out.'
            );
          }
        },
      },
    ] );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Account Deletion Unavailable',
      'Signing out does not delete your account or cloud data. Please contact the app support team to request account deletion.'
    );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={[ styles.title, { color: colors.text } ]}>Settings</Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Preferences, ambient audio, and data
          </Text>
        </View>

        {/* Profile Card */}
        <Card variant="elevated" style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={[ styles.avatarCircle, { backgroundColor: colors.accentLight } ]}>
              <Text style={styles.avatarEmoji}>🌱</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.userName, { color: colors.text } ]}>
                {user?.display_name || 'Guest Scholar'}
              </Text>
              <Text style={[ styles.userBadge, { color: colors.accent } ]}>
                No subscription required
              </Text>
              <Text style={[ styles.goalInfo, { color: colors.textSecondary } ]}>
                Daily Target: {user?.daily_goal_minutes || 120} min/day
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setEditProfileModal( true )}
              style={styles.editProfileBtn}
              hitSlop={8}
            >
              <Ionicons name="create-outline" size={20} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </Card>

        {/* SECTION 1: APPEARANCE & THEME */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DESIGN SYSTEM & THEMES
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          {/* 4 Professional Palettes */}
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Color Palette</Text>
          <View style={styles.paletteGrid}>
            {(Object.keys(THEME_PALETTES) as ThemePalette[]).map((palKey) => {
              const pal = THEME_PALETTES[palKey];
              const isSelected = themePalette === palKey;
              return (
                <TouchableOpacity
                  key={palKey}
                  onPress={() => setThemePalette(palKey, userId)}
                  accessibilityRole="button"
                  accessibilityLabel={`Theme ${pal.name}`}
                  style={[
                    styles.paletteCard,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: isSelected ? colors.accent : colors.border,
                      borderWidth: isSelected ? 2 : 1,
                    },
                  ]}
                >
                  <View style={styles.paletteHeader}>
                    <Text style={[styles.paletteName, { color: colors.text }]}>{pal.name}</Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={16} color={colors.accent} />}
                  </View>
                  <Text style={[styles.paletteDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                    {pal.description}
                  </Text>
                  {/* Swatches */}
                  <View style={styles.swatchRow}>
                    <View style={[styles.swatch, { backgroundColor: pal.dark.background }]} />
                    <View style={[styles.swatch, { backgroundColor: pal.dark.surface }]} />
                    <View style={[styles.swatch, { backgroundColor: pal.dark.accent }]} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          {/* Light / Dark / System Appearance Mode */}
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Appearance</Text>
          <View style={styles.themeRow}>
            {( [ 'system', 'light', 'dark' ] as AppearanceMode[] ).map( ( t ) => {
              const isSelected = (appearanceMode || theme) === t;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => {
                    setAppearanceMode( t, userId );
                    setTheme( t, userId );
                  }}
                  accessibilityRole="button"
                  style={[
                    styles.themeBtn,
                    {
                      backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.themeBtnText,
                      { color: isSelected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {t.charAt( 0 ).toUpperCase() + t.slice( 1 )}
                  </Text>
                </TouchableOpacity>
              );
            } )}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          {/* Accent Color Customization */}
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Custom Accent</Text>
          <View style={styles.accentRow}>
            {ACCENT_COLOR_OPTIONS.map((opt) => {
              const isSelected = opt.id === 'default'
                ? customAccentColor === null
                : customAccentColor === opt.color;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setCustomAccentColor(opt.id === 'default' ? null : opt.color, userId)}
                  accessibilityLabel={`Accent ${opt.label}`}
                  style={[
                    styles.accentChip,
                    {
                      borderColor: isSelected ? colors.text : 'transparent',
                    },
                  ]}
                >
                  <View style={[styles.accentDot, { backgroundColor: opt.color }]}>
                    {isSelected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                  </View>
                  <Text style={[styles.accentLabel, { color: colors.textSecondary }]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          {/* Text Size Scale */}
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Text Size</Text>
          <View style={styles.themeRow}>
            {( [ 'small', 'normal', 'large' ] as TextSizePreference[] ).map( ( size ) => {
              const isSelected = textSize === size;
              return (
                <TouchableOpacity
                  key={size}
                  onPress={() => setTextSize( size, userId )}
                  style={[
                    styles.themeBtn,
                    {
                      backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.themeBtnText,
                      { color: isSelected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {size.charAt( 0 ).toUpperCase() + size.slice( 1 )}
                  </Text>
                </TouchableOpacity>
              );
            } )}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          {/* Animation / Reduced Motion */}
          <View style={styles.settingToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>Reduced Motion</Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Minimizes timer rings and list transition animations
              </Text>
            </View>
            <Switch
              value={reducedMotion}
              onValueChange={() => toggleReducedMotion( userId )}
              trackColor={{ true: colors.accent }}
            />
          </View>
        </Card>

        {/* SECTION 2: FOCUS SOUNDS */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          AMBIENT FOCUS SOUNDS
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <View style={styles.soundPlayRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Selected: {SOUND_TRACKS.find( ( s ) => s.id === selectedSound )?.name}
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Plays calming ambient sounds during focus
              </Text>
            </View>
            <Button
              title={isPlayingSound ? 'Pause' : 'Play Sound'}
              onPress={toggleAudioPlayback}
              variant={isPlayingSound ? 'secondary' : 'primary'}
              size="sm"
              icon={
                <Ionicons
                  name={isPlayingSound ? 'pause' : 'volume-high'}
                  size={16}
                  color={isPlayingSound ? colors.text : '#FFFFFF'}
                />
              }
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.soundPillsRow}>
            {SOUND_TRACKS.map( ( sound ) => {
              const isSelected = selectedSound === sound.id;
              return (
                <TouchableOpacity
                  key={sound.id}
                  onPress={() => setSelectedSound( sound.id, userId )}
                  style={[
                    styles.soundPill,
                    {
                      backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text style={styles.soundEmoji}>{sound.icon}</Text>
                  <Text
                    style={[
                      styles.soundName,
                      { color: isSelected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {sound.name}
                  </Text>
                </TouchableOpacity>
              );
            } )}
          </View>
        </Card>

        {/* SECTION 3: TIMER PREFERENCES */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          TIMER PREFERENCES
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <View style={styles.settingToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Keep Screen Awake
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Prevents phone from sleeping during active focus
              </Text>
            </View>
            <Switch
              value={keepScreenAwake}
              onValueChange={() => toggleKeepScreenAwake( userId )}
              trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.settingToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Haptic Feedback
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Subtle vibrations on start, pause, and completion
              </Text>
            </View>
            <Switch
              value={hapticsEnabled}
              onValueChange={() => toggleHaptics( userId )}
              trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.settingToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Session Notifications
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Receive alerts when timers finish in background
              </Text>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={() => toggleNotifications( userId )}
              trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
            />
          </View>
        </Card>

        {/* SECTION 4: DISTRACTION CONTROL (FOCUS LOCK) */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DISTRACTION MANAGEMENT
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={() => setFocusLockModalVisible( true )}
          >
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Focus Lock & App Blocking
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Learn about Android Digital Wellbeing and restrictions
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </Card>

        {/* SECTION 5: DIGITAL WELLBEING */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DIGITAL WELLBEING
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={() => {
              void loadWellbeingOverview();
              setWellbeingModalVisible( true );
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>Digital Wellbeing Center</Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                {wellbeingSummary.blockedApps} apps tracked • {wellbeingSummary.activeSchedules} active schedules
              </Text>
            </View>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </Card>

        {/* SECTION 6: DATA & PRIVACY */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DATA & ABOUT
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={handleSyncNow}
            disabled={isSyncing || isGuest || !isSupabaseConfigured}
          >
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                {isGuest
                  ? 'Cloud sync requires an account'
                  : !isSupabaseConfigured
                    ? 'Cloud sync is not configured'
                    : schemaMissing
                      ? 'Supabase database setup required'
                      : syncStatus.blocked > 0
                        ? `${ syncStatus.blocked } changes need attention`
                        : syncStatus.pending > 0
                          ? `${ syncStatus.pending } changes awaiting sync`
                          : 'All cloud changes synchronized'}
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                {!isSupabaseConfigured
                  ? 'Configure Supabase to synchronize your data'
                  : schemaMissing
                    ? 'Apply supabase/migrations/*.sql in order in the SQL Editor, then tap to retry'
                    : syncStatus.blocked > 0
                      ? 'Tap to check the database schema and retry blocked changes'
                      : 'Tap to synchronize your offline changes now'}
              </Text>
            </View>
            <Ionicons
              name={isSyncing ? 'sync' : 'cloud-upload-outline'}
              size={18}
              color={colors.textTertiary}
            />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={handleExportData}
          >
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Export Study Statistics
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Download or share your session history as JSON
              </Text>
            </View>
            <Ionicons name="download-outline" size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={() => setPrivacyModalVisible( true )}
          >
            <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
              Privacy Policy
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.clickableMenuRow}
            onPress={() => setTermsModalVisible( true )}
          >
            <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
              Terms of Service
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </Card>

        {/* Account Actions */}
        <View style={styles.accountActions}>
          {isGuest ? (
            <Button
              title="Sign In / Create Account"
              onPress={() => router.push( '/(auth)/login' )}
              variant="outline"
              size="md"
            />
          ) : (
            <Button
              title="Sign Out"
              onPress={handleSignOutPrompt}
              variant="outline"
              size="md"
            />
          )}

          <TouchableOpacity onPress={handleDeleteAccount} style={styles.deleteBtn}>
            <Text style={[ styles.deleteBtnText, { color: colors.danger } ]}>
              Delete Account & Clear Local Data
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Edit Daily Goal Modal */}
      <Modal
        visible={editProfileModal}
        transparent
        animationType="fade"
        onRequestClose={() => setEditProfileModal( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Set Daily Study Target
            </Text>
            <Text style={[ styles.modalSubtitle, { color: colors.textSecondary } ]}>
              Target minutes of focused study per day
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              keyboardType="number-pad"
              value={dailyGoalInput}
              onChangeText={setDailyGoalInput}
              maxLength={3}
            />
            <View style={styles.modalBtnRow}>
              <Button
                title="Cancel"
                onPress={() => setEditProfileModal( false )}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
              />
              <Button
                title="Save Target"
                onPress={handleSaveGoal}
                variant="primary"
                size="md"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Focus Lock Android Policy Modal */}
      <Modal
        visible={focusLockModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFocusLockModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              🛡️ Focus Lock on Android
            </Text>
            <ScrollView style={{ maxHeight: 300 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                Under Google Play Store policies and modern Android security sandboxes:
                {'\n\n'}
                1. Android app restrictions are optional and require enabling Focus&apos;s Accessibility service in Android settings. The service reads only the foreground app package name and redirects selected apps to Home during configured windows.
                {'\n\n'}
                2. The service does not read screen content, force-stop apps, or prevent changing Android settings. You can disable it at any time.
                {'\n\n'}
                3. Focus restrictions need a custom Android development build and physical-device verification; they are not available in Expo Go.
              </Text>
            </ScrollView>
            <Button
              title="Understood"
              onPress={() => setFocusLockModalVisible( false )}
              variant="primary"
              size="md"
              style={{ marginTop: Spacing.lg }}
            />
          </View>
        </SafeAreaView>
      </Modal>

      {/* Digital Wellbeing Modal */}
      <Modal
        visible={wellbeingModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWellbeingModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Digital Wellbeing</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              <View style={styles.wellbeingSummaryGrid}>
                <View style={[ styles.infoPill, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.infoPillLabel, { color: colors.textSecondary } ]}>Restricted</Text>
                  <Text style={[ styles.infoPillValue, { color: colors.text } ]}>{wellbeingSummary.blockedApps}</Text>
                </View>
                <View style={[ styles.infoPill, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.infoPillLabel, { color: colors.textSecondary } ]}>Active</Text>
                  <Text style={[ styles.infoPillValue, { color: colors.text } ]}>{wellbeingSummary.activeSchedules}</Text>
                </View>
                <View style={[ styles.infoPill, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.infoPillLabel, { color: colors.textSecondary } ]}>Tracked</Text>
                  <Text style={[ styles.infoPillValue, { color: colors.text } ]}>{wellbeingSummary.trackedMinutes}m</Text>
                </View>
                <View style={[ styles.infoPill, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.infoPillLabel, { color: colors.textSecondary } ]}>Detox</Text>
                  <Text style={[ styles.infoPillValue, { color: colors.text } ]}>{wellbeingSummary.completedDetox}</Text>
                </View>
              </View>

              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary, marginBottom: Spacing.sm } ]}>
                Android enforcement: {isDigitalWellbeingModuleAvailable
                  ? wellbeingAccessibilityEnabled ? 'Enabled' : 'Not enabled'
                  : 'Development build required'}
                {'\n'}Usage access: {isDigitalWellbeingModuleAvailable
                  ? wellbeingUsageAccessEnabled ? 'Enabled' : 'Not enabled'
                  : 'Development build required'}
                {'\n'}Notifications: {wellbeingNotificationsAllowed ? 'Allowed' : 'Not allowed'}
              </Text>
              <Button
                title={wellbeingAccessibilityEnabled ? 'Turn off app restrictions' : 'Set up app restriction access'}
                onPress={handleOpenAccessibilitySettings}
                variant="outline"
                size="sm"
                style={{ marginBottom: Spacing.sm }}
              />
              <Button
                title="Set up usage tracking"
                onPress={handleOpenUsageAccessSettings}
                variant="outline"
                size="sm"
                style={{ marginBottom: Spacing.md }}
              />
              <Button
                title="Refresh Android access status"
                onPress={() => { void loadWellbeingOverview(); }}
                variant="outline"
                size="sm"
                style={{ marginBottom: Spacing.md }}
              />
              {!wellbeingNotificationsAllowed && (
                <Button
                  title="Enable limit notifications"
                  onPress={() => { void handleRequestNotificationPermission(); }}
                  variant="outline"
                  size="sm"
                  style={{ marginBottom: Spacing.md }}
                />
              )}

              <Text style={[ styles.modalSectionTitle, { color: colors.text } ]}>App list</Text>
              <View style={[ styles.formRow, { backgroundColor: colors.surfaceSecondary } ]}>
                <TextInput
                  value={wellbeingCustomPackage}
                  onChangeText={setWellbeingCustomPackage}
                  placeholder="com.example.app"
                  placeholderTextColor={colors.textTertiary}
                  style={[ styles.modalInput, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
                />
              </View>
              <View style={styles.categoryRow}>
                {( [ 'social', 'games', 'entertainment', 'custom' ] as AppCategory[] ).map( ( category ) => (
                  <TouchableOpacity
                    key={category}
                    onPress={() => setWellbeingCustomCategory( category )}
                    style={[
                      styles.categoryChip,
                      {
                        backgroundColor: wellbeingCustomCategory === category ? colors.accent : colors.surfaceSecondary,
                      },
                    ]}
                  >
                    <Text style={{ color: wellbeingCustomCategory === category ? '#fff' : colors.text, fontWeight: '600' }}>
                      {category}
                    </Text>
                  </TouchableOpacity>
                ) )}
              </View>
              <Button title="Add custom restriction" onPress={() => { void handleAddWellbeingApp(); }} variant="primary" size="sm" />

              <Text style={[ styles.modalSectionTitle, { color: colors.text } ]}>Installed apps</Text>
              {wellbeingApps.length === 0 && (
                <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                  No launchable apps were found. Add an app by its Android package name.
                </Text>
              )}
              {wellbeingApps.length > 0 && (
                <Text style={[ styles.menuItemDesc, { color: colors.textSecondary, marginBottom: Spacing.sm } ]}>
                  Set minutes per day. Usage Access is required to enforce a limit.
                </Text>
              )}
              {wellbeingApps.map( ( app ) => {
                const blocked = wellbeingBlockedApps.some( ( item ) => item.package_name === app.packageName && item.is_active );
                return (
                  <React.Fragment key={app.packageName}>
                    <View style={[ styles.appRow, { backgroundColor: colors.surfaceSecondary } ]}>
                      <TouchableOpacity
                        onPress={() => { void handleToggleWellbeingApp( app.packageName, app.label ); }}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>{app.label}</Text>
                          <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>{app.packageName}</Text>
                        </View>
                        <Text style={{ color: blocked ? colors.accent : colors.textTertiary, fontWeight: '700' }}>
                          {blocked ? 'Restricted' : 'Allow'}
                        </Text>
                      </TouchableOpacity>
                      <TextInput
                        value={wellbeingLimitDrafts[app.packageName] ?? ''}
                        onChangeText={( value ) => setWellbeingLimitDrafts( ( current ) => ( {
                          ...current,
                          [app.packageName]: value,
                        } ) )}
                        onEndEditing={( event ) => {
                          void handleSaveDailyLimit( app.packageName, app.label, event.nativeEvent.text );
                        }}
                        placeholder="min/day"
                        placeholderTextColor={colors.textTertiary}
                        keyboardType="number-pad"
                        returnKeyType="done"
                        accessibilityLabel={`Daily usage limit in minutes for ${app.label}`}
                        style={[ styles.modalInput, {
                          width: 76,
                          marginLeft: Spacing.sm,
                          color: colors.text,
                          borderColor: colors.border,
                          backgroundColor: colors.surface,
                          textAlign: 'center',
                        } ]}
                      />
                    </View>
                    <View style={[ styles.categoryRow, { marginTop: Spacing.xs, marginBottom: Spacing.sm } ]}>
                      {[ 15, 30, 60, 120 ].map( ( durationMinutes ) => (
                        <TouchableOpacity
                          key={durationMinutes}
                          onPress={() => { void handleTemporaryBlock( app.packageName, app.label, durationMinutes ); }}
                          accessibilityRole="button"
                          accessibilityLabel={`Block ${app.label} for ${durationMinutes} minutes`}
                          style={[ styles.categoryChip, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1 } ]}
                        >
                          <Text style={{ color: colors.text, fontWeight: '600' }}>
                            {durationMinutes < 60 ? `${durationMinutes}m` : `${durationMinutes / 60}h`}
                          </Text>
                        </TouchableOpacity>
                      ) )}
                    </View>
                  </React.Fragment>
                );
              } )}

              <Text style={[ styles.modalSectionTitle, { color: colors.text } ]}>Recurring schedules</Text>
              <View style={[ styles.formRow, { backgroundColor: colors.surfaceSecondary } ]}>
                <TextInput
                  value={wellbeingScheduleStart}
                  onChangeText={setWellbeingScheduleStart}
                  placeholder="09:00"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel="Restriction start time, 24-hour HH:MM"
                  style={[ styles.modalInput, styles.scheduleTimeInput, { color: colors.text } ]}
                />
                <Text style={[ styles.menuItemDesc, { color: colors.textSecondary, marginHorizontal: Spacing.sm } ]}>to</Text>
                <TextInput
                  value={wellbeingScheduleEnd}
                  onChangeText={setWellbeingScheduleEnd}
                  placeholder="12:00"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel="Restriction end time, 24-hour HH:MM"
                  style={[ styles.modalInput, styles.scheduleTimeInput, { color: colors.text } ]}
                />
              </View>
              <View style={styles.categoryRow}>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map( ( day, index ) => {
                  const selected = wellbeingScheduleDays.includes( index );
                  return (
                    <TouchableOpacity
                      key={day}
                      onPress={() => setWellbeingScheduleDays( ( current ) => selected
                        ? current.filter( ( value ) => value !== index )
                        : [ ...current, index ].sort( ( left, right ) => left - right ) )}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[ styles.categoryChip, { minWidth: 42, backgroundColor: selected ? colors.accent : colors.surfaceSecondary } ]}
                    >
                      <Text style={{ color: selected ? '#fff' : colors.text, fontWeight: '600' }}>{day}</Text>
                    </TouchableOpacity>
                  );
                } )}
              </View>
              <Text style={[ styles.modalSectionTitle, { color: colors.text } ]}>Apply to selected apps</Text>
              {wellbeingBlockedApps.filter( ( app ) => app.is_active ).length === 0 ? (
                <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                  Enable an app restriction above before creating a schedule.
                </Text>
              ) : wellbeingBlockedApps.filter( ( app ) => app.is_active ).map( ( app ) => {
                const selected = wellbeingScheduleApps.includes( app.package_name );
                return (
                  <TouchableOpacity
                    key={app.package_name}
                    onPress={() => setWellbeingScheduleApps( ( current ) => selected
                      ? current.filter( ( packageName ) => packageName !== app.package_name )
                      : [ ...current, app.package_name ] )}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    style={[ styles.appRow, { backgroundColor: colors.surfaceSecondary } ]}
                  >
                    <Text style={[ styles.menuItemTitle, { flex: 1, color: colors.text } ]}>{app.label}</Text>
                    <Text style={{ color: selected ? colors.accent : colors.textTertiary, fontWeight: '700' }}>
                      {selected ? 'Selected' : 'Not selected'}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
              <Button title="Save study window" onPress={() => { void handleSaveSchedule(); }} variant="outline" size="sm" style={{ marginBottom: Spacing.md }} />
              {wellbeingSchedules.length === 0 ? (
                <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>No recurring schedules yet.</Text>
              ) : wellbeingSchedules.map( ( schedule ) => (
                <View key={schedule.id} style={[ styles.appRow, { backgroundColor: colors.surfaceSecondary } ]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>{schedule.name}</Text>
                    <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                      {schedule.start_time} - {schedule.end_time} • {schedule.days.map( ( day ) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '?' ).join( ', ' )}
                    </Text>
                    <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                      {schedule.package_names.map( ( packageName ) =>
                        wellbeingApps.find( ( app ) => app.packageName === packageName )?.label ?? packageName
                      ).join( ', ' )}
                    </Text>
                  </View>
                  <Switch
                    value={schedule.enabled}
                    onValueChange={() => { void handleToggleWellbeingSchedule( schedule ); }}
                    trackColor={{ true: colors.accent }}
                    accessibilityLabel={`Toggle ${schedule.name}`}
                  />
                  <TouchableOpacity onPress={() => handleDeleteWellbeingSchedule( schedule )} accessibilityRole="button" accessibilityLabel={`Remove ${schedule.name}`} style={{ padding: Spacing.sm }}>
                    <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
              ) )}

              <Text style={[ styles.modalBodyText, { color: colors.textSecondary, marginTop: Spacing.lg } ]}>
                Selected apps without an assigned schedule are restricted at all times. Apps with an assigned schedule are restricted only during its enabled windows. Accessibility access is required for blocking; Usage Access is required to enforce daily limits and read usage totals. Blocking returns the selected app to Home and does not force-stop it.
              </Text>
            </ScrollView>
            <Button
              title="Close"
              onPress={() => setWellbeingModalVisible( false )}
              variant="outline"
              size="md"
              style={{ marginTop: Spacing.lg }}
            />
          </View>
        </SafeAreaView>
      </Modal>

      {/* Privacy Policy Modal */}
      <Modal
        visible={privacyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPrivacyModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Privacy Policy
            </Text>
            <ScrollView style={{ maxHeight: 280 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                Focus is built with an offline-first, privacy-respecting architecture.
                {'\n\n'}
                • Your study records, subjects, and timer logs are stored locally on your device via SQLite.
                {'\n\n'}
                • If you sign in, sessions are synchronized securely to Supabase with strict Row-Level Security (RLS) policies guaranteeing only you can access your data.
                {'\n\n'}
                • We do not sell or track your personal behavioral data.
              </Text>
            </ScrollView>
            <Button
              title="Close"
              onPress={() => setPrivacyModalVisible( false )}
              variant="outline"
              size="md"
              style={{ marginTop: Spacing.lg }}
            />
          </View>
        </SafeAreaView>
      </Modal>

      {/* Terms of Service Modal */}
      <Modal
        visible={termsModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTermsModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Terms of Service
            </Text>
            <ScrollView style={{ maxHeight: 280 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                By using Minimalist Focus, you agree to:
                {'\n\n'}
                • Use the application for lawful study and personal productivity purposes.
                {'\n\n'}
                • Respect intellectual property rights regarding ambient sounds and assets.
                {'\n\n'}
                • Maintain the confidentiality of your account credentials.
              </Text>
            </ScrollView>
            <Button
              title="Close"
              onPress={() => setTermsModalVisible( false )}
              variant="outline"
              size="md"
              style={{ marginTop: Spacing.lg }}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing[ '3xl' ],
  },
  header: {
    marginBottom: Spacing.xl,
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    marginTop: 2,
  },
  profileCard: {
    padding: Spacing.base,
    marginBottom: Spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEmoji: {
    fontSize: 24,
  },
  userName: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  userBadge: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    marginTop: 1,
  },
  goalInfo: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  editProfileBtn: {
    padding: Spacing.xs,
  },
  sectionHeading: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: Spacing.sm,
    marginTop: Spacing.sm,
  },
  settingSubHeading: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  paletteCard: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  paletteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  paletteName: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  paletteDesc: {
    fontSize: 10,
    lineHeight: 13,
    marginBottom: 6,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 4,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  accentChip: {
    alignItems: 'center',
    padding: 4,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
  },
  accentDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  accentLabel: {
    fontSize: 10,
  },
  menuCard: {
    padding: Spacing.base,
    marginBottom: Spacing.lg,
  },
  themeRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  themeBtn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  themeBtnText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  soundPlayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  menuItemTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  menuItemDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E5E0',
    marginVertical: Spacing.md,
  },
  soundPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  soundPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    gap: 4,
  },
  soundEmoji: {
    fontSize: 14,
  },
  soundName: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  settingToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clickableMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accountActions: {
    marginTop: Spacing.lg,
    gap: Spacing.md,
  },
  deleteBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  deleteBtnText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    borderRadius: BorderRadius[ '2xl' ],
    padding: Spacing.xl,
  },
  modalTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  modalBodyText: {
    fontSize: Typography.fontSize.sm,
    lineHeight: 20,
  },
  modalInput: {
    height: 48,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  scheduleTimeInput: {
    flex: 1,
    height: 42,
    fontSize: Typography.fontSize.sm,
    marginBottom: 0,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  wellbeingSummaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  infoPill: {
    flexBasis: '48%',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoPillLabel: {
    fontSize: Typography.fontSize.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  infoPillValue: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  modalSectionTitle: {
    fontSize: Typography.fontSize.sm,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  formRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  categoryChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    minWidth: 80,
    alignItems: 'center',
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
} );
