import type { FocusSession, Habit, HabitCompletion, StudyExam, StudyTask, Subject } from '../types';
import { toLocalDateKey } from './dateUtils';
import { isHabitDueOnDate } from './habitUtils';

export type HomeSituation =
  | 'active_focus'
  | 'offline'
  | 'before_exam'
  | 'night'
  | 'morning'
  | 'evening'
  | 'afternoon';

export interface HomeContextSummary {
  situation: HomeSituation;
  eyebrow: string;
  headline: string;
  subline: string;
  primaryActionLabel: string;
  primaryRoute: string;
  overdueCount: number;
  todayTasksCount: number;
  dueHabitsCount: number;
  dueCardsCount: number;
  nearestExam: { exam: StudyExam; daysLeft: number } | null;
}

export function buildHomeContextSummary( params: {
  now?: Date;
  isOffline: boolean;
  timerStatus: string;
  timerRemainingSeconds: number;
  activeSubjectName?: string | null;
  tasks: StudyTask[];
  exams: StudyExam[];
  habits: Habit[];
  habitCompletions: HabitCompletion[];
  dueCardsCount: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
  subjects: Subject[];
} ): HomeContextSummary {
  const now = params.now ?? new Date();
  const hour = now.getHours();
  const todayKey = toLocalDateKey( now );
  const todayStartMs = new Date( `${ todayKey }T00:00:00` ).getTime();
  const todayEndMs = new Date( `${ todayKey }T23:59:59` ).getTime();

  const openTasks = params.tasks.filter( ( t ) => !t.completed_at );
  const overdueCount = openTasks.filter( ( t ) => t.due_at && Date.parse( t.due_at ) < todayStartMs ).length;
  const todayTasksCount = openTasks.filter( ( t ) => {
    if ( !t.due_at ) return false;
    const ms = Date.parse( t.due_at );
    return ms >= todayStartMs && ms <= todayEndMs;
  } ).length;

  const completedHabitsSet = new Set(
    params.habitCompletions.filter( ( c ) => c.completed_date === todayKey ).map( ( c ) => c.habit_id )
  );
  const dueHabitsCount = params.habits.filter(
    ( h ) => isHabitDueOnDate( h, now ) && !completedHabitsSet.has( h.id )
  ).length;

  const nearestExam = params.exams
    .map( ( exam ) => {
      const examMs = Date.parse( `${ exam.exam_date.slice( 0, 10 ) }T09:00:00` );
      const daysLeft = Math.ceil( ( examMs - now.getTime() ) / 86_400_000 );
      return { exam, daysLeft };
    } )
    .filter( ( item ) => item.daysLeft >= 0 && item.daysLeft <= 7 )
    .sort( ( a, b ) => a.daysLeft - b.daysLeft )[ 0 ] ?? null;

  if ( params.timerStatus === 'running' || params.timerStatus === 'paused' || params.timerStatus === 'break' ) {
    const minsLeft = Math.max( 1, Math.ceil( params.timerRemainingSeconds / 60 ) );
    return {
      situation: 'active_focus',
      eyebrow: params.timerStatus === 'paused' ? 'SESSION PAUSED' : 'ACTIVE FOCUS',
      headline: params.activeSubjectName
        ? `${ params.activeSubjectName } · ${ minsLeft }m left`
        : `Focus session in progress`,
      subline: 'Stay on track or jump right back to your timer.',
      primaryActionLabel: 'Return to timer',
      primaryRoute: '/(tabs)/timer',
      overdueCount,
      todayTasksCount,
      dueHabitsCount,
      dueCardsCount: params.dueCardsCount,
      nearestExam,
    };
  }

  if ( params.isOffline ) {
    return {
      situation: 'offline',
      eyebrow: 'OFFLINE READY',
      headline: 'Personal focus & revision available',
      subline: `${ openTasks.length } local tasks · ${ params.dueCardsCount } cards ready offline`,
      primaryActionLabel: 'Start offline focus',
      primaryRoute: '/(tabs)/timer',
      overdueCount,
      todayTasksCount,
      dueHabitsCount,
      dueCardsCount: params.dueCardsCount,
      nearestExam,
    };
  }

  if ( nearestExam ) {
    return {
      situation: 'before_exam',
      eyebrow: nearestExam.daysLeft === 0 ? 'EXAM TODAY' : `EXAM IN ${ nearestExam.daysLeft }D`,
      headline: nearestExam.exam.title,
      subline: `${ params.dueCardsCount } flashcards due · ${ overdueCount + todayTasksCount } revision tasks`,
      primaryActionLabel: 'Open exam prep',
      primaryRoute: '/learn/exams',
      overdueCount,
      todayTasksCount,
      dueHabitsCount,
      dueCardsCount: params.dueCardsCount,
      nearestExam,
    };
  }

  if (hour < 5 || hour >= 21) {
    return {
      situation: 'night', eyebrow: 'NIGHT NOTES',
      headline: 'Save a thought for tomorrow',
      subline: 'Leave a short note and let the day settle.',
      primaryActionLabel: 'Journal', primaryRoute: '/learn/journal',
      overdueCount, todayTasksCount, dueHabitsCount, dueCardsCount: params.dueCardsCount, nearestExam,
    };
  }

  if ( hour < 12 ) {
    return {
      situation: 'morning',
      eyebrow: 'MORNING PLAN',
      headline: todayTasksCount + overdueCount > 0
        ? `${ todayTasksCount + overdueCount } priorities ready for today`
        : 'Set your first study block',
      subline: `${ params.subjects.length } subjects · ${ params.dailyGoalMinutes }m daily target`,
      primaryActionLabel: todayTasksCount + overdueCount > 0 ? 'Open planner' : 'Add first task',
      primaryRoute: todayTasksCount + overdueCount > 0 ? '/planner' : '/planner/task-editor',
      overdueCount,
      todayTasksCount,
      dueHabitsCount,
      dueCardsCount: params.dueCardsCount,
      nearestExam,
    };
  }

  if ( hour >= 17 ) {
    const remainingMins = Math.max( 0, params.dailyGoalMinutes - params.todayMinutes );
    const taskWord = openTasks.length === 1 ? 'task' : 'tasks';
    return {
      situation: 'evening',
      eyebrow: 'EVENING WRAP-UP',
      headline: remainingMins === 0
        ? 'Daily study goal reached'
        : `${ remainingMins }m left for today’s goal`,
      subline: `${ openTasks.length } open ${ taskWord } · reflect in your journal`,
      primaryActionLabel: 'Write reflection',
      primaryRoute: '/journal/editor',
      overdueCount,
      todayTasksCount,
      dueHabitsCount,
      dueCardsCount: params.dueCardsCount,
      nearestExam,
    };
  }

  return {
    situation: 'afternoon',
    eyebrow: 'TODAY’S MOMENTUM',
    headline: `${ params.todayMinutes } of ${ params.dailyGoalMinutes } min focused`,
    subline: `${ dueHabitsCount } habits due · ${ params.dueCardsCount } flashcards waiting`,
    primaryActionLabel: 'Start focus',
    primaryRoute: '/(tabs)/timer',
    overdueCount,
    todayTasksCount,
    dueHabitsCount,
    dueCardsCount: params.dueCardsCount,
    nearestExam,
  };
}
