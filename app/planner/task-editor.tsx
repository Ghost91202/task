import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { DatePickerField } from '../../components/ui/DatePickerField';
import { DurationPickerField } from '../../components/ui/DurationPickerField';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { SubjectSelectorSheet } from '../../components/ui/SubjectSelectorSheet';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { clearDraft, loadDraft, saveDraft } from '../../utils/draftStorage';
import {
  loadTaskReminderConfig,
  saveTaskReminderConfig,
  scheduleLearningReminder,
} from '../../utils/learningNotifications';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyPlan, StudyPriority, StudyTask } from '../../types';

const PRIORITIES: { id: StudyPriority; label: string }[] = [
  { id: 1, label: 'P1 Urgent' },
  { id: 2, label: 'P2 High' },
  { id: 3, label: 'P3 Normal' },
  { id: 4, label: 'P4 Low' },
];

export default function TaskEditorScreen() {
  const { id, parentTaskId, planId: initialPlanId, subjectId: initialSubjectId } = useLocalSearchParams<{
    id?: string;
    parentTaskId?: string;
    planId?: string;
    subjectId?: string;
  }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const [ plans, setPlans ] = useState<StudyPlan[]>( [] );
  const [ loadedTask, setLoadedTask ] = useState<StudyTask | null>( null );
  const [ title, setTitle ] = useState( '' );
  const [ details, setDetails ] = useState( '' );
  const [ planId, setPlanId ] = useState<string | null>( initialPlanId || null );
  const [ subjectId, setSubjectId ] = useState<string | null>( initialSubjectId || null );
  const [ dueDate, setDueDate ] = useState<string | null>( null );
  const [ priority, setPriority ] = useState<StudyPriority>( 2 );
  const [ estimatedMinutes, setEstimatedMinutes ] = useState( 30 );
  const [ subjectPickerOpen, setSubjectPickerOpen ] = useState( false );
  const [ reminderOffsets, setReminderOffsets ] = useState<number[]>( [ 15 ] );
  const [ titleError, setTitleError ] = useState<string | null>( null );
  const [ saving, setSaving ] = useState( false );
  const [ draftRestored, setDraftRestored ] = useState( false );
  const [ showMoreOptions, setShowMoreOptions ] = useState( Boolean( id || initialPlanId ) );
  const draftRecordKey = id || 'new';

  useEffect( () => {
    if ( id ) return;
    let active = true;
    void loadDraft<{
      title?: string;
      details?: string;
      dueDate?: string | null;
      priority?: StudyPriority;
      estimatedMinutes?: number;
      subjectId?: string | null;
    }>( 'task', userId, 'new' ).then( ( draft ) => {
      if ( !active || !draft ) return;
      if ( draft.title || draft.details ) {
        if ( draft.title ) setTitle( draft.title );
        if ( draft.details ) setDetails( draft.details );
        if ( draft.dueDate !== undefined ) setDueDate( draft.dueDate );
        if ( draft.priority ) setPriority( draft.priority );
        if ( draft.estimatedMinutes ) setEstimatedMinutes( draft.estimatedMinutes );
        if ( draft.subjectId !== undefined ) setSubjectId( draft.subjectId );
        setDraftRestored( true );
      }
    } );
    return () => { active = false; };
  }, [ id, userId ] );

  useEffect( () => {
    if ( id || ( !title.trim() && !details.trim() ) ) return;
    const t = setTimeout( () => {
      void saveDraft( 'task', userId, 'new', {
        title,
        details,
        dueDate,
        priority,
        estimatedMinutes,
        subjectId,
      } );
    }, 450 );
    return () => clearTimeout( t );
  }, [ details, dueDate, estimatedMinutes, id, priority, subjectId, title, userId ] );

  useEffect( () => {
    void loadSubjects( userId );
    let active = true;
    void Promise.all( [
      learningRepository.getPlans( userId ),
      id ? learningRepository.getTasks( userId ) : Promise.resolve( [] as StudyTask[] ),
    ] ).then( ( [ loadedPlans, loadedTasks ] ) => {
      if ( !active ) return;
      setPlans( loadedPlans );
      if ( id ) {
        const found = loadedTasks.find( ( t ) => t.id === id );
        if ( found ) {
          setLoadedTask( found );
          setTitle( found.title );
          setDetails( found.details ?? '' );
          setPlanId( found.plan_id );
          setSubjectId( found.subject_id );
          setDueDate( found.due_at ? found.due_at.slice( 0, 10 ) : null );
          setPriority( found.priority );
          setEstimatedMinutes( found.estimated_minutes || 25 );
          void loadTaskReminderConfig( found.id ).then( ( cfg ) => setReminderOffsets( cfg.offsets ) );
        }
      }
    } );
    return () => {
      active = false;
    };
  }, [ id, loadSubjects, userId ] );

  const selectedSubject = useMemo(
    () => subjects.find( ( s ) => s.id === subjectId ) ?? null,
    [ subjects, subjectId ]
  );

  const handleSave = async () => {
    if ( !title.trim() ) {
      setTitleError( 'Enter a task title.' );
      return;
    }
    setTitleError( null );
    setSaving( true );
    try {
      if ( loadedTask ) {
        await learningRepository.updateTask( userId, loadedTask.id, {
          title: title.trim(),
          details: details.trim() || null,
          plan_id: planId,
          subject_id: subjectId,
          due_at: dueDate,
          priority,
          estimated_minutes: estimatedMinutes,
        } );
        await saveTaskReminderConfig( loadedTask.id, dueDate ? reminderOffsets : [] );
        void scheduleLearningReminder(
          'task',
          loadedTask.id,
          userId,
          title.trim(),
          dueDate,
          { subjectName: selectedSubject?.name ?? null }
        );
        useToastStore.getState().show( 'Study task updated.', 'success' );
      } else {
        const created = await learningRepository.createTask( userId, {
          title: title.trim(),
          details: details.trim() || undefined,
          planId,
          parentTaskId: parentTaskId || null,
          subjectId,
          dueAt: dueDate ? `${ dueDate }T23:59:59` : null,
          priority,
          estimatedMinutes,
        } );
        await saveTaskReminderConfig( created.id, dueDate ? reminderOffsets : [] );
        void scheduleLearningReminder(
          'task',
          created.id,
          userId,
          title.trim(),
          dueDate ? `${ dueDate }T09:00:00` : null,
          { subjectName: selectedSubject?.name ?? null }
        );
        useToastStore.getState().show( 'Study task added.', 'success' );
      }
      await clearDraft( 'task', userId, draftRecordKey );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save study task.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  return (
    <FullScreenEditor
      title={loadedTask ? 'Edit Task' : parentTaskId ? 'New Subtask' : 'New Task'}
      subtitle={draftRestored ? 'Restored unsaved task draft' : undefined}
      hideHeaderPrimaryAction
      onBack={() => {
        if ( !id ) void clearDraft( 'task', userId, 'new' );
        router.back();
      }}
      onPrimaryAction={handleSave}
      hasUnsavedChanges={Boolean( title.trim() ) && !loadedTask}
      saving={saving}
    >
      <TextInputField
        label="Task Title"
        value={title}
        onChangeText={( txt ) => {
          setTitle( txt );
          if ( titleError ) setTitleError( null );
        }}
        placeholder="e.g. Revise array problems"
        errorText={titleError ?? undefined}
        maxLength={180}
        autoFocus={!loadedTask}
      />

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>Subject</Text>
        <TouchableOpacity
          onPress={() => setSubjectPickerOpen( true )}
          accessibilityRole="button"
          style={[ styles.selectorBtn, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
        >
          <Text style={[ styles.selectorText, { color: colors.text } ]}>
            {selectedSubject ? `${ selectedSubject.icon || '📚' } ${ selectedSubject.name }` : 'General / Optional'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <DatePickerField
        label="Due Date"
        value={dueDate}
        onChange={setDueDate}
        placeholder="Today, Tomorrow, or pick a date"
      />

      <DurationPickerField
        label="Duration"
        minutes={estimatedMinutes}
        onChange={setEstimatedMinutes}
        presets={[ 15, 25, 45, 60, 90 ]}
        step={5}
        min={5}
        max={360}
      />

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>Priority</Text>
        <View style={styles.chipWrap}>
          {PRIORITIES.map( ( p ) => (
            <Chip
              key={p.id}
              label={p.label}
              selected={priority === p.id}
              onPress={() => setPriority( p.id )}
            />
          ) )}
        </View>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: showMoreOptions }}
        onPress={() => setShowMoreOptions( ( v ) => !v )}
        style={[
          styles.selectorBtn,
          { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
        ]}
      >
        <Text style={[ styles.selectorText, { color: colors.textSecondary } ]}>
          {showMoreOptions ? 'Hide extra options' : 'More options (notes, study plan, reminders)'}
        </Text>
        <Ionicons
          name={showMoreOptions ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textTertiary}
        />
      </TouchableOpacity>

      {showMoreOptions && (
        <View style={{ gap: Spacing.md }}>
          <TextInputField
            label="Notes (optional)"
            value={details}
            onChangeText={setDetails}
            placeholder="Pages, chapter references, or acceptance criteria…"
            multiline
            maxLength={1000}
          />

          {plans.length > 0 && (
            <View style={styles.section}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Study Plan</Text>
              <View style={styles.chipWrap}>
                <Chip label="None" selected={planId === null} onPress={() => setPlanId( null )} />
                {plans.map( ( p ) => (
                  <Chip
                    key={p.id}
                    label={p.title}
                    selected={planId === p.id}
                    onPress={() => setPlanId( p.id )}
                  />
                ) )}
              </View>
            </View>
          )}

          {dueDate ? (
            <View style={styles.section}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>Reminders</Text>
              <View style={styles.chipWrap}>
                {( [
                  [ 0, 'At time' ],
                  [ 5, '5m before' ],
                  [ 10, '10m before' ],
                  [ 15, '15m before' ],
                  [ 30, '30m before' ],
                  [ 60, '1h before' ],
                  [ 1440, '1d before' ],
                ] as [ number, string ][] ).map( ( [ offset, lbl ] ) => {
                  const selected = reminderOffsets.includes( offset );
                  return (
                    <Chip
                      key={offset}
                      label={lbl}
                      selected={selected}
                      onPress={() =>
                        setReminderOffsets( ( prev ) =>
                          prev.includes( offset )
                            ? prev.filter( ( m ) => m !== offset )
                            : [ ...prev, offset ]
                        )
                      }
                    />
                  );
                } )}
              </View>
            </View>
          ) : null}
        </View>
      )}

      <Button
        title={loadedTask ? 'Save changes' : 'Create task'}
        icon={<Ionicons name={loadedTask ? 'checkmark' : 'add'} size={18} color={colors.onAccent} />}
        onPress={() => void handleSave()}
        loading={saving}
        size="lg"
        style={{ width: '100%', marginTop: Spacing.sm }}
      />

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
  section: { gap: 6 },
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
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
} );
