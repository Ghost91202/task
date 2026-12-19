import React, { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { SettingsRow } from '../components/ui/SettingsRow';
import { TextInputField } from '../components/ui/TextInput';
import { useToastStore } from '../components/ui/Toast';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import {
  getNotificationSystemStatus,
  openSystemNotificationSettings,
  requestStudyNotifications,
  type NotificationSystemStatus,
} from '../utils/deviceNotifications';
import { refreshLearningReminders } from '../utils/learningNotifications';
import {
  deleteLocalReminder,
  listUserReminders,
  snoozeLocalReminder,
  toggleLocalReminder,
  type StoredReminderRecord,
} from '../utils/reminderEngine';
import { formatLocaleTime } from '../utils/i18n';
import {
  DEFAULT_SOUND_PREFERENCES,
  getTonesForCategory,
  loadCategorySoundPreferences,
  previewBundledTone,
  saveCategorySoundPreferences,
  stopTonePreview,
  type CategorySoundPreferences,
  type SoundCategory,
  type SoundToneId,
} from '../utils/soundCatalog';
import { BorderRadius, Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export default function NotificationsSettingsScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const userId = user?.id || 'guest_user';
  const {
    colors,
    locale,
    timeFormat,
    notificationsEnabled,
    quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    dailyReminderTime,
    morningAgendaEnabled,
    defaultSnoozeMinutes,
    defaultAlarmSound,
    alarmVibrationEnabled,
    notificationPreviewPrivacy,
    suppressSocialDuringFocus,
    notificationCategories,
    toggleNotifications,
    updateNotificationSettings,
  } = useSettingsStore();

  const [ reminders, setReminders ] = useState<StoredReminderRecord[]>( [] );
  const [ sysStatus, setSysStatus ] = useState<NotificationSystemStatus | null>( null );
  const [ quietStartDraft, setQuietStartDraft ] = useState( quietHoursStart );
  const [ quietEndDraft, setQuietEndDraft ] = useState( quietHoursEnd );
  const [ dailyTimeDraft, setDailyTimeDraft ] = useState( dailyReminderTime );
  const [ soundPrefs, setSoundPrefs ] = useState<CategorySoundPreferences>( DEFAULT_SOUND_PREFERENCES );

  const loadState = useCallback( async () => {
    const [ list, status, loadedSounds ] = await Promise.all( [
      listUserReminders( userId ),
      getNotificationSystemStatus(),
      loadCategorySoundPreferences( userId ),
    ] );
    setReminders( list );
    setSysStatus( status );
    setSoundPrefs( loadedSounds );
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      void loadState();
      return () => {
        stopTonePreview();
      };
    }, [ loadState ] )
  );

  const selectTone = async ( category: SoundCategory, toneId: SoundToneId ) => {
    const fieldMap: Record<SoundCategory, keyof Omit<CategorySoundPreferences, 'silentMode'>> = {
      notification: 'notificationTone',
      reminder: 'reminderTone',
      alarm: 'alarmTone',
      focus: 'focusTone',
    };
    const next: CategorySoundPreferences = {
      ...soundPrefs,
      [ fieldMap[ category ] ]: toneId,
    };
    setSoundPrefs( next );
    await saveCategorySoundPreferences( userId, next );
    if ( toneId === 'silent' ) {
      stopTonePreview();
    } else {
      void previewBundledTone( toneId );
    }
    if ( category === 'alarm' && toneId === 'silent' ) {
      void updateNotificationSettings( { defaultAlarmSound: 'silent' }, userId );
    } else if ( category === 'alarm' ) {
      void updateNotificationSettings( { defaultAlarmSound: 'standard' }, userId );
    }
  };

  const restoreDefaultTones = async () => {
    stopTonePreview();
    setSoundPrefs( DEFAULT_SOUND_PREFERENCES );
    await saveCategorySoundPreferences( userId, DEFAULT_SOUND_PREFERENCES );
    await updateNotificationSettings( { defaultAlarmSound: 'standard', alarmVibrationEnabled: true }, userId );
    useToastStore.getState().show( 'Default tones restored.', 'success' );
  };

  const toggleCategory = async ( key: keyof typeof notificationCategories, val: boolean ) => {
    await updateNotificationSettings(
      { notificationCategories: { ...notificationCategories, [ key ]: val } },
      userId
    );
    if ( Platform.OS !== 'web' ) {
      void refreshLearningReminders( userId );
    }
  };

  const applyScheduleTimes = async () => {
    const s = quietStartDraft.trim();
    const e = quietEndDraft.trim();
    const d = dailyTimeDraft.trim();
    if ( !HHMM_REGEX.test( s ) || !HHMM_REGEX.test( e ) || !HHMM_REGEX.test( d ) ) {
      useToastStore.getState().show( 'Use 24-hour HH:MM format (e.g. 22:00, 07:00, 08:30).', 'warning' );
      return;
    }
    await updateNotificationSettings(
      { quietHoursStart: s, quietHoursEnd: e, dailyReminderTime: d },
      userId
    );
    if ( Platform.OS !== 'web' ) {
      void refreshLearningReminders( userId );
    }
    useToastStore.getState().show( 'Notification times updated.', 'success' );
  };

  const customAlarms = reminders.filter( ( r ) => r.source_type === 'alarm' );
  const scheduledLearning = reminders.filter( ( r ) => r.source_type !== 'alarm' && r.enabled === 1 );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => ( router.canGoBack() ? router.back() : router.replace( '/preferences' ) )}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Notifications & Alarms</Text>
        <TouchableOpacity
          onPress={() => router.push( '/alarm-editor' as never )}
          accessibilityRole="button"
          accessibilityLabel="Add study alarm"
          style={styles.backBtn}
        >
          <Ionicons name="add-circle-outline" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card variant="outlined" style={styles.sectionCard}>
          <View style={styles.rowBetween}>
            <View style={styles.flexOne}>
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>Device Permission Status</Text>
              <Text style={[ styles.cardSub, { color: colors.textSecondary } ]}>
                {sysStatus?.exactAlarmGuidance ?? 'Checking notification status…'}
              </Text>
            </View>
            <Badge
              label={sysStatus?.platform === 'web' ? 'Web Preview' : sysStatus?.notificationsGranted ? 'Granted' : 'Permission Needed'}
              color={sysStatus?.notificationsGranted ? colors.accent : colors.warning}
              backgroundColor={sysStatus?.notificationsGranted ? colors.accentLight : colors.surfaceSecondary}
            />
          </View>
          {sysStatus && sysStatus.platform !== 'web' && (
            <View style={styles.btnRow}>
              {!sysStatus.notificationsGranted && (
                <Button
                  title="Enable Notifications"
                  size="sm"
                  onPress={() => void requestStudyNotifications().then( () => loadState() )}
                  style={styles.flexOne}
                />
              )}
              <Button
                title="System Settings"
                size="sm"
                variant="outline"
                onPress={() => void openSystemNotificationSettings()}
                style={styles.flexOne}
              />
            </View>
          )}
        </Card>

        <View style={styles.sectionHeaderRow}>
          <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>CUSTOM STUDY ALARMS ({customAlarms.length})</Text>
          <Button
            title="+ New Alarm"
            size="sm"
            variant="outline"
            onPress={() => router.push( '/alarm-editor' as never )}
          />
        </View>

        {customAlarms.length === 0 ? (
          <Card variant="flat" style={[ styles.emptyAlarmCard, { borderColor: colors.borderSubtle } ]}>
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.sm }}>
              No custom study alarms yet. Create recurring or one-time offline study alarms anytime.
            </Text>
          </Card>
        ) : (
          <View style={[ styles.flatGroup, { borderColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
            {customAlarms.map( ( alarm ) => (
              <View key={alarm.id} style={[ styles.alarmRow, { borderBottomColor: colors.borderSubtle } ]}>
                <TouchableOpacity
                  style={styles.flexOne}
                  onPress={() => router.push( `/alarm-editor?id=${ encodeURIComponent( alarm.id ) }` as never )}
                >
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: Typography.fontSize.sm }}>
                    {alarm.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 }}>
                    {formatLocaleTime( alarm.next_occurrence ?? alarm.scheduled_at, locale, timeFormat ) || alarm.scheduled_at.slice( 11, 16 )} · {alarm.recurrence_rule || 'ONCE'} · Snooze {alarm.snooze_minutes}m
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    void snoozeLocalReminder( alarm.id, alarm.snooze_minutes || 10 ).then( () => {
                      useToastStore.getState().show( `Snoozed for ${ alarm.snooze_minutes || 10 } minutes.`, 'info' );
                    } );
                  }}
                  accessibilityLabel={`Snooze ${ alarm.title }`}
                  style={styles.iconAction}
                >
                  <Ionicons name="time-outline" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void deleteLocalReminder( alarm.id ).then( loadState )}
                  accessibilityLabel={`Delete ${ alarm.title }`}
                  style={styles.iconAction}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
                <Switch
                  value={alarm.enabled === 1}
                  onValueChange={( val ) => void toggleLocalReminder( alarm.id, val ).then( loadState )}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                />
              </View>
            ) )}
          </View>
        )}

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>DELIVERY & PRIVACY</Text>
        <View style={[ styles.flatGroup, { borderColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
          <SettingsRow
            title="Master Notifications"
            subtitle="Allow local reminders and push alerts"
            value={notificationsEnabled}
            onValueChange={async ( val ) => {
              if ( val ) await requestStudyNotifications();
              await toggleNotifications( userId );
              void refreshLearningReminders( userId );
              void loadState();
            }}
          />
          <SettingsRow
            title="Morning Study Agenda"
            subtitle="Daily summary from real tasks, time & flashcards"
            value={morningAgendaEnabled}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void updateNotificationSettings( { morningAgendaEnabled: val }, userId )}
          />
          <SettingsRow
            title="Silence Social During Focus"
            subtitle="Pause non-urgent social alerts while focusing"
            value={suppressSocialDuringFocus}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void updateNotificationSettings( { suppressSocialDuringFocus: val }, userId )}
          />
          <SettingsRow
            title="Alarm Vibration"
            subtitle="Enable vibration patterns for alarms & tasks"
            value={alarmVibrationEnabled}
            onValueChange={( val ) => void updateNotificationSettings( { alarmVibrationEnabled: val }, userId )}
          />
        </View>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>LOCK-SCREEN PREVIEW PRIVACY</Text>
        <View style={styles.chipRow}>
          {( [
            [ 'hide_sensitive', 'Hide sensitive content' ],
            [ 'full', 'Show full preview' ],
            [ 'generic', 'Generic alert only' ],
          ] as const ).map( ( [ id, label ] ) => (
            <Chip
              key={id}
              label={label}
              selected={notificationPreviewPrivacy === id}
              onPress={() => void updateNotificationSettings( { notificationPreviewPrivacy: id }, userId )}
            />
          ) )}
        </View>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>DEFAULT SNOOZE & BUNDLED SOUNDS</Text>
        <View style={styles.chipRow}>
          {[ 5, 10, 15, 30 ].map( ( m ) => (
            <Chip
              key={m}
              label={`${ m }m snooze`}
              selected={defaultSnoozeMinutes === m}
              onPress={() => void updateNotificationSettings( { defaultSnoozeMinutes: m }, userId )}
            />
          ) )}
        </View>
        <Card variant="outlined" style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Bundled Notification & Alarm Tones</Text>
            <TouchableOpacity onPress={() => void restoreDefaultTones()} accessibilityRole="button">
              <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '700' }}>
                Restore defaults
              </Text>
            </TouchableOpacity>
          </View>
          <SettingsRow
            title="Silent Notifications"
            subtitle="Mute all reminder & notification sounds locally"
            value={soundPrefs.silentMode}
            onValueChange={( val ) => {
              const next = { ...soundPrefs, silentMode: val };
              setSoundPrefs( next );
              void saveCategorySoundPreferences( userId, next );
              if ( val ) stopTonePreview();
            }}
          />
          {( [
            [ 'notification', 'Notification Tones', soundPrefs.notificationTone ],
            [ 'reminder', 'Reminder Tones', soundPrefs.reminderTone ],
            [ 'alarm', 'Alarm Tones', soundPrefs.alarmTone ],
            [ 'focus', 'Focus Session Tones', soundPrefs.focusTone ],
          ] as [ SoundCategory, string, SoundToneId ][] ).map( ( [ cat, heading, selectedTone ] ) => (
            <View key={cat} style={{ gap: 6, marginTop: 4 }}>
              <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>{heading.toUpperCase()}</Text>
              <View style={styles.chipRow}>
                {getTonesForCategory( cat ).map( ( tone ) => (
                  <Chip
                    key={tone.id}
                    label={tone.label}
                    selected={!soundPrefs.silentMode && ( selectedTone === tone.id || ( cat === 'alarm' && defaultAlarmSound !== 'silent' && selectedTone === tone.id ) )}
                    onPress={() => void selectTone( cat, tone.id )}
                  />
                ) )}
                <Chip
                  label="Silent"
                  selected={selectedTone === 'silent'}
                  onPress={() => void selectTone( cat, 'silent' )}
                />
              </View>
            </View>
          ) )}
        </Card>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>QUIET HOURS & DAILY DIGEST TIME</Text>
        <Card variant="outlined" style={styles.sectionCard}>
          <SettingsRow
            title="Quiet Hours"
            subtitle={quietHoursEnabled ? `Non-urgent reminders paused ${ quietHoursStart } – ${ quietHoursEnd }` : 'Pause alerts overnight'}
            value={quietHoursEnabled}
            onValueChange={( val ) => void updateNotificationSettings( { quietHoursEnabled: val }, userId )}
          />
          <View style={styles.timeRow}>
            <TextInputField
              label="Daily digest"
              value={dailyTimeDraft}
              onChangeText={setDailyTimeDraft}
              placeholder="08:30"
              containerStyle={styles.flexOne}
            />
            <TextInputField
              label="Quiet start"
              value={quietStartDraft}
              onChangeText={setQuietStartDraft}
              placeholder="22:00"
              containerStyle={styles.flexOne}
            />
            <TextInputField
              label="Quiet end"
              value={quietEndDraft}
              onChangeText={setQuietEndDraft}
              placeholder="07:00"
              containerStyle={styles.flexOne}
            />
          </View>
          <Button title="Save Times" size="sm" variant="outline" onPress={() => void applyScheduleTimes()} />
        </Card>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>CATEGORIES</Text>
        <View style={[ styles.flatGroup, { borderColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
          {( [
            [ 'tasks', 'Task reminders' ],
            [ 'planner', 'Planner & daily agenda' ],
            [ 'exams', 'Examination reminders' ],
            [ 'flashcards', 'Flashcard due reviews' ],
            [ 'habits', 'Habit check-ins' ],
            [ 'focus', 'Focus sessions' ],
            [ 'breaks', 'Break completions' ],
            [ 'goals', 'Goal progress & milestones' ],
            [ 'wellbeing', 'Digital wellbeing limits' ],
            [ 'social', 'Social activity & mentions' ],
            [ 'studyRooms', 'Study room invites' ],
            [ 'groups', 'Study group updates' ],
            [ 'achievements', 'Achievements unlocked' ],
            [ 'weeklySummary', 'Weekly insights summary' ],
          ] as [ keyof typeof notificationCategories, string ][] ).map( ( [ key, label ] ) => (
            <SettingsRow
              key={key}
              title={label}
              value={notificationCategories[ key ] ?? true}
              disabled={!notificationsEnabled}
              onValueChange={( val ) => void toggleCategory( key, val )}
            />
          ) )}
        </View>

        {scheduledLearning.length > 0 && (
          <>
            <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
              UPCOMING AUTO-SCHEDULED ({scheduledLearning.length})
            </Text>
            <View style={[ styles.flatGroup, { borderColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
              {scheduledLearning.slice( 0, 10 ).map( ( rem ) => (
                <View key={rem.id} style={[ styles.alarmRow, { borderBottomColor: colors.borderSubtle } ]}>
                  <View style={styles.flexOne}>
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: Typography.fontSize.sm }} numberOfLines={1}>
                      {rem.title}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }} numberOfLines={1}>
                      {rem.body}
                    </Text>
                  </View>
                  <Badge
                    label={rem.source_type}
                    color={colors.textSecondary}
                    backgroundColor={colors.surfaceSecondary}
                  />
                </View>
              ) )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 56,
  },
  backBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  content: { padding: Spacing.base, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  sectionCard: { padding: Spacing.md, gap: Spacing.sm },
  emptyAlarmCard: { padding: Spacing.md, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  flexOne: { flex: 1 },
  cardTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  cardSub: { fontSize: Typography.fontSize.xs, lineHeight: 17, marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.6, marginTop: 4 },
  flatGroup: { borderWidth: 1, borderRadius: BorderRadius.lg, overflow: 'hidden', paddingHorizontal: Spacing.sm },
  alarmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconAction: { padding: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  timeRow: { flexDirection: 'row', gap: Spacing.xs },
} );
