import { AppText as Text } from '../ui/AppText';
import { Alert } from '../../utils/appAlert';
import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';
import { ProgressBar } from '../ui/ProgressBar';
import { learningRepository } from '../../repositories/learningRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { isUuid } from '../../utils/idUtils';
import { calculateMastery, calculateSM2, type SM2Rating } from '../../utils/spacedRepetition';
import type {
  ExamAttempt,
  ExamQuestion,
  ExamTopic,
  Flashcard,
  FlashcardDeck,
  FocusSession,
  JournalMood,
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
type PlannerSort = 'priority' | 'due' | 'duration';
type FormKind = 'plan' | 'task' | 'card' | 'deck' | 'exam' | 'note';

interface LearnHubProps {
  initialSection?: LearnSection;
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

const MOODS: { id: JournalMood; label: string; emoji: string }[] = [
  { id: 'focused', label: 'Focused', emoji: '🎯' },
  { id: 'productive', label: 'Productive', emoji: '⚡' },
  { id: 'calm', label: 'Calm', emoji: '🌿' },
  { id: 'tired', label: 'Tired', emoji: '😴' },
  { id: 'stressed', label: 'Stressed', emoji: '🌀' },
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

export function LearnHub( { userId, subjects, onManageSubjects, initialSection }: LearnHubProps ) {
  const router = useRouter();
  const { colors, reducedMotion, systemReducedMotion, journalLockPin } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;

  const [ section, setSection ] = useState<LearnSection>( initialSection ?? 'subjects' );
  const [ form, setForm ] = useState<FormKind | null>( null );
  const [ plans, setPlans ] = useState<StudyPlan[]>( [] );
  const [ tasks, setTasks ] = useState<StudyTask[]>( [] );
  const [ focusSessions, setFocusSessions ] = useState<FocusSession[]>( [] );
  const [ exams, setExams ] = useState<StudyExam[]>( [] );
  const [ topics, setTopics ] = useState<Record<string, ExamTopic[]>>( {} );
  const [ decks, setDecks ] = useState<FlashcardDeck[]>( [] );
  const [ cards, setCards ] = useState<Flashcard[]>( [] );
  const [ notes, setNotes ] = useState<LearningNote[]>( [] );
  const [ error, setError ] = useState<string | null>( null );
  const [ busy, setBusy ] = useState( false );
  const [ currentTime, setCurrentTime ] = useState( () => Date.now() );

  // Flashcard state
  const [ selectedDeckId, setSelectedDeckId ] = useState<string | null>( null );
  const [ cardSearch, setCardSearch ] = useState( '' );
  const [ revealedCardId, setRevealedCardId ] = useState<string | null>( null );
  const [ editingCardId, setEditingCardId ] = useState<string | null>( null );

  // Planner state
  const [ taskSearch, setTaskSearch ] = useState( '' );
  const [ taskSort, setTaskSort ] = useState<PlannerSort>( 'priority' );
  const [ selectedAgendaDate, setSelectedAgendaDate ] = useState( () => dateKey( new Date() ) );
  const [ calendarView, setCalendarView ] = useState<PlannerCalendarView>( 'week' );
  const [ calendarMonth, setCalendarMonth ] = useState( () => new Date( new Date().getFullYear(), new Date().getMonth(), 1 ) );
  const [ subjectFilterId, setSubjectFilterId ] = useState<string | null>( null );
  const [ priorityFilter, setPriorityFilter ] = useState<StudyPriority | null>( null );
  const [ reschedulingTaskId, setReschedulingTaskId ] = useState<string | null>( null );
  const [ editingTaskId, setEditingTaskId ] = useState<string | null>( null );
  const [ selectedParentTaskId, setSelectedParentTaskId ] = useState<string | null>( null );

  // Study Coach state
  const [ aiObjective, setAiObjective ] = useState( '' );
  const [ aiDays, setAiDays ] = useState( '7' );
  const [ aiIncludeContext, setAiIncludeContext ] = useState( true );
  const [ pendingPlanPreview, setPendingPlanPreview ] = useState<{
    title: string;
    tasks: { title: string; details: string; dueDate: string; estimatedMinutes: number; priority: StudyPriority; subjectId?: string | null }[];
  } | null>( null );

  // Exam & Quiz state
  const [ topicDrafts, setTopicDrafts ] = useState<Record<string, string>>( {} );
  const [ quizExam, setQuizExam ] = useState<StudyExam | null>( null );
  const [ quizQuestions, setQuizQuestions ] = useState<ExamQuestion[]>( [] );
  const [ quizAttempts, setQuizAttempts ] = useState<ExamAttempt[]>( [] );
  const [ newQuestionText, setNewQuestionText ] = useState( '' );
  const [ newOptionsText, setNewOptionsText ] = useState( '' );
  const [ newCorrectAnswer, setNewCorrectAnswer ] = useState( '' );
  const [ activeQuizMode, setActiveQuizMode ] = useState( false );
  const [ quizAnswers, setQuizAnswers ] = useState<Record<string, string>>( {} );

  // Journal state
  const [ journalUnlocked, setJournalUnlocked ] = useState( false );
  const [ pinEntry, setPinEntry ] = useState( '' );
  const [ noteSearch, setNoteSearch ] = useState( '' );
  const [ noteMood, setNoteMood ] = useState<JournalMood | null>( 'focused' );
  const [ noteTagsInput, setNoteTagsInput ] = useState( '' );
  const [ reviewNoteId, setReviewNoteId ] = useState<string | null>( null );

  // Shared modal form state
  const [ title, setTitle ] = useState( '' );
  const [ details, setDetails ] = useState( '' );
  const [ dueDate, setDueDate ] = useState( '' );
  const [ estimatedMinutes, setEstimatedMinutes ] = useState( '25' );
  const [ priority, setPriority ] = useState<StudyPriority>( 2 );
  const [ selectedSubjectId, setSelectedSubjectId ] = useState<string | null>( null );
  const [ selectedPlanId, setSelectedPlanId ] = useState<string | null>( null );
  const [ formDeckId, setFormDeckId ] = useState<string | null>( null );

  const loadData = useCallback( async () => {
    try {
      setError( null );
      setCurrentTime( Date.now() );
      const [ nextPlans, nextTasks, nextExams, nextDecks, nextCards, nextNotes, nextSessions ] = await Promise.all( [
        learningRepository.getPlans( userId ),
        learningRepository.getTasks( userId ),
        learningRepository.getExams( userId ),
        learningRepository.getDecks( userId ),
        learningRepository.getFlashcards( userId ),
        learningRepository.getNotes( userId ),
        sessionRepository.getAll( userId ),
      ] );
      setPlans( nextPlans );
      setTasks( nextTasks );
      setExams( nextExams );
      setDecks( nextDecks );
      setCards( nextCards );
      setNotes( nextNotes );
      setFocusSessions( nextSessions.filter( ( s ) => s.status === 'completed' ) );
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
    setFormDeckId( selectedDeckId );
    setReviewNoteId( null );
    setEditingTaskId( null );
    setSelectedParentTaskId( null );
    setEditingCardId( null );
    setNoteMood( 'focused' );
    setNoteTagsInput( '' );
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
      } else if ( form === 'deck' ) {
        await learningRepository.createDeck( userId, {
          title,
          description: details || null,
          subjectId: selectedSubjectId,
        } );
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
        if ( editingCardId ) {
          await learningRepository.updateFlashcard( userId, editingCardId, {
            question: title,
            answer: details,
            topic: dueDate,
            subjectId: selectedSubjectId,
            deckId: formDeckId,
          } );
        } else {
          await learningRepository.createFlashcard( userId, {
            question: title,
            answer: details,
            topic: dueDate,
            subjectId: selectedSubjectId,
            deckId: formDeckId,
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
        const tags = noteTagsInput.split( ',' ).map( ( t ) => t.trim() ).filter( Boolean );
        await learningRepository.saveNote( userId, {
          id: reviewNoteId ?? undefined,
          title,
          content: details,
          subjectId: selectedSubjectId,
          mood: noteMood,
          tags,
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
      Alert.alert( 'Sign in required', 'Sign in with a connected account to use AI Study Coach.' );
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
      const contextSnippet = aiIncludeContext
        ? {
          upcoming_exams: exams.slice( 0, 3 ).map( ( e ) => `${ e.title } (${ e.exam_date.slice( 0, 10 ) })` ),
          pending_tasks_count: tasks.filter( ( t ) => !t.completed_at ).length,
          due_flashcards_count: cards.filter( ( card ) => new Date( card.due_at ).getTime() <= Date.now() ).length,
        }
        : undefined;
      const objectiveWithContext = contextSnippet
        ? `${ aiObjective.trim() }\nContext: ${ JSON.stringify( contextSnippet ) }`
        : aiObjective.trim();

      const { data, error: invokeError } = await supabase.functions.invoke<unknown>( 'study-coach', {
        body: { objective: objectiveWithContext.slice( 0, 1000 ), days },
      } );
      if ( invokeError ) throw invokeError;
      if ( !isStudyCoachResponse( data ) || data.tasks.length > days * 2 || data.tasks.some( ( task ) => task.day > days ) ) {
        throw new Error( 'Study Coach returned an invalid roadmap.' );
      }

      setPendingPlanPreview( {
        title: data.plan_title,
        tasks: data.tasks.map( ( t ) => {
          const d = new Date();
          d.setDate( d.getDate() + t.day - 1 );
          return {
            title: t.title,
            details: t.details,
            dueDate: dateKey( d ),
            estimatedMinutes: t.estimated_minutes,
            priority: t.priority,
          };
        } ),
      } );
    } catch ( generationError ) {
      console.error( '[Learn] Study Coach request failed:', generationError );
      Alert.alert(
        'Study Coach unavailable',
        generationError instanceof Error ? generationError.message : 'Study Coach could not reach the server. Try again later.'
      );
    } finally {
      setBusy( false );
    }
  };

  const confirmSuggestedPlan = async () => {
    if ( !pendingPlanPreview || pendingPlanPreview.tasks.length === 0 ) {
      setPendingPlanPreview( null );
      return;
    }
    setBusy( true );
    try {
      const plan = await learningRepository.createPlan( userId, pendingPlanPreview.title, aiObjective.trim() || 'Generated study plan' );
      for ( const t of pendingPlanPreview.tasks ) {
        await learningRepository.createTask( userId, {
          title: t.title,
          details: t.details,
          dueAt: new Date( `${ t.dueDate }T23:59:59` ).toISOString(),
          priority: t.priority,
          estimatedMinutes: t.estimatedMinutes,
          subjectId: t.subjectId ?? null,
          planId: plan.id,
        } );
      }
      setAiObjective( '' );
      setPendingPlanPreview( null );
      await loadData();
      Alert.alert( 'Plan added', `${ plan.title } and ${ pendingPlanPreview.tasks.length } tasks saved.` );
    } finally {
      setBusy( false );
    }
  };

  const openExamPlanPreview = ( exam: StudyExam ) => {
    const examTopics = topics[ exam.id ] ?? [];
    const suggested = learningRepository.buildSuggestedExamPlan( exam, examTopics );
    setPendingPlanPreview( {
      title: `${ exam.title } Revision Plan`,
      tasks: suggested.map( ( s ) => ( { ...s, subjectId: exam.subject_id } ) ),
    } );
  };

  const openQuizModal = async ( exam: StudyExam ) => {
    setQuizExam( exam );
    setActiveQuizMode( false );
    setQuizAnswers( {} );
    const [ qs, attempts ] = await Promise.all( [
      learningRepository.getExamQuestions( exam.id ),
      learningRepository.getExamAttempts( userId, exam.id ),
    ] );
    setQuizQuestions( qs );
    setQuizAttempts( attempts );
  };

  const handleAddQuizQuestion = async () => {
    if ( !quizExam || !newQuestionText.trim() || !newCorrectAnswer.trim() ) {
      Alert.alert( 'Question & answer required', 'Enter a question and the correct answer.' );
      return;
    }
    const opts = newOptionsText
      .split( ',' )
      .map( ( o ) => o.trim() )
      .filter( Boolean );
    await learningRepository.saveExamQuestion( {
      exam_id: quizExam.id,
      question_text: newQuestionText.trim(),
      question_type: opts.length >= 2 ? 'multiple_choice' : 'short_answer',
      options: opts,
      correct_answers: [ newCorrectAnswer.trim() ],
      sort_order: quizQuestions.length,
    } );
    setNewQuestionText( '' );
    setNewOptionsText( '' );
    setNewCorrectAnswer( '' );
    setQuizQuestions( await learningRepository.getExamQuestions( quizExam.id ) );
  };

  const handleSubmitQuiz = async () => {
    if ( !quizExam || quizQuestions.length === 0 ) return;
    let correct = 0;
    for ( const q of quizQuestions ) {
      const userAns = ( quizAnswers[ q.id ] ?? '' ).trim().toLowerCase();
      if ( q.correct_answers.some( ( a ) => a.trim().toLowerCase() === userAns ) ) {
        correct++;
      }
    }
    const pct = Math.round( ( correct / quizQuestions.length ) * 100 );
    const passed = pct >= ( quizExam.passing_score ?? 60 );
    await learningRepository.saveExamAttempt( {
      exam_id: quizExam.id,
      user_id: userId,
      score_percentage: pct,
      total_questions: quizQuestions.length,
      correct_answers_count: correct,
      passed,
      time_spent_seconds: quizQuestions.length * 30,
    } );
    setActiveQuizMode( false );
    setQuizAttempts( await learningRepository.getExamAttempts( userId, quizExam.id ) );
    Alert.alert(
      passed ? 'Practice Passed!' : 'Practice Complete',
      `Score: ${ correct }/${ quizQuestions.length } (${ pct }%)`
    );
  };

  const filteredCards = useMemo( () => {
    const q = cardSearch.trim().toLowerCase();
    return cards.filter( ( c ) => {
      if ( selectedDeckId && c.deck_id !== selectedDeckId ) return false;
      if ( q && !c.question.toLowerCase().includes( q ) && !c.answer.toLowerCase().includes( q ) && !( c.topic ?? '' ).toLowerCase().includes( q ) ) {
        return false;
      }
      return true;
    } );
  }, [ cardSearch, cards, selectedDeckId ] );

  const reviewQueue = filteredCards.filter( ( card ) => new Date( card.due_at ).getTime() <= currentTime );

  const deckStats = useMemo( () => {
    const avgMastery = filteredCards.length > 0
      ? Math.round(
        filteredCards.reduce( ( sum, c ) => sum + calculateMastery( c.repetitions ?? c.correct_count, c.correct_count, c.incorrect_count ), 0 ) / filteredCards.length
      )
      : 0;
    return { total: filteredCards.length, due: reviewQueue.length, mastery: avgMastery };
  }, [ filteredCards, reviewQueue ] );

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

  const visibleTasks = useMemo( () => {
    const q = taskSearch.trim().toLowerCase();
    const list = tasks.filter( ( task ) => {
      if ( subjectFilterId && task.subject_id !== subjectFilterId ) return false;
      if ( priorityFilter && task.priority !== priorityFilter ) return false;
      if ( q && !task.title.toLowerCase().includes( q ) && !( task.details ?? '' ).toLowerCase().includes( q ) ) return false;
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
    return list.sort( ( a, b ) => {
      if ( Boolean( a.completed_at ) !== Boolean( b.completed_at ) ) return a.completed_at ? 1 : -1;
      if ( taskSort === 'priority' ) return b.priority - a.priority;
      if ( taskSort === 'duration' ) return b.estimated_minutes - a.estimated_minutes;
      return ( a.due_at ?? '9999' ).localeCompare( b.due_at ?? '9999' );
    } );
  }, [ calendarMonth, calendarView, priorityFilter, selectedAgendaDate, subjectFilterId, taskSearch, taskSort, tasks ] );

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
    } catch ( err ) {
      Alert.alert( 'Reschedule failed', err instanceof Error ? err.message : 'Unable to reschedule this task.' );
    }
  };

  const reviewCard = async ( card: Flashcard, rating: SM2Rating ) => {
    if ( busy ) return;
    setBusy( true );
    try {
      await learningRepository.reviewFlashcardWithRating( userId, card.id, rating );
      setRevealedCardId( null );
      await loadData();
    } catch ( reviewError ) {
      Alert.alert( 'Review failed', reviewError instanceof Error ? reviewError.message : 'Unable to save review.' );
    } finally {
      setBusy( false );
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
      Alert.alert( `${ label } failed`, actionError instanceof Error ? actionError.message : `Unable to ${ label.toLowerCase() }.` );
    }
  };

  const daysUntil = ( date: string ) =>
    Math.max( 0, Math.ceil( ( new Date( `${ date.slice( 0, 10 ) }T23:59:59` ).getTime() - currentTime ) / 86400000 ) );

  const inputStyle = [ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ];

  const filteredNotes = useMemo( () => {
    const q = noteSearch.trim().toLowerCase();
    if ( !q ) return notes;
    return notes.filter( ( n ) =>
      n.title.toLowerCase().includes( q ) ||
      n.content.toLowerCase().includes( q ) ||
      ( n.tags ?? [] ).some( ( t ) => t.toLowerCase().includes( q ) )
    );
  }, [ noteSearch, notes ] );

  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nav}>
        {SECTIONS.map( ( item ) => {
          const active = section === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => setSection( item.id )}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[
                styles.navItem,
                {
                  backgroundColor: active ? colors.accent : colors.surfaceSecondary,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600', fontSize: 13 }}>
                {item.label}
              </Text>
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

      {section === 'subjects' && (
        <View>
          <View style={styles.headingRow}>
            <View style={styles.flex}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Your subjects</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>Organize study topics and monitor weekly goals.</Text>
            </View>
            <Button title="Manage" onPress={onManageSubjects} variant="outline" size="sm" />
          </View>
          {subjects.map( ( subject ) => {
            const subTasks = tasks.filter( ( t ) => t.subject_id === subject.id );
            const subCards = cards.filter( ( c ) => c.subject_id === subject.id );
            const weeklyMins = subject.goal_minutes_per_week || 300;
            const prog = Math.min( 1, ( subject.total_seconds / 60 ) / weeklyMins );
            return (
              <Card key={subject.id} variant="outlined" style={styles.itemCard}>
                <View style={styles.headingRow}>
                  <Text style={[ styles.cardTitle, { color: colors.text } ]}>{subject.icon ?? '📚'} {subject.name}</Text>
                  <Text style={[ styles.caption, { color: colors.accent, fontWeight: '700' } ]}>{Math.round( prog * 100 )}%</Text>
                </View>
                <ProgressBar progress={prog} color={subject.color} height={6} />
                <Text style={[ styles.caption, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
                  {Math.floor( subject.total_seconds / 60 )}m studied · {subTasks.length} tasks · {subCards.length} flashcards
                </Text>
              </Card>
            );
          } )}
        </View>
      )}

      {section === 'planner' && (
        <View>
          <Card variant="flat" style={styles.messageCard}>
            <Text style={[ styles.cardTitle, { color: colors.text } ]}>AI Study Coach</Text>
            <Text style={[ styles.body, { color: colors.textSecondary } ]}>
              Generate an editable study roadmap. Review every task before adding it to your planner.
            </Text>
            <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>LEARNING OBJECTIVE</Text>
            <TextInput
              value={aiObjective}
              onChangeText={setAiObjective}
              placeholder="e.g. Master Linear Algebra eigenvalues & proofs"
              placeholderTextColor={colors.textTertiary}
              maxLength={1000}
              multiline
              style={[ inputStyle, styles.multilineInput, { marginTop: 4 } ]}
            />
            <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>PLAN DURATION (DAYS, 1–30)</Text>
            <TextInput
              value={aiDays}
              onChangeText={setAiDays}
              keyboardType="number-pad"
              placeholder="7"
              placeholderTextColor={colors.textTertiary}
              maxLength={2}
              style={[ inputStyle, { marginTop: 4 } ]}
            />
            <View style={styles.coachConsentRow}>
              <Text style={[ styles.caption, { color: colors.textSecondary, flex: 1 } ]}>
                Include upcoming exams & pending tasks as context
              </Text>
              <Switch
                value={aiIncludeContext}
                onValueChange={setAiIncludeContext}
                trackColor={{ false: colors.border, true: colors.accent }}
              />
            </View>
            {isUuid( userId ) && isSupabaseConfigured ? (
              <Button title="Generate Editable Roadmap" onPress={() => void generateStudyPlan()} loading={busy} disabled={busy} />
            ) : (
              <Button title="Sign In to Use AI Study Coach" onPress={() => router.push( '/(auth)/login' )} variant="outline" />
            )}
          </Card>

          <View style={styles.headingRow}>
            <View style={styles.flex}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Study planner</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                {tasks.filter( ( task ) => !task.completed_at ).length} tasks remaining
              </Text>
            </View>
            <Button title="New plan" onPress={() => openForm( 'plan' )} variant="outline" size="sm" />
          </View>

          {plans.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: Spacing.sm }}>
              {plans.map( ( plan ) => (
                <Chip
                  key={plan.id}
                  label={plan.title}
                  selected={selectedPlanId === plan.id}
                  onPress={() => setSelectedPlanId( selectedPlanId === plan.id ? null : plan.id )}
                  style={{ marginRight: Spacing.xs }}
                />
              ) )}
            </ScrollView>
          )}

          <Button title="Add task" onPress={() => openForm( 'task' )} />

          <TextInput
            value={taskSearch}
            onChangeText={setTaskSearch}
            placeholder="Search tasks..."
            placeholderTextColor={colors.textTertiary}
            style={inputStyle}
          />

          <View style={styles.sortRow}>
            {( [
              { id: 'priority', label: 'Priority' },
              { id: 'due', label: 'Due Date' },
              { id: 'duration', label: 'Duration' },
            ] as const ).map( ( opt ) => (
              <Chip key={opt.id} label={`Sort: ${ opt.label }`} selected={taskSort === opt.id} onPress={() => setTaskSort( opt.id )} />
            ) )}
          </View>

          <View style={[ styles.calendarModes, { backgroundColor: colors.surfaceSecondary } ]}>
            {( [ 'day', 'week', 'month' ] as PlannerCalendarView[] ).map( ( view ) => (
              <TouchableOpacity
                key={view}
                accessibilityRole="button"
                accessibilityState={{ selected: calendarView === view }}
                onPress={() => setCalendarView( view )}
                style={[ styles.calendarMode, { backgroundColor: calendarView === view ? colors.surface : 'transparent' } ]}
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
                      <Text style={[ styles.monthDayNumber, { color: active ? colors.onAccent : isOutsideMonth ? colors.textTertiary : colors.text } ]}>
                        {date.getDate()}
                      </Text>
                      {dayTasks.length > 0 && (
                        <View style={[ styles.calendarIndicator, {
                          backgroundColor: overdue ? colors.danger : completed ? colors.success : active ? colors.onAccent : colors.accent,
                        } ]} />
                      )}
                    </TouchableOpacity>
                  );
                } )}
              </View>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.agendaRow}>
              {agendaDates.map( ( date ) => {
                const key = dateKey( date );
                const dayTasks = tasks.filter( ( task ) => taskDueOn( task, date ) );
                const active = selectedAgendaDate === key;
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
                    style={[ styles.agendaDay, { backgroundColor: active ? colors.accent : colors.surfaceSecondary } ]}
                  >
                    <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600' }}>
                      {date.toLocaleDateString( undefined, { weekday: 'short' } )}
                    </Text>
                    <Text style={{ color: active ? colors.onAccent : colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                      {date.getDate()} · {dayTasks.length}
                    </Text>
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
              <TouchableOpacity onPress={() => setReschedulingTaskId( null )}>
                <Ionicons name="close-circle-outline" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Chip label="All subjects" selected={!subjectFilterId} onPress={() => setSubjectFilterId( null )} />
            {subjects.map( ( subject ) => (
              <Chip
                key={subject.id}
                label={subject.name}
                selected={subjectFilterId === subject.id}
                onPress={() => setSubjectFilterId( subjectFilterId === subject.id ? null : subject.id )}
              />
            ) )}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Chip label="All priorities" selected={priorityFilter === null} onPress={() => setPriorityFilter( null )} />
            {( [ 1, 2, 3, 4 ] as StudyPriority[] ).map( ( value ) => (
              <Chip
                key={value}
                label={`P${ value }`}
                selected={priorityFilter === value}
                onPress={() => setPriorityFilter( priorityFilter === value ? null : value )}
              />
            ) )}
          </ScrollView>

          {tasks.length === 0 ? (
            <EmptyState icon="🗓️" title="Plan your next study block" description="Add a task with a due date, priority, and time estimate." actionLabel="Create a task" onAction={() => openForm( 'task' )} />
          ) : visibleTasks.length === 0 ? (
            <EmptyState icon="🗓️" title="Nothing scheduled" description="No tasks match this date or filter." actionLabel="Add a task" onAction={() => openForm( 'task' )} />
          ) : visibleTasks.map( ( task ) => {
            const subject = subjects.find( ( item ) => item.id === task.subject_id );
            const focusedMinutes = Math.floor( ( taskFocusSeconds.get( task.id ) ?? 0 ) / 60 );
            const isOverdue = Boolean( task.due_at && !task.completed_at && new Date( task.due_at ).getTime() < currentTime );
            return (
              <Card key={task.id} variant="outlined" style={[ styles.itemCard, task.parent_task_id ? styles.subtaskCard : null ]}>
                <View style={styles.headingRow}>
                  <TouchableOpacity
                    onPress={() => void runStudyAction( 'Update task', () => learningRepository.toggleTask( userId, task.id, !task.completed_at ) )}
                    style={styles.flex}
                  >
                    <Text style={[ styles.cardTitle, { color: task.completed_at ? colors.textTertiary : colors.text } ]}>
                      {task.completed_at ? '✓ ' : '○ '}{task.title}
                    </Text>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                      {subject?.name ?? 'General'} · {task.estimated_minutes}m · P{task.priority}
                      {focusedMinutes > 0 ? ` · ${ focusedMinutes }m focused` : ''}
                    </Text>
                    {isOverdue && <Text style={[ styles.caption, { color: colors.danger } ]}>Overdue</Text>}
                    {task.due_at && <Text style={[ styles.caption, { color: colors.textSecondary } ]}>Due {dateKey( new Date( task.due_at ) )}</Text>}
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
                    style={styles.taskAction}
                  >
                    <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                  {!task.parent_task_id && (
                    <TouchableOpacity
                      onPress={() => {
                        openForm( 'task' );
                        setSelectedParentTaskId( task.id );
                        setSelectedPlanId( task.plan_id );
                        setSelectedSubjectId( task.subject_id );
                      }}
                      style={styles.taskAction}
                    >
                      <Ionicons name="git-branch-outline" size={18} color={colors.accent} />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => setReschedulingTaskId( task.id )} style={styles.taskAction}>
                    <Ionicons name="calendar-outline" size={18} color={colors.accent} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => void runStudyAction( 'Delete task', () => learningRepository.deleteTask( userId, task.id ) )} style={styles.taskAction}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              </Card>
            );
          } )}
        </View>
      )}

      {section === 'cards' && (
        <View>
          <View style={styles.headingRow}>
            <View style={styles.flex}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Revision center</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                {deckStats.due} due · {deckStats.total} cards · {deckStats.mastery}% mastery
              </Text>
            </View>
            <Button title="Add card" onPress={() => openForm( 'card' )} variant="outline" size="sm" />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Chip label={`All (${ cards.length })`} selected={!selectedDeckId} onPress={() => setSelectedDeckId( null )} />
            {decks.map( ( deck ) => (
              <Chip
                key={deck.id}
                label={deck.title}
                selected={selectedDeckId === deck.id}
                onPress={() => setSelectedDeckId( selectedDeckId === deck.id ? null : deck.id )}
              />
            ) )}
            <Chip label="+ New Deck" onPress={() => openForm( 'deck' )} />
          </ScrollView>

          <TextInput
            value={cardSearch}
            onChangeText={setCardSearch}
            placeholder="Search flashcards..."
            placeholderTextColor={colors.textTertiary}
            style={inputStyle}
          />

          {reviewQueue.length === 0 ? (
            <EmptyState
              icon="🧠"
              title="You’re up to date"
              description={filteredCards.length ? `Next review: ${ new Date( Math.min( ...filteredCards.map( ( c ) => Date.parse( c.due_at ) ) ) ).toLocaleDateString() }.` : 'Create your first question and answer to start practicing.'}
              actionLabel="Create flashcard"
              onAction={() => openForm( 'card' )}
            />
          ) : reviewQueue.slice( 0, 1 ).map( ( card ) => {
            const baseInput = {
              repetitions: card.repetitions ?? ( card.is_difficult ? 0 : card.correct_count ),
              intervalDays: card.interval_days || 1,
              easeFactor: card.ease_factor ?? ( card.is_difficult ? 1.7 : 2.5 ),
            };
            const isRevealed = revealedCardId === card.id;
            return (
              <Card key={card.id} variant="elevated" style={styles.itemCard}>
                <TouchableOpacity
                  onPress={() => setRevealedCardId( isRevealed ? null : card.id )}
                  accessibilityRole="button"
                  style={styles.cardFlipContainer}
                >
                  <Text style={[ styles.caption, { color: colors.accent, fontWeight: '700' } ]}>
                    {card.topic ?? 'FLASHCARD'} · TAP TO {isRevealed ? 'HIDE' : 'REVEAL'}
                  </Text>
                  <Text style={[ styles.flashcardQuestion, { color: colors.text, marginTop: Spacing.xs } ]}>
                    {card.question}
                  </Text>
                  {isRevealed ? (
                    <Animated.View
                      entering={isReduced ? undefined : FadeIn.duration( 180 )}
                      exiting={isReduced ? undefined : FadeOut.duration( 120 )}
                      style={[ styles.answerBox, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
                    >
                      <Text style={[ styles.flashcardAnswer, { color: colors.text } ]}>{card.answer}</Text>
                    </Animated.View>
                  ) : null}
                </TouchableOpacity>
                {isRevealed && (
                  <View style={styles.sm2RatingRow}>
                    {( [ 'again', 'hard', 'good', 'easy' ] as const ).map( ( rating ) => {
                      const preview = calculateSM2( { ...baseInput, rating } );
                      return (
                        <TouchableOpacity
                          key={rating}
                          disabled={busy}
                          onPress={() => void reviewCard( card, rating )}
                          style={[
                            styles.sm2Btn,
                            {
                              backgroundColor: rating === 'good' ? colors.accent : colors.surfaceSecondary,
                              borderColor: rating === 'again' ? colors.danger : rating === 'good' ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <Text style={[ styles.sm2BtnTitle, { color: rating === 'good' ? colors.onAccent : colors.text } ]}>
                            {rating.charAt( 0 ).toUpperCase() + rating.slice( 1 )}
                          </Text>
                          <Text style={[ styles.sm2BtnSub, { color: rating === 'good' ? colors.onAccent : colors.textSecondary } ]}>
                            {preview.intervalDays}d
                          </Text>
                        </TouchableOpacity>
                      );
                    } )}
                  </View>
                )}
              </Card>
            );
          } )}

          <Text style={[ styles.sectionTitle, { color: colors.text, marginTop: Spacing.md } ]}>Manage flashcards ({filteredCards.length})</Text>
          {filteredCards.map( ( card ) => (
            <Card key={`manage-${ card.id }`} variant="outlined" style={styles.itemCard}>
              <View style={styles.headingRow}>
                <View style={styles.flex}>
                  <Text style={[ styles.cardTitle, { color: colors.text } ]} numberOfLines={2}>{card.question}</Text>
                  <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                    {card.topic ?? 'No topic'} · {card.interval_days}d interval · due {new Date( card.due_at ).toLocaleDateString()}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    openForm( 'card' );
                    setEditingCardId( card.id );
                    setTitle( card.question );
                    setDetails( card.answer );
                    setDueDate( card.topic ?? '' );
                    setSelectedSubjectId( card.subject_id );
                    setFormDeckId( card.deck_id ?? null );
                  }}
                  style={styles.taskAction}
                >
                  <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => Alert.alert( 'Delete flashcard?', 'This card and its review history will be removed.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete flashcard', () => learningRepository.deleteFlashcard( userId, card.id ) ) },
                  ] )}
                  style={styles.taskAction}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </Card>
          ) )}
        </View>
      )}

      {section === 'exams' && (
        <View>
          <View style={styles.headingRow}>
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Exam preparation</Text>
            <Button title="Add exam" onPress={() => openForm( 'exam' )} variant="outline" size="sm" />
          </View>
          {exams.length === 0 ? (
            <EmptyState icon="🎓" title="No exams planned" description="Add an exam date, syllabus topics, and generate a suggested study schedule." actionLabel="Add an exam" onAction={() => openForm( 'exam' )} />
          ) : exams.map( ( exam ) => {
            const examTopics = topics[ exam.id ] ?? [];
            const completed = examTopics.filter( ( topic ) => topic.is_completed ).length;
            const syllabusRatio = examTopics.length > 0 ? completed / examTopics.length : 0;
            return (
              <Card key={exam.id} variant="outlined" style={styles.itemCard}>
                <View style={styles.headingRow}>
                  <View style={styles.flex}>
                    <Text style={[ styles.cardTitle, { color: colors.text } ]}>{exam.title}</Text>
                    <Text style={[ styles.body, { color: colors.accent } ]}>
                      {daysUntil( exam.exam_date )} days left · {exam.exam_date.slice( 0, 10 )}
                    </Text>
                  </View>
                  <Badge
                    label={`${ completed }/${ examTopics.length } syllabus`}
                    color={colors.accent}
                    backgroundColor={colors.accentLight}
                  />
                </View>
                <ProgressBar progress={syllabusRatio} height={6} />
                <Text style={[ styles.caption, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
                  Syllabus completion reflects checked topics, not predicted score.
                </Text>
                {examTopics.map( ( topic ) => (
                  <TouchableOpacity
                    key={topic.id}
                    onPress={() => void runStudyAction( 'Update topic', () => learningRepository.toggleExamTopic( userId, topic.id, !topic.is_completed ) )}
                    style={styles.topicRow}
                  >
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
                <View style={styles.actionsRow}>
                  <Button title="Suggest Study Plan" onPress={() => openExamPlanPreview( exam )} variant="outline" size="sm" />
                  <Button title="Practice Quiz" onPress={() => void openQuizModal( exam )} variant="outline" size="sm" />
                </View>
                <TouchableOpacity
                  onPress={() => Alert.alert( 'Delete exam?', 'The exam and its syllabus topics will be removed.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete exam', () => learningRepository.deleteExam( userId, exam.id ) ) },
                  ] )}
                  style={{ marginTop: Spacing.sm }}
                >
                  <Text style={[ styles.caption, { color: colors.danger } ]}>Delete exam</Text>
                </TouchableOpacity>
              </Card>
            );
          } )}
        </View>
      )}

      {section === 'journal' && (
        <View>
          {journalLockPin && !journalUnlocked ? (
            <Card variant="outlined" style={styles.messageCard}>
              <Ionicons name="lock-closed-outline" size={28} color={colors.accent} />
              <Text style={[ styles.cardTitle, { color: colors.text } ]}>Private Learning Journal</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                Enter your Journal PIN to unlock your entries.
              </Text>
              <TextInput
                value={pinEntry}
                onChangeText={setPinEntry}
                placeholder="Enter PIN"
                placeholderTextColor={colors.textTertiary}
                secureTextEntry
                keyboardType="number-pad"
                style={inputStyle}
              />
              <Button
                title="Unlock Journal"
                onPress={() => {
                  if ( pinEntry === journalLockPin ) {
                    setJournalUnlocked( true );
                    setPinEntry( '' );
                  } else {
                    Alert.alert( 'Incorrect PIN', 'Check your PIN in Profile > Privacy & Security.' );
                  }
                }}
              />
            </Card>
          ) : (
            <>
              <View style={styles.headingRow}>
                <View style={styles.flex}>
                  <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Learning journal</Text>
                  <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                    🔒 Private by default — never shared with Study Coach or Focus Rooms
                  </Text>
                </View>
                <Button title="Write note" onPress={() => openForm( 'note' )} variant="outline" size="sm" />
              </View>
              <TextInput
                value={noteSearch}
                onChangeText={setNoteSearch}
                placeholder="Search journal entries or tags..."
                placeholderTextColor={colors.textTertiary}
                style={inputStyle}
              />
              {filteredNotes.length === 0 ? (
                <EmptyState icon="✍️" title="Capture what you learn" description="Record reflections, tough concepts, mood, and tomorrow's priorities." actionLabel="Write a note" onAction={() => openForm( 'note' )} />
              ) : filteredNotes.map( ( note ) => (
                <Card key={note.id} variant="outlined" style={styles.itemCard}>
                  <TouchableOpacity
                    onPress={() => {
                      setReviewNoteId( note.id );
                      setTitle( note.title );
                      setDetails( note.content );
                      setSelectedSubjectId( note.subject_id );
                      setNoteMood( note.mood ?? 'focused' );
                      setNoteTagsInput( ( note.tags ?? [] ).join( ', ' ) );
                      setForm( 'note' );
                    }}
                  >
                    <View style={styles.headingRow}>
                      <Text style={[ styles.cardTitle, { color: colors.text, flex: 1 } ]}>{note.title}</Text>
                      {note.mood ? (
                        <Text style={{ fontSize: 16 }}>
                          {MOODS.find( ( m ) => m.id === note.mood )?.emoji ?? ''}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]} numberOfLines={4}>{note.content}</Text>
                    <Text style={[ styles.caption, { color: colors.textTertiary } ]}>
                      {note.entry_date ?? note.created_at.slice( 0, 10 )}
                      {note.tags?.length ? ` · #${ note.tags.join( ' #' ) }` : ''}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => Alert.alert( 'Delete note?', 'This note will be removed from your learning journal.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete note', () => learningRepository.deleteNote( userId, note.id ) ) },
                    ] )}
                    style={{ marginTop: Spacing.xs }}
                  >
                    <Text style={[ styles.caption, { color: colors.danger } ]}>Delete</Text>
                  </TouchableOpacity>
                </Card>
              ) )}
            </>
          )}
        </View>
      )}

      {/* Create / Edit Modal */}
      <Modal visible={form !== null} transparent animationType={isReduced ? 'none' : 'slide'} onRequestClose={resetForm}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                {form === 'plan' ? 'New study plan' :
                  form === 'deck' ? 'New flashcard deck' :
                    form === 'task' ? editingTaskId ? 'Edit study task' : selectedParentTaskId ? 'New subtask' : 'New study task' :
                      form === 'card' ? editingCardId ? 'Edit flashcard' : 'New flashcard' :
                        form === 'exam' ? 'New exam' : reviewNoteId ? 'Edit journal note' : 'New journal note'}
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={form === 'card' ? 'Question' : form === 'deck' ? 'Deck title' : 'Title'}
                placeholderTextColor={colors.textTertiary}
                style={inputStyle}
              />
              {form !== 'exam' && form !== 'plan' && (
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  placeholder={form === 'card' ? 'Answer' : form === 'deck' ? 'Description (optional)' : form === 'task' ? 'Details (optional)' : 'What did you study, learn, and plan next?'}
                  placeholderTextColor={colors.textTertiary}
                  multiline={form === 'note' || form === 'card'}
                  style={[ inputStyle, ( form === 'note' || form === 'card' ) ? styles.multilineInput : null ]}
                />
              )}
              {( form === 'task' || form === 'exam' ) && (
                <TextInput value={dueDate} onChangeText={setDueDate} placeholder={form === 'exam' ? 'Exam date YYYY-MM-DD' : 'Due date YYYY-MM-DD (optional)'} placeholderTextColor={colors.textTertiary} style={inputStyle} />
              )}
              {form === 'card' && (
                <>
                  <TextInput value={dueDate} onChangeText={setDueDate} placeholder="Topic (optional)" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  {decks.length > 0 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Spacing.sm }}>
                      {decks.map( ( d ) => (
                        <Chip key={d.id} label={d.title} selected={formDeckId === d.id} onPress={() => setFormDeckId( formDeckId === d.id ? null : d.id )} style={{ marginRight: Spacing.xs }} />
                      ) )}
                    </ScrollView>
                  )}
                </>
              )}
              {form === 'note' && (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Spacing.sm }}>
                    {MOODS.map( ( m ) => (
                      <Chip key={m.id} label={`${ m.emoji } ${ m.label }`} selected={noteMood === m.id} onPress={() => setNoteMood( m.id )} style={{ marginRight: Spacing.xs }} />
                    ) )}
                  </ScrollView>
                  <TextInput value={noteTagsInput} onChangeText={setNoteTagsInput} placeholder="Tags (comma-separated, e.g. calculus, revision)" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                </>
              )}
              {form === 'task' && (
                <>
                  <TextInput value={estimatedMinutes} onChangeText={setEstimatedMinutes} keyboardType="number-pad" placeholder="Estimated minutes" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  <View style={styles.actionsRow}>
                    {[ 1, 2, 3, 4 ].map( ( value ) => (
                      <TouchableOpacity key={value} onPress={() => setPriority( value as StudyPriority )} style={[ styles.priority, { backgroundColor: priority === value ? colors.accent : colors.surfaceSecondary } ]}>
                        <Text style={{ color: priority === value ? colors.onAccent : colors.text }}>P{value}</Text>
                      </TouchableOpacity>
                    ) )}
                  </View>
                </>
              )}
              {[ 'task', 'exam', 'card', 'deck', 'note' ].includes( form ?? '' ) && subjects.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Spacing.sm }}>
                  {subjects.map( ( subject ) => (
                    <Chip
                      key={subject.id}
                      label={subject.name}
                      selected={selectedSubjectId === subject.id}
                      onPress={() => setSelectedSubjectId( selectedSubjectId === subject.id ? null : subject.id )}
                      style={{ marginRight: Spacing.xs }}
                    />
                  ) )}
                </ScrollView>
              )}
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

      {/* Editable Suggested Study Plan Preview Modal */}
      <Modal visible={pendingPlanPreview !== null} transparent animationType={isReduced ? 'none' : 'fade'} onRequestClose={() => setPendingPlanPreview( null )}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>{pendingPlanPreview?.title}</Text>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                Review or remove tasks below before adding them to your planner.
              </Text>
              {pendingPlanPreview?.tasks.map( ( item, idx ) => (
                <Card key={`${ item.title }-${ idx }`} variant="outlined" style={styles.itemCard}>
                  <View style={styles.headingRow}>
                    <View style={styles.flex}>
                      <Text style={[ styles.cardTitle, { color: colors.text } ]}>{item.title}</Text>
                      <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                        {item.dueDate} · {item.estimatedMinutes}m · P{item.priority}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        setPendingPlanPreview( ( cur ) =>
                          cur ? { ...cur, tasks: cur.tasks.filter( ( _, i ) => i !== idx ) } : null
                        )
                      }
                      style={styles.taskAction}
                    >
                      <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                </Card>
              ) )}
              <View style={styles.actionsRow}>
                <Button title="Cancel" onPress={() => setPendingPlanPreview( null )} variant="outline" style={styles.flex} />
                <Button title="Add to Planner" onPress={() => void confirmSuggestedPlan()} loading={busy} style={styles.flex} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Exam Practice Quiz Modal */}
      <Modal visible={quizExam !== null} transparent animationType={isReduced ? 'none' : 'slide'} onRequestClose={() => setQuizExam( null )}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>{quizExam?.title} — Practice Quiz</Text>
              {activeQuizMode ? (
                <>
                  {quizQuestions.map( ( q, idx ) => (
                    <Card key={q.id} variant="outlined" style={styles.itemCard}>
                      <Text style={[ styles.cardTitle, { color: colors.text } ]}>{idx + 1}. {q.question_text}</Text>
                      {q.options && q.options.length > 0 ? (
                        <View style={styles.actionsRow}>
                          {q.options.map( ( opt ) => (
                            <Chip
                              key={opt}
                              label={opt}
                              selected={quizAnswers[ q.id ] === opt}
                              onPress={() => setQuizAnswers( ( cur ) => ( { ...cur, [ q.id ]: opt } ) )}
                            />
                          ) )}
                        </View>
                      ) : (
                        <TextInput
                          value={quizAnswers[ q.id ] ?? ''}
                          onChangeText={( val ) => setQuizAnswers( ( cur ) => ( { ...cur, [ q.id ]: val } ) )}
                          placeholder="Your answer"
                          placeholderTextColor={colors.textTertiary}
                          style={inputStyle}
                        />
                      )}
                    </Card>
                  ) )}
                  <View style={styles.actionsRow}>
                    <Button title="Exit" onPress={() => setActiveQuizMode( false )} variant="outline" style={styles.flex} />
                    <Button title="Submit Quiz" onPress={() => void handleSubmitQuiz()} style={styles.flex} />
                  </View>
                </>
              ) : (
                <>
                  <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                    {quizQuestions.length} question(s) · {quizAttempts.length} attempt(s)
                    {quizAttempts[ 0 ] ? ` · Last score: ${ quizAttempts[ 0 ].score_percentage }%` : ''}
                  </Text>
                  {quizQuestions.length > 0 && (
                    <Button title="Start Practice Quiz" onPress={() => setActiveQuizMode( true )} style={{ marginBottom: Spacing.md }} />
                  )}
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>ADD QUESTION</Text>
                  <TextInput value={newQuestionText} onChangeText={setNewQuestionText} placeholder="Question text" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  <TextInput value={newOptionsText} onChangeText={setNewOptionsText} placeholder="Options (comma-separated, optional)" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  <TextInput value={newCorrectAnswer} onChangeText={setNewCorrectAnswer} placeholder="Correct answer" placeholderTextColor={colors.textTertiary} style={inputStyle} />
                  <View style={styles.actionsRow}>
                    <Button title="Close" onPress={() => setQuizExam( null )} variant="outline" style={styles.flex} />
                    <Button title="Save Question" onPress={() => void handleAddQuizQuestion()} style={styles.flex} />
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  nav: { gap: Spacing.sm, paddingVertical: Spacing.sm, paddingHorizontal: 2 },
  navItem: {
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700', marginBottom: Spacing.xs },
  body: { fontSize: Typography.fontSize.sm, lineHeight: 20, marginBottom: Spacing.sm },
  caption: { fontSize: Typography.fontSize.xs, marginTop: Spacing.xs },
  inputFieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: Spacing.xs,
  },
  coachConsentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginVertical: Spacing.xs,
  },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, marginVertical: Spacing.xs },
  flex: { flex: 1 },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
  cardFlipContainer: { paddingVertical: Spacing.xs },
  flashcardQuestion: { fontSize: Typography.fontSize.base, fontWeight: '600', lineHeight: 22 },
  answerBox: { padding: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1, marginTop: Spacing.md },
  flashcardAnswer: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  sm2RatingRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.md },
  sm2Btn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sm2BtnTitle: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  sm2BtnSub: { fontSize: 10, marginTop: 2 },
  itemCard: { padding: Spacing.md, marginTop: Spacing.sm },
  subtaskCard: { marginLeft: Spacing.lg },
  messageCard: { padding: Spacing.md, marginVertical: Spacing.sm, gap: Spacing.xs },
  cardTitle: { fontSize: Typography.fontSize.base, fontWeight: '600', marginBottom: 2 },
  calendarModes: { flexDirection: 'row', borderRadius: BorderRadius.lg, padding: 3, marginTop: Spacing.md },
  calendarMode: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md },
  calendarHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.md, marginBottom: Spacing.sm },
  calendarArrow: { padding: Spacing.sm, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  calendarTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  monthWeekdayRow: { flexDirection: 'row' },
  monthWeekday: { width: '14.285%', textAlign: 'center', paddingVertical: Spacing.xs, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: { width: '14.285%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.md, gap: 3 },
  monthCellOutside: { opacity: 0.55 },
  monthDayNumber: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  calendarIndicator: { width: 5, height: 5, borderRadius: 3 },
  rescheduleBanner: { flexDirection: 'row', alignItems: 'center', padding: Spacing.sm, borderRadius: BorderRadius.md, marginTop: Spacing.sm },
  filterRow: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  agendaRow: { gap: Spacing.sm, paddingBottom: Spacing.xs },
  agendaDay: { minWidth: 74, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, gap: 2 },
  taskAction: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  topicRow: { paddingVertical: Spacing.sm },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, marginTop: Spacing.sm },
  inlineInput: { flex: 1, marginTop: 0 },
  multilineInput: { minHeight: 96, textAlignVertical: 'top' },
  priority: { padding: Spacing.sm, borderRadius: BorderRadius.md, minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  modal: { maxHeight: '90%', borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg },
} );
