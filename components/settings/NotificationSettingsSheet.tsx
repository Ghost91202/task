import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { SettingsRow } from '../ui/SettingsRow';
import { Chip } from '../ui/Chip';
import { TextInputField } from '../ui/TextInput';
import { Button } from '../ui/Button';
import { useToastStore } from '../ui/Toast';
import { useSettingsStore } from '../../stores/settingsStore';
import { requestStudyNotifications } from '../../utils/deviceNotifications';
import { refreshLearningReminders } from '../../utils/learningNotifications';
import { DatePickerField } from '../ui/DatePickerField';
import { TimePickerField } from '../ui/TimePickerField';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { scheduleLocalReminder, type ReminderRecurrence } from '../../utils/reminderEngine';
import * as Crypto from 'expo-crypto';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface NotificationSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
}

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const QUIET_PRESETS = [
  { label: '22:00 – 07:00', start: '22:00', end: '07:00' },
  { label: '23:00 – 06:30', start: '23:00', end: '06:30' },
  { label: '21:30 – 06:00', start: '21:30', end: '06:00' },
];

export const NotificationSettingsSheet: React.FC<NotificationSettingsSheetProps> = ( {
  visible,
  onClose,
  userId,
} ) => {
  const router = useRouter();
  const {
    colors,
    notificationsEnabled,
    toggleNotifications,
    quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    notificationCategories,
    updateNotificationSettings,
  } = useSettingsStore();

  const [ startDraft, setStartDraft ] = useState( quietHoursStart );
  const [ endDraft, setEndDraft ] = useState( quietHoursEnd );
  const [ timeError, setTimeError ] = useState<string | null>( null );
  const [ alarmName, setAlarmName ] = useState( '' );
  const [ alarmDate, setAlarmDate ] = useState<string>( getCurrentLocalDate() );
  const [ alarmTime, setAlarmTime ] = useState<string>( '09:00' );
  const [ alarmRecurrence, setAlarmRecurrence ] = useState<ReminderRecurrence>( 'ONCE' );
  const [ alarmBusy, setAlarmBusy ] = useState( false );

  useEffect( () => {
    if ( !visible ) return;
    const id = setTimeout( () => {
      setStartDraft( quietHoursStart );
      setEndDraft( quietHoursEnd );
      setTimeError( null );
    }, 0 );
    return () => clearTimeout( id );
  }, [ visible, quietHoursStart, quietHoursEnd ] );

  const handleMasterToggle = async ( next: boolean ) => {
    if ( next && Platform.OS !== 'web' ) {
      const granted = await requestStudyNotifications();
      if ( !granted ) {
        useToastStore.getState().show( 'Notification permission was declined by OS settings.', 'warning' );
        return;
      }
    }
    await toggleNotifications( userId );
    if ( Platform.OS !== 'web' ) {
      void refreshLearningReminders( userId );
    }
  };

  const toggleCategory = async ( key: keyof typeof notificationCategories, next: boolean ) => {
    await updateNotificationSettings(
      {
        notificationCategories: {
          ...notificationCategories,
          [ key ]: next,
        },
      },
      userId
    );
    if ( Platform.OS !== 'web' && ( key === 'tasks' || key === 'exams' ) ) {
      void refreshLearningReminders( userId );
    }
  };

  const createCustomAlarm = async () => {
    const name = alarmName.trim();
    if ( !name ) {
      useToastStore.getState().show( 'Enter a name for your alarm.', 'warning' );
      return;
    }
    if ( !/^\d{4}-\d{2}-\d{2}$/.test( alarmDate ) || !/^([01]\d|2[0-3]):([0-5]\d)$/.test( alarmTime ) ) {
      useToastStore.getState().show( 'Choose a valid date and time.', 'warning' );
      return;
    }
    if ( Platform.OS === 'web' ) {
      useToastStore.getState().show( 'Custom alarms require an Android or iOS build.', 'warning' );
      return;
    }

    setAlarmBusy( true );
    try {
      const granted = await requestStudyNotifications();
      if ( !granted ) {
        useToastStore.getState().show( 'Notification permission is required for alarms.', 'warning' );
        return;
      }
      const scheduledAt = new Date( `${ alarmDate }T${ alarmTime }:00` );
      if ( scheduledAt.getTime() <= Date.now() ) {
        useToastStore.getState().show( 'Choose a future date and time.', 'warning' );
        return;
      }
      const id = `custom-alarm-${ Crypto.randomUUID() }`;
      const identifiers = await scheduleLocalReminder( {
        id,
        userId,
        sourceType: 'alarm',
        sourceId: null,
        title: name,
        body: 'Study alarm',
        scheduledAt,
        recurrence: alarmRecurrence,
        mode: 'alarm',
        vibrate: true,
        snoozeMinutes: 10,
      } );
      useToastStore.getState().show(
        identifiers.length > 0 ? 'Study alarm scheduled.' : 'No notification permissions or a valid time is available.',
        identifiers.length > 0 ? 'success' : 'warning'
      );
      if ( identifiers.length > 0 ) setAlarmName( '' );
    } catch {
      useToastStore.getState().show( 'Alarm could not be scheduled.', 'error' );
    } finally {
      setAlarmBusy( false );
    }
  };

  const applyQuietHoursTimes = async () => {
    const start = startDraft.trim();
    const end = endDraft.trim();
    if ( !HHMM_REGEX.test( start ) || !HHMM_REGEX.test( end ) ) {
      setTimeError( 'Use 24-hour HH:MM format (e.g. 22:00 and 07:00).' );
      return;
    }
    setTimeError( null );
    await updateNotificationSettings(
      { quietHoursStart: start, quietHoursEnd: end },
      userId
    );
    if ( Platform.OS !== 'web' ) {
      void refreshLearningReminders( userId );
    }
    useToastStore.getState().show( 'Quiet hours updated.', 'success' );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Notifications & Quiet Hours"
      subtitle="Control which reminders reach you and when alerts pause automatically."
      footer={<Button title="Done" onPress={onClose} style={{ width: '100%' }} />}
    >
      <View style={styles.container}>
        {Platform.OS === 'web' && (
          <View style={[ styles.noticeBanner, { backgroundColor: colors.accentLight, borderColor: colors.border } ]}>
            <Ionicons name="information-circle-outline" size={18} color={colors.accent} />
            <Text style={[ styles.noticeText, { color: colors.text } ]}>
              Scheduled push and local background reminders run on Android and iOS builds. Changes here still save and sync to your profile.
            </Text>
          </View>
        )}

        <SettingsRow
          title="Allow Study Notifications"
          subtitle="Master switch for all local reminders and session alerts"
          icon="notifications-outline"
          value={notificationsEnabled}
          onValueChange={( val ) => void handleMasterToggle( val )}
        />

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>REMINDER CATEGORIES</Text>
        <View style={[ styles.cardGroup, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}>
          <SettingsRow
            title="Focus Sessions"
            subtitle="Session completion and deep work milestones"
            value={notificationCategories.focus}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'focus', val )}
          />
          <SettingsRow
            title="Break Reminders"
            subtitle="Alerts when a short or long break finishes"
            value={notificationCategories.breaks}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'breaks', val )}
          />
          <SettingsRow
            title="Study Planner Tasks"
            subtitle="Due-today and due-tomorrow task alerts"
            value={notificationCategories.tasks}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'tasks', val )}
          />
          <SettingsRow
            title="Exam Countdowns"
            subtitle="Upcoming exam preparation reminders"
            value={notificationCategories.exams}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'exams', val )}
          />
          <SettingsRow
            title="Flashcard Reviews"
            subtitle="Spaced-repetition cards due today"
            value={notificationCategories.flashcards}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'flashcards', val )}
          />
          <SettingsRow
            title="Habits & Check-ins"
            subtitle="Daily and weekly habit streak nudges"
            value={notificationCategories.habits}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'habits', val )}
          />
          <SettingsRow
            title="Digital Wellbeing"
            subtitle="Restriction schedule and screen-time nudges"
            value={notificationCategories.wellbeing}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'wellbeing', val )}
          />
          <SettingsRow
            title="Social & Connections"
            subtitle="Follows, friend requests, replies, and mentions (paused during Offline Focus)"
            value={notificationCategories.social ?? true}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'social', val )}
          />
          <SettingsRow
            title="Study Room Invites"
            subtitle="Room starts and group study activity"
            value={notificationCategories.studyRooms ?? true}
            disabled={!notificationsEnabled}
            onValueChange={( val ) => void toggleCategory( 'studyRooms', val )}
          />
        </View>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>CUSTOM STUDY ALARM</Text>
        <View style={[ styles.cardGroup, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}>
          <TextInputField
            label="Alarm name"
            value={alarmName}
            onChangeText={setAlarmName}
            placeholder="Study session"
            maxLength={100}
          />
          <DatePickerField
            label="Date"
            value={alarmDate}
            onChange={( next ) => setAlarmDate( next ?? getCurrentLocalDate() )}
          />
          <TimePickerField
            label="Time"
            value={alarmTime}
            onChange={( next ) => setAlarmTime( next ?? '09:00' )}
          />
          <View style={styles.presetRow}>
            {( [
              [ 'ONCE', 'Once' ],
              [ 'DAILY', 'Every day' ],
              [ 'WEEKDAYS', 'Weekdays' ],
              [ 'WEEKLY', 'Every week' ],
            ] as [ ReminderRecurrence, string ][] ).map( ( [ value, label ] ) => (
              <Chip
                key={value}
                label={label}
                selected={alarmRecurrence === value}
                onPress={() => setAlarmRecurrence( value )}
              />
            ) )}
          </View>
          <Button
            title="Create Alarm"
            onPress={() => void createCustomAlarm()}
            loading={alarmBusy}
            disabled={!notificationsEnabled}
            style={{ marginTop: Spacing.sm }}
          />
          <Button
            title="Open Full Alarm & Reminder Manager"
            variant="outline"
            onPress={() => {
              onClose();
              router.push( '/notifications-settings' as never );
            }}
            style={{ marginTop: Spacing.xs }}
          />
        </View>

        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>QUIET HOURS</Text>
        <SettingsRow
          title="Quiet Hours"
          subtitle={quietHoursEnabled ? `Rescheduled outside ${ quietHoursStart } – ${ quietHoursEnd }` : 'Pause non-urgent reminders overnight'}
          icon="moon-outline"
          value={quietHoursEnabled}
          disabled={!notificationsEnabled}
          onValueChange={( val ) => {
            void updateNotificationSettings( { quietHoursEnabled: val }, userId );
            if ( Platform.OS !== 'web' ) {
              void refreshLearningReminders( userId );
            }
          }}
        />

        {quietHoursEnabled && (
          <View style={styles.quietBox}>
            <View style={styles.presetRow}>
              {QUIET_PRESETS.map( ( preset ) => {
                const selected = quietHoursStart === preset.start && quietHoursEnd === preset.end;
                return (
                  <Chip
                    key={preset.label}
                    label={preset.label}
                    selected={selected}
                    onPress={() => {
                      setStartDraft( preset.start );
                      setEndDraft( preset.end );
                      setTimeError( null );
                      void updateNotificationSettings(
                        { quietHoursStart: preset.start, quietHoursEnd: preset.end },
                        userId
                      );
                    }}
                  />
                );
              } )}
            </View>
            <View style={styles.timeInputRow}>
              <View style={styles.timeCol}>
                <TextInputField
                  label="Start (24h)"
                  value={startDraft}
                  onChangeText={setStartDraft}
                  placeholder="22:00"
                  maxLength={5}
                />
              </View>
              <View style={styles.timeCol}>
                <TextInputField
                  label="End (24h)"
                  value={endDraft}
                  onChangeText={setEndDraft}
                  placeholder="07:00"
                  maxLength={5}
                />
              </View>
            </View>
            {timeError ? (
              <Text style={[ styles.errorText, { color: colors.danger } ]}>{timeError}</Text>
            ) : null}
            <Button
              title="Apply Quiet Window"
              variant="outline"
              onPress={() => void applyQuietHoursTimes()}
            />
          </View>
        )}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  container: {
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: Spacing.xs,
  },
  cardGroup: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  quietBox: {
    gap: Spacing.sm,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  timeInputRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  timeCol: {
    flex: 1,
  },
  errorText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
} );
