import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { DatePickerField } from '../components/ui/DatePickerField';
import { FullScreenEditor } from '../components/ui/FullScreenEditor';
import { SubjectSelectorSheet } from '../components/ui/SubjectSelectorSheet';
import { TextInputField } from '../components/ui/TextInput';
import { TimePickerField } from '../components/ui/TimePickerField';
import { useToastStore } from '../components/ui/Toast';
import { learningRepository } from '../repositories/learningRepository';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useSubjectStore } from '../stores/subjectStore';
import { getCurrentLocalDate } from '../utils/dateUtils';
import { requestStudyNotifications } from '../utils/deviceNotifications';
import {
  deleteLocalReminder,
  listUserReminders,
  scheduleLocalReminder,
  type LocalReminder,
  type ReminderRecurrence,
} from '../utils/reminderEngine';
import { parseRecurrenceRule } from '../utils/reminderSchedule';
import { getTonesForCategory, previewBundledTone, resolveNotificationSound, stopTonePreview } from '../utils/soundCatalog';
import { BorderRadius, Spacing } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type { StudyTask } from '../types';

const RECURRENCE_OPTIONS: { id: ReminderRecurrence; label: string }[] = [
  { id: 'ONCE', label: 'Once' },
  { id: 'DAILY', label: 'Every day' },
  { id: 'WEEKDAYS', label: 'Weekdays' },
  { id: 'WEEKENDS', label: 'Weekends' },
  { id: 'CUSTOM_DAYS', label: 'Selected days' },
  { id: 'WEEKLY', label: 'Weekly' },
  { id: 'MONTHLY', label: 'Monthly' },
];

const WEEKDAY_LABELS = [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ];
const ALARM_TONE_OPTIONS: { id: NonNullable<LocalReminder['sound']>; label: string }[] = [
  ...getTonesForCategory( 'alarm' ).map( ( t ) => ( { id: t.id, label: t.label } ) ),
  { id: 'silent', label: 'Silent' },
];
const ALARM_CATEGORIES = [
  { id: 'wake', label: 'Wake-up' },
  { id: 'study', label: 'Study Session' },
  { id: 'exam', label: 'Exam' },
  { id: 'task', label: 'Task Deadline' },
  { id: 'habit', label: 'Habit' },
  { id: 'break', label: 'Break' },
  { id: 'custom', label: 'Custom' },
] as const;
const SNOOZE_OPTIONS = [ 5, 10, 15, 30 ];

export default function AlarmEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, defaultSnoozeMinutes, defaultAlarmSound, alarmVibrationEnabled } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const userId = user?.id || 'guest_user';

  const initialTone = defaultAlarmSound === 'silent'
    ? 'silent'
    : ( resolveNotificationSound( defaultAlarmSound, 'alarm' ).toneSpec?.id ?? 'morning_rise' );

  const [ name, setName ] = useState( '' );
  const [ date, setDate ] = useState( getCurrentLocalDate() );
  const [ time, setTime ] = useState( '08:00' );
  const [ alarmCategory, setAlarmCategory ] = useState<string>( 'study' );
  const [ recurrence, setRecurrence ] = useState<ReminderRecurrence>( 'ONCE' );
  const [ customDays, setCustomDays ] = useState<number[]>( [ 1, 3, 5 ] );
  const [ sound, setSound ] = useState<NonNullable<LocalReminder['sound']>>( initialTone );
  const [ vibrate, setVibrate ] = useState( alarmVibrationEnabled );
  const [ snoozeMinutes, setSnoozeMinutes ] = useState( defaultSnoozeMinutes );
  const [ subjectId, setSubjectId ] = useState<string | null>( null );
  const [ linkedTaskId, setLinkedTaskId ] = useState<string | null>( null );
  const [ tasks, setTasks ] = useState<StudyTask[]>( [] );
  const [ subjectPickerOpen, setSubjectPickerOpen ] = useState( false );
  const [ saving, setSaving ] = useState( false );
  const [ nameError, setNameError ] = useState<string | null>( null );

  useEffect( () => {
    void loadSubjects( userId );
    void learningRepository.getTasks( userId ).then( ( rows ) => {
      setTasks( rows.filter( ( t ) => !t.completed_at ).slice( 0, 12 ) );
    } ).catch( () => { } );
    return () => {
      stopTonePreview();
    };
  }, [ loadSubjects, userId ] );

  useEffect( () => {
    if ( !id ) return;
    void listUserReminders( userId, { sourceType: 'alarm' } ).then( ( list ) => {
      const existing = list.find( ( r ) => r.id === id );
      if ( !existing ) return;
      setName( existing.title );
      const dt = new Date( existing.scheduled_at );
      if ( !Number.isNaN( dt.getTime() ) ) {
        setDate( `${ dt.getFullYear() }-${ String( dt.getMonth() + 1 ).padStart( 2, '0' ) }-${ String( dt.getDate() ).padStart( 2, '0' ) }` );
        setTime( `${ String( dt.getHours() ).padStart( 2, '0' ) }:${ String( dt.getMinutes() ).padStart( 2, '0' ) }` );
      }
      const parsed = parseRecurrenceRule( existing.recurrence_rule );
      setRecurrence( parsed.recurrence );
      if ( parsed.customDays.length > 0 ) setCustomDays( parsed.customDays );
      const resolvedExisting = existing.sound === 'silent'
        ? 'silent'
        : ( resolveNotificationSound( existing.sound, 'alarm' ).toneSpec?.id ?? 'morning_rise' );
      setSound( resolvedExisting );
      setVibrate( existing.vibrate !== 0 );
      setSnoozeMinutes( existing.snooze_minutes || 10 );
      if ( existing.source_id ) setLinkedTaskId( existing.source_id );
    } );
  }, [ id, userId ] );

  const selectedSubject = subjects.find( ( s ) => s.id === subjectId ) ?? null;

  const toggleCustomDay = ( dayIdx: number ) => {
    setCustomDays( ( prev ) =>
      prev.includes( dayIdx )
        ? prev.filter( ( d ) => d !== dayIdx )
        : [ ...prev, dayIdx ].sort( ( a, b ) => a - b )
    );
  };

  const handleSave = async () => {
    const clean = name.trim();
    if ( !clean ) {
      setNameError( 'Enter an alarm title.' );
      return;
    }
    if ( recurrence === 'CUSTOM_DAYS' && customDays.length === 0 ) {
      useToastStore.getState().show( 'Select at least one weekday.', 'warning' );
      return;
    }
    setNameError( null );
    setSaving( true );
    try {
      const granted = await requestStudyNotifications();
      const scheduledAt = new Date( `${ date }T${ time }:00` );
      if ( Number.isNaN( scheduledAt.getTime() ) ) {
        useToastStore.getState().show( 'Choose a valid date and time.', 'warning' );
        return;
      }
      const alarmId = id || `custom-alarm-${ Crypto.randomUUID() }`;
      const linkedTask = tasks.find( ( t ) => t.id === linkedTaskId );
      const categoryLabel = ALARM_CATEGORIES.find( ( c ) => c.id === alarmCategory )?.label ?? 'Study';
      const bodyParts = [
        selectedSubject ? selectedSubject.name : null,
        linkedTask ? linkedTask.title : null,
      ].filter( Boolean );

      await scheduleLocalReminder( {
        id: alarmId,
        userId,
        sourceType: 'alarm',
        sourceId: linkedTaskId,
        title: clean,
        body: bodyParts.length > 0 ? `${ categoryLabel } · ${ bodyParts.join( ' — ' ) }` : `${ categoryLabel } · Time for your scheduled block`,
        scheduledAt,
        recurrence,
        customDays,
        mode: 'alarm',
        sound,
        vibrate,
        snoozeMinutes,
        data: {
          kind: 'alarm',
          alarmCategory,
          subjectId,
          taskId: linkedTaskId,
          userId,
        },
      } );

      useToastStore.getState().show(
        granted ? 'Study alarm scheduled.' : 'Alarm saved locally. Enable device notifications for OS sound.',
        granted ? 'success' : 'warning'
      );
      router.back();
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Could not save study alarm.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const handleDelete = async () => {
    if ( !id ) return;
    setSaving( true );
    try {
      await deleteLocalReminder( id );
      useToastStore.getState().show( 'Study alarm deleted.', 'success' );
      router.back();
    } finally {
      setSaving( false );
    }
  };

  return (
    <FullScreenEditor
      title={id ? 'Edit Study Alarm' : 'New Study Alarm'}
      subtitle="Schedule a recurring or one-time offline study alarm with snooze"
      primaryLabel="Save"
      onBack={() => router.back()}
      onPrimaryAction={handleSave}
      saving={saving}
    >
      <TextInputField
        label="Alarm Name"
        value={name}
        onChangeText={( txt ) => {
          setName( txt );
          if ( nameError ) setNameError( null );
        }}
        placeholder="e.g. Morning Physics Sprint"
        errorText={nameError ?? undefined}
        maxLength={100}
      />

      <View style={styles.twoCol}>
        <View style={styles.col}>
          <DatePickerField
            label="Date"
            value={date}
            onChange={( next ) => setDate( next ?? getCurrentLocalDate() )}
            allowClear={false}
          />
        </View>
        <View style={styles.col}>
          <TimePickerField
            label="Time"
            value={time}
            onChange={( next ) => setTime( next ?? '08:00' )}
            allowClear={false}
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>ALARM CATEGORY</Text>
        <View style={styles.chipWrap}>
          {ALARM_CATEGORIES.map( ( cat ) => (
            <Chip
              key={cat.id}
              label={cat.label}
              selected={alarmCategory === cat.id}
              onPress={() => setAlarmCategory( cat.id )}
            />
          ) )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>REPEAT SCHEDULE</Text>
        <View style={styles.chipWrap}>
          {RECURRENCE_OPTIONS.map( ( opt ) => (
            <Chip
              key={opt.id}
              label={opt.label}
              selected={recurrence === opt.id}
              onPress={() => setRecurrence( opt.id )}
            />
          ) )}
        </View>
        {recurrence === 'CUSTOM_DAYS' && (
          <View style={[ styles.chipWrap, { marginTop: Spacing.xs } ]}>
            {WEEKDAY_LABELS.map( ( lbl, idx ) => (
              <Chip
                key={lbl}
                label={lbl}
                selected={customDays.includes( idx )}
                onPress={() => toggleCustomDay( idx )}
              />
            ) )}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>ALERT SOUND</Text>
          {sound !== 'silent' && (
            <TouchableOpacity
              onPress={() => {
                if ( vibrate ) Haptics.notificationAsync( Haptics.NotificationFeedbackType.Success ).catch( () => { } );
                void previewBundledTone( sound );
              }}
              accessibilityRole="button"
            >
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>Preview tone</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.chipWrap}>
          {ALARM_TONE_OPTIONS.map( ( opt ) => (
            <Chip
              key={opt.id}
              label={opt.label}
              selected={sound === opt.id}
              onPress={() => {
                setSound( opt.id );
                if ( opt.id !== 'silent' ) {
                  void previewBundledTone( opt.id );
                } else {
                  stopTonePreview();
                }
              }}
            />
          ) )}
        </View>
      </View>

      <View style={[ styles.switchRow, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}>
        <View style={styles.flexOne}>
          <Text style={{ color: colors.text, fontWeight: '600', fontSize: Typography.fontSize.sm }}>Vibrate on alert</Text>
          <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>Follows device DND and system volume</Text>
        </View>
        <Switch
          value={vibrate}
          onValueChange={setVibrate}
          trackColor={{ false: colors.border, true: colors.accent }}
        />
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>SNOOZE DURATION</Text>
        <View style={styles.chipWrap}>
          {SNOOZE_OPTIONS.map( ( mins ) => (
            <Chip
              key={mins}
              label={`${ mins } min`}
              selected={snoozeMinutes === mins}
              onPress={() => setSnoozeMinutes( mins )}
            />
          ) )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>ASSOCIATED SUBJECT (OPTIONAL)</Text>
        <TouchableOpacity
          onPress={() => setSubjectPickerOpen( true )}
          accessibilityRole="button"
          style={[ styles.selectorBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
        >
          <Text style={{ color: colors.text, fontSize: Typography.fontSize.sm }}>
            {selectedSubject ? `${ selectedSubject.icon || '📚' } ${ selectedSubject.name }` : 'Any subject'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      {tasks.length > 0 && (
        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>LINKED TASK (OPTIONAL)</Text>
          <View style={styles.chipWrap}>
            <Chip label="None" selected={linkedTaskId === null} onPress={() => setLinkedTaskId( null )} />
            {tasks.slice( 0, 5 ).map( ( t ) => (
              <Chip
                key={t.id}
                label={t.title}
                selected={linkedTaskId === t.id}
                onPress={() => setLinkedTaskId( t.id )}
              />
            ) )}
          </View>
        </View>
      )}

      {id ? (
        <Button
          title="Delete Alarm"
          variant="outline"
          onPress={() => void handleDelete()}
          disabled={saving}
          style={{ borderColor: colors.danger, marginTop: Spacing.sm }}
        />
      ) : null}

      <SubjectSelectorSheet
        visible={subjectPickerOpen}
        onClose={() => setSubjectPickerOpen( false )}
        subjects={subjects}
        selectedSubjectId={subjectId}
        onSelect={setSubjectId}
        allowNone
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  col: { flex: 1 },
  section: { gap: Spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flexOne: { flex: 1 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    minHeight: 46,
    paddingHorizontal: Spacing.md,
  },
} );
