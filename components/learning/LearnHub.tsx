import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { SyncStatusPill } from '../ui/SyncStatusPill';
import { learningRepository } from '../../repositories/learningRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { isUuid } from '../../utils/idUtils';
import { calculateSM2, calculateMastery, type SM2Rating } from '../../utils/spacedRepetition';
import type {
  ExamTopic,
  Flashcard,
  FocusSession,
  LearningNote,
  StudyExam,
  StudyPlan,
  StudyPriority,
  StudyTask,
  Subject,
} from '../../types';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type LearnSection = 'subjects' | 'planner' | 'cards' | 'exams' | 'journal';
type PlannerCalendarView = 'day' | 'week' | 'month';
type FormKind = 'plan' | 'task' | 'card' | 'exam' | 'note';

interface LearnHubProps {
  userId: string;
  subjects: Subject[];
  onManageSubjects: () => void;
}

interface StudyCoachTask {
  day: number;
  title: string;
  details: string;
  estimated_minutes: number;
  priority: StudyPriority;
}

interface StudyCoachResponse {
  plan_title: string;
  tasks: StudyCoachTask[];
}

const SECTIONS: { id: LearnSection; label: string }[] = [
  { id: 'subjects', label: 'Subjects' },
  { id: 'planner', label: 'Planner' },
  { id: 'cards', label: 'Flashcards' },
  { id: 'exams', label: 'Exams' },
  { id: 'journal', label: 'Journal' },
];

function isValidDateOnly( value: string ): boolean {
  if ( !/^\d{4}-\d{2}-\d{2}$/.test( value ) ) return false;
  const [ year, month, day ] = value.split( '-' ).map( Number );
  const date = new Date( Date.UTC( year, month - 1, day ) );
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function dateKey( date: Date ): string {
  const year = date.getFullYear();
  const month = String( date.getMonth() + 1 ).padStart( 2, '0' );
  const day = String( date.getDate() ).padStart( 2, '0' );
  return `${ year }-${ month }-${ day }`;
}

function startOfWeek( date: Date ): Date {
  const start = new Date( date.getFullYear(), date.getMonth(), date.getDate() );
  start.setDate( start.getDate() - ( ( start.getDay() + 6 ) % 7 ) );
  return start;
}

function taskDueOn( task: StudyTask, date: Date ): boolean {
  return Boolean( task.due_at && dateKey( new Date( task.due_at ) ) === dateKey( date ) );
}

function monthCalendarDates( month: Date ): Date[] {
  const firstDay = new Date( month.getFullYear(), month.getMonth(), 1 );
  const gridStart = startOfWeek( firstDay );
  const lastDay = new Date( month.getFullYear(), month.getMonth() + 1, 0 );
  const gridEnd = startOfWeek( lastDay );
  gridEnd.setDate( gridEnd.getDate() + 6 );
  const dates: Date[] = [];
  for ( const date = new Date( gridStart ); date <= gridEnd; date.setDate( date.getDate() + 1 ) ) {
    dates.push( new Date( date ) );
  }
  return dates;
}

function isStudyCoachResponse( value: unknown ): value is StudyCoachResponse {
  if ( typeof value !== 'object' || value === null || !( 'plan_title' in value ) || !( 'tasks' in value ) ) {
    return false;
  }
  return typeof value.plan_title === 'string' &&
    value.plan_title.trim().length > 0 &&
    Array.isArray( value.tasks ) &&
    value.tasks.length > 0 &&
    value.tasks.every( ( task: unknown ) =>
      typeof task === 'object' &&
      task !== null &&
      'day' in task &&
      typeof task.day === 'number' &&
      Number.isInteger( task.day ) &&
      'title' in task &&
      typeof task.title === 'string' &&
      task.title.trim().length > 0 &&
      'details' in task &&
      typeof task.details === 'string' &&
      'estimated_minutes' in task &&
      typeof task.estimated_minutes === 'number' &&
      Number.isInteger( task.estimated_minutes ) &&
      task.estimated_minutes >= 1 &&
      task.estimated_minutes <= 360 &&
      'priority' in task &&
      typeof task.priority === 'number' &&
      Number.isInteger( task.priority ) &&
      task.priority >= 1 &&
      task.priority <= 4
    );
}

export function LearnHub( { userId, subjects, onManageSubjects }: LearnHubProps ) {
  const { colors } = useSettingsStore();
  const [ section, setSection ] = useState<LearnSection>( 'subjects' );
  const [ form, setForm ] = useState<FormKind | null>( null );
  const [ plans, setPlans ] = useState<StudyPlan[]>( [] );
  const [ tasks, setTasks ] = useState<StudyTask[]>( [] );
  const [ focusSessions, setFocusSessions ] = useState<FocusSession[]>( [] );
  const [ exams, setExams ] = useState<StudyExam[]>( [] );
  const [ topics, setTopics ] = useState<Record<string, ExamTopic[]>>( {} );
  const [ cards, setCards ] = useState<Flashcard[]>( [] );
  const [ notes, setNotes ] = useState<LearningNote[]>( [] );
  const [ error, setError ] = useState<string | null>( null );
  const [ busy, setBusy ] = useState( false );
  const [ currentTime, setCurrentTime ] = useState( () => Date.now() );
  const [ revealedCardId, setRevealedCardId ] = useState<string | null>( null );
  const [ topicDrafts, setTopicDrafts ] = useState<Record<string, string>>( {} );
  const [ title, setTitle ] = useState( '' );
  const [ details, setDetails ] = useState( '' );
  const [ dueDate, setDueDate ] = useState( '' );
  const [ estimatedMinutes, setEstimatedMinutes ] = useState( '25' );
  const [ priority, setPriority ] = useState<StudyPriority>( 2 );
  const [ selectedSubjectId, setSelectedSubjectId ] = useState<string | null>( null );
  const [ selectedPlanId, setSelectedPlanId ] = useState<string | null>( null );
  const [ reviewNoteId, setReviewNoteId ] = useState<string | null>( null );
  const [ aiObjective, setAiObjective ] = useState( '' );
  const [ aiDays, setAiDays ] = useState( '7' );
  const [ editingTaskId, setEditingTaskId ] = useState<string | null>( null );
  const [ selectedParentTaskId, setSelectedParentTaskId ] = useState<string | null>( null );
  const [ selectedAgendaDate, setSelectedAgendaDate ] = useState( () => dateKey( new Date() ) );
  const [ calendarView, setCalendarView ] = useState<PlannerCalendarView>( 'week' );
  const [ calendarMonth, setCalendarMonth ] = useState( () => new Date( new Date().getFullYear(), new Date().getMonth(), 1 ) );
  const [ subjectFilterId, setSubjectFilterId ] = useState<string | null>( null );
  const [ priorityFilter, setPriorityFilter ] = useState<StudyPriority | null>( null );
  const [ reschedulingTaskId, setReschedulingTaskId ] = useState<string | null>( null );
  const [ editingCardId, setEditingCardId ] = useState<string | null>( null );

  const loadData = useCallback( async () => {
    try {
      setError( null );
      setCurrentTime( Date.now() );
      const [ nextPlans, nextTasks, nextExams, nextCards, nextNotes, nextSessions ] = await Promise.all( [
        learningRepository.getPlans( userId ),
        learningRepository.getTasks( userId ),
        learningRepository.getExams( userId ),
        learningRepository.getFlashcards( userId ),
        learningRepository.getNotes( userId ),
        sessionRepository.getAll( userId ),
      ] );
      setPlans( nextPlans );
      setTasks( nextTasks );
      setExams( nextExams );
      setCards( nextCards );
      setNotes( nextNotes );
      setFocusSessions( nextSessions.filter( ( session ) => session.status === 'completed' ) );
      const topicEntries = await Promise.all(
        nextExams.map( async ( exam ) => [
          exam.id,
          await learningRepository.getExamTopics( userId, exam.id ),
        ] as const )
      );
      setTopics( Object.fromEntries( topicEntries ) );
    } catch ( loadError ) {
      console.error( '[Learn] Could not load local study data:', loadError );
      setError( loadError instanceof Error ? loadError.message : 'Unable to load study data.' );
    }
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      void loadData();
    }, [ loadData ] )
  );

  const resetForm = () => {
    setForm( null );
    setTitle( '' );
    setDetails( '' );
    setDueDate( '' );
    setEstimatedMinutes( '25' );
    setPriority( 2 );
    setSelectedSubjectId( null );
    setSelectedPlanId( null );
    setReviewNoteId( null );
    setEditingTaskId( null );
    setSelectedParentTaskId( null );
    setEditingCardId( null );
  };

  const openForm = ( kind: FormKind ) => {
    resetForm();
    setForm( kind );
  };

  const handleSave = async () => {
    if ( !form ) return;
    if ( !title.trim() ) {
      Alert.alert( 'Title required', 'Enter a title before saving.' );
      return;
    }
    const titleLimit = form === 'task' ? 200 : form === 'card' ? 5000 : 160;
    if ( title.trim().length > titleLimit ) {
      Alert.alert( 'Title too long', `Keep this field under ${ titleLimit } characters.` );
      return;
    }
    setBusy( true );
    try {
      if ( form === 'plan' ) {
        await learningRepository.createPlan( userId, title, details );
      } else if ( form === 'task' ) {
        const minutes = Number( estimatedMinutes );
        if ( !Number.isInteger( minutes ) || minutes < 1 || minutes > 1440 ) {
          Alert.alert( 'Invalid duration', 'Estimated time must be between 1 and 1440 minutes.' );
          return;
        }
        let dueAt: string | null = null;
        if ( dueDate.trim() ) {
          if ( !isValidDateOnly( dueDate.trim() ) ) {
            Alert.alert( 'Invalid due date', 'Use the YYYY-MM-DD format.' );
            return;
          }
          dueAt = new Date( `${ dueDate.trim() }T23:59:59` ).toISOString();
        }
        const taskInput = {
          title,
          details,
          dueAt,
          priority,
          estimatedMinutes: minutes,
          subjectId: selectedSubjectId,
          planId: selectedPlanId,
          parentTaskId: selectedParentTaskId,
        };
        if ( editingTaskId ) {
          await learningRepository.updateTask( userId, editingTaskId, {
            title: taskInput.title,
            details: taskInput.details || null,
            due_at: taskInput.dueAt,
            priority: taskInput.priority,
            estimated_minutes: taskInput.estimatedMinutes,
            subject_id: taskInput.subjectId,
            plan_id: taskInput.planId,
          } );
        } else {
          await learningRepository.createTask( userId, taskInput );
        }
      } else if ( form === 'card' ) {
        if ( !details.trim() ) {
          Alert.alert( 'Answer required', 'Enter the answer for this card.' );
          return;
        }
        if ( details.trim().length > 10000 ) {
          Alert.alert( 'Answer too long', 'Keep flashcard answers under 10,000 characters.' );
          return;
        }
        if ( editingCardId ) {
          await learningRepository.updateFlashcard( userId, editingCardId, {
            question: title,
            answer: details,
            topic: dueDate,
            subjectId: selectedSubjectId,
          } );
        } else {
          await learningRepository.createFlashcard( userId, {
            question: title,
            answer: details,
            topic: dueDate,
            subjectId: selectedSubjectId,
          } );
        }
      } else if ( form === 'exam' ) {
        if ( !isValidDateOnly( dueDate.trim() ) ) {
          Alert.alert( 'Exam date required', 'Use the YYYY-MM-DD format.' );
          return;
        }
        await learningRepository.createExam( userId, title, dueDate.trim(), selectedSubjectId );
      } else {
        if ( !details.trim() ) {
          Alert.alert( 'Note required', 'Add some learning notes before saving.' );
          return;
        }
        if ( details.trim().length > 30000 ) {
          Alert.alert( 'Note too long', 'Keep journal notes under 30,000 characters.' );
          return;
        }
        await learningRepository.saveNote( userId, {
          id: reviewNoteId ?? undefined,
          title,
          content: details,
          subjectId: selectedSubjectId,
        } );
      }
      resetForm();
      await loadData();
    } catch ( saveError ) {
      console.error( '[Learn] Could not save study item:', saveError );
      Alert.alert( 'Save failed', saveError instanceof Error ? saveError.message : 'Unable to save this item.' );
    } finally {
      setBusy( false );
    }
  };

  const generateStudyPlan = async () => {
    const days = Number( aiDays );
    if ( !isSupabaseConfigured || !isUuid( userId ) ) {
      Alert.alert( 'Sign in required', 'Sign in with a connected account to use Study Coach.' );
      return;
    }
    if ( aiObjective.trim().length < 5 || aiObjective.trim().length > 1000 ) {
      Alert.alert( 'Objective required', 'Describe what you want to learn (5–1000 characters).' );
      return;
    }
    if ( !Number.isInteger( days ) || days < 1 || days > 30 ) {
      Alert.alert( 'Invalid duration', 'Choose a duration between 1 and 30 days.' );
      return;
    }

    setBusy( true );
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<unknown>( 'study-coach', {
        body: { objective: aiObjective.trim(), days },
      } );
      if ( invokeError ) throw invokeError;
      if ( !isStudyCoachResponse( data ) || data.tasks.length > days * 2 || data.tasks.some( ( task ) => task.day > days ) ) {
        throw new Error( 'Study Coach returned an invalid roadmap.' );
      }

      const plan = await learningRepository.createPlan( userId, data.plan_title, aiObjective.trim() );
      for ( const task of data.tasks ) {
        const dueDate = new Date();
        dueDate.setDate( dueDate.getDate() + task.day - 1 );
        dueDate.setHours( 23, 59, 59, 999 );
        await learningRepository.createTask( userId, {
          title: task.title,
          details: task.details,
          dueAt: dueDate.toISOString(),
          priority: task.priority,
          estimatedMinutes: task.estimated_minutes,
          planId: plan.id,
        } );
      }
      setAiObjective( '' );
      await loadData();
      Alert.alert( 'Plan created', `${ plan.title } and ${ data.tasks.length } tasks were added to your planner.` );
    } catch ( generationError ) {
      console.error( '[Learn] Study Coach request failed:', generationError );
      Alert.alert(
        'Could not create plan',
        generationError instanceof Error ? generationError.message : 'Study Coach is unavailable. Try again later.'
      );
    } finally {
      setBusy( false );
    }
  };

  const reviewQueue = useMemo(
    () => cards.filter( ( card ) => new Date( card.due_at ).getTime() <= currentTime ),
    [ cards, currentTime ]
  );
  const nextTask = tasks.find( ( task ) => !task.completed_at );
  const agendaDates = useMemo( () => {
    const selectedDate = new Date( `${ selectedAgendaDate }T12:00:00` );
    const first = calendarView === 'day' ? selectedDate :
      calendarView === 'week' ? startOfWeek( selectedDate ) :
        new Date( calendarMonth.getFullYear(), calendarMonth.getMonth(), 1 );
    const count = calendarView === 'day' ? 1 : calendarView === 'week' ? 7 :
      new Date( calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0 ).getDate();
    return Array.from( { length: count }, ( _, index ) => {
      const date = new Date( first );
      date.setDate( date.getDate() + index );
      return date;
    } );
  }, [ calendarMonth, calendarView, selectedAgendaDate ] );
  const monthGridDates = useMemo( () => monthCalendarDates( calendarMonth ), [ calendarMonth ] );
  const visibleTasks = tasks.filter( ( task ) => {
    if ( subjectFilterId && task.subject_id !== subjectFilterId ) return false;
    if ( priorityFilter && task.priority !== priorityFilter ) return false;
    if ( calendarView === 'day' ) return taskDueOn( task, new Date( `${ selectedAgendaDate }T12:00:00` ) );
    if ( calendarView === 'week' ) {
      const weekStart = startOfWeek( new Date( `${ selectedAgendaDate }T12:00:00` ) );
      const nextWeek = new Date( weekStart );
      nextWeek.setDate( nextWeek.getDate() + 7 );
      const dueTime = task.due_at ? new Date( task.due_at ).getTime() : Number.NaN;
      return dueTime >= weekStart.getTime() && dueTime < nextWeek.getTime();
    }
    return Boolean( task.due_at && new Date( task.due_at ).getFullYear() === calendarMonth.getFullYear() &&
      new Date( task.due_at ).getMonth() === calendarMonth.getMonth() );
  } );
  const taskFocusSeconds = useMemo( () => {
    const totals = new Map<string, number>();
    for ( const session of focusSessions ) {
      if ( !session.task_id || !session.duration_seconds ) continue;
      totals.set( session.task_id, ( totals.get( session.task_id ) ?? 0 ) + session.duration_seconds );
    }
    return totals;
  }, [ focusSessions ] );
  const rescheduleTask = async ( task: StudyTask, date: Date ) => {
    const due = new Date( date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999 );
    try {
      await learningRepository.updateTask( userId, task.id, {
        title: task.title,
        details: task.details,
        due_at: due.toISOString(),
        priority: task.priority,
        estimated_minutes: task.estimated_minutes,
        subject_id: task.subject_id,
        plan_id: task.plan_id,
      } );
      setReschedulingTaskId( null );
      setSelectedAgendaDate( dateKey( date ) );
      await loadData();
    } catch ( error ) {
      console.error( '[Learn] Could not reschedule study task:', error );
      Alert.alert( 'Reschedule failed', error instanceof Error ? error.message : 'Unable to reschedule this task.' );
    }
  };

  const reviewCard = async ( card: Flashcard, correct: boolean ) => {
    try {
      await learningRepository.reviewFlashcard( userId, card.id, correct );
      setRevealedCardId( null );
      await loadData();
    } catch ( reviewError ) {
      Alert.alert( 'Review failed', reviewError instanceof Error ? reviewError.message : 'Unable to save review.' );
    }
  };

  const addTopic = async ( examId: string ) => {
    const topicTitle = topicDrafts[ examId ]?.trim();
    if ( !topicTitle ) return;
    try {
      const topic = await learningRepository.addExamTopic( userId, examId, topicTitle );
      setTopicDrafts( ( current ) => ( { ...current, [ examId ]: '' } ) );
      setTopics( ( current ) => ( {
        ...current,
        [ examId ]: [ ...( current[ examId ] ?? [] ), topic ],
      } ) );
    } catch ( topicError ) {
      Alert.alert( 'Could not add topic', topicError instanceof Error ? topicError.message : 'Unable to save topic.' );
    }
  };

  const runStudyAction = async ( label: string, action: () => Promise<void> ) => {
    try {
      await action();
      await loadData();
    } catch ( actionError ) {
      console.error( `[Learn] Could not ${ label.toLowerCase() }:`, actionError );
      Alert.alert(
        `${ label } failed`,
        actionError instanceof Error ? actionError.message : `Unable to ${ label.toLowerCase() }.`
      );
    }
  };

  const toggleTopic = async ( topic: ExamTopic ) => {
    await runStudyAction( 'Update topic', () =>
      learningRepository.toggleExamTopic( userId, topic.id, !topic.is_completed )
    );
  };

  const completeTask = async ( task: StudyTask ) => {
    await runStudyAction( 'Update task', () =>
      learningRepository.toggleTask( userId, task.id, !task.completed_at )
    );
  };

  const daysUntil = ( date: string ) =>
    Math.max( 0, Math.ceil( ( new Date( `${ date.slice( 0, 10 ) }T23:59:59` ).getTime() - currentTime ) / 86400000 ) );

  const inputStyle = [ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ];

  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nav}>
        {SECTIONS.map( ( item ) => {
          const active = section === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => setSection( item.id )}
              style={[ styles.navItem, { backgroundColor: active ? colors.accent : colors.surfaceSecondary } ]}
            >
              <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '600' }}>{item.label}</Text>
            </TouchableOpacity>
          );
        } )}
      </ScrollView>

      {error ? (
        <Card variant="flat" style={styles.messageCard}>
          <Text style={[ styles.cardTitle, { color: colors.text } ]}>Study data could not be loaded</Text>
          <Text style={[ styles.body, { color: colors.textSecondary } ]}>{error}</Text>
          <Button title="Retry" onPress={() => void loadData()} variant="outline" size="sm" />
        </Card>
      ) : null}

      {section === 'subjects' ? (
        <View>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Your subjects</Text>
          <Text style={[ styles.body, { color: colors.textSecondary } ]}>Organize study topics and review your time by subject.</Text>
          <Button title="Manage subjects" onPress={onManageSubjects} variant="outline" />
          {subjects.map( ( subject ) => (
            <Card key={subject.id} variant="outlined" style={styles.itemCard}>
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>{subject.icon ?? '📚'} {subject.name}</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>{subject.total_seconds ? `${ Math.floor( subject.total_seconds / 60 ) } min studied` : 'No sessions yet'}</Text>
            </Card>
          ) )}
        </View>
      ) : null}

      {section === 'planner' ? (
        <View>
          <Card variant="flat" style={styles.messageCard}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>Study Coach</Text>
            <Text style={[ styles.body, { color: colors.textSecondary } ]}>
              Generate a suggested roadmap with AI. Review and adjust tasks after they are added.
            </Text>
            <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
              Your objective is sent to the configured AI provider to generate the suggestion.
            </Text>
            <TextInput
              value={aiObjective}
              onChangeText={setAiObjective}
              placeholder="What do you want to learn?"
              placeholderTextColor={colors.textTertiary}
              maxLength={1000}
              multiline
              style={[ inputStyle, styles.multilineInput ]}
            />
            <TextInput
              value={aiDays}
              onChangeText={setAiDays}
              keyboardType="number-pad"
              placeholder="Duration in days (1–30)"
              placeholderTextColor={colors.textTertiary}
              maxLength={3}
              style={inputStyle}
            />
            <Button
              title={isUuid( userId ) ? 'Generate plan with AI' : 'Sign in to use Study Coach'}
              onPress={() => void generateStudyPlan()}
              loading={busy}
              disabled={!isUuid( userId ) || !isSupabaseConfigured || busy}
            />
          </Card>
          <View style={styles.headingRow}>
            <View style={styles.flex}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Study planner</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>{tasks.filter( ( task ) => !task.completed_at ).length} tasks remaining</Text>
            </View>
            <TouchableOpacity onPress={() => openForm( 'plan' )} style={[ styles.smallAction, { backgroundColor: colors.surfaceSecondary } ]}>
              <Text style={{ color: colors.text }}>New plan</Text>
            </TouchableOpacity>
          </View>
          {plans.map( ( plan ) => (
            <TouchableOpacity
              key={plan.id}
              onPress={() => setSelectedPlanId( selectedPlanId === plan.id ? null : plan.id )}
              style={[ styles.planPill, { borderColor: selectedPlanId === plan.id ? colors.accent : colors.border } ]}
            >
              <Text style={{ color: colors.text }}>{plan.title}</Text>
            </TouchableOpacity>
          ) )}
          <Button title="Add task" onPress={() => openForm( 'task' )} />
          <View style={[ styles.calendarModes, { backgroundColor: colors.surfaceSecondary } ]}>
            {( [ 'day', 'week', 'month' ] as PlannerCalendarView[] ).map( ( view ) => (
              <TouchableOpacity
                key={view}
                accessibilityRole="button"
                accessibilityState={{ selected: calendarView === view }}
                onPress={() => setCalendarView( view )}
                style={[
                  styles.calendarMode,
                  { backgroundColor: calendarView === view ? colors.surface : 'transparent' },
                ]}
              >
                <Text style={{ color: calendarView === view ? colors.text : colors.textSecondary, fontWeight: '600' }}>
                  {view.charAt( 0 ).toUpperCase() + view.slice( 1 )}
                </Text>
              </TouchableOpacity>
            ) )}
          </View>
          <View style={styles.calendarHeading}>
            <TouchableOpacity
              accessibilityLabel="Previous calendar period"
              onPress={() => {
                if ( calendarView === 'month' ) {
                  setCalendarMonth( new Date( calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1 ) );
                } else {
                  const date = new Date( `${ selectedAgendaDate }T12:00:00` );
                  date.setDate( date.getDate() - ( calendarView === 'week' ? 7 : 1 ) );
                  setSelectedAgendaDate( dateKey( date ) );
                }
              }}
              style={styles.calendarArrow}
            >
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[ styles.calendarTitle, { color: colors.text } ]}>
              {calendarView === 'month'
                ? calendarMonth.toLocaleDateString( undefined, { month: 'long', year: 'numeric' } )
                : calendarView === 'week'
                  ? `Week of ${ new Date( `${ selectedAgendaDate }T12:00:00` ).toLocaleDateString( undefined, { month: 'short', day: 'numeric' } ) }`
                  : new Date( `${ selectedAgendaDate }T12:00:00` ).toLocaleDateString( undefined, { weekday: 'long', month: 'long', day: 'numeric' } )}
            </Text>
            <TouchableOpacity
              accessibilityLabel="Next calendar period"
              onPress={() => {
                if ( calendarView === 'month' ) {
                  setCalendarMonth( new Date( calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1 ) );
                } else {
                  const date = new Date( `${ selectedAgendaDate }T12:00:00` );
                  date.setDate( date.getDate() + ( calendarView === 'week' ? 7 : 1 ) );
                  setSelectedAgendaDate( dateKey( date ) );
                  setCalendarMonth( new Date( date.getFullYear(), date.getMonth(), 1 ) );
                }
              }}
              style={styles.calendarArrow}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
          {calendarView === 'month' ? (
            <View>
              <View style={styles.monthWeekdayRow}>
                {[ 'M', 'T', 'W', 'T', 'F', 'S', 'S' ].map( ( day, index ) => (
                  <Text key={`${ day }-${ index }`} style={[ styles.monthWeekday, { color: colors.textTertiary } ]}>{day}</Text>
                ) )}
              </View>
              <View style={styles.monthGrid}>
                {monthGridDates.map( ( date ) => {
                  const key = dateKey( date );
                  const dayTasks = tasks.filter( ( task ) => taskDueOn( task, date ) );
                  const isOutsideMonth = date.getMonth() !== calendarMonth.getMonth();
                  const active = selectedAgendaDate === key;
                  const overdue = dayTasks.some( ( task ) => !task.completed_at && new Date( task.due_at ?? 0 ) < new Date( currentTime ) );
                  const completed = dayTasks.length > 0 && dayTasks.every( ( task ) => Boolean( task.completed_at ) );
                  return (
                    <TouchableOpacity
                      key={key}
                      accessibilityRole="button"
                      accessibilityLabel={`${ date.toLocaleDateString() }, ${ dayTasks.length } tasks${ overdue ? ', overdue task' : '' }${ completed ? ', tasks complete' : '' }`}
                      onPress={() => {
                        if ( reschedulingTaskId ) {
                          const task = tasks.find( ( item ) => item.id === reschedulingTaskId );
                          if ( task ) void rescheduleTask( task, date );
                          return;
                        }
                        setSelectedAgendaDate( key );
                        if ( isOutsideMonth ) setCalendarMonth( new Date( date.getFullYear(), date.getMonth(), 1 ) );
                      }}
                      style={[
                        styles.monthCell,
                        active ? { backgroundColor: colors.accent } : null,
                        isOutsideMonth ? styles.monthCellOutside : null,
                      ]}
                    >
                      <Text style={[
                        styles.monthDayNumber,
                        { color: active ? '#FFFFFF' : isOutsideMonth ? colors.textTertiary : colors.text },
                      ]}>
                        {date.getDate()}
                      </Text>
                      {dayTasks.length ? (
                        <View style={[ styles.calendarIndicator, {
                          backgroundColor: overdue ? colors.danger : completed ? colors.success : active ? '#FFFFFF' : colors.accent,
                        } ]} />
                      ) : null}
                    </TouchableOpacity>
                  );
                } )}
              </View>
              <View style={styles.calendarLegend}>
                <Text style={[ styles.caption, { color: colors.danger } ]}>● Overdue</Text>
                <Text style={[ styles.caption, { color: colors.accent } ]}>● Upcoming</Text>
                <Text style={[ styles.caption, { color: colors.success } ]}>● Completed</Text>
              </View>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.agendaRow}>
              {agendaDates.map( ( date ) => {
                const key = dateKey( date );
                const dayTasks = tasks.filter( ( task ) => taskDueOn( task, date ) );
                const active = selectedAgendaDate === key;
                const overdue = dayTasks.some( ( task ) => !task.completed_at && new Date( task.due_at ?? 0 ) < new Date( currentTime ) );
                const completed = dayTasks.length > 0 && dayTasks.every( ( task ) => Boolean( task.completed_at ) );
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => {
                      if ( reschedulingTaskId ) {
                        const task = tasks.find( ( item ) => item.id === reschedulingTaskId );
                        if ( task ) void rescheduleTask( task, date );
                      } else {
                        setSelectedAgendaDate( key );
                      }
                    }}
                    style={[
                      styles.agendaDay,
                      { backgroundColor: active ? colors.accent : colors.surfaceSecondary },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '600' }}>
                      {date.toLocaleDateString( undefined, { weekday: 'short' } )}
                    </Text>
                    <Text style={{ color: active ? '#FFFFFF' : colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                      {date.getDate()} · {dayTasks.length}
                    </Text>
                    {dayTasks.length ? (
                      <View style={[ styles.calendarIndicator, {
                        backgroundColor: overdue ? colors.danger : completed ? colors.success : active ? '#FFFFFF' : colors.accent,
                      } ]} />
                    ) : null}
                  </TouchableOpacity>
                );
              } )}
            </ScrollView>
          )}
          {reschedulingTaskId ? (
            <View style={[ styles.rescheduleBanner, { backgroundColor: colors.surfaceSecondary } ]}>
              <Text style={[ styles.body, styles.flex, { color: colors.text } ]}>
                Tap a date to reschedule “{tasks.find( ( task ) => task.id === reschedulingTaskId )?.title}”.
              </Text>
              <TouchableOpacity onPress={() => setReschedulingTaskId( null )} accessibilityLabel="Cancel rescheduling">
                <Ionicons name="close-circle-outline" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : null}
          <Text style={[ styles.body, { color: colors.textSecondary, marginTop: Spacing.md } ]}>Filter tasks</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              onPress={() => setSubjectFilterId( null )}
              style={[ styles.filterChip, { backgroundColor: !subjectFilterId ? colors.accent : colors.surfaceSecondary } ]}
            >
              <Text style={{ color: !subjectFilterId ? '#FFFFFF' : colors.text }}>All subjects</Text>
            </TouchableOpacity>
            {subjects.map( ( subject ) => (
              <TouchableOpacity
                key={subject.id}
                onPress={() => setSubjectFilterId( subjectFilterId === subject.id ? null : subject.id )}
                style={[ styles.filterChip, { backgroundColor: subjectFilterId === subject.id ? colors.accent : colors.surfaceSecondary } ]}
              >
                <Text style={{ color: subjectFilterId === subject.id ? '#FFFFFF' : colors.text }}>{subject.name}</Text>
              </TouchableOpacity>
            ) )}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              onPress={() => setPriorityFilter( null )}
              style={[ styles.filterChip, { backgroundColor: priorityFilter === null ? colors.accent : colors.surfaceSecondary } ]}
            >
              <Text style={{ color: priorityFilter === null ? '#FFFFFF' : colors.text }}>All priorities</Text>
            </TouchableOpacity>
            {( [ 1, 2, 3, 4 ] as StudyPriority[] ).map( ( value ) => (
              <TouchableOpacity
                key={value}
                onPress={() => setPriorityFilter( priorityFilter === value ? null : value )}
                style={[ styles.filterChip, { backgroundColor: priorityFilter === value ? colors.accent : colors.surfaceSecondary } ]}
              >
                <Text style={{ color: priorityFilter === value ? '#FFFFFF' : colors.text }}>Priority {value}</Text>
              </TouchableOpacity>
            ) )}
          </ScrollView>
          {tasks.length === 0 ? (
            <EmptyState icon="🗓️" title="Plan your next study block" description="Add a task with a due date, priority, and time estimate." actionLabel="Create a task" onAction={() => openForm( 'task' )} />
          ) : visibleTasks.length === 0 ? (
            <EmptyState
              icon="🗓️"
              title="Nothing scheduled"
              description="There are no tasks due on this date."
              actionLabel="Add a task"
              onAction={() => openForm( 'task' )}
            />
          ) : visibleTasks.map( ( task ) => {
            const subject = subjects.find( ( item ) => item.id === task.subject_id );
            const parentTask = task.parent_task_id
              ? tasks.find( ( item ) => item.id === task.parent_task_id )
              : null;
            const childTasks = tasks.filter( ( item ) => item.parent_task_id === task.id );
            const completedChildren = childTasks.filter( ( item ) => item.completed_at ).length;
            const focusedMinutes = Math.floor( ( taskFocusSeconds.get( task.id ) ?? 0 ) / 60 );
            const isOverdue = Boolean( task.due_at && !task.completed_at && new Date( task.due_at ).getTime() < currentTime );
            return (
              <Card key={task.id} variant="outlined" style={[ styles.itemCard, task.parent_task_id ? styles.subtaskCard : null ]}>
                <View style={styles.headingRow}>
                  <TouchableOpacity onPress={() => void completeTask( task )} style={styles.flex}>
                    {parentTask ? (
                      <Text style={[ styles.caption, { color: colors.accent } ]}>SUBTASK · {parentTask.title}</Text>
                    ) : null}
                    <Text style={[ styles.cardTitle, { color: task.completed_at ? colors.textTertiary : colors.text } ]}>
                      {task.completed_at ? '✓ ' : '○ '}{task.title}
                    </Text>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                      {subject?.name ?? 'No subject'} · {task.estimated_minutes} min · Priority {task.priority}
                    </Text>
                    {focusedMinutes > 0 ? (
                      <Text style={[ styles.caption, { color: colors.accent } ]}>
                        {focusedMinutes} min focused on this task
                      </Text>
                    ) : null}
                    {childTasks.length > 0 ? (
                      <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                        Subtasks {completedChildren}/{childTasks.length} complete
                      </Text>
                    ) : null}
                    {isOverdue ? (
                      <Text style={[ styles.caption, { color: colors.danger } ]}>Overdue</Text>
                    ) : null}
                    {task.due_at ? <Text style={[ styles.caption, { color: colors.textSecondary } ]}>Due {dateKey( new Date( task.due_at ) )}</Text> : null}
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      openForm( 'task' );
                      setEditingTaskId( task.id );
                      setTitle( task.title );
                      setDetails( task.details ?? '' );
                      setDueDate( task.due_at ? dateKey( new Date( task.due_at ) ) : '' );
                      setEstimatedMinutes( String( task.estimated_minutes ) );
                      setPriority( task.priority );
                      setSelectedSubjectId( task.subject_id );
                      setSelectedPlanId( task.plan_id );
                    }}
                    accessibilityLabel={`Edit ${ task.title }`}
                    style={styles.taskAction}
                  >
                    <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                  {!task.parent_task_id ? (
                    <TouchableOpacity
                      onPress={() => {
                        openForm( 'task' );
                        setSelectedParentTaskId( task.id );
                        setSelectedPlanId( task.plan_id );
                        setSelectedSubjectId( task.subject_id );
                      }}
                      accessibilityLabel={`Add subtask to ${ task.title }`}
                      style={styles.taskAction}
                    >
                      <Ionicons name="git-branch-outline" size={18} color={colors.accent} />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    onPress={() => setReschedulingTaskId( task.id )}
                    accessibilityLabel={`Reschedule ${ task.title }`}
                    style={styles.taskAction}
                  >
                    <Ionicons name="calendar-outline" size={18} color={colors.accent} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void runStudyAction( 'Delete task', () =>
                    learningRepository.deleteTask( userId, task.id )
                  )}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            );
          } )}
          {nextTask ? (
            <Card variant="flat" style={styles.messageCard}>
              <Text style={[ styles.caption, { color: colors.accent } ]}>NEXT UP</Text>
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>{nextTask.title}</Text>
            </Card>
          ) : null}
        </View>
      ) : null}

      {section === 'cards' ? (
        <View>
          <View style={styles.headingRow}>
            <View style={styles.flex}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Revision center</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>{reviewQueue.length} cards due</Text>
            </View>
            <Button title="Add card" onPress={() => openForm( 'card' )} variant="outline" size="sm" />
          </View>
          {reviewQueue.length === 0 ? (
            <EmptyState icon="🧠" title="You’re up to date" description="Add a flashcard to build a spaced-repetition review queue." actionLabel="Create flashcard" onAction={() => openForm( 'card' )} />
          ) : reviewQueue.map( ( card ) => (
            <Card key={card.id} variant="outlined" style={styles.itemCard}>
              <TouchableOpacity onPress={() => setRevealedCardId( revealedCardId === card.id ? null : card.id )}>
                <Text style={[ styles.caption, { color: colors.textSecondary } ]}>{card.topic ?? 'FLASHCARD'}</Text>
                <Text style={[ styles.cardTitle, { color: colors.text } ]}>{card.question}</Text>
                {revealedCardId === card.id ? <Text style={[ styles.body, { color: colors.textSecondary } ]}>{card.answer}</Text> : null}
              </TouchableOpacity>
              {revealedCardId === card.id ? (
                <View style={styles.actionsRow}>
                  <Button title="Again" onPress={() => void reviewCard( card, false )} variant="outline" size="sm" />
                  <Button title="Got it" onPress={() => void reviewCard( card, true )} size="sm" />
                </View>
              ) : null}
            </Card>
          ) )}
          <Text style={[ styles.sectionTitle, { color: colors.text, marginTop: Spacing.md } ]}>Manage flashcards</Text>
          {cards.map( ( card ) => (
            <Card key={`manage-${ card.id }`} variant="outlined" style={styles.itemCard}>
              <View style={styles.headingRow}>
                <View style={styles.flex}>
                  <Text style={[ styles.cardTitle, { color: colors.text } ]} numberOfLines={2}>{card.question}</Text>
                  <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                    {card.topic ?? 'No topic'} · due {new Date( card.due_at ).toLocaleDateString()}
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityLabel={`Edit flashcard: ${ card.question }`}
                  onPress={() => {
                    openForm( 'card' );
                    setEditingCardId( card.id );
                    setTitle( card.question );
                    setDetails( card.answer );
                    setDueDate( card.topic ?? '' );
                    setSelectedSubjectId( card.subject_id );
                  }}
                  style={styles.taskAction}
                >
                  <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel={`Delete flashcard: ${ card.question }`}
                  onPress={() => Alert.alert( 'Delete flashcard?', 'This card and its review history will be removed.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete flashcard', () =>
                        learningRepository.deleteFlashcard( userId, card.id )
                      )
                    },
                  ] )}
                  style={styles.taskAction}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </Card>
          ) )}
        </View>
      ) : null}

      {section === 'exams' ? (
        <View>
          <View style={styles.headingRow}>
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Exam preparation</Text>
            <Button title="Add exam" onPress={() => openForm( 'exam' )} variant="outline" size="sm" />
          </View>
          {exams.length === 0 ? (
            <EmptyState icon="🎓" title="No exams planned" description="Add an exam date and track syllabus topics as you prepare." actionLabel="Add an exam" onAction={() => openForm( 'exam' )} />
          ) : exams.map( ( exam ) => {
            const examTopics = topics[ exam.id ] ?? [];
            const completed = examTopics.filter( ( topic ) => topic.is_completed ).length;
            return (
              <Card key={exam.id} variant="outlined" style={styles.itemCard}>
                <Text style={[ styles.cardTitle, { color: colors.text } ]}>{exam.title}</Text>
                <Text style={[ styles.body, { color: colors.accent } ]}>{daysUntil( exam.exam_date )} days · {exam.exam_date.slice( 0, 10 )}</Text>
                <Text style={[ styles.caption, { color: colors.textSecondary } ]}>Syllabus {completed}/{examTopics.length} complete</Text>
                {examTopics.map( ( topic ) => (
                  <TouchableOpacity key={topic.id} onPress={() => void toggleTopic( topic )} style={styles.topicRow}>
                    <Text style={{ color: topic.is_completed ? colors.textTertiary : colors.text }}>
                      {topic.is_completed ? '✓' : '○'} {topic.title}
                    </Text>
                  </TouchableOpacity>
                ) )}
                <View style={styles.actionsRow}>
                  <TextInput
                    value={topicDrafts[ exam.id ] ?? ''}
                    onChangeText={( value ) => setTopicDrafts( ( current ) => ( { ...current, [ exam.id ]: value } ) )}
                    placeholder="Add syllabus topic"
                    placeholderTextColor={colors.textTertiary}
                    style={[ inputStyle, styles.inlineInput ]}
                  />
                  <Button title="Add" onPress={() => void addTopic( exam.id )} size="sm" />
                </View>
                <TouchableOpacity onPress={() => Alert.alert( 'Delete exam?', 'The exam and its syllabus topics will be removed.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete exam', () =>
                      learningRepository.deleteExam( userId, exam.id )
                    )
                  },
                ] )}>
                  <Text style={[ styles.caption, { color: colors.danger } ]}>Delete exam</Text>
                </TouchableOpacity>
              </Card>
            );
          } )}
        </View>
      ) : null}

      {section === 'journal' ? (
        <View>
          <View style={styles.headingRow}>
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Learning journal</Text>
            <Button title="Write note" onPress={() => openForm( 'note' )} variant="outline" size="sm" />
          </View>
          {notes.length === 0 ? (
            <EmptyState icon="✍️" title="Capture what you learn" description="Keep concepts, takeaways, and topics to revisit in one private journal." actionLabel="Write a note" onAction={() => openForm( 'note' )} />
          ) : notes.map( ( note ) => (
            <Card key={note.id} variant="outlined" style={styles.itemCard}>
              <TouchableOpacity onPress={() => {
                setReviewNoteId( note.id );
                setTitle( note.title );
                setDetails( note.content );
                setSelectedSubjectId( note.subject_id );
                setForm( 'note' );
              }}>
                <Text style={[ styles.cardTitle, { color: colors.text } ]}>{note.title}</Text>
                <Text style={[ styles.body, { color: colors.textSecondary } ]} numberOfLines={4}>{note.content}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => Alert.alert( 'Delete note?', 'This note will be removed from your learning journal.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete note', () =>
                    learningRepository.deleteNote( userId, note.id )
                  )
                },
              ] )}>
                <Text style={[ styles.caption, { color: colors.danger } ]}>Delete</Text>
              </TouchableOpacity>
            </Card>
          ) )}
        </View>
      ) : null}

      <Modal visible={form !== null} transparent animationType="slide" onRequestClose={resetForm}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                {form === 'plan' ? 'New study plan' :
                  form === 'task' ? editingTaskId ? 'Edit study task' : selectedParentTaskId ? 'New subtask' : 'New study task' :
                    form === 'card' ? editingCardId ? 'Edit flashcard' : 'New flashcard' :
                      form === 'exam' ? 'New exam' : reviewNoteId ? 'Edit journal note' : 'New journal note'}
              </Text>
              <TextInput value={title} onChangeText={setTitle} placeholder={form === 'card' ? 'Question' : 'Title'} placeholderTextColor={colors.textTertiary} style={inputStyle} />
              {form !== 'exam' && form !== 'plan' ? (
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  placeholder={form === 'card' ? 'Answer' : form === 'task' ? 'Details (optional)' : 'What did you learn?'}
                  placeholderTextColor={colors.textTertiary}
                  multiline={form === 'note' || form === 'card'}
                  style={[ inputStyle, styles.multilineInput ]}
                />
              ) : null}
              {form === 'task' || form === 'exam' ? (
                <TextInput value={dueDate} onChangeText={setDueDate} placeholder={form === 'exam' ? 'Exam date YYYY-MM-DD' : 'Due date YYYY-MM-DD (optional)'} placeholderTextColor={colors.textTertiary} style={inputStyle} />
              ) : null}
              {form === 'card' ? (
                <TextInput value={dueDate} onChangeText={setDueDate} placeholder="Topic (optional)" placeholderTextColor={colors.textTertiary} style={inputStyle} />
              ) : null}
              {form === 'task' ? (
                <>
                  {selectedParentTaskId ? (
                    <Text style={[ styles.caption, { color: colors.accent } ]}>
                      Subtask of {tasks.find( ( task ) => task.id === selectedParentTaskId )?.title ?? 'study task'}
                    </Text>
                  ) : null}
                  <TextInput value={estimatedMinutes} onChangeText={setEstimatedMinutes} keyboardType="number-pad" placeholder="Estimated minutes" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  <View style={styles.actionsRow}>
                    {[ 1, 2, 3, 4 ].map( ( value ) => (
                      <TouchableOpacity key={value} onPress={() => setPriority( value as StudyPriority )} style={[ styles.priority, { backgroundColor: priority === value ? colors.accent : colors.surfaceSecondary } ]}>
                        <Text style={{ color: priority === value ? '#FFFFFF' : colors.text }}>P{value}</Text>
                      </TouchableOpacity>
                    ) )}
                  </View>
                  {plans.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {plans.map( ( plan ) => (
                        <TouchableOpacity key={plan.id} onPress={() => setSelectedPlanId( selectedPlanId === plan.id ? null : plan.id )} style={[ styles.planPill, { borderColor: selectedPlanId === plan.id ? colors.accent : colors.border } ]}>
                          <Text style={{ color: colors.text }}>{plan.title}</Text>
                        </TouchableOpacity>
                      ) )}
                    </ScrollView>
                  ) : null}
                </>
              ) : null}
              {[ 'task', 'exam', 'card', 'note' ].includes( form ?? '' ) && subjects.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {subjects.map( ( subject ) => (
                    <TouchableOpacity key={subject.id} onPress={() => setSelectedSubjectId( selectedSubjectId === subject.id ? null : subject.id )} style={[ styles.planPill, { borderColor: selectedSubjectId === subject.id ? colors.accent : colors.border } ]}>
                      <Text style={{ color: colors.text }}>{subject.name}</Text>
                    </TouchableOpacity>
                  ) )}
                </ScrollView>
              ) : null}
              <View style={styles.actionsRow}>
                <Button title="Cancel" onPress={resetForm} variant="outline" style={styles.flex} />
                <Button
                  title={( form === 'task' && editingTaskId ) || ( form === 'card' && editingCardId ) ? 'Save changes' : 'Save'}
                  onPress={() => void handleSave()}
                  loading={busy}
                  style={styles.flex}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  nav: { gap: Spacing.sm, paddingVertical: Spacing.md },
  navItem: { borderRadius: BorderRadius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, minHeight: 44, justifyContent: 'center' },
  sectionTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700', marginBottom: Spacing.xs },
  body: { fontSize: Typography.fontSize.sm, lineHeight: 21, marginBottom: Spacing.sm },
  caption: { fontSize: Typography.fontSize.xs, marginTop: Spacing.xs },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, marginVertical: Spacing.sm },
  flex: { flex: 1 },
  navBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  cardFlipContainer: {
    paddingVertical: Spacing.sm,
  },
  flashcardQuestion: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    lineHeight: 22,
  },
  answerBox: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginTop: Spacing.md,
  },
  flashcardAnswer: {
    fontSize: Typography.fontSize.sm,
    lineHeight: 20,
  },
  sm2RatingRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  sm2Btn: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sm2BtnTitle: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  sm2BtnSub: {
    fontSize: 10,
    marginTop: 2,
  },
  templateRow: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  templateChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  templateChipText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  noteSubjectBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
  },
  noteSubjectBadgeText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  itemCard: { padding: Spacing.md, marginTop: Spacing.sm },
  subtaskCard: { marginLeft: Spacing.lg },
  messageCard: { padding: Spacing.md, marginVertical: Spacing.sm, gap: Spacing.sm },
  cardTitle: { fontSize: Typography.fontSize.base, fontWeight: '600', marginBottom: Spacing.xs },
  smallAction: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, minHeight: 44, justifyContent: 'center' },
  planPill: { borderWidth: 1, borderRadius: BorderRadius.full, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, marginRight: Spacing.sm, marginVertical: Spacing.xs, minHeight: 44, justifyContent: 'center' },
  calendarModes: { flexDirection: 'row', borderRadius: BorderRadius.lg, padding: 3, marginTop: Spacing.md },
  calendarMode: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
  calendarHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.md, marginBottom: Spacing.sm },
  calendarArrow: { padding: Spacing.sm },
  calendarTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  monthWeekdayRow: { flexDirection: 'row' },
  monthWeekday: { width: '14.285%', textAlign: 'center', paddingVertical: Spacing.xs, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: { width: '14.285%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.md, gap: 3 },
  monthCellOutside: { opacity: 0.55 },
  monthDayNumber: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  calendarIndicator: { width: 5, height: 5, borderRadius: 3 },
  calendarLegend: { flexDirection: 'row', justifyContent: 'space-around', marginTop: Spacing.sm },
  rescheduleBanner: { flexDirection: 'row', alignItems: 'center', padding: Spacing.sm, borderRadius: BorderRadius.md, marginTop: Spacing.sm },
  filterRow: { gap: Spacing.sm, paddingVertical: Spacing.xs },
  filterChip: { borderRadius: BorderRadius.full, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, minHeight: 44, justifyContent: 'center' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  agendaRow: { gap: Spacing.sm, paddingBottom: Spacing.xs },
  agendaDay: { minWidth: 76, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, gap: 2 },
  taskAction: { padding: Spacing.xs },
  topicRow: { paddingVertical: Spacing.sm },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, marginTop: Spacing.md },
  inlineInput: { flex: 1, marginTop: 0 },
  multilineInput: { minHeight: 100, textAlignVertical: 'top' },
  priority: { padding: Spacing.sm, borderRadius: BorderRadius.md, minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  modal: { maxHeight: '90%', borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg },
} );
