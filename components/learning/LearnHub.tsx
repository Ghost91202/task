import { AnimatedProgressFill } from '../motion/MotionPrimitives';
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
import { FlowCard } from '../ui/FlowCard';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';
import { ProgressBar } from '../ui/ProgressBar';
import { SegmentedControl } from '../ui/SegmentedControl';
import { clearDraft, loadDraft, saveDraft } from '../../utils/draftStorage';
import { learningRepository } from '../../repositories/learningRepository';
import { plannerRepository } from '../../repositories/plannerRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { YearlyGoalsPanel } from './YearlyGoalsPanel';
import { DailyTimelineView } from './DailyTimelineView';
import { shareText } from '../../utils/shareText';
import {
  exportFlashcardsToCsv,
  exportFlashcardsToJson,
  parseFlashcardImport,
} from '../../utils/flashcardImportExport';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { isUuid } from '../../utils/idUtils';
import { buildExamBackwardPlan } from '../../utils/examPlanner';
import { calculateMastery, calculateSM2, type SM2Rating } from '../../utils/spacedRepetition';
import {
  formatDueStatus,
  formatHumanDate,
  formatWeekRangeLabel,
  stripMarkdownPreview,
} from '../../utils/timeUtils';
import type {
  ExamAttempt,
  ExamQuestion,
  ExamTopic,
  Flashcard,
  FlashcardDeck,
  FocusSession,
  JournalMood,
  LearningNote,
  LongTermGoal,
  StudyExam,
  StudyPlan,
  StudyPriority,
  StudyTask,
  Subject,
} from '../../types';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type LearnSection = 'cards' | 'exams' | 'journal' | 'planner' | 'coach';
type PlannerCalendarView = 'day' | 'week' | 'month' | 'year';
type PlannerSort = 'priority' | 'due' | 'duration';
type FormKind = 'plan' | 'card' | 'deck';

interface LearnHubProps {
  initialSection?: LearnSection;
  hideSectionTabs?: boolean;
  externalFilterOpen?: boolean;
  onCloseExternalFilter?: () => void;
  externalCardFormOpen?: boolean;
  onCloseExternalCardForm?: () => void;
  onStartCardReview?: ( cards: Flashcard[] ) => void;
  userId: string;
  subjects: Subject[];
  onManageSubjects?: () => void;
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

const MOODS: { id: JournalMood; label: string; emoji: string }[] = [
  { id: 'focused', label: 'Focused', emoji: '🎯' },
  { id: 'productive', label: 'Productive', emoji: '⚡' },
  { id: 'calm', label: 'Calm', emoji: '🌿' },
  { id: 'tired', label: 'Tired', emoji: '😴' },
  { id: 'stressed', label: 'Stressed', emoji: '🌀' },
];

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

export function LearnHub( {
  userId,
  subjects,
  initialSection,
  hideSectionTabs = false,
  externalFilterOpen = false,
  onCloseExternalFilter,
  externalCardFormOpen = false,
  onCloseExternalCardForm,
  onStartCardReview,
}: LearnHubProps ) {
  const router = useRouter();
  const { colors, reducedMotion, systemReducedMotion, journalLockPin } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;

  const [ section, setSection ] = useState<LearnSection>( initialSection ?? 'cards' );
  const [ form, setForm ] = useState<FormKind | null>( null );
  const [ showFilterSheet, setShowFilterSheet ] = useState( false );
  const [ showQuickAdd, setShowQuickAdd ] = useState( false );
  const activeForm: FormKind | null = form ?? ( externalCardFormOpen ? 'card' : null );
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
  const [ importModalOpen, setImportModalOpen ] = useState( false );
  const [ importDraft, setImportDraft ] = useState( '' );

  // Planner state
  const [ taskSearch, setTaskSearch ] = useState( '' );
  const [ taskSort, setTaskSort ] = useState<PlannerSort>( 'priority' );
  const [ selectedAgendaDate, setSelectedAgendaDate ] = useState( () => dateKey( new Date() ) );
  const [ calendarView, setCalendarView ] = useState<PlannerCalendarView>( 'month' );
  const [ calendarMonth, setCalendarMonth ] = useState( () => new Date( new Date().getFullYear(), new Date().getMonth(), 1 ) );
  const [ plannerYear, setPlannerYear ] = useState( () => new Date().getFullYear() );
  const [ longTermGoals, setLongTermGoals ] = useState<LongTermGoal[]>( [] );
  const [ quickTaskTitle, setQuickTaskTitle ] = useState( '' );
  const [ subjectFilterId, setSubjectFilterId ] = useState<string | null>( null );
  const [ priorityFilter, setPriorityFilter ] = useState<StudyPriority | null>( null );
  const [ reschedulingTaskId, setReschedulingTaskId ] = useState<string | null>( null );
  const [ expandedTaskMenuId, setExpandedTaskMenuId ] = useState<string | null>( null );

  // Study Coach & Exam-Backward Planner state
  const [ coachMode, setCoachMode ] = useState<'exam' | 'ai'>( 'exam' );
  const [ selectedCoachExamId, setSelectedCoachExamId ] = useState<string | null>( null );
  const [ examCoachTitle, setExamCoachTitle ] = useState( '' );
  const [ examCoachDate, setExamCoachDate ] = useState( () => {
    const d = new Date();
    d.setDate( d.getDate() + 14 );
    return dateKey( d );
  } );
  const [ examCoachTopicsText, setExamCoachTopicsText ] = useState( '' );
  const [ examCoachHoursPerDay, setExamCoachHoursPerDay ] = useState( '2' );
  const [ examCoachMinutesPerTopic, setExamCoachMinutesPerTopic ] = useState( '60' );
  const [ coachWarning, setCoachWarning ] = useState<string | null>( null );
  const [ aiObjective, setAiObjective ] = useState( '' );
  const [ aiDays, setAiDays ] = useState( '7' );
  const [ aiIncludeContext, setAiIncludeContext ] = useState( true );
  const [ pendingPlanPreview, setPendingPlanPreview ] = useState<{
    title: string;
    warningMessage?: string | null;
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

  // Shared modal form state
  const [ title, setTitle ] = useState( '' );
  const [ details, setDetails ] = useState( '' );
  const [ dueDate, setDueDate ] = useState( '' );
  const [ selectedSubjectId, setSelectedSubjectId ] = useState<string | null>( null );
  const [ selectedPlanId, setSelectedPlanId ] = useState<string | null>( null );
  const [ formDeckId, setFormDeckId ] = useState<string | null>( null );

  const loadData = useCallback( async () => {
    try {
      setError( null );
      setCurrentTime( Date.now() );
      const [ nextPlans, nextTasks, nextExams, nextDecks, nextCards, nextNotes, nextSessions, nextGoals ] = await Promise.all( [
        learningRepository.getPlans( userId ),
        learningRepository.getTasks( userId ),
        learningRepository.getExams( userId ),
        learningRepository.getDecks( userId ),
        learningRepository.getFlashcards( userId ),
        learningRepository.getNotes( userId ),
        sessionRepository.getAll( userId ),
        plannerRepository.getGoals( userId ),
      ] );
      setPlans( nextPlans );
      setTasks( nextTasks );
      setExams( nextExams );
      setDecks( nextDecks );
      setCards( nextCards );
      setNotes( nextNotes );
      setFocusSessions( nextSessions.filter( ( s ) => s.status === 'completed' ) );
      setLongTermGoals( nextGoals );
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

  const generateOfflineExamPlan = () => {
    const selectedExam = exams.find( ( e ) => e.id === selectedCoachExamId ) ?? null;
    const titleVal = ( selectedExam?.title ?? examCoachTitle ).trim();
    if ( !titleVal ) {
      Alert.alert( 'Exam title required', 'Select an exam or enter an exam title.' );
      return;
    }
    const targetDate = selectedExam ? selectedExam.exam_date.slice( 0, 10 ) : examCoachDate.trim();
    if ( !/^\d{4}-\d{2}-\d{2}$/.test( targetDate ) ) {
      Alert.alert( 'Valid date required', 'Enter the exam date as YYYY-MM-DD.' );
      return;
    }
    const hours = Number( examCoachHoursPerDay );
    if ( !Number.isFinite( hours ) || hours <= 0 || hours > 16 ) {
      Alert.alert( 'Valid hours required', 'Enter daily available study hours between 0.5 and 16.' );
      return;
    }
    const topicLines = examCoachTopicsText
      .split( /[\n,]+/ )
      .map( ( t ) => t.trim() )
      .filter( Boolean );

    const result = buildExamBackwardPlan( {
      examTitle: titleVal,
      examDateIso: targetDate,
      topics: topicLines,
      hoursFreePerDay: hours,
      minutesPerTopic: Number( examCoachMinutesPerTopic ) || 60,
      subjectId: selectedExam?.subject_id ?? null,
    } );

    setCoachWarning( result.warningMessage );
    setPendingPlanPreview( {
      title: result.planTitle,
      warningMessage: result.warningMessage,
      tasks: result.tasks,
    } );
  };

  const resetForm = () => {
    setForm( null );
    onCloseExternalCardForm?.();
    setTitle( '' );
    setDetails( '' );
    setDueDate( '' );
    setSelectedSubjectId( null );
    setSelectedPlanId( null );
    setFormDeckId( selectedDeckId );
    setEditingCardId( null );
  };

  const openForm = ( kind: FormKind ) => {
    resetForm();
    setForm( kind );
  };

  const handleSave = async () => {
    if ( !activeForm ) return;
    if ( !title.trim() ) {
      Alert.alert( 'Title required', 'Enter a title before saving.' );
      return;
    }
    const titleLimit = activeForm === 'card' ? 5000 : 160;
    if ( title.trim().length > titleLimit ) {
      Alert.alert( 'Title too long', `Keep this field under ${ titleLimit } characters.` );
      return;
    }
    setBusy( true );
    try {
      if ( activeForm === 'plan' ) {
        await learningRepository.createPlan( userId, title, details );
        await clearDraft( 'study_plan', userId, 'new' );
      } else if ( activeForm === 'deck' ) {
        await learningRepository.createDeck( userId, {
          title,
          description: details || null,
          subjectId: selectedSubjectId,
        } );
      } else if ( activeForm === 'card' ) {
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
      if ( selectedPlanId && task.plan_id !== selectedPlanId ) return false;
      if ( subjectFilterId && task.subject_id !== subjectFilterId ) return false;
      if ( priorityFilter && task.priority !== priorityFilter ) return false;
      if ( q && !task.title.toLowerCase().includes( q ) && !( task.details ?? '' ).toLowerCase().includes( q ) ) return false;
      if ( calendarView === 'day' || calendarView === 'month' ) {
        return taskDueOn( task, new Date( `${ selectedAgendaDate }T12:00:00` ) );
      }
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
  }, [ calendarMonth, calendarView, priorityFilter, selectedAgendaDate, selectedPlanId, subjectFilterId, taskSearch, taskSort, tasks ] );

  const monthGoalStats = useMemo( () => {
    const targetYear = calendarMonth.getFullYear();
    const targetMonth = calendarMonth.getMonth();
    const monthlySeconds = focusSessions
      .filter( ( s ) => {
        const dt = new Date( s.end_time || s.start_time );
        return dt.getFullYear() === targetYear && dt.getMonth() === targetMonth;
      } )
      .reduce( ( sum, s ) => sum + ( s.duration_seconds ?? 0 ), 0 );
    const monthlyHours = Math.floor( monthlySeconds / 3600 );
    const monthGoal = longTermGoals.find( ( g ) => g.level === 'monthly' && g.status !== 'archived' );
    const targetHours = monthGoal && monthGoal.target_minutes > 0 ? Math.max( 1, Math.round( monthGoal.target_minutes / 60 ) ) : 60;
    const progressPct = Math.min( 100, Math.round( ( monthlyHours / targetHours ) * 100 ) );
    return {
      title: monthGoal?.title || 'Month goal',
      doneHours: monthlyHours,
      targetHours,
      progressPct,
    };
  }, [ calendarMonth, focusSessions, longTermGoals ] );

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

  const closeFilterSheet = () => {
    setShowFilterSheet( false );
    onCloseExternalFilter?.();
  };

  const activeFilterCount =
    ( taskSearch.trim() ? 1 : 0 ) +
    ( subjectFilterId ? 1 : 0 ) +
    ( priorityFilter ? 1 : 0 ) +
    ( selectedPlanId ? 1 : 0 );

  const sectionsList: { id: LearnSection; label: string }[] = [
    { id: 'cards', label: 'Cards' },
    { id: 'exams', label: 'Exams' },
    { id: 'journal', label: 'Journal' },
    { id: 'planner', label: 'Planner' },
    { id: 'coach', label: 'Coach' },
  ];

  return (
    <View style={styles.container}>
      {!hideSectionTabs && (
        <View style={styles.nav}>
          {sectionsList.slice( 0, 4 ).map( ( item ) => {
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
                <Text
                  style={{
                    color: active ? colors.onAccent : colors.text,
                    fontWeight: '600',
                    fontSize: 13,
                    textAlign: 'center',
                  }}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          } )}
        </View>
      )}

      {error ? (
        <Card variant="flat" style={styles.messageCard}>
          <Text style={[ styles.cardTitle, { color: colors.text } ]}>Study data could not be loaded</Text>
          <Text style={[ styles.body, { color: colors.textSecondary } ]}>{error}</Text>
          <Button title="Retry" onPress={() => void loadData()} variant="outline" size="sm" />
        </Card>
      ) : null}

      {section === 'coach' && (
        <View style={{ paddingTop: Spacing.xs }}>
          <SegmentedControl
            options={[
              { id: 'exam', label: 'Exam-Backward Plan' },
              { id: 'ai', label: 'AI Roadmap' },
            ]}
            selectedId={coachMode}
            onSelect={( next ) => setCoachMode( next as 'exam' | 'ai' )}
          />

          {coachMode === 'exam' ? (
            <View style={{ marginTop: Spacing.md, gap: Spacing.xs }}>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                Work backward from your exam date. Works completely offline—checks if your daily hours cover every topic before adding tasks.
              </Text>
              {exams.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                  <Chip
                    label="Custom exam"
                    selected={!selectedCoachExamId}
                    onPress={() => {
                      setSelectedCoachExamId( null );
                      setCoachWarning( null );
                    }}
                  />
                  {exams.map( ( exam ) => (
                    <Chip
                      key={exam.id}
                      label={exam.title}
                      selected={selectedCoachExamId === exam.id}
                      onPress={() => {
                        setSelectedCoachExamId( exam.id );
                        setExamCoachTitle( exam.title );
                        setExamCoachDate( exam.exam_date.slice( 0, 10 ) );
                        const pendingTopics = ( topics[ exam.id ] ?? [] )
                          .filter( ( t ) => !t.is_completed )
                          .map( ( t ) => t.title );
                        setExamCoachTopicsText( pendingTopics.join( '\n' ) );
                        setCoachWarning( null );
                      }}
                    />
                  ) )}
                </ScrollView>
              )}

              {!selectedCoachExamId && (
                <>
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>EXAM TITLE</Text>
                  <TextInput
                    value={examCoachTitle}
                    onChangeText={setExamCoachTitle}
                    placeholder="e.g. Data Structures Final"
                    placeholderTextColor={colors.textTertiary}
                    style={inputStyle}
                  />
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>EXAM DATE (YYYY-MM-DD)</Text>
                  <TextInput
                    value={examCoachDate}
                    onChangeText={setExamCoachDate}
                    placeholder="2026-12-30"
                    placeholderTextColor={colors.textTertiary}
                    style={inputStyle}
                  />
                </>
              )}

              <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>SYLLABUS TOPICS (ONE PER LINE OR COMMA-SEPARATED)</Text>
              <TextInput
                value={examCoachTopicsText}
                onChangeText={setExamCoachTopicsText}
                placeholder={'Trees & Graphs\nDynamic Programming\nSorting & Searching'}
                placeholderTextColor={colors.textTertiary}
                multiline
                style={[ inputStyle, styles.multilineInput ]}
              />

              <View style={styles.twoColRow}>
                <View style={styles.flex}>
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>HOURS FREE / DAY</Text>
                  <TextInput
                    value={examCoachHoursPerDay}
                    onChangeText={setExamCoachHoursPerDay}
                    keyboardType="decimal-pad"
                    placeholder="2"
                    placeholderTextColor={colors.textTertiary}
                    style={inputStyle}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>MIN / TOPIC</Text>
                  <TextInput
                    value={examCoachMinutesPerTopic}
                    onChangeText={setExamCoachMinutesPerTopic}
                    keyboardType="number-pad"
                    placeholder="60"
                    placeholderTextColor={colors.textTertiary}
                    style={inputStyle}
                  />
                </View>
              </View>

              {coachWarning ? (
                <Card variant="flat" style={{ padding: Spacing.md, marginTop: Spacing.xs, borderWidth: 1, borderColor: colors.warning }}>
                  <Text style={{ color: colors.warning, fontSize: Typography.fontSize.xs, fontWeight: '600', lineHeight: 18 }}>
                    {coachWarning}
                  </Text>
                </Card>
              ) : null}

              <Button
                title="Preview Editable Plan"
                onPress={generateOfflineExamPlan}
                style={{ marginTop: Spacing.sm }}
              />
            </View>
          ) : (
            <View style={{ marginTop: Spacing.md, gap: Spacing.xs }}>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                Describe any goal and get a multi-day roadmap powered by Study Coach. Review every suggested task before saving.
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
            </View>
          )}
        </View>
      )}

      {section === 'planner' && (
        <View>
          <View style={styles.plannerTopRow}>
            <View style={styles.flex}>
              <SegmentedControl
                options={[
                  { id: 'day', label: 'Day' },
                  { id: 'week', label: 'Week' },
                  { id: 'month', label: 'Month' },
                  { id: 'year', label: 'Year' },
                ]}
                selectedId={calendarView}
                onSelect={( view ) => setCalendarView( view as PlannerCalendarView )}
              />
            </View>
            {!hideSectionTabs && (
              <TouchableOpacity
                onPress={() => setShowFilterSheet( true )}
                accessibilityRole="button"
                accessibilityLabel="Planner filters and options"
                style={[ styles.filterIconBtn, { backgroundColor: colors.surfaceSecondary, borderColor: activeFilterCount > 0 ? colors.accent : colors.borderSubtle } ]}
              >
                <Ionicons name="options-outline" size={18} color={activeFilterCount > 0 ? colors.accent : colors.text} />
              </TouchableOpacity>
            )}
          </View>

          {activeFilterCount > 0 && (
            <View style={styles.activeFilterStrip}>
              <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                {activeFilterCount} filter{activeFilterCount > 1 ? 's' : ''} active · Sorted by {taskSort}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setTaskSearch( '' );
                  setSubjectFilterId( null );
                  setPriorityFilter( null );
                  setSelectedPlanId( null );
                }}
                hitSlop={8}
              >
                <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>Clear</Text>
              </TouchableOpacity>
            </View>
          )}

          {calendarView === 'year' ? (
            <View style={{ marginTop: Spacing.md }}>
              <YearlyGoalsPanel
                userId={userId}
                year={plannerYear}
                onChangeYear={setPlannerYear}
                goals={longTermGoals}
                tasks={tasks}
                sessions={focusSessions}
                subjects={subjects}
                onRefresh={loadData}
                onOpenMonth={( y, monthIdx ) => {
                  setCalendarMonth( new Date( y, monthIdx, 1 ) );
                  setSelectedAgendaDate( `${ y }-${ String( monthIdx + 1 ).padStart( 2, '0' ) }-01` );
                  setCalendarView( 'month' );
                }}
                onQuickCreateTaskForGoal={async ( goal ) => {
                  await learningRepository.createTask( userId, {
                    title: `${ goal.title } — Action step`,
                    goalId: goal.id,
                    subjectId: goal.subject_id,
                    dueAt: new Date( `${ selectedAgendaDate }T18:00:00` ).toISOString(),
                    priority: 2,
                    estimatedMinutes: 30,
                  } );
                  await loadData();
                  setCalendarView( 'day' );
                }}
              />
            </View>
          ) : (
            <>
              <View style={[ styles.calendarShell, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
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
                    <Ionicons name="chevron-back" size={18} color={colors.text} />
                  </TouchableOpacity>
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={[ styles.calendarTitle, { color: colors.text } ]} numberOfLines={1}>
                      {calendarView === 'month'
                        ? calendarMonth.toLocaleDateString( undefined, { month: 'long', year: 'numeric' } )
                        : calendarView === 'week'
                          ? formatWeekRangeLabel( selectedAgendaDate )
                          : formatHumanDate( selectedAgendaDate )}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      const nowD = new Date();
                      setSelectedAgendaDate( dateKey( nowD ) );
                      setCalendarMonth( new Date( nowD.getFullYear(), nowD.getMonth(), 1 ) );
                    }}
                    style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>Today</Text>
                  </TouchableOpacity>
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
                    <Ionicons name="chevron-forward" size={18} color={colors.text} />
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
                            onLongPress={() => router.push( `/planner/task-editor?dueDate=${ key }` as never )}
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
                ) : calendarView === 'week' ? (
                  <View style={styles.weekGridRow}>
                    {agendaDates.map( ( date ) => {
                      const key = dateKey( date );
                      const dayTasks = tasks.filter( ( task ) => taskDueOn( task, date ) );
                      const active = selectedAgendaDate === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          onLongPress={() => router.push( `/planner/task-editor?dueDate=${ key }` as never )}
                          onPress={() => {
                            if ( reschedulingTaskId ) {
                              const task = tasks.find( ( item ) => item.id === reschedulingTaskId );
                              if ( task ) void rescheduleTask( task, date );
                            } else {
                              setSelectedAgendaDate( key );
                            }
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`${ date.toLocaleDateString( undefined, { weekday: 'long', month: 'short', day: 'numeric' } ) }, ${ dayTasks.length } tasks`}
                          style={[ styles.weekDayCell, { backgroundColor: active ? colors.accent : colors.surfaceSecondary } ]}
                        >
                          <Text style={{ color: active ? colors.onAccent : colors.textSecondary, fontWeight: '600', fontSize: 11 }}>
                            {date.toLocaleDateString( undefined, { weekday: 'narrow' } )}
                          </Text>
                          <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 14 }}>
                            {date.getDate()}
                          </Text>
                          {dayTasks.length > 0 ? (
                            <View
                              style={[
                                styles.calendarIndicator,
                                { backgroundColor: active ? colors.onAccent : colors.accent },
                              ]}
                            />
                          ) : (
                            <View style={{ height: 5 }} />
                          )}
                        </TouchableOpacity>
                      );
                    } )}
                  </View>
                ) : null}
              </View>

              {calendarView === 'day' && (
                <DailyTimelineView
                  userId={userId}
                  dateKey={selectedAgendaDate}
                  tasks={tasks}
                  sessions={focusSessions}
                  exams={exams}
                  subjects={subjects}
                  onRefresh={loadData}
                />
              )}

              {( calendarView === 'month' || calendarView === 'week' ) && (
                <Card variant="flat" style={[ styles.monthGoalCard, { borderColor: colors.borderSubtle } ]}>
                  <View style={styles.monthGoalHeader}>
                    <View style={styles.flex}>
                      <Text style={{ color: colors.text, fontSize: Typography.fontSize.sm, fontWeight: '600' }} numberOfLines={1}>
                        {monthGoalStats.title}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 }}>
                        {monthGoalStats.doneHours} of {monthGoalStats.targetHours} study hours
                      </Text>
                    </View>
                    <Text style={{ color: colors.text, fontSize: Typography.fontSize.sm, fontWeight: '600', fontVariant: [ 'tabular-nums' ] }}>
                      {monthGoalStats.progressPct}%
                    </Text>
                  </View>
                  <View style={{ marginTop: Spacing.xs }}>
                    <ProgressBar progress={monthGoalStats.progressPct / 100} height={6} />
                  </View>
                </Card>
              )}

              {reschedulingTaskId ? (
                <View style={[ styles.rescheduleBanner, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.body, styles.flex, { color: colors.text, marginBottom: 0 } ]}>
                    Tap a date above to reschedule “{tasks.find( ( task ) => task.id === reschedulingTaskId )?.title}”.
                  </Text>
                  <TouchableOpacity onPress={() => setReschedulingTaskId( null )}>
                    <Ionicons name="close-circle-outline" size={22} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.agendaHeaderRow}>
                <Text style={[ styles.agendaHeadingTitle, { color: colors.text } ]} numberOfLines={1}>
                  {calendarView === 'week' ? `${ formatWeekRangeLabel( selectedAgendaDate ) } · Tasks` : `${ formatHumanDate( selectedAgendaDate ) } · Agenda`}
                </Text>
                <TouchableOpacity
                  onPress={() => setShowQuickAdd( ( cur ) => !cur )}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={{ color: colors.accent, fontSize: Typography.fontSize.sm, fontWeight: '600' }}>
                    {showQuickAdd ? 'Done' : '+ Add'}
                  </Text>
                </TouchableOpacity>
              </View>

              {showQuickAdd && (
                <View style={styles.actionsRow}>
                  <TextInput
                    value={quickTaskTitle}
                    onChangeText={setQuickTaskTitle}
                    placeholder={`Quick task for ${ formatHumanDate( selectedAgendaDate ) }…`}
                    placeholderTextColor={colors.textTertiary}
                    style={[ inputStyle, styles.inlineInput ]}
                  />
                  <Button
                    title="Add"
                    size="sm"
                    disabled={!quickTaskTitle.trim() || busy}
                    onPress={() => {
                      const titleToAdd = quickTaskTitle.trim();
                      if ( !titleToAdd ) return;
                      setQuickTaskTitle( '' );
                      setShowQuickAdd( false );
                      void runStudyAction( 'Add task', async () => {
                        await learningRepository.createTask( userId, {
                          title: titleToAdd,
                          planId: selectedPlanId,
                          subjectId: subjectFilterId,
                          dueAt: new Date( `${ selectedAgendaDate }T18:00:00` ).toISOString(),
                          priority: 2,
                          estimatedMinutes: 30,
                        } );
                      } );
                    }}
                  />
                </View>
              )}

              {exams
                .filter( ( e ) => e.exam_date.slice( 0, 10 ) === selectedAgendaDate )
                .map( ( exam ) => (
                  <View key={`due-exam-${ exam.id }`} style={[ styles.flatTaskRow, { borderBottomColor: colors.borderSubtle } ]}>
                    <Ionicons name="school-outline" size={20} color={colors.accent} />
                    <View style={styles.flex}>
                      <Text style={{ color: colors.text, fontSize: Typography.fontSize.sm, fontWeight: '600' }}>
                        Exam: {exam.title}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 }}>
                        {exam.start_time ? `Scheduled at ${ exam.start_time }` : 'Scheduled today'}
                      </Text>
                    </View>
                  </View>
                ) )}

              {tasks.length === 0 ? (
                <EmptyState icon="🗓️" title="Plan your next study block" description="Add a task with a due date, priority, and time estimate." actionLabel="Create a task" onAction={() => router.push( '/planner/task-editor' as never )} />
              ) : visibleTasks.length === 0 ? (
                <EmptyState icon="🗓️" title="Nothing scheduled" description="No tasks scheduled for this date." actionLabel="Add a task" onAction={() => router.push( `/planner/task-editor?dueDate=${ selectedAgendaDate }` as never )} />
              ) : (
                <View style={{ marginTop: Spacing.xs }}>
                  {visibleTasks.map( ( task ) => {
                    const subject = subjects.find( ( item ) => item.id === task.subject_id );
                    const focusedMinutes = Math.floor( ( taskFocusSeconds.get( task.id ) ?? 0 ) / 60 );
                    const isOverdue = Boolean( task.due_at && !task.completed_at && new Date( task.due_at ).getTime() < currentTime );
                    const menuOpen = expandedTaskMenuId === task.id;
                    return (
                      <View
                        key={task.id}
                        style={[
                          styles.flatTaskWrapper,
                          { borderBottomColor: colors.borderSubtle },
                          task.parent_task_id ? styles.subtaskCard : null,
                        ]}
                      >
                        <View style={styles.flatTaskRow}>
                          <TouchableOpacity
                            onPress={() => void runStudyAction( 'Update task', () => learningRepository.toggleTask( userId, task.id, !task.completed_at ) )}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: Boolean( task.completed_at ) }}
                            hitSlop={8}
                            style={[
                              styles.taskCheckCircle,
                              {
                                borderColor: task.completed_at ? colors.accent : colors.border,
                                backgroundColor: task.completed_at ? colors.accent : 'transparent',
                              },
                            ]}
                          >
                            {task.completed_at ? (
                              <Ionicons name="checkmark" size={14} color={colors.onAccent} />
                            ) : null}
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => void runStudyAction( 'Update task', () => learningRepository.toggleTask( userId, task.id, !task.completed_at ) )}
                            style={styles.flex}
                          >
                            <Text
                              style={[
                                { color: task.completed_at ? colors.textTertiary : colors.text, fontSize: Typography.fontSize.base, fontWeight: '500' },
                                task.completed_at ? { textDecorationLine: 'line-through' } : null,
                              ]}
                              numberOfLines={1}
                            >
                              {task.title}
                            </Text>
                            <Text style={{ color: isOverdue ? colors.danger : colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 }} numberOfLines={1}>
                              {subject?.name ?? 'General'} · {task.estimated_minutes} min
                              {focusedMinutes > 0 ? ` · ${ focusedMinutes }m focused` : ''}
                              {isOverdue && task.due_at ? ` · ${ formatDueStatus( task.due_at, new Date( currentTime ) ) }` : ''}
                            </Text>
                          </TouchableOpacity>
                          {!task.completed_at && (
                            <TouchableOpacity
                              onPress={() => {
                                useTimerStore.getState().selectTask( task.id );
                                useTimerStore.getState().selectSubject( task.subject_id );
                                router.push( '/(tabs)/timer' );
                              }}
                              style={styles.taskAction}
                              accessibilityRole="button"
                              accessibilityLabel={`Start focus session for ${ task.title }`}
                            >
                              <Ionicons name="play-circle-outline" size={20} color={colors.accent} />
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            onPress={() => setExpandedTaskMenuId( menuOpen ? null : task.id )}
                            style={styles.taskAction}
                            accessibilityRole="button"
                            accessibilityLabel={`More options for ${ task.title }`}
                          >
                            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
                          </TouchableOpacity>
                        </View>
                        {menuOpen && (
                          <View style={[ styles.actionsRow, { paddingBottom: Spacing.sm } ]}>
                            <Button
                              title="Edit"
                              size="sm"
                              variant="outline"
                              onPress={() => {
                                setExpandedTaskMenuId( null );
                                router.push( `/planner/task-editor?id=${ task.id }` as never );
                              }}
                            />
                            {!task.parent_task_id && (
                              <Button
                                title="Subtask"
                                size="sm"
                                variant="outline"
                                onPress={() => {
                                  setExpandedTaskMenuId( null );
                                  router.push( `/planner/task-editor?parentTaskId=${ task.id }` as never );
                                }}
                              />
                            )}
                            <Button
                              title="Reschedule"
                              size="sm"
                              variant="outline"
                              onPress={() => {
                                setExpandedTaskMenuId( null );
                                setReschedulingTaskId( task.id );
                              }}
                            />
                            <Button
                              title="Delete"
                              size="sm"
                              variant="ghost"
                              onPress={() => {
                                Alert.alert( 'Delete task?', `Remove "${ task.title }" from your planner?`, [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Delete',
                                    style: 'destructive',
                                    onPress: () => {
                                      setExpandedTaskMenuId( null );
                                      void runStudyAction( 'Delete task', () => learningRepository.deleteTask( userId, task.id ) );
                                    },
                                  },
                                ] );
                              }}
                            />
                          </View>
                        )}
                      </View>
                    );
                  } )}
                </View>
              )}
            </>
          )}
        </View>
      )}

      {section === 'cards' && (
        <View>
          {cards.length > 0 && (
            <>
              <View style={[ styles.reviewHero, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
                <View style={styles.reviewHeroTop}>
                  <View style={styles.flex}>
                    <Text style={[ styles.reviewEyebrow, { color: colors.accent } ]}>DAILY REVIEW</Text>
                    <View style={styles.reviewCountRow}>
                      <Text style={[ styles.reviewCount, { color: colors.text } ]}>{deckStats.due}</Text>
                      <Text style={[ styles.reviewDueLabel, { color: colors.textSecondary } ]}>
                        {deckStats.due === 1 ? 'card due' : 'cards due'}
                      </Text>
                    </View>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]}>
                      {deckStats.due > 0 ? 'Ready for a quick recall session.' : 'Your review queue is clear.'}
                    </Text>
                  </View>
                  <View style={[ styles.reviewIconWrap, { backgroundColor: colors.accentLight } ]}>
                    <Ionicons name="albums-outline" size={24} color={colors.accent} />
                  </View>
                </View>
                <View style={[ styles.reviewMetrics, { borderTopColor: colors.borderSubtle } ]}>
                  <Text style={[ styles.reviewMetric, { color: colors.textSecondary } ]}>{deckStats.total} cards</Text>
                  <Text style={[ styles.reviewMetric, { color: colors.textSecondary } ]}>{deckStats.mastery}% mastery</Text>
                  <Button
                    title={deckStats.due > 0 ? 'Review due cards' : 'Practice cards'}
                    onPress={() => onStartCardReview?.( reviewQueue.length > 0 ? reviewQueue : filteredCards )}
                    disabled={!filteredCards.length}
                    icon={<Ionicons name="arrow-forward" size={18} color={colors.onAccent} />}
                    style={styles.reviewAction}
                  />
                </View>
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
            </>
          )}

          {cards.length === 0 ? (
            <EmptyState
              icon="🧠"
              title="No cards yet"
              description="Create your first flashcard to begin spaced repetition."
              actionLabel={onStartCardReview ? undefined : 'Create flashcard'}
              onAction={onStartCardReview ? undefined : () => openForm( 'card' )}
            />
          ) : filteredCards.length === 0 ? (
            <EmptyState
              icon="🔎"
              title="No matching cards"
              description="Try another search or clear the selected deck."
              actionLabel="Clear filters"
              onAction={() => {
                setCardSearch( '' );
                setSelectedDeckId( null );
              }}
            />
          ) : !onStartCardReview && reviewQueue.length > 0 ? reviewQueue.slice( 0, 1 ).map( ( card ) => {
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
          } ) : null}

          {filteredCards.length > 0 && (
            <View style={[ styles.headingRow, { marginTop: Spacing.md } ]}>
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Your cards ({filteredCards.length})</Text>
              <Button
                title="Import / export"
                onPress={() => setImportModalOpen( true )}
                variant="ghost"
                size="sm"
                icon={<Ionicons name="swap-vertical-outline" size={18} color={colors.accent} />}
              />
            </View>
          )}
          {filteredCards.map( ( card ) => (
            <Card key={`manage-${ card.id }`} variant="outlined" style={styles.itemCard}>
              <View style={styles.headingRow}>
                <View style={styles.flex}>
                  <Text style={[ styles.cardTitle, { color: colors.text } ]} numberOfLines={2}>{card.question}</Text>
                  <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                    {card.topic ?? 'No topic'} · {card.interval_days}d interval · {formatDueStatus( card.due_at )}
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
            {exams.length > 0 && (
              <Button title="Add exam" onPress={() => router.push( '/exams/editor' as never )} variant="outline" size="sm" />
            )}
          </View>
          {exams.length === 0 ? (
            <EmptyState
              icon="🎓"
              title="No exams planned"
              description="Schedule an exam date, start time, and syllabus checklist with one tap."
              actionLabel="Schedule Exam"
              onAction={() => router.push( '/exams/editor' as never )}
            />
          ) : exams.map( ( exam ) => {
            const examTopics = topics[ exam.id ] ?? [];
            const completed = examTopics.filter( ( topic ) => topic.is_completed ).length;
            const syllabusRatio = examTopics.length > 0 ? completed / examTopics.length : 0;
            return (
              <FlowCard key={exam.id} variant="contour" radius="standard" accentColor="#D97706" style={styles.itemCard}>
                <View style={styles.headingRow}>
                  <View style={styles.flex}>
                    <Text style={[ styles.cardTitle, { color: colors.text } ]}>{exam.title}</Text>
                    <Text style={[ styles.body, { color: colors.accent } ]}>
                      {daysUntil( exam.exam_date )} days left · {formatHumanDate( exam.exam_date )}
                      {exam.start_time ? ` · ${ exam.start_time }${ exam.end_time ? `–${ exam.end_time }` : '' }` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => router.push( `/exams/editor?id=${ exam.id }` as never )}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${ exam.title }`}
                    style={styles.taskAction}
                  >
                    <Ionicons name="pencil-outline" size={18} color={colors.textSecondary} />
                  </TouchableOpacity>
                  <Badge
                    label={`${ completed }/${ examTopics.length } syllabus`}
                    color={colors.accent}
                    backgroundColor={colors.accentLight}
                  />
                </View>
                <AnimatedProgressFill progress={syllabusRatio} height={7} />
                <Text style={[ styles.caption, { color: colors.textSecondary, marginTop: Spacing.xs } ]}>
                  Syllabus completion reflects checked topics, not predicted score.
                </Text>
                {examTopics.map( ( topic ) => (
                  <TouchableOpacity
                    key={topic.id}
                    onPress={() => void runStudyAction( 'Update topic', () => learningRepository.toggleExamTopic( userId, topic.id, !topic.is_completed ) )}
                    accessibilityRole="checkbox" accessibilityState={{checked:!!topic.is_completed}}
                    style={[styles.topicRow, {borderLeftWidth:3,borderColor:topic.is_completed ? colors.success : colors.border, paddingLeft:12, minHeight:44}]}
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
                {exam.subject_id ? (
                  <View style={[ styles.actionsRow, { marginTop: Spacing.xs, flexWrap: 'wrap' } ]}>
                    <Chip
                      label={`${ tasks.filter( ( t ) => !t.completed_at && t.subject_id === exam.subject_id ).length } tasks`}
                      onPress={() => router.push( '/planner' as never )}
                    />
                    <Chip
                      label={`${ cards.filter( ( c ) => c.subject_id === exam.subject_id ).length } cards`}
                      onPress={() => router.push( '/learn/cards' as never )}
                    />
                    <Chip
                      label={`${ notes.filter( ( n ) => n.subject_id === exam.subject_id ).length } notes`}
                      onPress={() => router.push( '/learn/journal' as never )}
                    />
                  </View>
                ) : null}
                <TouchableOpacity
                  onPress={() => Alert.alert( 'Delete exam?', 'The exam and its syllabus topics will be removed.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => void runStudyAction( 'Delete exam', () => learningRepository.deleteExam( userId, exam.id ) ) },
                  ] )}
                  style={{ marginTop: Spacing.sm }}
                >
                  <Text style={[ styles.caption, { color: colors.danger } ]}>Delete exam</Text>
                </TouchableOpacity>
              </FlowCard>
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
                    🔒 Private by default — sharing requires explicit consent
                  </Text>
                </View>
                {notes.length > 0 && (
                  <Button title="Write note" onPress={() => router.push( '/journal/editor' as never )} variant="outline" size="sm" />
                )}
              </View>
              <TextInput
                value={noteSearch}
                onChangeText={setNoteSearch}
                placeholder="Search journal entries or tags..."
                placeholderTextColor={colors.textTertiary}
                style={inputStyle}
              />
              {filteredNotes.length === 0 ? (
                <EmptyState icon="✍️" title="Capture what you learn" description="Record reflections, tough concepts, mood, and tomorrow's priorities." actionLabel="Write note" onAction={() => router.push( '/journal/editor' as never )} />
              ) : filteredNotes.map( ( note ) => (
                <Card key={note.id} variant="outlined" style={[styles.itemCard, {borderLeftWidth:4,borderLeftColor:colors.accent}]}>
                  <TouchableOpacity
                    onPress={() => router.push( `/journal/editor?id=${ note.id }` as never )}
                  >
                    <View style={styles.headingRow}>
                      <Text style={[ styles.cardTitle, { color: colors.text, flex: 1 } ]}>{note.title}</Text>
                      {note.mood ? (
                        <Text style={{ fontSize: 16 }}>
                          {MOODS.find( ( m ) => m.id === note.mood )?.emoji ?? ''}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]} numberOfLines={4}>{stripMarkdownPreview( note.content )}</Text>
                    <Text style={[ styles.caption, { color: colors.textTertiary } ]}>
                      {formatHumanDate( note.entry_date ?? note.created_at )}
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

      {/* Create / Edit Contextual Modal (Plan / Flashcard / Deck) */}
      <Modal visible={activeForm !== null} transparent animationType={isReduced ? 'none' : 'slide'} onRequestClose={resetForm}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                {activeForm === 'plan'
                  ? 'New study plan'
                  : activeForm === 'deck'
                    ? 'New flashcard deck'
                    : editingCardId
                      ? 'Edit flashcard'
                      : 'New flashcard'}
              </Text>
              <TextInput
                value={title}
                onChangeText={( txt ) => {
                  setTitle( txt );
                  if ( activeForm === 'plan' ) {
                    void saveDraft( 'study_plan', userId, 'new', { title: txt, details } );
                  }
                }}
                placeholder={activeForm === 'card' ? 'Question' : activeForm === 'deck' ? 'Deck title' : 'Title'}
                placeholderTextColor={colors.textTertiary}
                style={inputStyle}
              />
              {activeForm !== 'plan' && (
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  placeholder={activeForm === 'card' ? 'Answer' : 'Description (optional)'}
                  placeholderTextColor={colors.textTertiary}
                  multiline={activeForm === 'card'}
                  style={[ inputStyle, activeForm === 'card' ? styles.multilineInput : null ]}
                />
              )}
              {activeForm === 'card' && (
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
              {( activeForm === 'card' || activeForm === 'deck' ) && subjects.length > 0 && (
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
                  title={activeForm === 'card' && editingCardId ? 'Save changes' : 'Save'}
                  onPress={() => void handleSave()}
                  loading={busy}
                  style={styles.flex}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Planner Filters & Options Bottom Sheet */}
      <Modal
        visible={showFilterSheet || externalFilterOpen}
        transparent
        animationType={isReduced ? 'none' : 'slide'}
        onRequestClose={closeFilterSheet}
      >
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={[ styles.headingRow, { marginBottom: Spacing.sm } ]}>
                <Text style={[ styles.sectionTitle, { color: colors.text, marginBottom: 0 } ]}>Planner options</Text>
                <TouchableOpacity onPress={closeFilterSheet} hitSlop={8}>
                  <Ionicons name="close" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary } ]}>SEARCH TASKS</Text>
              <TextInput
                value={taskSearch}
                onChangeText={setTaskSearch}
                placeholder="Search by title or notes…"
                placeholderTextColor={colors.textTertiary}
                style={inputStyle}
              />

              <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>SORT BY</Text>
              <View style={styles.sortRow}>
                {( [
                  { id: 'priority', label: 'Priority' },
                  { id: 'due', label: 'Due Date' },
                  { id: 'duration', label: 'Duration' },
                ] as const ).map( ( opt ) => (
                  <Chip key={opt.id} label={opt.label} selected={taskSort === opt.id} onPress={() => setTaskSort( opt.id )} />
                ) )}
              </View>

              <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>SUBJECT FILTER</Text>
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

              <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary, marginTop: Spacing.sm } ]}>PRIORITY FILTER</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                <Chip label="All" selected={priorityFilter === null} onPress={() => setPriorityFilter( null )} />
                {( [ 1, 2, 3, 4 ] as StudyPriority[] ).map( ( value ) => (
                  <Chip
                    key={value}
                    label={`P${ value }`}
                    selected={priorityFilter === value}
                    onPress={() => setPriorityFilter( priorityFilter === value ? null : value )}
                  />
                ) )}
              </ScrollView>

              {plans.length > 0 && (
                <>
                  <Text style={[ styles.inputFieldLabel, { color: colors.textSecondary, marginTop: Spacing.sm } ]}>STUDY PLAN</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                    <Chip label="All plans" selected={!selectedPlanId} onPress={() => setSelectedPlanId( null )} />
                    {plans.map( ( plan ) => (
                      <Chip
                        key={plan.id}
                        label={plan.title}
                        selected={selectedPlanId === plan.id}
                        onPress={() => setSelectedPlanId( selectedPlanId === plan.id ? null : plan.id )}
                      />
                    ) )}
                  </ScrollView>
                </>
              )}

              <View style={[ styles.actionsRow, { marginTop: Spacing.md } ]}>
                <Button
                  title="New study plan"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    closeFilterSheet();
                    void loadDraft<{ title?: string; details?: string }>( 'study_plan', userId, 'new' ).then( ( draft ) => {
                      openForm( 'plan' );
                      if ( draft?.title ) {
                        setTitle( draft.title );
                        setDetails( draft.details ?? '' );
                      }
                    } );
                  }}
                />
                {( calendarView === 'week' || calendarView === 'month' ) && (
                  <Button
                    title={calendarView === 'week' ? 'Copy prev week' : 'Copy prev month'}
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      closeFilterSheet();
                      void runStudyAction( 'Copy schedule', async () => {
                        const copied = calendarView === 'week'
                          ? await plannerRepository.copyPreviousWeek( userId, startOfWeek( new Date( `${ selectedAgendaDate }T12:00:00` ) ) )
                          : await plannerRepository.copyPreviousMonth( userId, calendarMonth.getFullYear(), calendarMonth.getMonth() );
                        Alert.alert(
                          copied > 0 ? 'Schedule Copied' : 'Nothing to Copy',
                          copied > 0 ? `Added ${ copied } task(s) from the previous period.` : 'No dated tasks existed in the previous period.'
                        );
                      } );
                    }}
                  />
                )}
                <Button
                  title="Study Coach"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    closeFilterSheet();
                    router.push( '/learn/coach' as never );
                  }}
                />
                {userId !== 'guest_user' && (
                  <Button
                    title="Shared plans"
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      closeFilterSheet();
                      router.push( '/planner/shared' as never );
                    }}
                  />
                )}
              </View>

              <View style={[ styles.actionsRow, { marginTop: Spacing.md } ]}>
                <Button
                  title="Reset filters"
                  variant="ghost"
                  onPress={() => {
                    setTaskSearch( '' );
                    setSubjectFilterId( null );
                    setPriorityFilter( null );
                    setSelectedPlanId( null );
                  }}
                  style={styles.flex}
                />
                <Button title="Done" onPress={closeFilterSheet} style={styles.flex} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Flashcards Import / Export Modal */}
      <Modal visible={importModalOpen} transparent animationType={isReduced ? 'none' : 'fade'} onRequestClose={() => setImportModalOpen( false )}>
        <View style={[ styles.modalBackdrop, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modal, { backgroundColor: colors.surface } ]}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Import & export flashcards</Text>
              <Text style={[ styles.caption, { color: colors.textSecondary, marginBottom: Spacing.sm } ]}>
                Paste CSV, TSV (Anki tab-separated), or JSON (question, answer, topic). Duplicate questions are automatically skipped.
              </Text>
              <TextInput
                value={importDraft}
                onChangeText={setImportDraft}
                placeholder={'question,answer,topic\nWhat is O(log n)?,Binary search,Algorithms'}
                placeholderTextColor={colors.textTertiary}
                multiline
                style={[ inputStyle, styles.multilineInput ]}
              />
              <View style={[ styles.actionsRow, { marginTop: Spacing.sm } ]}>
                <Button
                  title="Export JSON"
                  variant="outline"
                  size="sm"
                  disabled={cards.length === 0}
                  onPress={() => void shareText( '7ask Flashcards JSON', exportFlashcardsToJson( filteredCards ) )}
                  style={styles.flex}
                />
                <Button
                  title="Export CSV"
                  variant="outline"
                  size="sm"
                  disabled={cards.length === 0}
                  onPress={() => void shareText( '7ask Flashcards CSV', exportFlashcardsToCsv( filteredCards ) )}
                  style={styles.flex}
                />
              </View>
              <View style={[ styles.actionsRow, { marginTop: Spacing.md } ]}>
                <Button title="Cancel" variant="ghost" onPress={() => setImportModalOpen( false )} style={styles.flex} />
                <Button
                  title="Import valid cards"
                  disabled={!importDraft.trim() || busy}
                  loading={busy}
                  onPress={() => {
                    const parsed = parseFlashcardImport( importDraft, cards );
                    if ( parsed.validRows.length === 0 ) {
                      Alert.alert(
                        'Nothing to import',
                        `Found 0 new valid cards (${ parsed.skippedDuplicates } duplicates, ${ parsed.invalidRows } invalid rows).`
                      );
                      return;
                    }
                    void runStudyAction( 'Import flashcards', async () => {
                      for ( const row of parsed.validRows ) {
                        await learningRepository.createFlashcard( userId, {
                          question: row.question,
                          answer: row.answer,
                          topic: row.topic ?? 'Imported',
                          deckId: selectedDeckId,
                        } );
                      }
                      setImportDraft( '' );
                      setImportModalOpen( false );
                      Alert.alert(
                        'Import complete',
                        `Added ${ parsed.validRows.length } card(s). Skipped ${ parsed.skippedDuplicates } duplicate(s) and ${ parsed.invalidRows } invalid row(s).`
                      );
                    } );
                  }}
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
              {pendingPlanPreview?.warningMessage ? (
                <Text style={{ color: colors.warning, fontSize: Typography.fontSize.xs, fontWeight: '600', marginBottom: Spacing.xs }}>
                  {pendingPlanPreview.warningMessage}
                </Text>
              ) : null}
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
  nav: { flexDirection: 'row', gap: 6, paddingVertical: Spacing.sm },
  navItem: {
    flex: 1,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachCollapsedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  sectionTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700', marginBottom: Spacing.xs },
  reviewHero: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, marginBottom: Spacing.sm },
  reviewHeroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  reviewEyebrow: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  reviewCountRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs, marginTop: Spacing.xs },
  reviewCount: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  reviewDueLabel: { fontSize: Typography.fontSize.base, fontWeight: '600' },
  reviewIconWrap: { width: 48, height: 48, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center' },
  reviewMetrics: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.sm },
  reviewMetric: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  reviewAction: { flexGrow: 1 },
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
  plannerTopRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
  filterIconBtn: { width: 40, height: 40, borderRadius: BorderRadius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  activeFilterStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.xs },
  twoColRow: { flexDirection: 'row', gap: Spacing.sm },
  calendarShell: { borderRadius: BorderRadius.xl, borderWidth: 1, paddingHorizontal: Spacing.sm, paddingBottom: Spacing.sm },
  calendarHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.xs, marginBottom: Spacing.xs },
  monthGoalCard: { padding: Spacing.md, marginTop: Spacing.sm, borderWidth: 1 },
  monthGoalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  agendaHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.lg, marginBottom: Spacing.xs },
  agendaHeadingTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  flatTaskWrapper: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.xs },
  flatTaskRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  taskCheckCircle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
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
  weekGridRow: { flexDirection: 'row', gap: 4, paddingBottom: Spacing.xs },
  weekDayCell: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
    paddingVertical: 6,
    gap: 2,
  },
  agendaDay: { minWidth: 74, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, gap: 2 },
  taskAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  topicRow: { paddingVertical: Spacing.sm },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, minHeight: 48, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, marginTop: Spacing.sm },
  inlineInput: { flex: 1, marginTop: 0 },
  multilineInput: { minHeight: 96, textAlignVertical: 'top' },
  priority: { padding: Spacing.sm, borderRadius: BorderRadius.md, minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  modal: { maxHeight: '90%', borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg },
} );
