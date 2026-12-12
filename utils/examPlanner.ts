import type { StudyPriority } from '../types';

export interface ExamPlanTaskDraft {
  title: string;
  details: string;
  dueDate: string;
  estimatedMinutes: number;
  priority: StudyPriority;
  subjectId?: string | null;
}

export interface ExamBackwardPlanInput {
  examTitle: string;
  examDateIso: string;
  topics: string[];
  hoursFreePerDay: number;
  minutesPerTopic?: number;
  subjectId?: string | null;
  todayIso?: string;
}

export interface ExamBackwardPlanResult {
  planTitle: string;
  tasks: ExamPlanTaskDraft[];
  daysAvailable: number;
  totalMinutesNeeded: number;
  totalMinutesAvailable: number;
  warningMessage: string | null;
}

function parseIsoDay(iso: string): Date {
  const clean = iso.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function formatIsoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Rule-based exam-backward study planner that works offline without AI.
 * Schedules syllabus topics and a final revision block backward from the exam date
 * up to today, warning clearly when daily available hours are insufficient.
 */
export function buildExamBackwardPlan(input: ExamBackwardPlanInput): ExamBackwardPlanResult {
  const cleanTitle = input.examTitle.trim() || 'Upcoming Exam';
  const today = parseIsoDay(input.todayIso || formatIsoDay(new Date()));
  const examDate = parseIsoDay(input.examDateIso);

  const msPerDay = 86_400_000;
  const rawDiffDays = Math.round((examDate.getTime() - today.getTime()) / msPerDay);
  // Reserve at least 1 study day (today) even if exam is today or tomorrow.
  const daysAvailable = Math.max(1, Math.min(90, rawDiffDays));

  const cleanedTopics = input.topics
    .map((t) => t.trim())
    .filter(Boolean);

  const effectiveTopics =
    cleanedTopics.length > 0
      ? cleanedTopics
      : [`Core concepts for ${cleanTitle}`, `Practice problems — ${cleanTitle}`];

  const minutesPerTopic = Math.max(20, Math.min(240, Math.round(input.minutesPerTopic ?? 60)));
  const dailyBudgetMinutes = Math.max(15, Math.min(720, Math.round((input.hoursFreePerDay || 1) * 60)));

  // Add a final full-review block on the last available day before the exam.
  const studyItems = [
    ...effectiveTopics.map((topic, idx) => ({
      title: `Study: ${topic}`,
      details: `Syllabus topic ${idx + 1} of ${effectiveTopics.length} for ${cleanTitle}`,
      estimatedMinutes: minutesPerTopic,
      priority: (idx < Math.ceil(effectiveTopics.length / 2) ? 1 : 2) as StudyPriority,
    })),
    {
      title: `Final mock & revision — ${cleanTitle}`,
      details: `Timed practice and weak-spot review before exam day`,
      estimatedMinutes: Math.min(dailyBudgetMinutes, Math.max(45, minutesPerTopic)),
      priority: 1 as StudyPriority,
    },
  ];

  const totalMinutesNeeded = studyItems.reduce((sum, item) => sum + item.estimatedMinutes, 0);
  const totalMinutesAvailable = daysAvailable * dailyBudgetMinutes;

  let warningMessage: string | null = null;
  if (totalMinutesNeeded > totalMinutesAvailable) {
    const neededHoursPerDay = (totalMinutesNeeded / daysAvailable / 60).toFixed(1);
    const freeHoursPerDay = (dailyBudgetMinutes / 60).toFixed(1);
    warningMessage = `${freeHoursPerDay} h/day is not enough to cover all ${studyItems.length} study blocks in ${daysAvailable} day(s). You need ~${neededHoursPerDay} h/day or fewer topics.`;
  }

  // Distribute items across [today .. today + daysAvailable - 1]
  // Final revision sits on the last available study day; topics spread evenly backwards.
  const drafts: ExamPlanTaskDraft[] = [];
  const topicItems = studyItems.slice(0, studyItems.length - 1);
  const revisionItem = studyItems[studyItems.length - 1];

  const topicSlots = Math.max(1, daysAvailable > 1 ? daysAvailable - 1 : 1);
  topicItems.forEach((item, index) => {
    const dayOffset =
      topicItems.length === 1
        ? 0
        : Math.min(
            topicSlots - 1,
            Math.floor((index * topicSlots) / topicItems.length)
          );
    const d = new Date(today);
    d.setDate(d.getDate() + dayOffset);
    drafts.push({
      ...item,
      dueDate: formatIsoDay(d),
      subjectId: input.subjectId ?? null,
    });
  });

  const revDate = new Date(today);
  revDate.setDate(revDate.getDate() + Math.max(0, daysAvailable - 1));
  drafts.push({
    ...revisionItem,
    dueDate: formatIsoDay(revDate),
    subjectId: input.subjectId ?? null,
  });

  drafts.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    planTitle: `${cleanTitle} Study Plan`,
    tasks: drafts,
    daysAvailable,
    totalMinutesNeeded,
    totalMinutesAvailable,
    warningMessage,
  };
}
