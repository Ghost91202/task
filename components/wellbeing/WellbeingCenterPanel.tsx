import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  TouchableOpacity,
  Switch,
  TextInput,
  Platform,
  StyleSheet,
  AppState,
  Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ProgressBar } from '../ui/ProgressBar';
import { Badge } from '../ui/Badge';
import { GuideBanner } from '../ui/GuideBanner';
import { useSettingsStore } from '../../stores/settingsStore';
import { wellbeingRepository } from '../../repositories/wellbeingRepository';
import { habitRepository } from '../../repositories/habitRepository';
import {
  DEFAULT_APP_SUGGESTIONS,
  deriveDistractionShieldStatus,
  detectAppCategory,
  getInstalledApps,
  getTemporaryBlockExpiry,
  getUsageLimitStatus,
} from '../../utils/digitalWellbeing';
import { RestrictedSettingsSheet } from './RestrictedSettingsSheet';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { formatSeconds } from '../../utils/timeUtils';
import { Alert } from '../../utils/appAlert';
import {
  getBlockedAttemptsCount,
  getDailyUsage,
  getMostUsedApps,
  getPermissionHealth,
  isDigitalWellbeingModuleAvailable,
  openAccessibilitySettings,
  openAppInfoSettings,
  openBatteryOptimizationSettings,
  openNotificationSettings,
  openUsageAccessSettings,
  setAccessibilityConsent,
  setBlockingRules,
  setDetoxUntil,
  type AndroidPermissionHealth,
  type MostUsedAppSnapshot,
} from '../../modules/digital-wellbeing';
import type {
  AppBlockEntry,
  AppCategory,
  AppRestrictionSchedule,
  AppUsageLog,
  DetoxSession,
  WellbeingSummary,
} from '../../types';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface WellbeingCenterPanelProps {
  userId: string;
}

interface ActiveDetoxState {
  id: string;
  durationMinutes: number;
  startedAtMs: number;
  endsAtMs: number;
}

const detoxStorageKey = ( userId: string ) => `active_detox:${ userId }`;
const DETOX_PRESETS = [ 30, 60, 120, 240 ];

function buildActiveDetoxState( minutes: number ): ActiveDetoxState {
  const now = Date.now();
  return {
    id: `detox_${ now }`,
    durationMinutes: minutes,
    startedAtMs: now,
    endsAtMs: now + minutes * 60_000,
  };
}

export const WellbeingCenterPanel: React.FC<WellbeingCenterPanelProps> = ( { userId } ) => {
  const { colors } = useSettingsStore();

  const [ subTab, setSubTab ] = useState<'overview' | 'apps' | 'schedules' | 'detox'>( 'overview' );
  const [ summary, setSummary ] = useState<WellbeingSummary>( {
    blockedApps: 0,
    activeSchedules: 0,
    trackedMinutes: 0,
    completedDetox: 0,
  } );
  const [ installedApps, setInstalledApps ] = useState<{ label: string; packageName: string; iconUri?: string | null }[]>( [] );
  const [ mostUsedApps, setMostUsedApps ] = useState<MostUsedAppSnapshot[]>( [] );
  const [ blockedApps, setBlockedApps ] = useState<AppBlockEntry[]>( [] );
  const [ schedules, setSchedules ] = useState<AppRestrictionSchedule[]>( [] );
  const [ usageLogs, setUsageLogs ] = useState<AppUsageLog[]>( [] );
  const [ detoxHistory, setDetoxHistory ] = useState<DetoxSession[]>( [] );
  const [ limitDrafts, setLimitDrafts ] = useState<Record<string, string>>( {} );
  const [ permissionHealth, setPermissionHealth ] = useState<AndroidPermissionHealth>( {
    accessibilityEnabled: false,
    accessibilityConnected: false,
    usageAccessEnabled: false,
    notificationEnabled: false,
    ignoringBatteryOptimizations: false,
    exactAlarmAccess: true,
  } );
  const [ notificationsAllowed, setNotificationsAllowed ] = useState( false );
  const [ blockedAttempts, setBlockedAttempts ] = useState( 0 );
  const [ restrictedSheetVisible, setRestrictedSheetVisible ] = useState( false );
  const [ attemptedAccessibilitySetup, setAttemptedAccessibilitySetup ] = useState( false );

  const [ searchQuery, setSearchQuery ] = useState( '' );
  const [ customPackage, setCustomPackage ] = useState( '' );
  const [ customCategory, setCustomCategory ] = useState<AppCategory>( 'social' );

  const [ scheduleName, setScheduleName ] = useState( 'Study Focus Window' );
  const [ scheduleStart, setScheduleStart ] = useState( '09:00' );
  const [ scheduleEnd, setScheduleEnd ] = useState( '17:00' );
  const [ scheduleDays, setScheduleDays ] = useState<number[]>( [ 1, 2, 3, 4, 5 ] );
  const [ scheduleApps, setScheduleApps ] = useState<string[]>( [] );

  const [ activeDetox, setActiveDetox ] = useState<ActiveDetoxState | null>( null );
  const [ detoxRemainingSecs, setDetoxRemainingSecs ] = useState( 0 );
  const [ customDetoxMins, setCustomDetoxMins ] = useState( '45' );

  const loadAll = useCallback( async () => {
    try {
      const todayKey = getCurrentLocalDate();
      const [
        loadedSummary,
        loadedBlocked,
        loadedSchedules,
        loadedLogs,
        loadedDetox,
        deviceApps,
        health,
        notifAllowed,
        rawActiveDetox,
      ] = await Promise.all( [
        wellbeingRepository.getWellbeingSummary( userId ),
        wellbeingRepository.getBlockedApps( userId ),
        wellbeingRepository.getSchedules( userId ),
        wellbeingRepository.getUsageLogs( userId, todayKey ),
        wellbeingRepository.getDetoxSessions( userId ),
        getInstalledApps(),
        getPermissionHealth(),
        Platform.OS === 'web'
          ? Promise.resolve( false )
          : import( 'expo-notifications' )
            .then( ( N ) => N.getPermissionsAsync().then( ( p ) => p.granted ) )
            .catch( () => false ),
        AsyncStorage.getItem( detoxStorageKey( userId ) ),
      ] );

      if ( rawActiveDetox ) {
        const parsed = JSON.parse( rawActiveDetox ) as ActiveDetoxState;
        if ( parsed.endsAtMs > Date.now() ) {
          setActiveDetox( parsed );
          setDetoxRemainingSecs( Math.ceil( ( parsed.endsAtMs - Date.now() ) / 1000 ) );
          setDetoxUntil( parsed.endsAtMs );
        } else {
          await wellbeingRepository.saveDetoxSession( userId, {
            id: parsed.id,
            duration_minutes: parsed.durationMinutes,
            completed: true,
            started_at: new Date( parsed.startedAtMs ).toISOString(),
            ended_at: new Date( parsed.endsAtMs ).toISOString(),
          } );
          await AsyncStorage.removeItem( detoxStorageKey( userId ) );
          setDetoxUntil( 0 );
          setActiveDetox( null );
        }
      }

      setBlockingRules(
        loadedBlocked.filter( ( a ) => a.is_active ).map( ( a ) => a.package_name ),
        loadedSchedules,
        Object.fromEntries(
          loadedBlocked
            .filter( ( a ) => a.is_active && a.daily_limit_minutes != null )
            .map( ( a ) => [ a.package_name, a.daily_limit_minutes! ] )
        ),
        Object.fromEntries(
          loadedBlocked
            .filter( ( a ) => a.is_active && a.temporary_until != null && a.temporary_until > Date.now() )
            .map( ( a ) => [ a.package_name, a.temporary_until! ] )
        )
      );

      if ( health.usageAccessEnabled ) {
        const activePackages = loadedBlocked.filter( ( a ) => a.is_active ).map( ( a ) => a.package_name );
        const [ snapshots, mostUsed ] = await Promise.all( [
          activePackages.length > 0 ? getDailyUsage( activePackages ) : Promise.resolve( [] ),
          getMostUsedApps( 1 ),
        ] );
        setMostUsedApps( mostUsed );
        if ( snapshots.length > 0 ) {
          await Promise.all(
            snapshots.map( ( snap ) => {
              const app = loadedBlocked.find( ( b ) => b.package_name === snap.packageName );
              if ( !app ) return Promise.resolve();
              return wellbeingRepository.setUsageSnapshot( userId, {
                package_name: snap.packageName,
                label: app.label,
                category: app.category,
                usage_minutes: Math.floor( snap.foregroundMillis / 60000 ),
                launches: snap.launches,
                usage_date: todayKey,
              } );
            } )
          );
        }
      } else {
        setMostUsedApps( [] );
      }

      const appMap = new Map<string, { label: string; packageName: string; iconUri?: string | null }>();
      DEFAULT_APP_SUGGESTIONS.forEach( ( s ) => appMap.set( s.packageName, { ...s, iconUri: null } ) );
      deviceApps.forEach( ( a ) => appMap.set( a.packageName, a ) );
      loadedBlocked.forEach( ( b ) => {
        const existing = appMap.get( b.package_name );
        appMap.set( b.package_name, { label: b.label, packageName: b.package_name, iconUri: existing?.iconUri ?? null } );
      } );

      setSummary( health.usageAccessEnabled ? await wellbeingRepository.getWellbeingSummary( userId ) : loadedSummary );
      setBlockedApps( loadedBlocked );
      setLimitDrafts(
        Object.fromEntries(
          loadedBlocked.map( ( a ) => [
            a.package_name,
            a.daily_limit_minutes == null ? '' : String( a.daily_limit_minutes ),
          ] )
        )
      );
      setSchedules( loadedSchedules );
      setUsageLogs( health.usageAccessEnabled ? await wellbeingRepository.getUsageLogs( userId, todayKey ) : loadedLogs );
      setDetoxHistory( loadedDetox );
      setInstalledApps( Array.from( appMap.values() ) );
      setPermissionHealth( health );
      setNotificationsAllowed( notifAllowed );
      setBlockedAttempts( getBlockedAttemptsCount() );
    } catch ( error ) {
      console.error( '[Wellbeing] Could not load wellbeing state:', error );
    }
  }, [ userId ] );

  const completeDetox = useCallback( async ( completed: boolean ) => {
    if ( !activeDetox ) return;
    const finished = activeDetox;
    setActiveDetox( null );
    setDetoxRemainingSecs( 0 );
    setDetoxUntil( 0 );
    await AsyncStorage.removeItem( detoxStorageKey( userId ) );
    await wellbeingRepository.saveDetoxSession( userId, {
      id: finished.id,
      duration_minutes: finished.durationMinutes,
      completed,
      started_at: new Date( finished.startedAtMs ).toISOString(),
      ended_at: new Date().toISOString(),
    } );
    if ( completed ) {
      await habitRepository.markCompletedIfEligible( userId, { detoxCompletedToday: 1 } );
    }
    await loadAll();
  }, [ activeDetox, loadAll, userId ] );

  useEffect( () => {
    const id = setTimeout( () => {
      void loadAll();
    }, 0 );
    return () => clearTimeout( id );
  }, [ loadAll ] );

  useEffect( () => {
    const subscription = AppState.addEventListener( 'change', ( state ) => {
      if ( state === 'active' ) void loadAll();
    } );
    return () => subscription.remove();
  }, [ loadAll ] );

  useEffect( () => {
    if ( !activeDetox ) return;
    const id = setInterval( () => {
      const rem = Math.max( 0, Math.ceil( ( activeDetox.endsAtMs - Date.now() ) / 1000 ) );
      setDetoxRemainingSecs( rem );
      if ( rem === 0 ) {
        clearInterval( id );
        void completeDetox( true );
      }
    }, 1000 );
    return () => clearInterval( id );
  }, [ activeDetox, completeDetox ] );

  const startDetox = async ( minutes: number ) => {
    if ( !Number.isInteger( minutes ) || minutes < 5 || minutes > 720 ) {
      Alert.alert( 'Invalid duration', 'Choose a detox duration between 5 and 720 minutes.' );
      return;
    }
    const next = buildActiveDetoxState( minutes );
    setActiveDetox( next );
    setDetoxRemainingSecs( minutes * 60 );
    setDetoxUntil( next.endsAtMs );
    await AsyncStorage.setItem( detoxStorageKey( userId ), JSON.stringify( next ) );
    await wellbeingRepository.saveDetoxSession( userId, {
      id: next.id,
      duration_minutes: minutes,
      completed: false,
      started_at: new Date( next.startedAtMs ).toISOString(),
      ended_at: null,
    } );
  };

  const handleToggleApp = async ( packageName: string, label: string ) => {
    const existing = blockedApps.find( ( b ) => b.package_name === packageName );
    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label,
      category: existing?.category ?? detectAppCategory( packageName ),
      enabled: existing ? !existing.is_active : true,
      daily_limit_minutes: existing?.daily_limit_minutes ?? null,
    } );
    await loadAll();
  };

  const handleSaveLimit = async ( packageName: string, label: string, raw: string ) => {
    const trimmed = raw.trim();
    const minutes = trimmed ? Number( trimmed ) : null;
    if ( minutes !== null && ( !Number.isInteger( minutes ) || minutes < 1 || minutes > 1440 ) ) {
      Alert.alert( 'Invalid daily limit', 'Enter a whole number from 1 to 1440 minutes.' );
      return;
    }
    const existing = blockedApps.find( ( b ) => b.package_name === packageName );
    if ( minutes === null && !existing ) return;
    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label,
      category: existing?.category ?? detectAppCategory( packageName ),
      enabled: minutes !== null || existing?.is_active === true,
      daily_limit_minutes: minutes,
    } );
    await loadAll();
  };

  const handleTempBlock = async ( packageName: string, label: string, mins: number ) => {
    const existing = blockedApps.find( ( b ) => b.package_name === packageName );
    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: packageName,
      label,
      category: existing?.category ?? detectAppCategory( packageName ),
      enabled: true,
      temporary_until: getTemporaryBlockExpiry( mins ),
      daily_limit_minutes: existing?.daily_limit_minutes ?? null,
    } );
    await loadAll();
  };

  const handleAddCustomApp = async () => {
    const pkg = customPackage.trim();
    if ( !pkg ) {
      Alert.alert( 'Package name required', 'Enter an Android package identifier such as com.instagram.android.' );
      return;
    }
    await wellbeingRepository.saveBlockedApp( userId, {
      package_name: pkg,
      label: pkg,
      category: customCategory,
      enabled: true,
    } );
    setCustomPackage( '' );
    await loadAll();
  };

  const handleSaveSchedule = async () => {
    const valid = ( v: string ) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test( v );
    if ( !valid( scheduleStart ) || !valid( scheduleEnd ) ) {
      Alert.alert( 'Check the time', 'Enter start and end times in 24-hour HH:MM format.' );
      return;
    }
    if ( scheduleDays.length === 0 ) {
      Alert.alert( 'Select weekdays', 'Pick at least one weekday.' );
      return;
    }
    if ( scheduleApps.length === 0 ) {
      Alert.alert( 'Select apps', 'Enable at least one app and select it for this schedule.' );
      return;
    }
    await wellbeingRepository.saveSchedule( userId, {
      name: scheduleName.trim() || 'Study Window',
      start_time: scheduleStart,
      end_time: scheduleEnd,
      days: scheduleDays,
      package_names: scheduleApps,
      enabled: true,
      timezone: 'LOCAL',
    } );
    await loadAll();
  };

  const filteredApps = useMemo( () => {
    const q = searchQuery.trim().toLowerCase();
    if ( !q ) return installedApps;
    return installedApps.filter(
      ( a ) => a.label.toLowerCase().includes( q ) || a.packageName.toLowerCase().includes( q )
    );
  }, [ installedApps, searchQuery ] );

  return (
    <View style={styles.container}>
      {/* Sub-navigation */}
      <View style={styles.subNav}>
        {( [
          { id: 'overview', label: 'Health' },
          { id: 'apps', label: 'Apps' },
          { id: 'schedules', label: 'Schedules' },
          { id: 'detox', label: 'Detox' },
        ] as const ).map( ( item ) => (
          <Chip
            key={item.id}
            label={item.label}
            selected={subTab === item.id}
            onPress={() => setSubTab( item.id )}
            style={styles.subChip}
          />
        ) )}
      </View>

      {subTab === 'overview' && (
        <View style={styles.section}>
          <View style={styles.kpiGrid}>
            <Card variant="outlined" style={styles.kpiBox}>
              <Text style={[ styles.kpiLabel, { color: colors.textSecondary } ]}>RESTRICTED APPS</Text>
              <Text style={[ styles.kpiVal, { color: colors.text } ]}>{summary.blockedApps}</Text>
            </Card>
            <Card variant="outlined" style={styles.kpiBox}>
              <Text style={[ styles.kpiLabel, { color: colors.textSecondary } ]}>ACTIVE SCHEDULES</Text>
              <Text style={[ styles.kpiVal, { color: colors.text } ]}>{summary.activeSchedules}</Text>
            </Card>
            <Card variant="outlined" style={styles.kpiBox}>
              <Text style={[ styles.kpiLabel, { color: colors.textSecondary } ]}>TRACKED TODAY</Text>
              <Text style={[ styles.kpiVal, { color: colors.text } ]}>{summary.trackedMinutes}m</Text>
            </Card>
            <Card variant="outlined" style={styles.kpiBox}>
              <Text style={[ styles.kpiLabel, { color: colors.textSecondary } ]}>BLOCKED ATTEMPTS</Text>
              <Text style={[ styles.kpiVal, { color: colors.text } ]}>{blockedAttempts}</Text>
            </Card>
          </View>

          <Card variant="outlined" style={styles.card}>
            <GuideBanner
              guideKey="wellbeing_intro"
              userId={userId}
              icon="shield-checkmark-outline"
              title="How distraction protection works"
              description="Choose apps to pause during Focus, set daily usage caps, or start a Digital Detox. Permissions stay strictly on your device."
            />
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Permission Health</Text>
            <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
              {isDigitalWellbeingModuleAvailable
                ? 'Review permissions needed for app limits, usage insights, and distraction protection.'
                : 'Distraction blocking and screen-time tracking work on Android devices (not available in web preview).'}
            </Text>
            <View style={styles.healthList}>
              <View style={styles.healthRow}>
                <Ionicons
                  name={permissionHealth.usageAccessEnabled ? 'checkmark-circle' : 'alert-circle-outline'}
                  size={20}
                  color={permissionHealth.usageAccessEnabled ? colors.success : colors.warning}
                />
                <View style={styles.healthCopy}>
                  <Text style={[ styles.healthText, { color: colors.text } ]}>Screen-Time Tracking</Text>
                  <Text style={[ styles.healthPurpose, { color: colors.textSecondary } ]}>
                    Measures application usage and provides screen-time insights.
                  </Text>
                </View>
                <Badge
                  label={permissionHealth.usageAccessEnabled ? 'Enabled' : isDigitalWellbeingModuleAvailable ? 'Disabled' : 'Unavailable on this device'}
                  color={permissionHealth.usageAccessEnabled ? colors.success : colors.textSecondary}
                  backgroundColor={permissionHealth.usageAccessEnabled ? colors.successLight : colors.surfaceSecondary}
                />
              </View>
              <View style={styles.healthRow}>
                <Ionicons
                  name={permissionHealth.accessibilityEnabled ? 'checkmark-circle' : 'alert-circle-outline'}
                  size={20}
                  color={permissionHealth.accessibilityEnabled ? colors.success : colors.warning}
                />
                <View style={styles.healthCopy}>
                  <Text style={[ styles.healthText, { color: colors.text } ]}>Distraction Shield</Text>
                  <Text style={[ styles.healthPurpose, { color: colors.textSecondary } ]}>
                    Enforces user-configured restrictions on selected distracting applications.
                  </Text>
                </View>
                <Badge
                  label={deriveDistractionShieldStatus( permissionHealth, isDigitalWellbeingModuleAvailable ).label}
                  color={permissionHealth.accessibilityEnabled ? colors.success : colors.textSecondary}
                  backgroundColor={permissionHealth.accessibilityEnabled ? colors.successLight : colors.surfaceSecondary}
                />
              </View>
              <View style={styles.healthRow}>
                <Ionicons
                  name={notificationsAllowed ? 'checkmark-circle' : 'notifications-off-outline'}
                  size={20}
                  color={notificationsAllowed ? colors.success : colors.textTertiary}
                />
                <View style={styles.healthCopy}>
                  <Text style={[ styles.healthText, { color: colors.text } ]}>Session Alerts</Text>
                  <Text style={[ styles.healthPurpose, { color: colors.textSecondary } ]}>
                    Delivers focus-session and reminder notifications.
                  </Text>
                </View>
                <Badge
                  label={notificationsAllowed ? 'Enabled' : Platform.OS === 'web' ? 'Unavailable on this device' : 'Setup required'}
                  color={notificationsAllowed ? colors.success : colors.textSecondary}
                  backgroundColor={notificationsAllowed ? colors.successLight : colors.surfaceSecondary}
                />
              </View>
              <View style={styles.healthRow}>
                <Ionicons
                  name={permissionHealth.ignoringBatteryOptimizations ? 'checkmark-circle' : 'battery-half-outline'}
                  size={20}
                  color={permissionHealth.ignoringBatteryOptimizations ? colors.success : colors.textSecondary}
                />
                <View style={styles.healthCopy}>
                  <Text style={[ styles.healthText, { color: colors.text } ]}>Background Reliability</Text>
                  <Text style={[ styles.healthPurpose, { color: colors.textSecondary } ]}>
                    Supports reliable operation when the application is not visible, subject to Android restrictions.
                  </Text>
                </View>
                <Badge
                  label={permissionHealth.ignoringBatteryOptimizations ? 'Enabled' : isDigitalWellbeingModuleAvailable ? 'Setup required' : 'Unavailable on this device'}
                  color={permissionHealth.ignoringBatteryOptimizations ? colors.success : colors.textSecondary}
                  backgroundColor={permissionHealth.ignoringBatteryOptimizations ? colors.successLight : colors.surfaceSecondary}
                />
              </View>
            </View>

            {isDigitalWellbeingModuleAvailable && attemptedAccessibilitySetup && !permissionHealth.accessibilityEnabled && (
              <Card variant="outlined" style={[ styles.restrictedBanner, { borderColor: colors.warning, backgroundColor: colors.warningLight } ]}>
                <Text style={[ styles.appTitle, { color: colors.text } ]}>
                  Saw &ldquo;Controlled by restricted setting&rdquo;?
                </Text>
                <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                  Android may require enabling &ldquo;Allow restricted settings&rdquo; in App Info before Distraction Shield can be turned on.
                </Text>
                <Button
                  title="Open Recovery Guide"
                  onPress={() => setRestrictedSheetVisible( true )}
                  variant="outline"
                  size="sm"
                />
              </Card>
            )}

            {isDigitalWellbeingModuleAvailable && (
              <View style={styles.healthActions}>
                <Button
                  title={permissionHealth.accessibilityConnected ? 'Disable App Restrictions' : 'Enable Accessibility Access'}
                  onPress={() => {
                    if ( permissionHealth.accessibilityConnected ) {
                      setAccessibilityConsent( false );
                      openAccessibilitySettings();
                    } else {
                      Alert.alert(
                        'Accessibility disclosure',
                        '7ask needs Accessibility access only to identify the foreground app and apply app rules you configure. It does not read screen text, passwords, messages, keyboard input, or private app content.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Agree & Open Settings',
                            onPress: () => {
                              setAttemptedAccessibilitySetup( true );
                              setAccessibilityConsent( true );
                              openAccessibilitySettings();
                            },
                          },
                        ]
                      );
                    }
                  }}
                  variant="outline"
                  size="sm"
                />
                {!permissionHealth.accessibilityEnabled && (
                  <Button
                    title="Restricted Settings Help"
                    onPress={() => setRestrictedSheetVisible( true )}
                    variant="outline"
                    size="sm"
                  />
                )}
                <Button title="Open App Info" onPress={openAppInfoSettings} variant="outline" size="sm" />
                <Button title="Configure Notifications" onPress={openNotificationSettings} variant="outline" size="sm" />
                <Button title="Configure Usage Access" onPress={openUsageAccessSettings} variant="outline" size="sm" />
                <Button title="Battery Optimization Settings" onPress={openBatteryOptimizationSettings} variant="outline" size="sm" />
                <Button title="Refresh Status" onPress={() => void loadAll()} variant="ghost" size="sm" />
              </View>
            )}
          </Card>

          <Card variant="outlined" style={styles.card}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Today&apos;s App Usage</Text>
            {!permissionHealth.usageAccessEnabled ? (
              <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                Usage data unavailable — enable Screen-Time Tracking (Usage Access) above to view real foreground usage and launches.
              </Text>
            ) : mostUsedApps.length === 0 && usageLogs.length === 0 ? (
              <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                0m recorded across tracked apps today so far.
              </Text>
            ) : (
              ( mostUsedApps.length > 0
                ? mostUsedApps.map( ( m ) => ( {
                  id: m.packageName,
                  package_name: m.packageName,
                  label: m.label,
                  usage_minutes: Math.floor( m.foregroundMillis / 60_000 ),
                  launches: m.launches,
                } ) )
                : usageLogs
              ).map( ( log ) => {
                const blocked = blockedApps.find( ( b ) => b.package_name === log.package_name );
                const limitStatus = blocked?.daily_limit_minutes
                  ? getUsageLimitStatus( blocked.daily_limit_minutes, log.usage_minutes )
                  : null;
                return (
                  <View key={log.id} style={[ styles.usageRow, { borderBottomColor: colors.borderSubtle } ]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.appTitle, { color: colors.text } ]}>{log.label}</Text>
                      <Text style={[ styles.appMeta, { color: colors.textSecondary } ]}>
                        {log.usage_minutes}m today · {log.launches} launches
                      </Text>
                    </View>
                    {limitStatus && (
                      <Badge
                        label={limitStatus.reached ? 'Limit reached' : `${ limitStatus.percentUsed }% of ${ blocked?.daily_limit_minutes }m`}
                        color={limitStatus.reached ? colors.danger : limitStatus.warning ? colors.warning : colors.accent}
                        backgroundColor={limitStatus.reached ? colors.dangerLight : limitStatus.warning ? colors.warningLight : colors.accentLight}
                      />
                    )}
                  </View>
                );
              } )
            )}
          </Card>
        </View>
      )}

      {subTab === 'apps' && (
        <View style={styles.section}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search apps or package name..."
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border } ]}
          />

          <Card variant="outlined" style={styles.card}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Add Custom Package</Text>
            <View style={styles.customRow}>
              <TextInput
                value={customPackage}
                onChangeText={setCustomPackage}
                placeholder="com.example.app"
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="none"
                style={[ styles.input, { flex: 1, marginBottom: 0, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
              />
              <Button title="Add" onPress={() => void handleAddCustomApp()} size="sm" />
            </View>
            <View style={styles.chipRow}>
              {( [ 'social', 'games', 'entertainment', 'video', 'browsing', 'custom' ] as AppCategory[] ).map( ( cat ) => (
                <Chip key={cat} label={cat} selected={customCategory === cat} onPress={() => setCustomCategory( cat )} />
              ) )}
            </View>
          </Card>

          {filteredApps.map( ( app ) => {
            const entry = blockedApps.find( ( b ) => b.package_name === app.packageName );
            const isRestricted = Boolean( entry?.is_active );
            return (
              <Card key={app.packageName} variant="outlined" style={styles.appCard}>
                <View style={styles.appHeader}>
                  <TouchableOpacity
                    onPress={() => void handleToggleApp( app.packageName, app.label )}
                    style={{ flex: 1 }}
                    accessibilityRole="button"
                  >
                    <View style={styles.appIconNameRow}>
                      {app.iconUri
                        ? <Image source={{ uri: app.iconUri }} style={styles.appIcon} />
                        : <View style={[ styles.appIcon, styles.appIconFallback, { backgroundColor: colors.surfaceSecondary } ]}><Ionicons name="apps-outline" size={20} color={colors.textSecondary} /></View>}
                      <View style={{ flex: 1 }}>
                        <Text style={[ styles.appTitle, { color: colors.text } ]}>{app.label}</Text>
                        <Text style={[ styles.appMeta, { color: colors.textSecondary } ]}>{app.packageName}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                  <Switch
                    value={isRestricted}
                    onValueChange={() => void handleToggleApp( app.packageName, app.label )}
                    trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  />
                </View>

                <View style={styles.limitRow}>
                  <Text style={[ styles.appMeta, { color: colors.textSecondary, flex: 1 } ]}>Daily limit (min/day):</Text>
                  <TextInput
                    value={limitDrafts[ app.packageName ] ?? ''}
                    onChangeText={( val ) => setLimitDrafts( ( cur ) => ( { ...cur, [ app.packageName ]: val } ) )}
                    onEndEditing={( e ) => void handleSaveLimit( app.packageName, app.label, e.nativeEvent.text )}
                    placeholder="Off"
                    placeholderTextColor={colors.textTertiary}
                    keyboardType="number-pad"
                    style={[ styles.limitInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
                  />
                </View>

                <View style={styles.chipRow}>
                  {[ 15, 30, 60, 120 ].map( ( mins ) => (
                    <Chip
                      key={mins}
                      label={`Lock ${ mins < 60 ? `${ mins }m` : `${ mins / 60 }h` }`}
                      onPress={() => void handleTempBlock( app.packageName, app.label, mins )}
                    />
                  ) )}
                </View>
              </Card>
            );
          } )}
        </View>
      )}

      {subTab === 'schedules' && (
        <View style={styles.section}>
          <Card variant="outlined" style={styles.card}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>New Restriction Schedule</Text>
            <TextInput
              value={scheduleName}
              onChangeText={setScheduleName}
              placeholder="Schedule name (e.g. Study Hours)"
              placeholderTextColor={colors.textTertiary}
              style={[ styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
            />
            <View style={styles.timeRow}>
              <TextInput
                value={scheduleStart}
                onChangeText={setScheduleStart}
                placeholder="09:00"
                placeholderTextColor={colors.textTertiary}
                style={[ styles.input, styles.timeInput, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
              />
              <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>to</Text>
              <TextInput
                value={scheduleEnd}
                onChangeText={setScheduleEnd}
                placeholder="17:00"
                placeholderTextColor={colors.textTertiary}
                style={[ styles.input, styles.timeInput, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
              />
            </View>
            <View style={styles.chipRow}>
              {[ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ].map( ( day, idx ) => {
                const selected = scheduleDays.includes( idx );
                return (
                  <Chip
                    key={day}
                    label={day}
                    selected={selected}
                    onPress={() =>
                      setScheduleDays( ( cur ) =>
                        selected ? cur.filter( ( d ) => d !== idx ) : [ ...cur, idx ].sort( ( a, b ) => a - b )
                      )
                    }
                  />
                );
              } )}
            </View>
            <Text style={[ styles.appMeta, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
              Select restricted apps for this schedule:
            </Text>
            <View style={styles.chipRow}>
              {blockedApps.filter( ( a ) => a.is_active ).map( ( app ) => {
                const selected = scheduleApps.includes( app.package_name );
                return (
                  <Chip
                    key={app.package_name}
                    label={app.label}
                    selected={selected}
                    onPress={() =>
                      setScheduleApps( ( cur ) =>
                        selected ? cur.filter( ( p ) => p !== app.package_name ) : [ ...cur, app.package_name ]
                      )
                    }
                  />
                );
              } )}
            </View>
            {blockedApps.filter( ( a ) => a.is_active ).length === 0 && (
              <Text style={[ styles.appMeta, { color: colors.textTertiary } ]}>
                Enable at least one app in the Apps tab first.
              </Text>
            )}
            <Button title="Save Schedule" onPress={() => void handleSaveSchedule()} variant="primary" size="md" />
          </Card>

          {schedules.map( ( s ) => (
            <Card key={s.id} variant="outlined" style={styles.card}>
              <View style={styles.appHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.appTitle, { color: colors.text } ]}>{s.name}</Text>
                  <Text style={[ styles.appMeta, { color: colors.textSecondary } ]}>
                    {s.start_time} – {s.end_time} · {s.days.map( ( d ) => [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ][ d ] ).join( ', ' )}
                  </Text>
                </View>
                <Switch
                  value={s.enabled}
                  onValueChange={() =>
                    void wellbeingRepository.saveSchedule( userId, { ...s, enabled: !s.enabled } ).then( loadAll )
                  }
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                />
                <TouchableOpacity
                  onPress={() => void wellbeingRepository.removeSchedule( userId, s.id ).then( loadAll )}
                  style={styles.deleteIconBtn}
                  accessibilityLabel={`Delete ${ s.name }`}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </Card>
          ) )}
        </View>
      )}

      {subTab === 'detox' && (
        <View style={styles.section}>
          {activeDetox ? (
            <Card variant="elevated" style={styles.card}>
              <Text style={[ styles.cardTitle, { color: colors.accent } ]}>DIGITAL DETOX ACTIVE</Text>
              <Text style={[ styles.detoxClock, { color: colors.text } ]}>{formatSeconds( detoxRemainingSecs )}</Text>
              <ProgressBar
                progress={1 - detoxRemainingSecs / Math.max( 1, activeDetox.durationMinutes * 60 )}
                height={8}
              />
              <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                Selected distracting apps are restricted until the detox ends.
              </Text>
              <Button
                title="End Detox Early"
                onPress={() => void completeDetox( false )}
                variant="danger"
                size="md"
              />
            </Card>
          ) : (
            <Card variant="outlined" style={styles.card}>
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>Start a Digital Detox</Text>
              <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                Step away from distracting apps for a set period to reset your attention.
              </Text>
              <View style={styles.chipRow}>
                {DETOX_PRESETS.map( ( mins ) => (
                  <Button
                    key={mins}
                    title={mins < 60 ? `${ mins }m` : `${ mins / 60 }h`}
                    onPress={() => void startDetox( mins )}
                    variant="outline"
                    size="sm"
                    style={{ flexGrow: 1 }}
                  />
                ) )}
              </View>
              <View style={styles.customRow}>
                <TextInput
                  value={customDetoxMins}
                  onChangeText={setCustomDetoxMins}
                  keyboardType="number-pad"
                  placeholder="Custom minutes"
                  placeholderTextColor={colors.textTertiary}
                  style={[ styles.input, { flex: 1, marginBottom: 0, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
                />
                <Button title="Start Detox" onPress={() => void startDetox( parseInt( customDetoxMins, 10 ) || 45 )} size="sm" />
              </View>
            </Card>
          )}

          <Card variant="outlined" style={styles.card}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Detox History ({detoxHistory.length})</Text>
            {detoxHistory.length === 0 ? (
              <Text style={[ styles.cardDesc, { color: colors.textSecondary } ]}>
                No detox periods completed yet.
              </Text>
            ) : (
              detoxHistory.slice( 0, 8 ).map( ( d ) => (
                <View key={d.id} style={[ styles.usageRow, { borderBottomColor: colors.borderSubtle } ]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.appTitle, { color: colors.text } ]}>{d.duration_minutes}m Digital Detox</Text>
                    <Text style={[ styles.appMeta, { color: colors.textSecondary } ]}>
                      {new Date( d.started_at ).toLocaleString()}
                    </Text>
                  </View>
                  <Badge
                    label={Boolean( d.completed ) ? 'Completed' : 'Ended early'}
                    color={Boolean( d.completed ) ? colors.success : colors.textSecondary}
                    backgroundColor={Boolean( d.completed ) ? colors.successLight : colors.surfaceSecondary}
                  />
                </View>
              ) )
            )}
          </Card>
        </View>
      )}
      <RestrictedSettingsSheet
        visible={restrictedSheetVisible}
        onClose={() => setRestrictedSheetVisible( false )}
        onOpenAppInfo={openAppInfoSettings}
        onOpenAccessibilitySettings={() => {
          setAttemptedAccessibilitySetup( true );
          setAccessibilityConsent( true );
          openAccessibilitySettings();
        }}
        onCheckPermissionAgain={() => void loadAll()}
        onContinueWithoutBlocking={() => {
          setAccessibilityConsent( false );
          setAttemptedAccessibilitySetup( false );
          setRestrictedSheetVisible( false );
          void loadAll();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    width: '100%',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  subNav: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  subChip: {
    flex: 1,
  },
  section: {
    gap: Spacing.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  kpiBox: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: Spacing.md,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  kpiVal: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '800',
  },
  card: {
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  cardTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
  },
  healthList: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  healthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 40,
  },
  healthCopy: {
    flex: 1,
    gap: 2,
  },
  healthText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  healthPurpose: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
  restrictedBanner: {
    padding: Spacing.md,
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  healthActions: {
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  usageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    gap: Spacing.sm,
  },
  appCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  appIconNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  appIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  appIconFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  appTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  appMeta: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  limitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  limitInput: {
    width: 72,
    height: 40,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    textAlign: 'center',
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    fontSize: Typography.fontSize.sm,
    marginBottom: Spacing.xs,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  timeInput: {
    flex: 1,
    textAlign: 'center',
    marginBottom: 0,
  },
  deleteIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detoxClock: {
    fontSize: 44,
    fontWeight: '300',
    fontVariant: [ 'tabular-nums' ],
    textAlign: 'center',
    marginVertical: Spacing.sm,
  },
} );
