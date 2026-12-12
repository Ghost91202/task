import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { DatePickerField } from '../../components/ui/DatePickerField';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { SubjectSelectorSheet } from '../../components/ui/SubjectSelectorSheet';
import { TextInputField } from '../../components/ui/TextInput';
import { TimePickerField } from '../../components/ui/TimePickerField';
import { useToastStore } from '../../components/ui/Toast';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { clearDraft, loadDraft, saveDraft } from '../../utils/draftStorage';
import {
  loadExamReminderConfig,
  saveExamReminderConfig,
  scheduleLearningReminder,
} from '../../utils/learningNotifications';
import type { ExamReminderIntervalKey } from '../../utils/reminderSchedule';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import { getCurrentLocalDate, toLocalDateKey } from '../../utils/dateUtils';
import type { StudyExam } from '../../types';

export default function ExamEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const todayKey = getCurrentLocalDate();

  const [ loadedExam, setLoadedExam ] = useState<StudyExam | null>( null );
  const [ title, setTitle ] = useState( '' );
  const [ subjectId, setSubjectId ] = useState<string | null>( null );
  const [ examDate, setExamDate ] = useState<string | null>( todayKey );
  const [ startTime, setStartTime ] = useState<string | null>( '09:00' );
  const [ endTime, setEndTime ] = useState<string | null>( null );
  const [ prepStartDate, setPrepStartDate ] = useState<string | null>( null );
  const [ reminderDate, setReminderDate ] = useState<string | null>( null );
  const [ reminderTime, setReminderTime ] = useState<string | null>( '09:00' );
  const [ reminderIntervals, setReminderIntervals ] = useState<ExamReminderIntervalKey[]>( [ '1d' ] );
  const [ syllabusDraft, setSyllabusDraft ] = useState( '' );
  const [ syllabusTopics, setSyllabusTopics ] = useState<string[]>( [] );
  const [ subjectPickerOpen, setSubjectPickerOpen ] = useState( false );
  const [ titleError, setTitleError ] = useState<string | null>( null );
  const [ dateError, setDateError ] = useState<string | null>( null );
  const [ timeError, setTimeError ] = useState<string | null>( null );
  const [ saving, setSaving ] = useState( false );
  const [ draftRestored, setDraftRestored ] = useState( false );

  useEffect( () => {
    if ( id ) return;
    let active = true;
    void loadDraft<{
      title?: string;
      subjectId?: string | null;
      examDate?: string | null;
      startTime?: string | null;
      endTime?: string | null;
      syllabusTopics?: string[];
    }>( 'exam', userId, 'new' ).then( ( draft ) => {
      if ( !active || !draft ) return;
      if ( draft.title || ( draft.syllabusTopics && draft.syllabusTopics.length > 0 ) ) {
        if ( draft.title ) setTitle( draft.title );
        if ( draft.subjectId !== undefined ) setSubjectId( draft.subjectId );
        if ( draft.examDate !== undefined ) setExamDate( draft.examDate );
        if ( draft.startTime !== undefined ) setStartTime( draft.startTime );
        if ( draft.endTime !== undefined ) setEndTime( draft.endTime );
        if ( Array.isArray( draft.syllabusTopics ) ) setSyllabusTopics( draft.syllabusTopics );
        setDraftRestored( true );
      }
    } );
    return () => { active = false; };
  }, [ id, userId ] );

  useEffect( () => {
    if ( id || ( !title.trim() && syllabusTopics.length === 0 ) ) return;
    const timer = setTimeout( () => {
      void saveDraft( 'exam', userId, 'new', {
        title,
        subjectId,
        examDate,
        startTime,
        endTime,
        syllabusTopics,
      } );
    }, 450 );
    return () => clearTimeout( timer );
  }, [ endTime, examDate, id, startTime, subjectId, syllabusTopics, title, userId ] );

  useEffect( () => {
    void loadSubjects( userId );
    if ( !id ) return;
    let active = true;
    void learningRepository.getExams( userId ).then( ( list ) => {
      if ( !active ) return;
      const found = list.find( ( e ) => e.id === id );
      if ( !found ) return;
      setLoadedExam( found );
      setTitle( found.title );
      setSubjectId( found.subject_id );
      setExamDate( found.exam_date.slice( 0, 10 ) );
      setStartTime( found.start_time ?? '09:00' );
      setEndTime( found.end_time ?? null );
      setPrepStartDate( found.prep_start_date?.slice( 0, 10 ) ?? null );
      if ( found.reminder_at ) {
        const localTime = new Date(found.reminder_at);
        if (!Number.isNaN(localTime.getTime())) {
          setReminderDate(toLocalDateKey(localTime));
          setReminderTime(String(localTime.getHours()).padStart(2,'0')+':'+String(localTime.getMinutes()).padStart(2,'0'));
        }
      }
      void loadExamReminderConfig( found.id ).then( ( cfg ) => setReminderIntervals( cfg.intervals ) );
    } );
    return () => {
      active = false;
    };
  }, [ id, loadSubjects, userId ] );

  const selectedSubject = useMemo(
    () => subjects.find( ( s ) => s.id === subjectId ) ?? null,
    [ subjects, subjectId ]
  );

  const isPastExam = Boolean( examDate && examDate < todayKey );

  const addTopicToDraft = () => {
    const clean = syllabusDraft.trim();
    if ( !clean ) return;
    if ( !syllabusTopics.includes( clean ) ) {
      setSyllabusTopics( ( prev ) => [ ...prev, clean ] );
    }
    setSyllabusDraft( '' );
  };

  const handleSave = async () => {
    if (saving || (id && !loadedExam)) return;
    let valid = true;
    if ( !title.trim() ) {
      setTitleError( 'Enter an exam title.' );
      valid = false;
    } else {
      setTitleError( null );
    }
    if ( !examDate || !/^\d{4}-\d{2}-\d{2}$/.test( examDate ) ) {
      setDateError( 'Select a valid exam date.' );
      valid = false;
    } else {
      setDateError( null );
    }
    if ( startTime && endTime && endTime <= startTime ) {
      setTimeError( 'End time must be after start time.' );
      valid = false;
    } else {
      setTimeError( null );
    }
    if ( !valid || !examDate ) return;

    const reminderAt = reminderDate
      ? new Date(`${ reminderDate }T${ reminderTime || '09:00' }:00`).toISOString()
      : null;

    setSaving( true );
    try {
      if ( loadedExam ) {
        await learningRepository.updateExam( userId, loadedExam.id, {
          title: title.trim(),
          subject_id: subjectId,
          exam_date: examDate,
          start_time: startTime,
          end_time: endTime,
          prep_start_date: prepStartDate,
          reminder_at: reminderAt,
        } );
        await saveExamReminderConfig( loadedExam.id, reminderIntervals, reminderAt );
        void scheduleLearningReminder( 'exam', loadedExam.id, userId, title.trim(), examDate, {
          startTime,
          subjectName: selectedSubject?.name ?? null,
        } );
        useToastStore.getState().show( 'Examination updated.', 'success' );
      } else {
        const created = await learningRepository.createExam(
          userId,
          title.trim(),
          examDate,
          subjectId,
          {
            start_time: startTime,
            end_time: endTime,
            prep_start_date: prepStartDate,
            reminder_at: reminderAt,
          }
        );
        for ( const topicTitle of syllabusTopics ) {
          await learningRepository.addExamTopic( userId, created.id, topicTitle );
        }
        await saveExamReminderConfig( created.id, reminderIntervals, reminderAt );
        void scheduleLearningReminder( 'exam', created.id, userId, title.trim(), examDate, {
          startTime,
          subjectName: selectedSubject?.name ?? null,
        } );
        useToastStore.getState().show( 'Examination scheduled.', 'success' );
      }
      await clearDraft( 'exam', userId, 'new' );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save examination.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  return (
    <FullScreenEditor
      title={loadedExam ? 'Edit Examination' : 'Schedule Examination'}
      subtitle={draftRestored ? 'Restored unsaved exam draft' : undefined}
      primaryLabel={loadedExam ? 'Save' : 'Create'}
      onBack={() => {
        if ( !id ) void clearDraft( 'exam', userId, 'new' );
        router.back();
      }}
      onPrimaryAction={handleSave}
      hasUnsavedChanges={Boolean( title.trim() ) && !loadedExam}
      saving={saving}
    >
      <TextInputField
        label="Examination Title"
        value={title}
        onChangeText={( txt ) => {
          setTitle( txt );
          if ( titleError ) setTitleError( null );
        }}
        placeholder="e.g. Organic Chemistry Midterm"
        errorText={titleError ?? undefined}
        maxLength={140}
      />

      <View style={styles.fieldGroup}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>SUBJECT</Text>
        <TouchableOpacity
          onPress={() => setSubjectPickerOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Select subject for examination"
          style={[
            styles.selectorBtn,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
          ]}
        >
          <Text style={[ styles.selectorText, { color: colors.text } ]}>
            {selectedSubject ? `${ selectedSubject.icon || '📚' } ${ selectedSubject.name }` : 'General / Optional'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <DatePickerField
        label="Examination Date"
        value={examDate}
        onChange={( next ) => {
          setExamDate( next );
          if ( dateError ) setDateError( null );
        }}
        allowClear={false}
        errorText={dateError}
        helperText={isPastExam ? 'Note: selected date is in the past.' : null}
      />

      <View style={styles.twoCol}>
        <View style={styles.col}>
          <TimePickerField
            label="Start Time"
            value={startTime}
            onChange={( next ) => {
              setStartTime( next );
              if ( timeError ) setTimeError( null );
            }}
          />
        </View>
        <View style={styles.col}>
          <TimePickerField
            label="End Time (optional)"
            value={endTime}
            onChange={( next ) => {
              setEndTime( next );
              if ( timeError ) setTimeError( null );
            }}
            errorText={timeError}
          />
        </View>
      </View>

      <DatePickerField
        label="Preparation Start Date (optional)"
        value={prepStartDate}
        onChange={setPrepStartDate}
        placeholder="Choose when revision starts"
      />

      <View style={styles.twoCol}>
        <View style={styles.col}>
          <DatePickerField
            label="Custom Reminder Date"
            value={reminderDate}
            onChange={setReminderDate}
            placeholder="Optional"
          />
        </View>
        <View style={styles.col}>
          <TimePickerField
            label="Reminder Time"
            value={reminderDate ? reminderTime : null}
            onChange={setReminderTime}
            placeholder="09:00 AM"
            allowClear={false}
          />
        </View>
      </View>

      <View style={styles.syllabusSection}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>COUNTDOWN REMINDERS</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
          {( [
            [ '30d', '30d before' ],
            [ '14d', '14d before' ],
            [ '7d', '7d before' ],
            [ '3d', '3d before' ],
            [ '1d', '1d before' ],
            [ '1h', '1h before' ],
          ] as [ ExamReminderIntervalKey, string ][] ).map( ( [ key, lbl ] ) => {
            const selected = reminderIntervals.includes( key );
            return (
              <Chip
                key={key}
                label={lbl}
                selected={selected}
                onPress={() =>
                  setReminderIntervals( ( prev ) =>
                    prev.includes( key )
                      ? prev.filter( ( item ) => item !== key )
                      : [ ...prev, key ]
                  )
                }
              />
            );
          } )}
        </View>
      </View>

      {!loadedExam && (
        <View style={styles.syllabusSection}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>SYLLABUS TOPICS (OPTIONAL)</Text>
          <View style={styles.topicInputRow}>
            <TextInputField
              value={syllabusDraft}
              onChangeText={setSyllabusDraft}
              placeholder="Add syllabus topic…"
              onSubmitEditing={addTopicToDraft}
              containerStyle={{ flex: 1 }}
            />
            <Button title="Add" size="md" variant="outline" onPress={addTopicToDraft} />
          </View>
          {syllabusTopics.map( ( topic, idx ) => (
            <View
              key={`${ topic }-${ idx }`}
              style={[ styles.topicChipRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
            >
              <Text style={[ styles.topicTitle, { color: colors.text } ]}>{topic}</Text>
              <TouchableOpacity
                onPress={() => setSyllabusTopics( ( prev ) => prev.filter( ( _, i ) => i !== idx ) )}
                accessibilityRole="button"
                accessibilityLabel={`Remove topic ${ topic }`}
                style={styles.removeBtn}
              >
                <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>
          ) )}
        </View>
      )}

      <SubjectSelectorSheet
        visible={subjectPickerOpen}
        onClose={() => setSubjectPickerOpen( false )}
        subjects={subjects}
        selectedSubjectId={subjectId}
        onSelect={setSubjectId}
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  fieldGroup: { gap: 6 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  selectorText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  twoCol: { flexDirection: 'row', gap: Spacing.sm },
  col: { flex: 1 },
  syllabusSection: { gap: Spacing.sm },
  topicInputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  topicChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  topicTitle: { flex: 1, fontSize: Typography.fontSize.sm },
  removeBtn: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
} );
