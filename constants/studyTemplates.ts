import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StudyPriority } from '../types';

export interface StudyTemplateTask {
  title: string;
  details: string;
  dayOffset: number;
  estimatedMinutes: number;
  priority: StudyPriority;
}

export interface StudyTemplate {
  id: string;
  name: string;
  category:
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'exam'
    | 'deep_work'
    | 'habit'
    | 'detox'
    | 'collaborative';
  description: string;
  isCustom?: boolean;
  tasks: StudyTemplateTask[];
}

export const BUILTIN_STUDY_TEMPLATES: StudyTemplate[] = [
  {
    id: 'tpl-daily-study',
    name: 'Daily study schedule',
    category: 'daily',
    description: 'Balanced morning core work, midday practice, and evening flashcard review.',
    tasks: [
      { title: 'Core concept block', details: 'Focused deep reading or lecture notes', dayOffset: 0, estimatedMinutes: 50, priority: 1 },
      { title: 'Practice problem set', details: 'Solve active recall exercises', dayOffset: 0, estimatedMinutes: 45, priority: 2 },
      { title: 'Evening spaced repetition', details: 'Review due flashcards and wrap up notes', dayOffset: 0, estimatedMinutes: 20, priority: 3 },
    ],
  },
  {
    id: 'tpl-weekly-plan',
    name: 'Weekly study plan',
    category: 'weekly',
    description: '7-day cadence with syllabus blocks, midweek check, and Sunday review.',
    tasks: [
      { title: 'Set weekly priorities', details: 'Select top 3 goals for the week', dayOffset: 0, estimatedMinutes: 20, priority: 2 },
      { title: 'Deep study sprint', details: 'Tackle highest-priority chapter', dayOffset: 1, estimatedMinutes: 60, priority: 1 },
      { title: 'Midweek active recall check', details: 'Timed quiz or past paper section', dayOffset: 3, estimatedMinutes: 45, priority: 2 },
      { title: 'Weekly review & backlog cleanup', details: 'Summarize learnings and reschedule carryover', dayOffset: 6, estimatedMinutes: 30, priority: 3 },
    ],
  },
  {
    id: 'tpl-monthly-revision',
    name: 'Monthly revision plan',
    category: 'monthly',
    description: 'Structured 4-week consolidation checkpoints.',
    tasks: [
      { title: 'Week 1: Audit weak topics', details: 'List gaps across all active subjects', dayOffset: 0, estimatedMinutes: 30, priority: 2 },
      { title: 'Week 2: Core concept rebuild', details: 'Revise weak modules and make summary cards', dayOffset: 7, estimatedMinutes: 60, priority: 1 },
      { title: 'Week 3: Timed mock session', details: 'Simulate exam conditions', dayOffset: 14, estimatedMinutes: 90, priority: 1 },
      { title: 'Week 4: Final polish & flashcards', details: 'Clear remaining due cards', dayOffset: 21, estimatedMinutes: 45, priority: 2 },
    ],
  },
  {
    id: 'tpl-exam-prep',
    name: 'Examination preparation',
    category: 'exam',
    description: 'Three-stage exam prep: syllabus sweep, past papers, and light final review.',
    tasks: [
      { title: 'Syllabus checklist pass', details: 'Verify all exam topics and mark gaps', dayOffset: 0, estimatedMinutes: 30, priority: 1 },
      { title: 'Past paper timed practice', details: 'Full section under timer with no notes', dayOffset: 1, estimatedMinutes: 60, priority: 1 },
      { title: 'Error log review', details: 'Turn missed questions into flashcards', dayOffset: 2, estimatedMinutes: 35, priority: 2 },
    ],
  },
  {
    id: 'tpl-deep-work',
    name: 'Deep Work routine',
    category: 'deep_work',
    description: 'Distraction-free 90-minute block plus structured shutdown.',
    tasks: [
      { title: '90m distraction-free deep block', details: 'Enable Strict Protection and silent phone', dayOffset: 0, estimatedMinutes: 90, priority: 1 },
      { title: 'Shutdown note & next step', details: 'Record where you stopped for tomorrow', dayOffset: 0, estimatedMinutes: 10, priority: 3 },
    ],
  },
  {
    id: 'tpl-habit-routine',
    name: 'Habit routine',
    category: 'habit',
    description: 'Anchor consistent daily study momentum.',
    tasks: [
      { title: '15m warm-up review', details: 'Low-friction start to build momentum', dayOffset: 0, estimatedMinutes: 15, priority: 2 },
      { title: '25m focused Pomodoro', details: 'Single subject, zero multitasking', dayOffset: 0, estimatedMinutes: 25, priority: 2 },
    ],
  },
  {
    id: 'tpl-detox-routine',
    name: 'Digital detox routine',
    category: 'detox',
    description: 'Reclaim attention with intentional screen breaks and offline reading.',
    tasks: [
      { title: 'Enable evening app restrictions', details: 'Schedule blocking for high-distraction apps', dayOffset: 0, estimatedMinutes: 10, priority: 2 },
      { title: '30m screen-free reading', details: 'Physical textbook or printed notes', dayOffset: 0, estimatedMinutes: 30, priority: 3 },
    ],
  },
  {
    id: 'tpl-collab-plan',
    name: 'Collaborative study plan',
    category: 'collaborative',
    description: 'Shared accountability milestones for study buddies or rooms.',
    tasks: [
      { title: 'Sync study room goals', details: 'Agree on 50m shared focus target', dayOffset: 0, estimatedMinutes: 15, priority: 2 },
      { title: '50m silent group focus', details: 'Work quietly in a shared Focus Room', dayOffset: 0, estimatedMinutes: 50, priority: 1 },
      { title: 'Share key takeaway', details: 'Post concise summary to your study group', dayOffset: 0, estimatedMinutes: 10, priority: 3 },
    ],
  },
];

const CUSTOM_TEMPLATES_KEY = ( userId: string ) => `custom_templates:${ userId }`;

export async function getCustomTemplates( userId: string ): Promise<StudyTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem( CUSTOM_TEMPLATES_KEY( userId ) );
    if ( !raw ) return [];
    const parsed = JSON.parse( raw );
    return Array.isArray( parsed ) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCustomTemplate( userId: string, template: StudyTemplate ): Promise<StudyTemplate[]> {
  const existing = await getCustomTemplates( userId );
  const next = [ { ...template, isCustom: true }, ...existing.filter( ( t ) => t.id !== template.id ) ];
  await AsyncStorage.setItem( CUSTOM_TEMPLATES_KEY( userId ), JSON.stringify( next ) );
  return next;
}
