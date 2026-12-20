import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { TextInputField } from '../ui/TextInput';
import { useToastStore } from '../ui/Toast';
import { learningRepository } from '../../repositories/learningRepository';
import { plannerRepository } from '../../repositories/plannerRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { useStudyStore } from '../../stores/studyStore';
import { getCurrentLocalDate, toLocalDateKey } from '../../utils/dateUtils';
import { parseNaturalLanguageTask } from '../../utils/naturalLanguageTask';
import { BUILTIN_STUDY_TEMPLATES, getCustomTemplates, saveCustomTemplate, type StudyTemplate } from '../../constants/studyTemplates';
import { trackQualityEvent } from '../../utils/observability';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Subject } from '../../types';

type CaptureMode = 'task' | 'reminder' | 'note' | 'journal' | 'flashcard' | 'goal' | 'template';

const CAPTURE_MODES: { id: CaptureMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'task', label: 'Task', icon: 'checkbox-outline' },
  { id: 'reminder', label: 'Reminder', icon: 'alarm-outline' },
  { id: 'note', label: 'Note', icon: 'document-text-outline' },
  { id: 'journal', label: 'Journal', icon: 'book-outline' },
  { id: 'flashcard', label: 'Card', icon: 'albums-outline' },
  { id: 'goal', label: 'Goal', icon: 'flag-outline' },
  { id: 'template', label: 'Templates', icon: 'sparkles-outline' },
];

interface QuickCaptureSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
  subjects: Subject[];
  onCaptured?: () => void;
}

export const QuickCaptureSheet: React.FC<QuickCaptureSheetProps> = ( {
  visible,
  onClose,
  userId,
  subjects,
  onCaptured,
} ) => {
  const router = useRouter();
  const { colors } = useSettingsStore();

  const [ mode, setMode ] = useState<CaptureMode>( 'task' );
  const [ input, setInput ] = useState( '' );
  const [ secondaryInput, setSecondaryInput ] = useState( '' );
  const [ manualDate, setManualDate ] = useState<string | null>( null );
  const [ manualDuration, setManualDuration ] = useState<number | null>( null );
  const [ manualSubjectId, setManualSubjectId ] = useState<string | null>( null );
  const [ saving, setSaving ] = useState( false );

  // Smart templates state
  const [ customTemplates, setCustomTemplates ] = useState<StudyTemplate[]>( [] );
  const [ previewTemplate, setPreviewTemplate ] = useState<StudyTemplate | null>( null );
  const [ newTemplateName, setNewTemplateName ] = useState( '' );

  useEffect( () => {
    if ( !visible ) return;
    void getCustomTemplates( userId ).then( setCustomTemplates ).catch( () => {} );
  }, [ userId, visible ] );

  const parsedTask = useMemo(
    () => ( mode === 'task' || mode === 'reminder' ? parseNaturalLanguageTask( input, subjects ) : null ),
    [ input, mode, subjects ]
  );

  const effectiveDate = manualDate ?? parsedTask?.dueDate ?? ( mode === 'reminder' ? getCurrentLocalDate() : null );
  const effectiveDuration = manualDuration ?? parsedTask?.durationMinutes ?? 30;
  const effectiveSubjectId = manualSubjectId ?? parsedTask?.subjectId ?? null;
  const effectiveSubjectName = subjects.find( ( s ) => s.id === effectiveSubjectId )?.name ?? null;

  const resetForm = () => {
    setInput( '' );
    setSecondaryInput( '' );
    setManualDate( null );
    setManualDuration( null );
    setManualSubjectId( null );
    setPreviewTemplate( null );
  };

  const handleSaveCapture = async () => {
    const trimmed = input.trim();
    if ( !trimmed ) {
      useToastStore.getState().show( 'Enter something to capture first.', 'warning' );
      return;
    }

    setSaving( true );
    try {
      if ( mode === 'task' || mode === 'reminder' ) {
        const title = parsedTask?.title || trimmed;
        const dueTime = parsedTask?.dueTime ?? ( mode === 'reminder' ? '09:00' : '23:59' );
        const dueIso = effectiveDate ? `${ effectiveDate }T${ dueTime }:00` : null;
        await learningRepository.createTask( userId, {
          title,
          details: mode === 'reminder' ? 'Quick reminder' : undefined,
          subjectId: effectiveSubjectId,
          dueAt: dueIso,
          priority: mode === 'reminder' ? 1 : 2,
          estimatedMinutes: effectiveDuration,
          recurrenceRule: parsedTask?.recurrenceRule ?? null,
        } );
        trackQualityEvent( 'task_created', 'quick_capture' );
        void useStudyStore.getState().refreshDashboard( userId );
        useToastStore.getState().show(
          mode === 'reminder' ? 'Reminder scheduled locally.' : 'Task saved locally.',
          'success'
        );
      } else if ( mode === 'note' || mode === 'journal' ) {
        await learningRepository.saveNote( userId, {
          title: trimmed.slice( 0, 80 ),
          content: secondaryInput.trim() || trimmed,
          subjectId: effectiveSubjectId,
          mood: mode === 'journal' ? 'calm' : null,
          tags: mode === 'journal' ? [ 'journal-draft' ] : [ 'study-note' ],
        } );
        useToastStore.getState().show(
          mode === 'journal' ? 'Journal draft saved.' : 'Study note saved.',
          'success'
        );
      } else if ( mode === 'flashcard' ) {
        const answer = secondaryInput.trim();
        if ( !answer ) {
          useToastStore.getState().show( 'Add the back/answer for your flashcard.', 'warning' );
          setSaving( false );
          return;
        }
        await learningRepository.createFlashcard( userId, {
          question: trimmed,
          answer,
          topic: effectiveSubjectName ?? 'Quick capture',
          subjectId: effectiveSubjectId,
        } );
        useToastStore.getState().show( 'Flashcard added to review queue.', 'success' );
      } else if ( mode === 'goal' ) {
        const year = new Date().getFullYear();
        const month = String( new Date().getMonth() + 1 ).padStart( 2, '0' );
        await plannerRepository.createGoal( userId, {
          level: 'monthly',
          title: trimmed,
          periodKey: `${ year }-${ month }`,
          subjectId: effectiveSubjectId,
          targetMinutes: Math.max( 60, effectiveDuration ),
        } );
        useToastStore.getState().show( 'Monthly study goal added.', 'success' );
      }

      resetForm();
      onCaptured?.();
      onClose();
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Unable to save capture.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const handleApplyTemplate = async ( tpl: StudyTemplate ) => {
    setSaving( true );
    try {
      const existingTasks = await learningRepository.getTasks( userId );
      const existingKeys = new Set(
        existingTasks
          .filter( ( t ) => !t.completed_at )
          .map( ( t ) => `${ t.title.trim().toLowerCase() }|${ t.due_at?.slice( 0, 10 ) ?? '' }` )
      );
      const plan = await learningRepository.createPlan( userId, tpl.name, tpl.description );
      const baseDate = new Date();
      let createdCount = 0;
      let skippedCount = 0;

      for ( const item of tpl.tasks ) {
        const due = new Date( baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + item.dayOffset );
        const dateStr = toLocalDateKey( due );
        const dedupeKey = `${ item.title.trim().toLowerCase() }|${ dateStr }`;
        if ( existingKeys.has( dedupeKey ) ) {
          skippedCount++;
          continue;
        }
        existingKeys.add( dedupeKey );
        await learningRepository.createTask( userId, {
          title: item.title,
          details: item.details,
          planId: plan.id,
          dueAt: `${ dateStr }T18:00:00`,
          priority: item.priority,
          estimatedMinutes: item.estimatedMinutes,
        } );
        createdCount++;
      }

      void useStudyStore.getState().refreshDashboard( userId );
      useToastStore.getState().show(
        skippedCount > 0
          ? `Added ${ createdCount } tasks (${ skippedCount } duplicates skipped).`
          : `Applied "${ tpl.name }" (${ createdCount } tasks).`,
        'success'
      );
      resetForm();
      onCaptured?.();
      onClose();
    } catch ( err ) {
      useToastStore.getState().show(
        err instanceof Error ? err.message : 'Could not apply template.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const handleSaveAsPersonalTemplate = async () => {
    const cleanName = newTemplateName.trim();
    if ( !cleanName || !previewTemplate ) return;
    const saved = await saveCustomTemplate( userId, {
      ...previewTemplate,
      id: `custom-${ Date.now() }`,
      name: cleanName,
      isCustom: true,
    } );
    setCustomTemplates( saved );
    setNewTemplateName( '' );
    useToastStore.getState().show( `Saved template "${ cleanName }".`, 'success' );
  };

  const allTemplates = [ ...customTemplates, ...BUILTIN_STUDY_TEMPLATES ];

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Quick Capture">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeRow}>
        {CAPTURE_MODES.map( ( m ) => (
          <Chip
            key={m.id}
            label={m.label}
            selected={mode === m.id}
            onPress={() => {
              setMode( m.id );
              setPreviewTemplate( null );
            }}
            icon={
              <Ionicons
                name={m.icon}
                size={14}
                color={mode === m.id ? colors.onAccent : colors.textSecondary}
              />
            }
          />
        ) )}
      </ScrollView>

      {mode === 'template' ? (
        <View style={styles.section}>
          {previewTemplate ? (
            <View style={styles.section}>
              <View style={styles.previewHeader}>
                <TouchableOpacity
                  onPress={() => setPreviewTemplate( null )}
                  style={styles.backBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Back to template list"
                >
                  <Ionicons name="chevron-back" size={18} color={colors.accent} />
                  <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
                    All templates
                  </Text>
                </TouchableOpacity>
                <Text style={[ styles.previewTitle, { color: colors.text } ]}>{previewTemplate.name}</Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                {previewTemplate.description}
              </Text>
              {previewTemplate.tasks.map( ( t, idx ) => (
                <View
                  key={`${ t.title }-${ idx }`}
                  style={[ styles.tplTaskRow, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Text style={[ styles.tplTaskTitle, { color: colors.text } ]} numberOfLines={1}>
                    {t.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                    Day {t.dayOffset + 1} · {t.estimatedMinutes}m
                  </Text>
                </View>
              ) )}
              <View style={styles.saveTplRow}>
                <View style={{ flex: 1 }}>
                  <TextInputField
                    value={newTemplateName}
                    onChangeText={setNewTemplateName}
                    placeholder="Save copy as personal template…"
                  />
                </View>
                <Button
                  title="Save"
                  size="sm"
                  variant="outline"
                  disabled={!newTemplateName.trim()}
                  onPress={() => void handleSaveAsPersonalTemplate()}
                />
              </View>
              <Button
                title={`Apply template (${ previewTemplate.tasks.length } tasks)`}
                onPress={() => void handleApplyTemplate( previewTemplate )}
                loading={saving}
              />
            </View>
          ) : (
            allTemplates.map( ( tpl ) => (
              <TouchableOpacity
                key={tpl.id}
                onPress={() => setPreviewTemplate( tpl )}
                accessibilityRole="button"
                style={[ styles.tplCard, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.tplName, { color: colors.text } ]}>
                    {tpl.name}{tpl.isCustom ? ' · Personal' : ''}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }} numberOfLines={2}>
                    {tpl.description}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
              </TouchableOpacity>
            ) )
          )}
        </View>
      ) : (
        <View style={styles.section}>
          <TextInputField
            label={
              mode === 'task'
                ? 'Task (try "Study maths tomorrow at 7 PM")'
                : mode === 'reminder'
                  ? 'Reminder'
                  : mode === 'flashcard'
                    ? 'Front / Question'
                    : mode === 'goal'
                      ? 'Monthly study goal'
                      : 'Title or quick thought'
            }
            value={input}
            onChangeText={setInput}
            autoFocus={visible}
            placeholder={
              mode === 'task'
                ? 'Revise React Native on Monday for 45 minutes'
                : mode === 'flashcard'
                  ? 'What is the time complexity of binary search?'
                  : 'Capture immediately…'
            }
            onClear={() => setInput( '' )}
          />

          {( mode === 'task' || mode === 'reminder' ) && parsedTask && input.trim().length > 0 && (
            <View style={[ styles.parseBox, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
              <Text style={[ styles.parseHeading, { color: colors.textSecondary } ]}>
                INTERPRETED DETAILS (TAP TO ADJUST)
              </Text>
              <View style={styles.chipWrap}>
                <Chip
                  label={effectiveDate ? `Date: ${ effectiveDate }` : 'No date'}
                  selected={Boolean( effectiveDate )}
                  onPress={() => setManualDate( effectiveDate ? '' : getCurrentLocalDate() )}
                />
                {parsedTask.dueTime ? (
                  <Chip label={`Time: ${ parsedTask.dueTime }`} selected onPress={() => {}} />
                ) : null}
                <Chip
                  label={`${ effectiveDuration } min`}
                  selected
                  onPress={() => setManualDuration( effectiveDuration >= 60 ? 25 : effectiveDuration + 15 )}
                />
                {parsedTask.recurrenceRule ? (
                  <Chip label={`Repeats: ${ parsedTask.recurrenceRule.toLowerCase() }`} selected onPress={() => {}} />
                ) : null}
                {effectiveSubjectName ? (
                  <Chip
                    label={`Subject: ${ effectiveSubjectName }`}
                    selected
                    onPress={() => setManualSubjectId( null )}
                  />
                ) : null}
              </View>
            </View>
          )}

          {( mode === 'note' || mode === 'journal' || mode === 'flashcard' ) && (
            <TextInputField
              label={mode === 'flashcard' ? 'Back / Answer' : 'Details'}
              value={secondaryInput}
              onChangeText={setSecondaryInput}
              placeholder={mode === 'flashcard' ? 'O(log n)' : 'Optional thoughts or details…'}
              multiline
            />
          )}

          {subjects.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeRow}>
              <Chip label="General" selected={effectiveSubjectId === null} onPress={() => setManualSubjectId( null )} />
              {subjects.slice( 0, 6 ).map( ( s ) => (
                <Chip
                  key={s.id}
                  label={s.name}
                  selected={effectiveSubjectId === s.id}
                  onPress={() => setManualSubjectId( s.id )}
                />
              ) )}
            </ScrollView>
          )}

          <View style={styles.actionsRow}>
            <Button
              title={mode === 'task' ? 'Save task' : mode === 'flashcard' ? 'Save card' : 'Save now'}
              onPress={() => void handleSaveCapture()}
              loading={saving}
              style={{ flex: 1 }}
            />
            {( mode === 'task' || mode === 'journal' ) && (
              <Button
                title="Full editor"
                variant="outline"
                onPress={() => {
                  onClose();
                  router.push( ( mode === 'journal' ? '/journal/editor' : '/planner/task-editor' ) as never );
                }}
              />
            )}
          </View>
        </View>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  modeRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    paddingBottom: Spacing.sm,
  },
  section: {
    gap: Spacing.md,
  },
  parseBox: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  parseHeading: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  tplCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: TouchTarget.minimum,
  },
  tplName: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: 2,
  },
  previewHeader: {
    gap: 4,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    alignSelf: 'flex-start',
  },
  previewTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  tplTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  tplTaskTitle: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  saveTplRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
  },
} );
