import type { FocusSession, StudyTask, Subject, Flashcard, StudyGoal } from '../types';
import type { WeeklyRecapData } from '../types/messaging';

export interface PassportMilestone {
  id: string;
  category: 'Focus' | 'Subjects' | 'Exams' | 'Collaborative' | 'Detox' | 'Challenges' | 'Consistency';
  title: string;
  description: string;
  icon: string;
  thresholdLabel: string;
  isEarned: (ctx: PassportEvalContext) => boolean;
}

export interface PassportEvalContext {
  totalFocusMinutes: number;
  completedSessions: number;
  streakDays: number;
  subjectsCount: number;
  completedExams: number;
  detoxMinutes: number;
  collaborativeSessions: number;
  challengesCompleted: number;
}

export const STUDY_PASSPORT_MILESTONES: PassportMilestone[] = [
  {
    id: 'focus_first_hour',
    category: 'Focus',
    title: 'First Focused Hour',
    description: 'Log 60 cumulative focus minutes.',
    icon: '⏱️',
    thresholdLabel: '60m focus',
    isEarned: (c) => c.totalFocusMinutes >= 60,
  },
  {
    id: 'focus_ten_hours',
    category: 'Focus',
    title: 'Deep Focus Initiate',
    description: 'Complete 600 focus minutes.',
    icon: '🌿',
    thresholdLabel: '10h focus',
    isEarned: (c) => c.totalFocusMinutes >= 600,
  },
  {
    id: 'focus_fifty_hours',
    category: 'Focus',
    title: 'Scholarly Endurance',
    description: 'Accumulate 3,000 focus minutes.',
    icon: '🏛️',
    thresholdLabel: '50h focus',
    isEarned: (c) => c.totalFocusMinutes >= 3000,
  },
  {
    id: 'subject_explorer',
    category: 'Subjects',
    title: 'Multi-Subject Explorer',
    description: 'Track study work across 3 or more subjects.',
    icon: '📚',
    thresholdLabel: '3+ subjects',
    isEarned: (c) => c.subjectsCount >= 3,
  },
  {
    id: 'exam_ready',
    category: 'Exams',
    title: 'Exam Benchmarker',
    description: 'Complete at least 1 practice or mock exam.',
    icon: '📝',
    thresholdLabel: '1+ exam',
    isEarned: (c) => c.completedExams >= 1,
  },
  {
    id: 'collab_partner',
    category: 'Collaborative',
    title: 'Study Together Ally',
    description: 'Contribute to collaborative focus or accountability sessions.',
    icon: '🤝',
    thresholdLabel: '1+ shared session',
    isEarned: (c) => c.collaborativeSessions >= 1,
  },
  {
    id: 'detox_guardian',
    category: 'Detox',
    title: 'Distraction Shield',
    description: 'Finish 30+ minutes of digital detox lock time.',
    icon: '🛡️',
    thresholdLabel: '30m detox',
    isEarned: (c) => c.detoxMinutes >= 30,
  },
  {
    id: 'challenge_finisher',
    category: 'Challenges',
    title: 'Goal Finisher',
    description: 'Reach target completion in a study challenge.',
    icon: '🏅',
    thresholdLabel: '1+ challenge',
    isEarned: (c) => c.challengesCompleted >= 1,
  },
  {
    id: 'consistency_7d',
    category: 'Consistency',
    title: '7-Day Flow Rhythm',
    description: 'Maintain an active 7-day focus streak.',
    icon: '🔥',
    thresholdLabel: '7-day streak',
    isEarned: (c) => c.streakDays >= 7,
  },
  {
    id: 'consistency_30d',
    category: 'Consistency',
    title: 'Monthly Rhythm Master',
    description: 'Maintain a 30-day study consistency streak.',
    icon: '✨',
    thresholdLabel: '30-day streak',
    isEarned: (c) => c.streakDays >= 30,
  },
];

export function computeWeeklyRecap(input: {
  sessions: Pick<FocusSession, 'start_time' | 'duration_seconds' | 'status' | 'session_type' | 'subject_id'>[];
  tasks: Pick<StudyTask, 'completed_at'>[];
  subjects: Pick<Subject, 'id' | 'name'>[];
  flashcards: Pick<Flashcard, 'updated_at' | 'correct_count' | 'incorrect_count'>[];
  weeklyGoalMinutes?: number;
  goals?: Pick<StudyGoal, 'goal_type' | 'target_minutes'>[];
  now?: Date;
}): WeeklyRecapData {
  const now = input.now ?? new Date();
  const weekEnd = new Date(now);
  weekEnd.setHours(23, 59, 59, 999);
  const weekStart = new Date(weekEnd);
  weekStart.setDate(weekEnd.getDate() - 6);
  weekStart.setHours(0, 0, 0, 0);

  const prevStart = new Date(weekStart);
  prevStart.setDate(weekStart.getDate() - 7);
  const prevEnd = new Date(weekStart.getTime() - 1);

  const subjectMap = new Map<string, string>();
  for (const subj of input.subjects) {
    subjectMap.set(subj.id, subj.name);
  }

  let currentSeconds = 0;
  let completedSessions = 0;
  let prevSeconds = 0;
  const subjectSeconds = new Map<string, number>();

  for (const s of input.sessions) {
    if (s.status !== 'completed' || s.session_type === 'break') continue;
    const t = new Date(s.start_time).getTime();
    const secs = Math.max(0, s.duration_seconds ?? 0);
    if (t >= weekStart.getTime() && t <= weekEnd.getTime()) {
      currentSeconds += secs;
      completedSessions += 1;
      const subjName = s.subject_id ? (subjectMap.get(s.subject_id) ?? 'General') : 'General';
      subjectSeconds.set(subjName, (subjectSeconds.get(subjName) ?? 0) + secs);
    } else if (t >= prevStart.getTime() && t <= prevEnd.getTime()) {
      prevSeconds += secs;
    }
  }

  const tasksCompleted = input.tasks.filter((task) => {
    if (!task.completed_at) return false;
    const t = new Date(task.completed_at).getTime();
    return t >= weekStart.getTime() && t <= weekEnd.getTime();
  }).length;

  const flashcardsReviewed = input.flashcards.filter((card) => {
    const activityCount = (card.correct_count ?? 0) + (card.incorrect_count ?? 0);
    if (activityCount <= 0) return false;
    const t = new Date(card.updated_at).getTime();
    return t >= weekStart.getTime() && t <= weekEnd.getTime();
  }).length;

  const totalFocusMinutes = Math.round(currentSeconds / 60);
  const previousWeekMinutes = prevSeconds > 0 ? Math.round(prevSeconds / 60) : null;
  const weekOverWeekDeltaPercent =
    previousWeekMinutes && previousWeekMinutes > 0
      ? Math.round(((totalFocusMinutes - previousWeekMinutes) / previousWeekMinutes) * 100)
      : null;

  const explicitWeeklyGoal = input.goals?.find((g) => g.goal_type === 'weekly')?.target_minutes;
  const targetMinutes = Math.max(60, explicitWeeklyGoal ?? input.weeklyGoalMinutes ?? 300);
  const goalCompletionPercent = Math.min(100, Math.round((totalFocusMinutes / targetMinutes) * 100));

  const topSubjects = Array.from(subjectSeconds.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([subjectName, secs]) => ({ subjectName, minutes: Math.round(secs / 60) }));

  const milestonesUnlocked: string[] = [];
  if (completedSessions >= 1) milestonesUnlocked.push('Completed study sessions');
  if (totalFocusMinutes >= targetMinutes) milestonesUnlocked.push('Weekly focus goal reached');
  if (tasksCompleted >= 5) milestonesUnlocked.push('Task momentum (5+ tasks)');
  if (flashcardsReviewed >= 10) milestonesUnlocked.push('Active recall practice');

  return {
    weekStartIso: weekStart.toISOString(),
    weekEndIso: weekEnd.toISOString(),
    totalFocusMinutes,
    completedSessions,
    tasksCompleted,
    flashcardsReviewed,
    topSubjects,
    goalCompletionPercent,
    previousWeekMinutes,
    weekOverWeekDeltaPercent,
    milestonesUnlocked,
  };
}
