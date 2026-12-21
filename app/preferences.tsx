import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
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
import { AppText as Text } from '../components/ui/AppText';
import { Alert } from '../utils/appAlert';
import { StudyReminders, removeReminderChoices } from '../components/learning/StudyReminders';
import { AppearanceSheet } from '../components/settings/AppearanceSheet';
import { ExperienceModeSheet } from '../components/settings/ExperienceModeSheet';
import { PersonaSwitcherSheet } from '../components/persona/PersonaSwitcherSheet';
import { getPersonaConfig, getSubtypeConfig } from '../utils/personaEngine';
import { getRoleConfig } from '../utils/roleIntelligence';
import { AvatarCompanionSheet } from '../components/avatar/AvatarCompanionSheet';
import { NotificationSettingsSheet } from '../components/settings/NotificationSettingsSheet';
import { THEME_PALETTES } from '../theme/colors';
import { EXPERIENCE_MODES } from '../theme/experienceModes';
import { AVATAR_PERSONAS } from '../utils/avatarEngine';
import { SubscriptionSheet } from '../components/settings/SubscriptionSheet';
import { WellbeingCenterPanel } from '../components/wellbeing/WellbeingCenterPanel';
import { ListRow } from '../components/ui/ListRow';
import { BottomSheet } from '../components/ui/BottomSheet';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { SettingsRow } from '../components/ui/SettingsRow';
import { SearchInput } from '../components/ui/SearchInput';
import { SyncStatusPill } from '../components/ui/SyncStatusPill';
import { useToastStore } from '../components/ui/Toast';
import { clearAccountCache } from '../utils/queryCache';
import { useAuthStore } from '../stores/authStore';
import { clearDisplayPreferences, useSettingsStore } from '../stores/settingsStore';
import { SOUND_TRACKS } from '../constants/focusModes';
import { SUBSCRIPTION_PLANS } from '../constants/entitlements';
import { Typography } from '../theme/typography';
import { BorderRadius, Spacing, TouchTarget } from '../theme/spacing';
import { sessionRepository } from '../repositories/sessionRepository';
import { statsRepository } from '../repositories/statsRepository';
import { subjectRepository } from '../repositories/subjectRepository';
import { loadShield, clearShield } from '../repositories/shieldProfiles';
import { escapeCsvCell } from '../utils/reportExport';
import { clearAccountRecords, getSyncQueueStatus, importGuestHistory, type SyncQueueStatus } from '../database/localDb';
import { syncPendingChanges } from '../services/supabase/syncService';
import { syncManager } from '../services/sync/syncManager';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isPublicSchemaMissing } from '../services/supabase/schemaStatus';

const FOCUS_DURATION_OPTIONS = [ 20, 25, 30, 45, 50, 60 ];
const SHORT_BREAK_OPTIONS = [ 5, 10 ];
const LONG_BREAK_OPTIONS = [ 15, 20, 30 ];
const LONG_BREAK_INTERVALS = [ 3, 4, 5 ];

export default function SettingsScreen() {
  const router = useRouter();
  const { user, isGuest, signOut, updateDailyGoal } = useAuthStore();
  const {
    reducedMotion,
    colors,
    experienceMode,
    userPersona,
    personaSubtype,
    jobRole,
    themePalette,
    resolvedTheme,
    avatarId,
    avatarName,
    avatarEnabled,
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
    analyticsConsentEnabled,
    toggleKeepScreenAwake,
    setSelectedSound,
    toggleAudioPlayback,
    updateTimerDefaults,
    setHideProductivityScore,
    setJournalLockPin,
    setAnalyticsConsentEnabled,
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
  const [ experienceSheetVisible, setExperienceSheetVisible ] = useState( false );
  const [ personaSheetVisible, setPersonaSheetVisible ] = useState( false );
  const [ avatarSheetVisible, setAvatarSheetVisible ] = useState( false );
  const [ focusLockModalVisible, setFocusLockModalVisible ] = useState( false );
  const [ privacyModalVisible, setPrivacyModalVisible ] = useState( false );
  const [ termsModalVisible, setTermsModalVisible ] = useState( false );
  const [ aboutModalVisible, setAboutModalVisible ] = useState( false );
  const [ activeSheet, setActiveSheet ] = useState<'account' | 'focus' | 'data' | 'about' | null>( null );
  const [ searchOpen, setSearchOpen ] = useState( false );
  const [ pinModalVisible, setPinModalVisible ] = useState( false );
  const [ pinDraft, setPinDraft ] = useState( journalLockPin ?? '' );
  const [ pinError, setPinError ] = useState<string | null>( null );
  const [ accountBusy, setAccountBusy ] = useState( false );
  const [ exportingFormat, setExportingFormat ] = useState<'csv' | 'json' | null>( null );
  const [ settingsSearch, setSettingsSearch ] = useState( '' );
  const q = settingsSearch.trim().toLowerCase();
  const matchesSetting = ( ...keywords: string[] ) =>
    q.length === 0 || keywords.some( ( kw ) => kw.toLowerCase().includes( q ) );

  const [ wellbeingSummary, setWellbeingSummary ] = useState( {
    blockedApps: 0,
    activeSchedules: 0,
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
      const { active, profiles } = await loadShield(userId);
      const profile = profiles.find(row => row.id === active);
      setWellbeingSummary({
        blockedApps: profile?.apps.length ?? 0,
        activeSchedules: profile?.schedules.filter(row => row.enabled).length ?? 0,
      });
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
      const { useTimerStore } = await import( '../stores/timerStore' );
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
      await clearShield(user.id);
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


  const {displayName, username: workspaceUsername} = useWorkspaceIdentity();
  const usernameHandle = isGuest
    ? 'Guest · offline storage'
    : workspaceUsername
      ? `@${ workspaceUsername }`
      : 'Signed-in account';

  const CATEGORY_ROWS: {
    id: string;
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    keywords: string[];
    onPress: () => void;
  }[] = [
    {
      id: 'account',
      title: 'Account',
      subtitle: isGuest ? 'Guest mode, import, sign in' : 'Profile, username, sign out',
      icon: 'person-outline',
      keywords: [ 'account', 'profile', 'username', 'goal', 'target', 'sign', 'logout', 'delete' ],
      onPress: () => setActiveSheet( 'account' ),
    },
    {
      id: 'privacy',
      title: 'Privacy & safety',
      subtitle: 'Visibility, blocks, sharing',
      icon: 'shield-checkmark-outline',
      keywords: [ 'privacy', 'safety', 'block', 'leaderboard', 'visibility', 'mute' ],
      onPress: () => router.push( '/privacy' as never ),
    },
    {
      id: 'experience',
      title: 'Experience mode',
      subtitle: EXPERIENCE_MODES[ experienceMode ].name,
      icon: 'options-outline',
      keywords: [ 'mode', 'student', 'playful', 'cozy', 'professional', 'comfort', 'minimal', 'adaptive', 'contrast' ],
      onPress: () => setExperienceSheetVisible( true ),
    },
    {
      id: 'avatar',
      title: 'Avatar companion',
      subtitle: avatarEnabled
        ? `${ avatarName.trim() || AVATAR_PERSONAS[ avatarId ].defaultName } · ${ AVATAR_PERSONAS[ avatarId ].title }`
        : 'Hidden',
      icon: 'sparkles-outline',
      keywords: [ 'avatar', 'companion', 'zen', 'nova', 'mochi', 'atlas', 'bloom', 'pixel', 'pet' ],
      onPress: () => setAvatarSheetVisible( true ),
    },
    {
      id: 'appearance',
      title: 'Appearance & motion',
      subtitle: `${ THEME_PALETTES[ themePalette ].name } · ${ resolvedTheme === 'dark' ? 'Dark' : 'Light' }`,
      icon: 'sunny-outline',
      keywords: [ 'appearance', 'theme', 'dark', 'light', 'color', 'motion', 'font', 'midnight', 'iris' ],
      onPress: () => setAppearanceSheetVisible( true ),
    },
    {
      id: 'focus',
      title: 'Focus preferences',
      subtitle: `${ defaultFocusMinutes }m focus · ${ defaultShortBreakMinutes }m break`,
      icon: 'timer-outline',
      keywords: [ 'focus', 'timer', 'pomodoro', 'break', 'sound', 'ambient', 'awake', 'duration' ],
      onPress: () => setActiveSheet( 'focus' ),
    },
    {
      id: 'permissions',
      title: 'Permission Center',
      subtitle: 'Study Spaces, microphone, notifications and Shield',
      icon: 'lock-closed-outline',
      keywords: ['permission', 'camera', 'microphone', 'location', 'spaces'],
      onPress: () => router.push('/permissions' as never),
    },
    {
      id: 'wellbeing',
      title: 'Digital wellbeing',
      subtitle: wellbeingSummary.blockedApps > 0
        ? `${ wellbeingSummary.blockedApps } selected · ${ wellbeingSummary.activeSchedules } schedules`
        : 'Limits, restrictions, permissions',
      icon: 'phone-portrait-outline',
      keywords: [ 'wellbeing', 'block', 'detox', 'accessibility', 'usage', 'permission', 'lock' ],
      onPress: () => setWellbeingSheetVisible( true ),
    },
    {
      id: 'notifications',
      title: 'Notifications & Alarms',
      subtitle: 'Automatic reminders, custom study alarms & quiet hours',
      icon: 'notifications-outline',
      keywords: [ 'notification', 'quiet', 'reminder', 'alarm', 'alert', 'social', 'room', 'snooze' ],
      onPress: () => router.push( '/notifications-settings' as never ),
    },
    {
      id: 'data',
      title: 'Data & sync',
      subtitle: 'Offline data, export, cache',
      icon: 'cloud-outline',
      keywords: [ 'data', 'sync', 'cache', 'export', 'csv', 'json', 'pin', 'journal', 'score' ],
      onPress: () => setActiveSheet( 'data' ),
    },
    {
      id: 'membership',
      title: 'Membership',
      subtitle: `${ SUBSCRIPTION_PLANS[ currentTier ].name } and 7ask Plus`,
      icon: 'ribbon-outline',
      keywords: [ 'subscription', 'membership', 'plan', 'plus', 'free', 'billing', 'upgrade' ],
      onPress: () => setSubscriptionSheetVisible( true ),
    },
    {
      id: 'about',
      title: 'Help & about',
      subtitle: 'Support, policies, version',
      icon: 'help-circle-outline',
      keywords: [ 'help', 'about', 'onboarding', 'guide', 'version', 'policy', 'terms', '7ask' ],
      onPress: () => setActiveSheet( 'about' ),
    },
  ];

  const visibleCategories = CATEGORY_ROWS.filter( ( row ) => matchesSetting( ...row.keywords ) );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={styles.topHeader}>
        <TouchableOpacity
          onPress={() => ( router.canGoBack() ? router.back() : router.replace( '/profile' ) )}
          accessibilityRole="button"
          accessibilityLabel="Back to profile"
          style={styles.headerIconBtn}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.headerTitle, { color: colors.text } ]} numberOfLines={1}>
          Settings
        </Text>
        <TouchableOpacity
          onPress={() => {
            if ( searchOpen ) {
              setSettingsSearch( '' );
            }
            setSearchOpen( ( prev ) => !prev );
          }}
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? 'Close settings search' : 'Search settings'}
          style={styles.headerIconBtn}
        >
          <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <SearchInput
          value={settingsSearch}
          onChangeText={setSettingsSearch}
          placeholder="Search settings (theme, privacy, quiet hours…)"
          style={{ marginBottom: Spacing.md }}
        />

        <TouchableOpacity
          onPress={() => setActiveSheet( 'account' )}
          accessibilityRole="button"
          style={[ styles.flatProfileRow, { backgroundColor: colors.surface, borderRadius: BorderRadius.xl, paddingHorizontal: Spacing.md, marginBottom: Spacing.sm } ]}
        >
          <View style={[ styles.avatarCircle, { backgroundColor: colors.accentLight } ]}>
            <Text style={{ color: colors.accent, fontSize: Typography.fontSize.lg, fontWeight: '700' }}>
              {displayName.charAt( 0 ).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.userName, { color: colors.text } ]} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={[ styles.userBadge, { color: colors.textSecondary } ]} numberOfLines={1}>
              {usernameHandle}
            </Text>
          </View>
          <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: BorderRadius.full, backgroundColor: colors.surfaceSecondary }}>
            <Text style={{ fontSize: 11, fontWeight: '600', color: colors.text }}>Manage</Text>
          </View>
        </TouchableOpacity>

        <View style={{ marginTop: Spacing.xs }}>
          {!settingsSearch.trim() && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setPersonaSheetVisible( true )}
              style={{
                padding: 16,
                backgroundColor: colors.surface,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: colors.accent,
                marginBottom: 10,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Ionicons
                name={userPersona === 'professional' ? 'briefcase-outline' : 'school-outline'}
                size={22}
                color={colors.accent}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                  User persona & focus profile
                </Text>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>
                  {userPersona === 'professional'
                    ? `${ getPersonaConfig( userPersona ).label } · ${ getRoleConfig( jobRole ).shortLabel }`
                    : `${ getPersonaConfig( userPersona ).label } · ${ getSubtypeConfig( personaSubtype ).shortLabel }`}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  Switch anytime without losing data or Taskling progress
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.accent} />
            </TouchableOpacity>
          )}
          {!settingsSearch.trim() && <TouchableOpacity accessibilityRole="button" onPress={() => setExperienceSheetVisible(true)}
            style={{padding:18,backgroundColor:colors.accentLight,borderRadius:20,marginBottom:14,gap:4}}>
            <Text style={{color:colors.accent,fontSize:11.5,fontWeight:'700'}}>Experience mode</Text>
            <Text style={{color:colors.text,fontSize:21,fontWeight:'700'}}>{EXPERIENCE_MODES[experienceMode].name}</Text>
            <Text style={{color:colors.textSecondary,fontSize:13}}>{EXPERIENCE_MODES[experienceMode].tagline}</Text>
          </TouchableOpacity>}
          <View style={{ backgroundColor: colors.surface, borderRadius: BorderRadius.xl, paddingHorizontal: Spacing.md }}>
            {visibleCategories.filter(row => settingsSearch.trim() || row.id !== 'experience').map( ( row, index, arr ) => (
              <ListRow
                key={row.id}
                icon={row.icon}
                title={row.title}
                subtitle={row.subtitle}
                onPress={row.onPress}
                showDivider={index < arr.length - 1}
              />
            ) )}
          </View>
        </View>
      </ScrollView>

      {/* Account Category Sheet */}
      <BottomSheet
        visible={activeSheet === 'account'}
        onClose={() => setActiveSheet( null )}
        title="Account"
        subtitle={`${ displayName } · ${ usernameHandle }`}
      >
        <View style={{ gap: Spacing.md }}>
          <Card variant="flat" style={styles.menuCard}>
            <SettingsRow
              title="Edit Public Profile"
              subtitle="Display name, bio, @username & visibility"
              icon="person-circle-outline"
              onPress={() => {
                setActiveSheet( null );
                router.push( '/profile/edit' as never );
              }}
            />
            <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
            <SettingsRow
              title="Daily Focus Goal"
              subtitle={`${ user?.daily_goal_minutes || 120 } minutes per day`}
              icon="flag-outline"
              trailingText="Edit"
              onPress={() => {
                setActiveSheet( null );
                setDailyGoalInput( String( user?.daily_goal_minutes || 120 ) );
                setEditProfileModal( true );
              }}
            />
          </Card>

          <View style={styles.accountActions}>
            {isGuest ? (
              <Button
                title="Sign In / Create 7ask Account"
                onPress={() => {
                  setActiveSheet( null );
                  router.push( '/(auth)/login' );
                }}
              />
            ) : (
              <>
                <Button
                  title="Import Guest Study History"
                  disabled={accountBusy}
                  variant="outline"
                  onPress={() => void importHistory()}
                />
                <Button
                  title="Sign Out"
                  onPress={handleSignOutPrompt}
                  variant="outline"
                />
              </>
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
        </View>
      </BottomSheet>

      {/* Focus Preferences Category Sheet */}
      <BottomSheet
        visible={activeSheet === 'focus'}
        onClose={() => setActiveSheet( null )}
        title="Focus preferences"
        subtitle="Default focus durations, break intervals & ambient sound"
      >
        <View style={{ gap: Spacing.sm }}>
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

          <Text style={[ styles.settingSubHeading, { color: colors.text, marginTop: Spacing.xs } ]}>Short Break Length</Text>
          <View style={styles.chipWrap}>
            {SHORT_BREAK_OPTIONS.map( ( mins ) => (
              <Chip
                key={`sb-${ mins }`}
                label={`${ mins }m`}
                selected={defaultShortBreakMinutes === mins}
                onPress={() => void updateTimerDefaults( { defaultShortBreakMinutes: mins }, userId )}
              />
            ) )}
          </View>

          <Text style={[ styles.settingSubHeading, { color: colors.text, marginTop: Spacing.xs } ]}>Long Break Length</Text>
          <View style={styles.chipWrap}>
            {LONG_BREAK_OPTIONS.map( ( mins ) => (
              <Chip
                key={`lb-${ mins }`}
                label={`${ mins }m`}
                selected={defaultLongBreakMinutes === mins}
                onPress={() => void updateTimerDefaults( { defaultLongBreakMinutes: mins }, userId )}
              />
            ) )}
          </View>

          <Text style={[ styles.settingSubHeading, { color: colors.text, marginTop: Spacing.xs } ]}>Long Break Interval</Text>
          <View style={styles.chipWrap}>
            {LONG_BREAK_INTERVALS.map( ( count ) => (
              <Chip
                key={`int-${ count }`}
                label={`Every ${ count } cycles`}
                selected={longBreakInterval === count}
                onPress={() => void updateTimerDefaults( { longBreakInterval: count }, userId )}
              />
            ) )}
          </View>

          <SettingsRow
            title="Auto-Start Breaks"
            subtitle="Begin break automatically when focus ends"
            value={autoStartBreaks}
            onValueChange={( val ) => void updateTimerDefaults( { autoStartBreaks: val }, userId )}
          />
          <SettingsRow
            title="Keep Screen Awake"
            subtitle="Prevent device sleep during active timer"
            value={keepScreenAwake}
            onValueChange={() => toggleKeepScreenAwake( userId )}
          />

          <View style={styles.soundPlayRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.menuItemTitle, { color: colors.text } ]}>
                Sound: {SOUND_TRACKS.find( ( s ) => s.id === selectedSound )?.name}
              </Text>
            </View>
            <Button
              title={isPlayingSound ? 'Pause' : 'Play'}
              onPress={toggleAudioPlayback}
              variant={isPlayingSound ? 'secondary' : 'primary'}
              size="sm"
            />
          </View>
          <View style={styles.chipWrap}>
            {SOUND_TRACKS.map( ( sound ) => {
              const iconName =
                sound.id === 'rain' ? 'rainy-outline'
                : sound.id === 'forest' ? 'leaf-outline'
                : sound.id === 'white_noise' ? 'radio-outline'
                : sound.id === 'brown_noise' ? 'musical-notes-outline'
                : sound.id === 'fireplace' ? 'flame-outline'
                : 'water-outline';
              const isSelected = selectedSound === sound.id;
              return (
                <Chip
                  key={sound.id}
                  label={sound.name}
                  icon={<Ionicons name={iconName} size={15} color={isSelected ? colors.onAccent : colors.textSecondary} />}
                  selected={isSelected}
                  onPress={() => setSelectedSound( sound.id, userId )}
                />
              );
            } )}
          </View>
        </View>
      </BottomSheet>

      {/* Data & Sync Category Sheet */}
      <BottomSheet
        visible={activeSheet === 'data'}
        onClose={() => setActiveSheet( null )}
        title="Data & sync"
        subtitle={syncTitle}
      >
        <View style={{ gap: Spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>Sync state</Text>
            <SyncStatusPill />
          </View>

          <Card variant="flat" style={styles.menuCard}>
            <SettingsRow
              title={syncTitle}
              subtitle={
                isGuest
                  ? 'Sign in to enable multi-device cloud backup'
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
                  Complete logs as CSV or JSON backup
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
              title="Refresh Cached Updates"
              subtitle="Reload community feeds & profile without clearing study history"
              icon="refresh-circle-outline"
              onPress={() => {
                clearAccountCache( userId );
                useToastStore.getState().show( 'Cached updates refreshed.', 'info' );
              }}
            />
            <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
            <SettingsRow
              title="Journal Lock PIN"
              subtitle={journalLockPin ? 'PIN enabled for private notes' : 'Set a 4–6 digit PIN lock'}
              icon="key-outline"
              trailingText={journalLockPin ? 'Enabled' : 'Off'}
              onPress={() => {
                setActiveSheet( null );
                setPinDraft( journalLockPin ?? '' );
                setPinError( null );
                setPinModalVisible( true );
              }}
            />
            <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
            <SettingsRow
              title="Hide Productivity Score"
              subtitle="Hide numerical scores in Personal Insights"
              value={hideProductivityScore}
              onValueChange={( val ) => void setHideProductivityScore( val, userId )}
            />
            <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
            <SettingsRow
              title="Quality & Crash Diagnostics"
              subtitle="Share anonymous stability timings (no study text)"
              value={analyticsConsentEnabled}
              onValueChange={( val ) => void setAnalyticsConsentEnabled( val, userId )}
            />
          </Card>

          <StudyReminders userId={userId} />
        </View>
      </BottomSheet>

      {/* Help & About Category Sheet */}
      <BottomSheet
        visible={activeSheet === 'about'}
        onClose={() => setActiveSheet( null )}
        title="Help & about"
        subtitle={`7ask v${ appVersion }`}
      >
        <Card variant="flat" style={styles.menuCard}>
          <SettingsRow
            title="Focus Lock & Android Permissions"
            subtitle="How app protection and permissions work"
            icon="lock-closed-outline"
            onPress={() => {
              setActiveSheet( null );
              setFocusLockModalVisible( true );
            }}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Revisit Welcome Guide"
            subtitle="Review app walkthrough, goals & theme setup"
            icon="compass-outline"
            onPress={() => {
              setActiveSheet( null );
              router.push( '/(onboarding)?revisit=1' as never );
            }}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Privacy Policy"
            icon="document-lock-outline"
            onPress={() => {
              setActiveSheet( null );
              setPrivacyModalVisible( true );
            }}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="Terms of Service"
            icon="reader-outline"
            onPress={() => {
              setActiveSheet( null );
              setTermsModalVisible( true );
            }}
          />
          <View style={[ styles.divider, { backgroundColor: colors.borderSubtle } ]} />
          <SettingsRow
            title="About 7ask"
            subtitle={`Version ${ appVersion } · Private offline-first study companion`}
            icon="information-circle-outline"
            onPress={() => {
              setActiveSheet( null );
              setAboutModalVisible( true );
            }}
          />
        </Card>
      </BottomSheet>

      {/* Modular Sheets */}
      <AppearanceSheet
        visible={appearanceSheetVisible}
        onClose={() => setAppearanceSheetVisible( false )}
        userId={userId}
      />
      <ExperienceModeSheet
        visible={experienceSheetVisible}
        onClose={() => setExperienceSheetVisible( false )}
        userId={userId}
      />
      <PersonaSwitcherSheet
        visible={personaSheetVisible}
        onClose={() => setPersonaSheetVisible( false )}
      />
      <AvatarCompanionSheet
        visible={avatarSheetVisible}
        onClose={() => setAvatarSheetVisible( false )}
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
                Standard focus needs no Accessibility access. App choices and screen time stay on this device.
                {'\n\n'}
                Advanced internal builds can return Home when a selected app opens during a rule. Some payment apps may refuse to run whenever Accessibility is enabled. Turn the 7ask service off in Android Settings if you experience a conflict.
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
                7ask is built with a private, offline-first architecture.
                {'\n\n'}
                • Your study sessions, flashcards, tasks, habits, and journal entries stay saved on your device.
                {'\n\n'}
                • When you sign in, cloud sync protects your records so only your account can read or edit private data.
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
                By using 7ask, you agree to:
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
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>About 7ask</Text>
            <Text style={[ styles.modalBodyText, { color: colors.textSecondary } ]}>
              7ask v{appVersion}
              {'\n\n'}
              Midnight Sage calm-productivity companion built to help you plan study schedules, block distractions, focus deeply, and collaborate safely.
              {'\n\n'}
              Open-source components include Expo Router, React Native Gesture Handler, React Native SVG, Expo SQLite, Expo Print, Expo Notifications, and Ionicons.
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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  headerIconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginLeft: Spacing.xs,
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
  },
  flatProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
  },
  avatarCircle: {
    width: 48,
    height: 48,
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
