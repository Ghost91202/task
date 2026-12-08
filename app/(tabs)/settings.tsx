import React, { useCallback, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { AppText as Text } from '../../components/ui/AppText';
import { Alert } from '../../utils/appAlert';
import { StudyReminders, removeReminderChoices } from '../../components/learning/StudyReminders';
import { AppearanceSheet } from '../../components/settings/AppearanceSheet';
import { NotificationSettingsSheet } from '../../components/settings/NotificationSettingsSheet';
import { SubscriptionSheet } from '../../components/settings/SubscriptionSheet';
import { WellbeingCenterPanel } from '../../components/wellbeing/WellbeingCenterPanel';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { SettingsRow } from '../../components/ui/SettingsRow';
import { SyncStatusPill } from '../../components/ui/SyncStatusPill';
import { useToastStore } from '../../components/ui/Toast';
import { useAuthStore } from '../../stores/authStore';
import { clearDisplayPreferences, useSettingsStore } from '../../stores/settingsStore';
import { SOUND_TRACKS } from '../../constants/focusModes';
import { SUBSCRIPTION_PLANS } from '../../constants/entitlements';
import { THEME_PALETTES, type AppearanceMode } from '../../theme/colors';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { sessionRepository } from '../../repositories/sessionRepository';
import { statsRepository } from '../../repositories/statsRepository';
import { subjectRepository } from '../../repositories/subjectRepository';
import { wellbeingRepository } from '../../repositories/wellbeingRepository';
import { setBlockingRules } from '../../modules/digital-wellbeing';
import { escapeCsvCell } from '../../utils/reportExport';
import { clearAccountRecords, getSyncQueueStatus, importGuestHistory, type SyncQueueStatus } from '../../database/localDb';
import { syncPendingChanges } from '../../services/supabase/syncService';
import { syncManager } from '../../services/sync/syncManager';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { isPublicSchemaMissing } from '../../services/supabase/schemaStatus';

const FOCUS_DURATION_OPTIONS = [ 20, 25, 30, 45, 50, 60 ];
const SHORT_BREAK_OPTIONS = [ 5, 10 ];
const LONG_BREAK_OPTIONS = [ 15, 20, 30 ];
const LONG_BREAK_INTERVALS = [ 3, 4, 5 ];

export default function SettingsScreen() {
  const router = useRouter();
  const { user, isGuest, signOut, updateDailyGoal } = useAuthStore();
  const {
    theme,
    themePalette,
    appearanceMode,
    reducedMotion,
    colors,
    hapticsEnabled,
    notificationsEnabled,
    keepScreenAwake,
    selectedSound,
    isPlayingSound,
    defaultFocusMinutes,
    defaultShortBreakMinutes,
    defaultLongBreakMinutes,
    longBreakInterval,
    autoStartBreaks,
    hideProductivityScore,
    journalLockPin,
    quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    setAppearanceMode,
    toggleReducedMotion,
    toggleHaptics,
    toggleKeepScreenAwake,
    setSelectedSound,
    toggleAudioPlayback,
    updateTimerDefaults,
    setHideProductivityScore,
    setJournalLockPin,
  } = useSettingsStore();

  const userId = user?.id || 'guest_user';
  const currentTier = user?.subscription_tier === 'premium' ? 'premium' : 'free';
  const appVersion = Constants.expoConfig?.version || '1.0.0';

  const [ editProfileModal, setEditProfileModal ] = useState( false );
  const [ dailyGoalInput, setDailyGoalInput ] = useState( String( user?.daily_goal_minutes || 120 ) );
  const [ appearanceSheetVisible, setAppearanceSheetVisible ] = useState( false );
  const [ notificationsSheetVisible, setNotificationsSheetVisible ] = useState( false );
  const [ subscriptionSheetVisible, setSubscriptionSheetVisible ] = useState( false );
  const [ wellbeingSheetVisible, setWellbeingSheetVisible ] = useState( false );
  const [ focusLockModalVisible, setFocusLockModalVisible ] = useState( false );
  const [ privacyModalVisible, setPrivacyModalVisible ] = useState( false );
  const [ termsModalVisible, setTermsModalVisible ] = useState( false );
  const [ aboutModalVisible, setAboutModalVisible ] = useState( false );
  const [ pinModalVisible, setPinModalVisible ] = useState( false );
  const [ pinDraft, setPinDraft ] = useState( journalLockPin ?? '' );
  const [ pinError, setPinError ] = useState<string | null>( null );
  const [ accountBusy, setAccountBusy ] = useState( false );
  const [ exportingFormat, setExportingFormat ] = useState<'csv' | 'json' | null>( null );

  const [ wellbeingSummary, setWellbeingSummary ] = useState( {
    blockedApps: 0,
    activeSchedules: 0,
    trackedMinutes: 0,
    completedDetox: 0,
  } );
  const [ syncStatus, setSyncStatus ] = useState<SyncQueueStatus>( {
    pending: 0,
    blocked: 0,
    nextRetryAt: null,
  } );
  const [ isSyncing, setIsSyncing ] = useState( false );
  const [ schemaMissing, setSchemaMissing ] = useState( isPublicSchemaMissing() );

  const refreshSyncStatus = useCallback( async () => {
    setSchemaMissing( isPublicSchemaMissing() );
    try {
      setSyncStatus( await getSyncQueueStatus( userId ) );
    } catch ( error ) {
      console.error( '[Sync] Could not load queue status:', error );
    }
  }, [ userId ] );

  const refreshWellbeingSummary = useCallback( async () => {
    try {
      const summary = await wellbeingRepository.getWellbeingSummary( userId );
      setWellbeingSummary( summary );
    } catch ( error ) {
      console.error( '[Wellbeing] Could not load wellbeing summary:', error );
    }
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      void refreshSyncStatus();
      void refreshWellbeingSummary();
    }, [ refreshSyncStatus, refreshWellbeingSummary ] )
  );

  const handleSyncNow = async () => {
    setIsSyncing( true );
    try {
      await syncManager.syncNow( userId, true );
      setSchemaMissing( isPublicSchemaMissing() );
      if ( isPublicSchemaMissing() ) {
        Alert.alert(
          'Cloud Sync Setup Needed',
          'Apply the SQL migrations in supabase/migrations/ to your Supabase project, then retry. All local data remains safe on this device.'
        );
      } else {
        useToastStore.getState().show( 'Cloud sync completed.', 'success' );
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

  const downloadOrShare = async ( filename: string, content: string, mimeType: string ) => {
    if ( Platform.OS === 'web' && typeof document !== 'undefined' ) {
      const blob = new Blob( [ content ], { type: mimeType } );
      const url = URL.createObjectURL( blob );
      const link = document.createElement( 'a' );
      link.href = url;
      link.download = filename;
      document.body.appendChild( link );
      link.click();
      document.body.removeChild( link );
      setTimeout( () => URL.revokeObjectURL( url ), 1000 );
      useToastStore.getState().show( `Downloaded ${ filename }`, 'success' );
      return;
    }
    await Share.share( { title: filename, message: content } );
  };

  const handleExportData = async ( format: 'json' | 'csv' ) => {
    setExportingFormat( format );
    try {
      const [ allSessions, allSubjects, dailyStats ] = await Promise.all( [
        sessionRepository.getAll( userId ),
        subjectRepository.getAll( userId ),
        statsRepository.getDailyStatistics( userId ),
      ] );
      const stamp = new Date().toISOString().slice( 0, 10 );

      if ( format === 'json' ) {
        const json = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            user: user?.display_name || 'Guest Scholar',
            totalSessions: allSessions.length,
            subjects: allSubjects,
            dailyStats,
            sessions: allSessions,
          },
          null,
          2
        );
        await downloadOrShare( `focus-backup-${ stamp }.json`, json, 'application/json;charset=utf-8' );
        return;
      }

      const subjectNames = new Map( allSubjects.map( ( s ) => [ s.id, s.name ] ) );
      const header = [ 'Date', 'Subject', 'Focus Mode', 'Status', 'Duration Minutes', 'Rating', 'Notes' ]
        .map( escapeCsvCell )
        .join( ',' );
      const rows = allSessions.map( ( s ) =>
        [
          s.start_time,
          s.subject_id ? ( subjectNames.get( s.subject_id ) ?? 'General' ) : 'General',
          s.focus_mode,
          s.status,
          Math.round( ( s.duration_seconds ?? 0 ) / 60 ),
          s.productivity_rating ?? '',
          s.notes ?? '',
        ]
          .map( escapeCsvCell )
          .join( ',' )
      );
      await downloadOrShare(
        `focus-sessions-${ stamp }.csv`,
        [ header, ...rows ].join( '\n' ),
        'text/csv;charset=utf-8'
      );
    } catch {
      Alert.alert( 'Export Error', 'Unable to export study backup data.' );
    } finally {
      setExportingFormat( null );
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
    useToastStore.getState().show( `Daily target updated to ${ mins } min.`, 'success' );
  };

  const handleSaveJournalPin = async () => {
    const clean = pinDraft.trim();
    if ( !/^\d{4,6}$/.test( clean ) ) {
      setPinError( 'Enter a 4 to 6 digit numeric PIN.' );
      return;
    }
    await setJournalLockPin( clean, userId );
    setPinModalVisible( false );
    setPinError( null );
    useToastStore.getState().show( 'Journal Lock PIN saved.', 'success' );
  };

  const handleClearJournalPin = async () => {
    await setJournalLockPin( null, userId );
    setPinDraft( '' );
    setPinModalVisible( false );
    setPinError( null );
    useToastStore.getState().show( 'Journal Lock removed.', 'info' );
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

  const importHistory = async () => {
    if ( accountBusy || !user || isGuest ) return;
    setAccountBusy( true );
    try {
      const count = await importGuestHistory( user.id, user.daily_goal_minutes );
      if ( count ) void syncPendingChanges( user.id ).catch( console.warn );
      Alert.alert(
        'Guest history',
        count
          ? `Moved ${ count } session(s) to your account on this device. Cloud sync will upload them when connected.`
          : 'No finished guest data to import.'
      );
    } catch ( error ) {
      Alert.alert( 'Import failed', error instanceof Error ? error.message : 'Try again.' );
    } finally {
      setAccountBusy( false );
    }
  };

  const deleteAccount = async () => {
    if ( accountBusy || !user ) return;
    setAccountBusy( true );
    try {
      const { useTimerStore } = await import( '../../stores/timerStore' );
      if ( !isGuest ) {
        const { data, error: authError } = await supabase.auth.getUser();
        if ( authError || data.user?.id !== user.id ) throw new Error( 'Sign in again to delete this account.' );
        const { error } = await supabase.rpc( 'delete_own_account' );
        if ( error ) throw new Error( error.message );
      }
      await useTimerStore.getState().resetTimer();
      await clearAccountRecords( user.id );
      await removeReminderChoices( user.id );
      await clearDisplayPreferences( user.id );
      setBlockingRules( [], [] );
      if ( Platform.OS !== 'web' ) {
        await ( await import( 'expo-notifications' ) ).cancelAllScheduledNotificationsAsync();
      }
      if ( !isGuest ) await supabase.auth.signOut( { scope: 'local' } );
      await useAuthStore.getState().setGuestMode( false );
      router.replace( '/(auth)/login' );
    } catch ( error ) {
      Alert.alert( 'Deletion could not finish', error instanceof Error ? error.message : 'Please try again.' );
    } finally {
      setAccountBusy( false );
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      isGuest ? 'Clear guest history?' : 'Permanently delete your account?',
      isGuest
        ? 'This removes your guest study data, tasks, habits, and logs from this device.'
        : 'Your profile and all associated study data will be permanently removed from the cloud and this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteAccount() },
      ]
    );
  };

  const syncTitle = isGuest
    ? 'Local-only guest storage'
    : !isSupabaseConfigured
      ? 'Cloud sync not configured'
      : schemaMissing
        ? 'Cloud database setup required'
        : syncStatus.blocked > 0
          ? `${ syncStatus.blocked } changes need attention`
          : syncStatus.pending > 0
            ? `${ syncStatus.pending } changes queued for sync`
            : 'All cloud changes synced';

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.title, { color: colors.text } ]}>Profile</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Appearance, timer defaults, privacy, and data
            </Text>
          </View>
          <SyncStatusPill />
        </View>

        {/* Profile Card */}
        <Card variant="elevated" style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={[ styles.avatarCircle, { backgroundColor: colors.accentLight } ]}>
              <Ionicons name="leaf-outline" size={24} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.userName, { color: colors.text } ]}>
                {user?.display_name || 'Guest Scholar'}
              </Text>
              <Text style={[ styles.userBadge, { color: colors.accent } ]}>
                {isGuest ? 'Guest · local SQLite storage' : 'Signed-in account · cloud sync enabled'}
              </Text>
              <Text style={[ styles.goalInfo, { color: colors.textSecondary } ]}>
                Daily target: {user?.daily_goal_minutes || 120} min/day · {SUBSCRIPTION_PLANS[ currentTier ].name}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setDailyGoalInput( String( user?.daily_goal_minutes || 120 ) );
                setEditProfileModal( true );
              }}
              style={styles.editProfileBtn}
              accessibilityRole="button"
              accessibilityLabel="Edit daily study target"
            >
              <Ionicons name="create-outline" size={20} color={colors.accent} />
            </TouchableOpacity>
          </View>
          {!isGuest && (
            <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md }}>
              <Button
                title="Edit Public Profile"
                size="sm"
                variant="outline"
                onPress={() => router.push( '/profile/edit' as never )}
                style={{ flex: 1 }}
              />
              <Button
                title="Public Preview"
                size="sm"
                variant="outline"
                onPress={() => router.push( `/profile/public?userId=${ userId }` as never )}
                style={{ flex: 1 }}
              />
            </View>
          )}
        </Card>

        {/* Social Identity & Connections */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          IDENTITY, PRIVACY & SOCIAL
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Public Profile & @username"
            subtitle="Customize bio, subjects, and per-field audience visibility"
            icon="person-circle-outline"
            onPress={() => router.push( '/profile/edit' as never )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Friends, Followers & Requests"
            subtitle="Search study partners by @username and manage requests"
            icon="people-outline"
            onPress={() => router.push( '/social/connections' as never )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Privacy & Safety Center"
            subtitle="Account privacy, permissions, blocked accounts, and leaderboard opt-in"
            icon="shield-outline"
            onPress={() => router.push( '/privacy' as never )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Notification Inbox"
            subtitle="Follow requests, friend invites, room & post updates"
            icon="notifications-circle-outline"
            onPress={() => router.push( '/notifications' as never )}
          />
        </Card>

        {/* Personal Analytics & Insights Entry */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          ANALYTICS & MILESTONES
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Insights, Focus DNA & Achievements"
            subtitle="Productivity score, charts, milestones, XP, and CSV/JSON/PDF export"
            icon="bar-chart-outline"
            trailingText="Open"
            onPress={() => router.push( '/insights' as never )}
          />
        </Card>

        {/* SECTION 1: APPEARANCE & PERSONALIZATION */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          APPEARANCE & PERSONALIZATION
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Theme & Layout Studio"
            subtitle={`${ THEME_PALETTES[ themePalette ].name } · 6 presets, accents, font scale, widgets & timer look`}
            icon="color-palette-outline"
            trailingText="Customize"
            onPress={() => setAppearanceSheetVisible( true )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Appearance Mode</Text>
          <View style={styles.themeRow}>
            {( [ 'system', 'light', 'dark' ] as AppearanceMode[] ).map( ( mode ) => {
              const isSelected = ( appearanceMode || theme ) === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  onPress={() => setAppearanceMode( mode, userId )}
                  accessibilityRole="button"
                  style={[
                    styles.themeBtn,
                    {
                      backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                      borderColor: isSelected ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.themeBtnText,
                      { color: isSelected ? colors.onAccent : colors.text },
                    ]}
                  >
                    {mode.charAt( 0 ).toUpperCase() + mode.slice( 1 )}
                  </Text>
                </TouchableOpacity>
              );
            } )}
          </View>
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Reduced Motion"
            subtitle="Minimize transitions and celebration animations"
            value={reducedMotion}
            onValueChange={() => toggleReducedMotion( userId )}
          />
        </Card>

        {/* SECTION 2: FOCUS TIMER & AMBIENCE */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          FOCUS CADENCE & AMBIENCE
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <Text style={[ styles.settingSubHeading, { color: colors.text } ]}>Default Focus Length</Text>
          <View style={styles.chipWrap}>
            {FOCUS_DURATION_OPTIONS.map( ( mins ) => (
              <Chip
                key={mins}
                label={`${ mins }m`}
                selected={defaultFocusMinutes === mins}
                onPress={() => void updateTimerDefaults( { defaultFocusMinutes: mins }, userId )}
              />
            ) )}
          </View>

          <Text style={[ styles.settingSubHeading, { color: colors.text, marginTop: Spacing.sm } ]}>
            Break Lengths & Long Break Interval
          </Text>
          <View style={styles.chipWrap}>
            {SHORT_BREAK_OPTIONS.map( ( mins ) => (
              <Chip
                key={`sb-${ mins }`}
                label={`Short ${ mins }m`}
                selected={defaultShortBreakMinutes === mins}
                onPress={() => void updateTimerDefaults( { defaultShortBreakMinutes: mins }, userId )}
              />
            ) )}
            {LONG_BREAK_OPTIONS.map( ( mins ) => (
              <Chip
                key={`lb-${ mins }`}
                label={`Long ${ mins }m`}
                selected={defaultLongBreakMinutes === mins}
                onPress={() => void updateTimerDefaults( { defaultLongBreakMinutes: mins }, userId )}
              />
            ) )}
          </View>
          <View style={styles.chipWrap}>
            {LONG_BREAK_INTERVALS.map( ( count ) => (
              <Chip
                key={`int-${ count }`}
                label={`Long break every ${ count } cycles`}
                selected={longBreakInterval === count}
                onPress={() => void updateTimerDefaults( { longBreakInterval: count }, userId )}
              />
            ) )}
          </View>

          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Auto-Start Breaks"
            subtitle="Begin break timer automatically when a focus block finishes"
            value={autoStartBreaks}
            onValueChange={( val ) => void updateTimerDefaults( { autoStartBreaks: val }, userId )}
          />
          <SettingsRow
            title="Keep Screen Awake"
            subtitle="Prevent device sleep while timer is running"
            value={keepScreenAwake}
            onValueChange={() => toggleKeepScreenAwake( userId )}
          />
          <SettingsRow
            title="Haptic Feedback"
            subtitle="Tactile confirmation on timer actions and check-ins"
            value={hapticsEnabled}
            onValueChange={() => toggleHaptics( userId )}
          />

          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <View style={styles.soundPlayRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Ambient Sound: {SOUND_TRACKS.find( ( s ) => s.id === selectedSound )?.name}
              </Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Calming background audio during focus blocks
              </Text>
            </View>
            <Button
              title={isPlayingSound ? 'Pause' : 'Play'}
              onPress={toggleAudioPlayback}
              variant={isPlayingSound ? 'secondary' : 'primary'}
              size="sm"
              icon={
                <Ionicons
                  name={isPlayingSound ? 'pause' : 'volume-high'}
                  size={16}
                  color={isPlayingSound ? colors.text : colors.onAccent}
                />
              }
            />
          </View>
          <View style={styles.chipWrap}>
            {SOUND_TRACKS.map( ( sound ) => (
              <Chip
                key={sound.id}
                label={`${ sound.icon } ${ sound.name }`}
                selected={selectedSound === sound.id}
                onPress={() => setSelectedSound( sound.id, userId )}
              />
            ) )}
          </View>
        </Card>

        {/* SECTION 3: NOTIFICATIONS & QUIET HOURS */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          NOTIFICATIONS & REMINDERS
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Notification Preferences & Quiet Hours"
            subtitle={
              !notificationsEnabled
                ? 'All reminders paused'
                : quietHoursEnabled
                  ? `Active · quiet hours ${ quietHoursStart } – ${ quietHoursEnd }`
                  : 'Active across Focus, Tasks, Exams, Habits & Flashcards'
            }
            icon="notifications-outline"
            trailingText={notificationsEnabled ? 'On' : 'Off'}
            onPress={() => setNotificationsSheetVisible( true )}
          />
          <StudyReminders userId={userId} />
        </Card>

        {/* SECTION 4: DIGITAL WELLBEING */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DIGITAL WELLBEING & FOCUS LOCK
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Digital Wellbeing Center"
            subtitle={`${ wellbeingSummary.blockedApps } rules · ${ wellbeingSummary.activeSchedules } schedules · ${ wellbeingSummary.completedDetox } detoxes`}
            icon="shield-checkmark-outline"
            onPress={() => setWellbeingSheetVisible( true )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Focus Lock & Android Permissions"
            subtitle="Review how Accessibility & Usage Access work safely"
            icon="lock-closed-outline"
            onPress={() => setFocusLockModalVisible( true )}
          />
        </Card>

        {/* SECTION 5: SUBSCRIPTION */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          MEMBERSHIP
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title={SUBSCRIPTION_PLANS[ currentTier ].name}
            subtitle="Compare Free and Plus entitlements or check Play Billing status"
            icon="sparkles-outline"
            trailingText={currentTier === 'premium' ? 'Active' : 'Free'}
            onPress={() => setSubscriptionSheetVisible( true )}
          />
        </Card>

        {/* SECTION 6: PRIVACY & SECURITY */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          PRIVACY & SECURITY
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title="Journal Lock PIN"
            subtitle={journalLockPin ? '4–6 digit PIN enabled for Study Journal' : 'Optional PIN lock for personal journal entries'}
            icon="key-outline"
            trailingText={journalLockPin ? 'Enabled' : 'Off'}
            onPress={() => {
              setPinDraft( journalLockPin ?? '' );
              setPinError( null );
              setPinModalVisible( true );
            }}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Hide Productivity Score"
            subtitle="Remove numerical score cards from Insights"
            value={hideProductivityScore}
            onValueChange={( val ) => void setHideProductivityScore( val, userId )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Privacy Policy"
            icon="document-lock-outline"
            onPress={() => setPrivacyModalVisible( true )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Terms of Service"
            icon="reader-outline"
            onPress={() => setTermsModalVisible( true )}
          />
        </Card>

        {/* SECTION 7: DATA, ONBOARDING & SUPPORT */}
        <Text style={[ styles.sectionHeading, { color: colors.textSecondary } ]}>
          DATA & APP INFO
        </Text>
        <Card variant="outlined" style={styles.menuCard}>
          <SettingsRow
            title={syncTitle}
            subtitle={
              isGuest
                ? 'Sign in with an account to enable multi-device cloud backup'
                : 'Tap to synchronize offline changes now'
            }
            icon={isSyncing ? 'sync' : 'cloud-upload-outline'}
            disabled={isSyncing || isGuest || !isSupabaseConfigured}
            onPress={() => void handleSyncNow()}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <View style={styles.exportSection}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>Export Study Data</Text>
              <Text style={[ styles.menuItemDesc, { color: colors.textSecondary } ]}>
                Download complete session logs as CSV or full JSON backup
              </Text>
            </View>
            <View style={styles.exportBtns}>
              <Button
                title={exportingFormat === 'csv' ? '...' : 'CSV'}
                size="sm"
                variant="outline"
                disabled={exportingFormat !== null}
                onPress={() => void handleExportData( 'csv' )}
              />
              <Button
                title={exportingFormat === 'json' ? '...' : 'JSON'}
                size="sm"
                variant="outline"
                disabled={exportingFormat !== null}
                onPress={() => void handleExportData( 'json' )}
              />
            </View>
          </View>
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Revisit Welcome Guide"
            subtitle="Review app walkthrough, goals, and theme setup"
            icon="compass-outline"
            onPress={() => router.push( '/(onboarding)?revisit=1' as never )}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="About Focus"
            subtitle={`Version ${ appVersion } · Offline-first React Native & Expo`}
            icon="information-circle-outline"
            onPress={() => setAboutModalVisible( true )}
          />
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

          {!isGuest && (
            <Button
              title="Import Guest Study History"
              disabled={accountBusy}
              variant="outline"
              onPress={() => void importHistory()}
            />
          )}

          <TouchableOpacity
            disabled={accountBusy}
            onPress={handleDeleteAccount}
            style={styles.deleteBtn}
            accessibilityRole="button"
          >
            <Text style={[ styles.deleteBtnText, { color: colors.danger } ]}>
              {isGuest ? 'Clear Guest Data' : 'Delete Account'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Modular Sheets */}
      <AppearanceSheet
        visible={appearanceSheetVisible}
        onClose={() => setAppearanceSheetVisible( false )}
        userId={userId}
      />
      <NotificationSettingsSheet
        visible={notificationsSheetVisible}
        onClose={() => setNotificationsSheetVisible( false )}
        userId={userId}
      />
      <SubscriptionSheet
        visible={subscriptionSheetVisible}
        onClose={() => setSubscriptionSheetVisible( false )}
        currentTier={currentTier}
      />
      <BottomSheet
        visible={wellbeingSheetVisible}
        onClose={() => {
          setWellbeingSheetVisible( false );
          void refreshWellbeingSummary();
        }}
        title="Digital Wellbeing Center"
        subtitle="Manage app rules, usage limits, schedules, and detox sessions."
      >
        <WellbeingCenterPanel userId={userId} />
      </BottomSheet>

      {/* Edit Daily Goal Modal */}
      <Modal
        visible={editProfileModal}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setEditProfileModal( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Set Daily Study Target</Text>
            <Text style={[ styles.modalSubtitle, { color: colors.textSecondary } ]}>
              Target minutes of focused study per day (15 – 720)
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

      {/* Journal Lock PIN Modal */}
      <Modal
        visible={pinModalVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setPinModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Journal Lock PIN</Text>
            <Text style={[ styles.modalSubtitle, { color: colors.textSecondary } ]}>
              Protect personal study journal notes with a 4–6 digit PIN
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: pinError ? colors.danger : colors.border,
                },
              ]}
              keyboardType="number-pad"
              secureTextEntry
              value={pinDraft}
              onChangeText={( text ) => {
                setPinDraft( text.replace( /\D/g, '' ) );
                setPinError( null );
              }}
              placeholder="••••"
              placeholderTextColor={colors.textTertiary}
              maxLength={6}
            />
            {pinError ? <Text style={[ styles.pinErrorText, { color: colors.danger } ]}>{pinError}</Text> : null}
            <View style={styles.modalBtnRow}>
              <Button
                title="Cancel"
                onPress={() => setPinModalVisible( false )}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
              />
              <Button
                title="Save PIN"
                onPress={() => void handleSaveJournalPin()}
                variant="primary"
                size="md"
                style={{ flex: 1 }}
              />
            </View>
            {journalLockPin && (
              <Button
                title="Remove Journal Lock"
                variant="ghost"
                onPress={() => void handleClearJournalPin()}
                style={{ marginTop: Spacing.sm }}
              />
            )}
          </View>
        </SafeAreaView>
      </Modal>

      {/* Focus Lock Policy Modal */}
      <Modal
        visible={focusLockModalVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setFocusLockModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Focus Lock & Android Permissions</Text>
            <ScrollView style={{ maxHeight: 300 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                Strict Focus Lock and scheduled app restrictions require an Android development build or production APK with Accessibility and Usage Access explicitly granted in Android system settings.
                {'\n\n'}
                • Accessibility Service only inspects foreground package transitions to display the Focus shield on distraction apps you chose.
                {'\n\n'}
                • App usage logs remain on your device unless you enable cloud sync.
                {'\n\n'}
                • You can pause rules temporarily or revoke permissions at any time.
              </Text>
            </ScrollView>
            <Button
              title="Got It"
              onPress={() => setFocusLockModalVisible( false )}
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
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setPrivacyModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Privacy Policy</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                Focus is built with an offline-first, privacy-respecting architecture.
                {'\n\n'}
                • Study logs, flashcards, tasks, habits, and journal entries are saved locally in SQLite.
                {'\n\n'}
                • Authenticated sync uses Supabase Row-Level Security so only your account can read or write your records.
                {'\n\n'}
                • No behavioral advertising SDKs or third-party tracking analytics are included.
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

      {/* Terms Modal */}
      <Modal
        visible={termsModalVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setTermsModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Terms of Service</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
                By using Focus, you agree to:
                {'\n\n'}
                • Use the application for personal study, habit building, and productivity management.
                {'\n\n'}
                • Maintain the security of your login credentials and Journal Lock PIN.
                {'\n\n'}
                • Understand that Android app restriction features depend on OS permissions you explicitly manage.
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

      {/* About Modal */}
      <Modal
        visible={aboutModalVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setAboutModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>About Focus</Text>
            <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
              Focus v{appVersion}
              {'\n\n'}
              Midnight Sage calm-productivity architecture built with Expo SDK 58, React Native, SQLite, Reanimated, Zustand, and Supabase.
              {'\n\n'}
              Open-source packages include Expo Router, React Native Gesture Handler, React Native SVG, Expo SQLite, Expo Print, Expo Notifications, and Ionicons.
            </Text>
            <Button
              title="Close"
              onPress={() => setAboutModalVisible( false )}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    marginTop: 2,
  },
  profileCard: {
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  userBadge: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    marginTop: 2,
  },
  goalInfo: {
    fontSize: Typography.fontSize.xs,
    marginTop: 4,
  },
  editProfileBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeading: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: Spacing.sm,
    marginLeft: 2,
  },
  menuCard: {
    padding: Spacing.base,
    marginBottom: Spacing.xl,
    gap: Spacing.xs,
  },
  settingSubHeading: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: Spacing.xs,
  },
  themeRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  themeBtn: {
    flex: 1,
    minHeight: TouchTarget.minimum,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeBtnText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  divider: {
    height: 1,
    marginVertical: Spacing.sm,
  },
  soundPlayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  menuItemTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
  },
  menuItemDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  exportSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TouchTarget.minimum,
    paddingVertical: Spacing.xs,
  },
  exportBtns: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  accountActions: {
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  deleteBtn: {
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontSize: Typography.fontSize.sm,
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
    marginBottom: 4,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  modalInput: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.base,
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
    textAlign: 'center',
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  pinErrorText: {
    fontSize: Typography.fontSize.xs,
    textAlign: 'center',
    marginBottom: Spacing.md,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  modalBodyText: {
    fontSize: Typography.fontSize.sm,
    lineHeight: 22,
  },
} );
