// Project Adaptive — Student Intelligent Preparation Engine
// Pure, deterministic, offline-first algorithms with ZERO paid AI dependencies.
// Honest metadata: never labels unverified starter templates as official syllabi.
// Never invents predicted exam ranks or diagnoses mental health conditions.

import type {
  DifficultyLevel,
  ExamTemplateMeta,
  MistakeCategory,
  MistakeRecord,
  MockExamRecord,
  PlannedStudyBlock,
  PriorityLevel,
  QuestionPracticeLog,
  ReportSharingSettings,
  StudyPlanResult,
  SyllabusNode,
  UnifiedRevisionItem,
} from '../types/adaptive';

// ─── 1. Versioned Examination Templates ───────────────────────────────────────
export const EXAM_TEMPLATES: ExamTemplateMeta[] = [
  {
    id: 'jee_main_adv',
    name: 'JEE Main & Advanced',
    shortName: 'JEE',
    category: 'competitive',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against NTA / IIT official notification)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Verify exact chapter weightage with the official NTA / JEE Advanced bulletin.',
    defaultSubjects: [
      {
        name: 'Physics',
        color: '#5B8DEF',
        sampleUnits: [
          { name: 'Mechanics', chapters: ['Kinematics', 'Laws of Motion', 'Work, Energy & Power', 'Rotational Motion'] },
          { name: 'Electromagnetism', chapters: ['Electrostatics', 'Current Electricity', 'Magnetism'] },
        ],
      },
      {
        name: 'Chemistry',
        color: '#E07A5F',
        sampleUnits: [
          { name: 'Physical Chemistry', chapters: ['Mole Concept', 'Thermodynamics', 'Chemical Equilibrium'] },
          { name: 'Organic Chemistry', chapters: ['General Organic Chemistry', 'Hydrocarbons', 'Aldehydes & Ketones'] },
        ],
      },
      {
        name: 'Mathematics',
        color: '#4CAF93',
        sampleUnits: [
          { name: 'Calculus', chapters: ['Limits & Continuity', 'Differentiation', 'Integration'] },
          { name: 'Algebra', chapters: ['Quadratic Equations', 'Matrices & Determinants', 'Probability'] },
        ],
      },
    ],
  },
  {
    id: 'neet_ug',
    name: 'NEET UG',
    shortName: 'NEET',
    category: 'competitive',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against NMC / NTA official syllabus)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Always cross-check against the latest NMC / NTA bulletin.',
    defaultSubjects: [
      {
        name: 'Biology',
        color: '#52B788',
        sampleUnits: [
          { name: 'Human Physiology', chapters: ['Breathing & Exchange', 'Body Fluids & Circulation', 'Neural Control'] },
          { name: 'Genetics & Evolution', chapters: ['Principles of Inheritance', 'Molecular Basis of Inheritance'] },
        ],
      },
      {
        name: 'Physics',
        color: '#5B8DEF',
        sampleUnits: [{ name: 'Core Physics', chapters: ['Motion', 'Optics', 'Modern Physics'] }],
      },
      {
        name: 'Chemistry',
        color: '#E07A5F',
        sampleUnits: [{ name: 'Core Chemistry', chapters: ['Atomic Structure', 'Equilibrium', 'Biomolecules'] }],
      },
    ],
  },
  {
    id: 'upsc_cse',
    name: 'UPSC Civil Services',
    shortName: 'UPSC',
    category: 'competitive',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against UPSC official notification)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Refer to the official UPSC notification for exact optional & GS syllabus.',
    defaultSubjects: [
      { name: 'Polity & Governance', color: '#6C8EAD', sampleUnits: [{ name: 'Constitution', chapters: ['Preamble & Rights', 'Parliament', 'Judiciary'] }] },
      { name: 'History & Culture', color: '#C98A5B', sampleUnits: [{ name: 'Modern India', chapters: ['1857 to 1905', 'Freedom Movement'] }] },
      { name: 'Economy', color: '#58A67A', sampleUnits: [{ name: 'Macroeconomy', chapters: ['National Income', 'Monetary Policy', 'Budget'] }] },
      { name: 'Geography', color: '#5E9CA0', sampleUnits: [{ name: 'Indian Geography', chapters: ['Monsoon', 'Drainage Systems', 'Resources'] }] },
    ],
  },
  {
    id: 'gate',
    name: 'GATE',
    shortName: 'GATE',
    category: 'competitive',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against organizing IIT GATE syllabus)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Customize for your GATE paper code.',
    defaultSubjects: [
      { name: 'Engineering Mathematics', color: '#5B8DEF', sampleUnits: [{ name: 'Foundations', chapters: ['Linear Algebra', 'Calculus', 'Probability'] }] },
      { name: 'Core Subject', color: '#7D6EE7', sampleUnits: [{ name: 'Unit 1', chapters: ['Core Concepts', 'Problem Solving', 'PYQ Practice'] }] },
      { name: 'General Aptitude', color: '#52B788', sampleUnits: [{ name: 'Aptitude', chapters: ['Quantitative', 'Analytical', 'Verbal'] }] },
    ],
  },
  {
    id: 'cat',
    name: 'CAT',
    shortName: 'CAT',
    category: 'competitive',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against official IIM CAT portal)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Customize sections and mock targets as needed.',
    defaultSubjects: [
      { name: 'VARC', color: '#9C7AE5', sampleUnits: [{ name: 'Comprehension', chapters: ['Reading Comprehension', 'Para Jumbles', 'Para Summary'] }] },
      { name: 'DILR', color: '#E08C5F', sampleUnits: [{ name: 'Sets', chapters: ['Arrangements', 'Tables & Charts', 'Games & Tournaments'] }] },
      { name: 'Quant', color: '#5B8DEF', sampleUnits: [{ name: 'Core Quant', chapters: ['Arithmetic', 'Algebra', 'Geometry'] }] },
    ],
  },
  {
    id: 'cbse_boards',
    name: 'CBSE / Board Exams',
    shortName: 'Boards',
    category: 'board',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'User-editable starter structure (verify against CBSE / state board curriculum)',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Editable starter outline only. Add or edit chapters to match your exact board syllabus.',
    defaultSubjects: [
      { name: 'Mathematics', color: '#5B8DEF', sampleUnits: [{ name: 'Term 1', chapters: ['Chapter 1', 'Chapter 2'] }] },
      { name: 'Science', color: '#52B788', sampleUnits: [{ name: 'Term 1', chapters: ['Chapter 1', 'Chapter 2'] }] },
      { name: 'English', color: '#D48C70', sampleUnits: [{ name: 'Literature', chapters: ['Prose', 'Poetry'] }] },
    ],
  },
  {
    id: 'college_semester',
    name: 'College Semester',
    shortName: 'Semester',
    category: 'college',
    examYear: 2026,
    templateVersion: '1.0.0-starter',
    source: 'Custom academic template',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Customize courses, units, and internal exam dates to match your university syllabus.',
    defaultSubjects: [
      { name: 'Core Course 1', color: '#5B8DEF', sampleUnits: [{ name: 'Module 1', chapters: ['Foundations', 'Applications'] }] },
      { name: 'Core Course 2', color: '#52B788', sampleUnits: [{ name: 'Module 1', chapters: ['Key Concepts', 'Lab Work'] }] },
    ],
  },
  {
    id: 'custom_exam',
    name: 'Custom Exam / Goal',
    shortName: 'Custom',
    category: 'custom',
    examYear: 2026,
    templateVersion: '1.0.0',
    source: 'User-defined',
    verifiedDate: null,
    isVerifiedOfficial: false,
    disclaimer: 'Build your own subjects, chapters, and topics from scratch.',
    defaultSubjects: [],
  },
];

export function instantiateTemplateNodes(
  templateId: string,
  userId: string,
  examId: string,
  nowIso = new Date().toISOString()
): SyllabusNode[] {
  const template = EXAM_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return [];
  const nodes: SyllabusNode[] = [];
  let order = 0;

  const examNodeId = `${examId}_root`;
  nodes.push({
    id: examNodeId,
    userId,
    examId,
    parentId: null,
    type: 'exam',
    title: template.name,
    orderIndex: order++,
    state: 'not_started',
    estimatedMinutes: 0,
    actualMinutes: 0,
    difficulty: 'medium',
    priority: 'high',
    confidence: 3,
    questionsSolved: 0,
    notes: '',
    linkedFlashcardIds: [],
    linkedMistakeIds: [],
    dependsOnIds: [],
    revisionHistory: [],
    nextRevisionDueAt: null,
    updatedAt: nowIso,
  });

  for (const subject of template.defaultSubjects) {
    const subjectNodeId = `${examId}_sub_${order}`;
    nodes.push({
      id: subjectNodeId,
      userId,
      examId,
      parentId: examNodeId,
      type: 'subject',
      title: subject.name,
      orderIndex: order++,
      state: 'not_started',
      estimatedMinutes: 0,
      actualMinutes: 0,
      difficulty: 'medium',
      priority: 'high',
      confidence: 3,
      questionsSolved: 0,
      notes: '',
      linkedFlashcardIds: [],
      linkedMistakeIds: [],
      dependsOnIds: [],
      revisionHistory: [],
      nextRevisionDueAt: null,
      updatedAt: nowIso,
    });

    for (const unit of subject.sampleUnits) {
      const unitNodeId = `${examId}_unit_${order}`;
      nodes.push({
        id: unitNodeId,
        userId,
        examId,
        parentId: subjectNodeId,
        type: 'unit',
        title: unit.name,
        orderIndex: order++,
        state: 'not_started',
        estimatedMinutes: 0,
        actualMinutes: 0,
        difficulty: 'medium',
        priority: 'medium',
        confidence: 3,
        questionsSolved: 0,
        notes: '',
        linkedFlashcardIds: [],
        linkedMistakeIds: [],
        dependsOnIds: [],
        revisionHistory: [],
        nextRevisionDueAt: null,
        updatedAt: nowIso,
      });

      for (const chapter of unit.chapters) {
        nodes.push({
          id: `${examId}_ch_${order}`,
          userId,
          examId,
          parentId: unitNodeId,
          type: 'chapter',
          title: chapter,
          orderIndex: order++,
          state: 'not_started',
          estimatedMinutes: 90,
          actualMinutes: 0,
          difficulty: 'medium',
          priority: 'medium',
          confidence: 2,
          questionsSolved: 0,
          notes: '',
          linkedFlashcardIds: [],
          linkedMistakeIds: [],
          dependsOnIds: [],
          revisionHistory: [],
          nextRevisionDueAt: null,
          updatedAt: nowIso,
        });
      }
    }
  }
  return nodes;
}

// ─── 2. Hierarchical Syllabus Rollup Calculations ─────────────────────────────
export interface SyllabusCompletionStats {
  totalLeafNodes: number;
  completedLeafNodes: number;
  learningLeafNodes: number;
  revisionNeededLeafNodes: number;
  completionPercent: number;
  remainingMinutes: number;
  questionsSolved: number;
}

export function computeSyllabusStats(
  nodes: SyllabusNode[],
  rootParentId: string | null = null
): SyllabusCompletionStats {
  const byParent = new Map<string | null, SyllabusNode[]>();
  for (const node of nodes) {
    const key = node.parentId ?? null;
    const list = byParent.get(key) ?? [];
    list.push(node);
    byParent.set(key, list);
  }

  const leaves: SyllabusNode[] = [];
  const collectLeaves = (nodeId: string) => {
    const children = byParent.get(nodeId) ?? [];
    if (children.length === 0) {
      const self = nodes.find((n) => n.id === nodeId);
      if (self && self.type !== 'exam' && self.type !== 'subject' && self.type !== 'unit') {
        leaves.push(self);
      }
      return;
    }
    for (const child of children) collectLeaves(child.id);
  };

  if (rootParentId === null) {
    const roots = byParent.get(null) ?? [];
    for (const root of roots) collectLeaves(root.id);
  } else {
    collectLeaves(rootParentId);
  }

  let completedLeafNodes = 0;
  let learningLeafNodes = 0;
  let revisionNeededLeafNodes = 0;
  let remainingMinutes = 0;
  let questionsSolved = 0;

  for (const leaf of leaves) {
    questionsSolved += leaf.questionsSolved || 0;
    if (leaf.state === 'completed') {
      completedLeafNodes++;
    } else if (leaf.state === 'revision_needed') {
      revisionNeededLeafNodes++;
      remainingMinutes += Math.max(20, Math.round(leaf.estimatedMinutes * 0.35));
    } else if (leaf.state === 'learning') {
      learningLeafNodes++;
      remainingMinutes += Math.max(15, leaf.estimatedMinutes - leaf.actualMinutes);
    } else {
      remainingMinutes += Math.max(30, leaf.estimatedMinutes);
    }
  }

  const totalLeafNodes = leaves.length;
  const completionPercent =
    totalLeafNodes === 0 ? 0 : Math.round((completedLeafNodes / totalLeafNodes) * 100);

  return {
    totalLeafNodes,
    completedLeafNodes,
    learningLeafNodes,
    revisionNeededLeafNodes,
    completionPercent,
    remainingMinutes,
    questionsSolved,
  };
}

// ─── 3. Deterministic Constraint-Based Study Planner ──────────────────────────
const DIFFICULTY_WEIGHT: Record<DifficultyLevel, number> = {
  easy: 0.9,
  medium: 1.0,
  hard: 1.25,
};

const PRIORITY_WEIGHT: Record<PriorityLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function addDaysIso(dateStr: string, offset: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function generateDeterministicStudyPlan(input: {
  examId: string;
  examName: string;
  examDate: string | null;
  todayDate: string; // YYYY-MM-DD
  dailyAvailableMinutes: number;
  restDaysOfWeek?: number[]; // 0=Sun..6=Sat
  revisionBufferRatio?: number; // default 0.2
  nodes: SyllabusNode[];
  lockedBlocks?: PlannedStudyBlock[];
}): StudyPlanResult {
  const restDays = new Set(input.restDaysOfWeek ?? []);
  const bufferRatio = Math.max(0.1, Math.min(0.4, input.revisionBufferRatio ?? 0.2));
  const dailyCap = Math.max(30, Math.round(input.dailyAvailableMinutes));
  const locked = (input.lockedBlocks ?? []).filter((b) => b.locked);

  const daysRemaining = input.examDate
    ? Math.max(
        1,
        Math.ceil(
          (Date.parse(`${input.examDate}T12:00:00Z`) - Date.parse(`${input.todayDate}T12:00:00Z`)) /
            86_400_000
        )
      )
    : 30;

  const subjectLookup = new Map<string, string>();
  const parentLookup = new Map<string, string | null>();
  for (const n of input.nodes) {
    parentLookup.set(n.id, n.parentId);
    if (n.type === 'subject') subjectLookup.set(n.id, n.title);
  }
  const resolveSubjectName = (node: SyllabusNode): string => {
    let cur: string | null = node.id;
    let guard = 0;
    while (cur && guard++ < 8) {
      if (subjectLookup.has(cur)) return subjectLookup.get(cur)!;
      cur = parentLookup.get(cur) ?? null;
    }
    return input.examName;
  };

  // Eligible actionable nodes (chapter/topic/subtopic not completed)
  const completedIds = new Set(input.nodes.filter((n) => n.state === 'completed').map((n) => n.id));
  const actionable = input.nodes
    .filter(
      (n) =>
        (n.type === 'chapter' || n.type === 'topic' || n.type === 'subtopic') &&
        n.state !== 'completed'
    )
    .sort((a, b) => {
      // Dependencies first
      const aReady = a.dependsOnIds.every((id) => completedIds.has(id)) ? 1 : 0;
      const bReady = b.dependsOnIds.every((id) => completedIds.has(id)) ? 1 : 0;
      if (aReady !== bReady) return bReady - aReady;
      // Revision needed before brand new
      if (a.state === 'revision_needed' && b.state !== 'revision_needed') return -1;
      if (b.state === 'revision_needed' && a.state !== 'revision_needed') return 1;
      // Priority + low confidence + difficulty
      const scoreA = PRIORITY_WEIGHT[a.priority] * 2 + (5 - a.confidence) + DIFFICULTY_WEIGHT[a.difficulty];
      const scoreB = PRIORITY_WEIGHT[b.priority] * 2 + (5 - b.confidence) + DIFFICULTY_WEIGHT[b.difficulty];
      return scoreB - scoreA;
    });

  // Compute study days in window
  const studyDates: string[] = [];
  for (let i = 0; i < daysRemaining; i++) {
    const dateStr = addDaysIso(input.todayDate, i);
    const dayOfWeek = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
    if (!restDays.has(dayOfWeek)) studyDates.push(dateStr);
  }
  const effectiveStudyDays = Math.max(1, studyDates.length);
  const totalAvailableMinutes = effectiveStudyDays * dailyCap;
  const bufferMinutes = Math.round(totalAvailableMinutes * bufferRatio);
  const schedulableMinutes = totalAvailableMinutes - bufferMinutes;

  const totalRequiredMinutes = actionable.reduce((sum, node) => {
    const base =
      node.state === 'revision_needed'
        ? Math.max(25, Math.round(node.estimatedMinutes * 0.4))
        : Math.max(30, node.estimatedMinutes - node.actualMinutes);
    return sum + Math.round(base * DIFFICULTY_WEIGHT[node.difficulty]);
  }, 0);

  const isFeasible = totalRequiredMinutes <= schedulableMinutes;
  const capacityMessage = isFeasible
    ? `Plan fits comfortably with ${Math.round(bufferMinutes / 60)}h reserved for revision & delays.`
    : `Capacity alert: remaining work (~${Math.round(totalRequiredMinutes / 60)}h) exceeds available focus time (~${Math.round(schedulableMinutes / 60)}h) before the deadline. Prioritizing highest-impact topics first.`;

  const blocks: PlannedStudyBlock[] = [...locked];
  const dayUsed = new Map<string, number>();
  for (const b of locked) {
    dayUsed.set(b.date, (dayUsed.get(b.date) ?? 0) + b.durationMinutes);
  }

  let dayIdx = 0;
  const maxDayCapacity = Math.max(25, Math.round(dailyCap * (1 - bufferRatio)));
  const maxScheduleHorizon = Math.min(studyDates.length, 30);

  for (const node of actionable) {
    const needed =
      node.state === 'revision_needed'
        ? Math.max(25, Math.round(node.estimatedMinutes * 0.4))
        : Math.max(30, node.estimatedMinutes - node.actualMinutes);
    let remaining = Math.round(needed * DIFFICULTY_WEIGHT[node.difficulty]);

    while (remaining > 0 && dayIdx < maxScheduleHorizon) {
      const dateStr = studyDates[dayIdx];
      const used = dayUsed.get(dateStr) ?? 0;
      const free = maxDayCapacity - used;
      if (free < 20) {
        dayIdx++;
        continue;
      }
      const chunk = Math.min(remaining, Math.min(free, 60));
      const subjectName = resolveSubjectName(node);
      blocks.push({
        id: `plan_${node.id}_${dateStr}_${used}`,
        date: dateStr,
        nodeId: node.id,
        title: node.title,
        subjectName,
        durationMinutes: chunk,
        kind: node.state === 'revision_needed' ? 'revision' : 'study',
        priority: node.priority,
        reason:
          node.state === 'revision_needed'
            ? 'Revision needed to strengthen recall'
            : node.confidence <= 2
              ? `Low confidence (${node.confidence}/5) · ${node.priority} priority`
              : `${node.priority} priority · ${node.difficulty} difficulty`,
        locked: false,
        completed: false,
        missed: false,
      });
      dayUsed.set(dateStr, used + chunk);
      remaining -= chunk;
    }
  }

  const recommendations: string[] = [];
  if (!isFeasible) {
    recommendations.push('Prioritize high-priority & low-confidence chapters first.');
    recommendations.push('Consider adding 30–60 min/day or deferring low-yield topics.');
  }
  if (actionable.some((n) => n.state === 'revision_needed')) {
    recommendations.push('Clear due revisions before starting new heavy chapters.');
  }
  if (bufferMinutes >= 60) {
    recommendations.push(`Keep your ${Math.round(bufferMinutes / 60)}h buffer open for mocks and catch-up.`);
  }

  return {
    generatedAt: new Date().toISOString(),
    examId: input.examId,
    examName: input.examName,
    examDate: input.examDate,
    daysRemaining,
    totalRequiredMinutes,
    totalAvailableMinutes,
    bufferMinutes,
    isFeasible,
    capacityMessage,
    blocks,
    recommendations,
  };
}

/**
 * Reschedules missed study blocks into upcoming dates without duplicating
 * existing blocks or moving manually locked tasks.
 */
export function rescheduleMissedBlocks(
  blocks: PlannedStudyBlock[],
  todayDate: string,
  dailyMaxMinutes: number
): PlannedStudyBlock[] {
  const locked = blocks.filter((b) => b.locked);
  const completed = blocks.filter((b) => !b.locked && b.completed);
  const upcoming = blocks.filter((b) => !b.locked && !b.completed && !b.missed && b.date >= todayDate);
  const missed = blocks.filter((b) => !b.locked && !b.completed && (b.missed || b.date < todayDate));

  const usedByDate = new Map<string, number>();
  for (const b of [...locked, ...upcoming]) {
    usedByDate.set(b.date, (usedByDate.get(b.date) ?? 0) + b.durationMinutes);
  }
  const seenKeys = new Set(upcoming.map((b) => `${b.nodeId}|${b.date}|${b.kind}`));

  const rescheduled: PlannedStudyBlock[] = [];
  let offset = 0;
  for (const item of missed) {
    // Avoid duplicates if the same node is already queued on today or tomorrow
    if (upcoming.some((u) => u.nodeId === item.nodeId && u.kind === item.kind)) continue;
    let placed = false;
    while (!placed && offset < 30) {
      const targetDate = addDaysIso(todayDate, offset);
      const used = usedByDate.get(targetDate) ?? 0;
      const key = `${item.nodeId}|${targetDate}|${item.kind}`;
      if (used + item.durationMinutes <= dailyMaxMinutes && !seenKeys.has(key)) {
        rescheduled.push({
          ...item,
          id: `${item.id}_moved_${targetDate}`,
          date: targetDate,
          missed: false,
          reason: `Rescheduled from ${item.date}`,
        });
        usedByDate.set(targetDate, used + item.durationMinutes);
        seenKeys.add(key);
        placed = true;
      } else {
        offset++;
      }
    }
  }

  return [...locked, ...completed, ...upcoming, ...rescheduled].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}

// ─── 4. Adaptive Revision System (Day 1 / 3 / 7 / 21) ─────────────────────────
export const DEFAULT_REVISION_INTERVALS_DAYS = [1, 3, 7, 21] as const;

export function computeNextRevisionIntervalDays(input: {
  currentStepIndex: number; // 0->1d, 1->3d, 2->7d, 3->21d
  recallAccuracy: number; // 0..1
  confidence: number; // 1..5
  repeatedMistakes: number;
  difficulty: DifficultyLevel;
  daysToExam: number | null;
}): { nextStepIndex: number; intervalDays: number; nextDueAt: string } {
  let step = Math.max(0, Math.min(DEFAULT_REVISION_INTERVALS_DAYS.length - 1, input.currentStepIndex));

  if (input.recallAccuracy < 0.6 || input.confidence <= 2 || input.repeatedMistakes >= 2) {
    step = Math.max(0, step - 1);
  } else if (input.recallAccuracy >= 0.85 && input.confidence >= 4 && input.repeatedMistakes === 0) {
    step = Math.min(DEFAULT_REVISION_INTERVALS_DAYS.length - 1, step + 1);
  }

  let intervalDays: number = DEFAULT_REVISION_INTERVALS_DAYS[step];
  if (input.difficulty === 'hard') intervalDays = Math.max(1, Math.round(intervalDays * 0.8));
  if (input.daysToExam !== null && input.daysToExam <= 14) {
    intervalDays = Math.min(intervalDays, 3);
  } else if (input.daysToExam !== null && input.daysToExam <= 30) {
    intervalDays = Math.min(intervalDays, 7);
  }

  const nextDue = new Date();
  nextDue.setUTCDate(nextDue.getUTCDate() + intervalDays);
  return {
    nextStepIndex: step,
    intervalDays,
    nextDueAt: nextDue.toISOString(),
  };
}

/**
 * Deduplicates chapter revisions and linked flashcards into a single unified queue.
 */
export function buildUnifiedRevisionQueue(input: {
  nodes: SyllabusNode[];
  flashcards: Array<{ id: string; question: string; subjectName: string; dueAt: string }>;
  nowIso?: string;
}): UnifiedRevisionItem[] {
  const nowMs = Date.parse(input.nowIso ?? new Date().toISOString());
  const linkedCardIds = new Set<string>();
  const queue: UnifiedRevisionItem[] = [];

  for (const node of input.nodes) {
    if (node.state === 'revision_needed' || (node.nextRevisionDueAt && Date.parse(node.nextRevisionDueAt) <= nowMs)) {
      for (const cid of node.linkedFlashcardIds) linkedCardIds.add(cid);
      const daysOverdue = node.nextRevisionDueAt
        ? Math.max(0, (nowMs - Date.parse(node.nextRevisionDueAt)) / 86_400_000)
        : 1;
      queue.push({
        id: `rev_node_${node.id}`,
        kind: 'topic',
        sourceId: node.id,
        title: node.title,
        subjectName: node.type,
        dueAt: node.nextRevisionDueAt ?? new Date(nowMs).toISOString(),
        intervalDays: DEFAULT_REVISION_INTERVALS_DAYS[Math.min(3, node.revisionHistory.length)],
        priorityScore: (node.state === 'revision_needed' ? 50 : 20) + daysOverdue * 5 + (5 - node.confidence) * 4,
        reason:
          node.linkedFlashcardIds.length > 0
            ? `Topic revision (includes ${node.linkedFlashcardIds.length} linked cards)`
            : 'Scheduled spaced revision',
      });
    }
  }

  for (const card of input.flashcards) {
    if (linkedCardIds.has(card.id)) continue; // deduplicated into parent topic revision
    if (Date.parse(card.dueAt) <= nowMs) {
      queue.push({
        id: `rev_card_${card.id}`,
        kind: 'flashcard',
        sourceId: card.id,
        title: card.question,
        subjectName: card.subjectName,
        dueAt: card.dueAt,
        intervalDays: 1,
        priorityScore: 15,
        reason: 'Flashcard due for recall',
      });
    }
  }

  return queue.sort((a, b) => b.priorityScore - a.priorityScore);
}

// ─── 5. Mock Examination Analytics (NO fabricated rank predictions) ───────────
export interface MockAnalyticsSummary {
  totalMocks: number;
  latestAccuracyPercent: number | null;
  averageScorePercent: number | null;
  scoreTrendDelta: number | null; // latest - previous
  weakestSubjects: Array<{ subject: string; accuracyPercent: number; avgMarksPercent: number }>;
  avgMinutesPerAttemptedQuestion: number | null;
  disclaimer: string;
}

export function analyzeMockExams(mocks: MockExamRecord[]): MockAnalyticsSummary {
  if (mocks.length === 0) {
    return {
      totalMocks: 0,
      latestAccuracyPercent: null,
      averageScorePercent: null,
      scoreTrendDelta: null,
      weakestSubjects: [],
      avgMinutesPerAttemptedQuestion: null,
      disclaimer: 'Log mock examinations to see measured accuracy and score trends. No rank predictions are invented.',
    };
  }

  const sorted = [...mocks].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const scorePercents = sorted.map((m) =>
    m.totalMarks > 0 ? Math.round((m.obtainedMarks / m.totalMarks) * 100) : 0
  );
  const latest = sorted[sorted.length - 1];
  const latestAttempted = latest.correct + latest.incorrect;
  const latestAccuracyPercent =
    latestAttempted > 0 ? Math.round((latest.correct / latestAttempted) * 100) : null;

  const averageScorePercent = Math.round(
    scorePercents.reduce((sum, p) => sum + p, 0) / scorePercents.length
  );
  const scoreTrendDelta =
    scorePercents.length >= 2
      ? scorePercents[scorePercents.length - 1] - scorePercents[scorePercents.length - 2]
      : null;

  const subjectAgg = new Map<string, { correct: number; incorrect: number; obtained: number; total: number }>();
  let totalTime = 0;
  let totalAttempted = 0;

  for (const mock of sorted) {
    totalTime += mock.timeTakenMinutes;
    totalAttempted += mock.correct + mock.incorrect;
    for (const s of mock.subjectScores) {
      const cur = subjectAgg.get(s.subject) ?? { correct: 0, incorrect: 0, obtained: 0, total: 0 };
      cur.correct += s.correct;
      cur.incorrect += s.incorrect;
      cur.obtained += s.obtainedMarks;
      cur.total += s.totalMarks;
      subjectAgg.set(s.subject, cur);
    }
  }

  const weakestSubjects = Array.from(subjectAgg.entries())
    .map(([subject, s]) => ({
      subject,
      accuracyPercent: s.correct + s.incorrect > 0 ? Math.round((s.correct / (s.correct + s.incorrect)) * 100) : 0,
      avgMarksPercent: s.total > 0 ? Math.round((s.obtained / s.total) * 100) : 0,
    }))
    .sort((a, b) => a.avgMarksPercent - b.avgMarksPercent)
    .slice(0, 3);

  return {
    totalMocks: mocks.length,
    latestAccuracyPercent,
    averageScorePercent,
    scoreTrendDelta,
    weakestSubjects,
    avgMinutesPerAttemptedQuestion:
      totalAttempted > 0 ? Math.round((totalTime / totalAttempted) * 10) / 10 : null,
    disclaimer: 'Calculated strictly from your logged mock scores. No unvalidated rank predictions are shown.',
  };
}

// ─── 6. Intelligent Mistake Notebook Analysis ─────────────────────────────────
export const MISTAKE_CATEGORY_LABELS: Record<MistakeCategory, string> = {
  conceptual: 'Conceptual misunderstanding',
  calculation: 'Calculation error',
  silly: 'Silly mistake',
  time_pressure: 'Time pressure',
  interpretation: 'Incorrect interpretation',
  guessing: 'Guessing',
  memory: 'Memory failure',
};

export function analyzeMistakePatterns(mistakes: MistakeRecord[]): {
  total: number;
  unresolved: number;
  topCategory: MistakeCategory | null;
  byCategory: Array<{ category: MistakeCategory; label: string; count: number }>;
  recommendation: string;
} {
  const counts = new Map<MistakeCategory, number>();
  let unresolved = 0;
  for (const m of mistakes) {
    if (!m.resolved) unresolved++;
    counts.set(m.category, (counts.get(m.category) ?? 0) + Math.max(1, m.occurrences));
  }
  const byCategory = Array.from(counts.entries())
    .map(([category, count]) => ({
      category,
      label: MISTAKE_CATEGORY_LABELS[category],
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const topCategory = byCategory[0]?.category ?? null;
  const recommendations: Record<MistakeCategory, string> = {
    conceptual: 'Revisit core chapter notes and solve 5 untimed conceptual questions.',
    calculation: 'Slow down the final algebraic step and double-check units/signs.',
    silly: 'Create a 30-second question-reading checklist before selecting an option.',
    time_pressure: 'Practice timed 20-minute micro-sets to build pacing comfort.',
    interpretation: 'Underline keywords ("NOT", "EXCEPT", units) in every stem.',
    guessing: 'Use elimination carefully and avoid blind guesses on negative-marked exams.',
    memory: 'Convert each missed fact into a flashcard on the Day 1/3/7/21 queue.',
  };

  return {
    total: mistakes.length,
    unresolved,
    topCategory,
    byCategory,
    recommendation: topCategory
      ? recommendations[topCategory]
      : 'Log mistakes from tests and practice to uncover recurring patterns.',
  };
}

// ─── 7. PYQ & Question Practice Summary ───────────────────────────────────────
export function summarizeQuestionPractice(logs: QuestionPracticeLog[]) {
  let totalAttempted = 0;
  let totalCorrect = 0;
  let totalPyq = 0;
  const byYear = new Map<number, { attempted: number; correct: number }>();

  for (const log of logs) {
    totalAttempted += log.attempted;
    totalCorrect += log.correct;
    if (log.sourceType === 'pyq') {
      totalPyq += log.attempted;
      if (log.pyqYear) {
        const cur = byYear.get(log.pyqYear) ?? { attempted: 0, correct: 0 };
        cur.attempted += log.attempted;
        cur.correct += log.correct;
        byYear.set(log.pyqYear, cur);
      }
    }
  }

  return {
    totalAttempted,
    totalCorrect,
    accuracyPercent: totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : null,
    totalPyq,
    pyqByYear: Array.from(byYear.entries())
      .map(([year, v]) => ({
        year,
        attempted: v.attempted,
        accuracyPercent: v.attempted > 0 ? Math.round((v.correct / v.attempted) * 100) : 0,
      }))
      .sort((a, b) => b.year - a.year),
  };
}

// ─── 8. Opt-in Student Accountability Report (Privacy-First) ──────────────────
export function defaultReportSharingSettings(): ReportSharingSettings {
  return {
    enabled: false,
    recipientLabel: '',
    shareFocusMinutes: true,
    shareSyllabusProgress: true,
    shareRevisionCount: true,
    shareMockTrends: false,
    shareSleepCheckIns: false,
    shareStressCheckIns: false,
    shareAppUsage: false,
    sharePrivateNotes: false,
    updatedAt: new Date().toISOString(),
  };
}

export function buildSharedProgressSummary(
  settings: ReportSharingSettings,
  data: {
    focusMinutes: number;
    syllabusPercent: number;
    revisionsCompleted: number;
    latestMockAccuracy?: number | null;
  }
): Record<string, number | string> | null {
  if (!settings.enabled) return null;
  const payload: Record<string, number | string> = {};
  if (settings.shareFocusMinutes) payload.focusMinutes = data.focusMinutes;
  if (settings.shareSyllabusProgress) payload.syllabusPercent = data.syllabusPercent;
  if (settings.shareRevisionCount) payload.revisionsCompleted = data.revisionsCompleted;
  if (settings.shareMockTrends && data.latestMockAccuracy != null) {
    payload.latestMockAccuracy = data.latestMockAccuracy;
  }
  return payload;
}

// ─── 9. Non-Diagnostic Student Wellbeing Check ────────────────────────────────
export function evaluateStudyWellbeing(todayStudyMinutes: number, continuousMinutes: number) {
  if (continuousMinutes >= 90) {
    return {
      level: 'break_now' as const,
      message: 'You have studied continuously for 90+ minutes. A 10–15 minute screen-free break helps retention.',
    };
  }
  if (todayStudyMinutes >= 480) {
    return {
      level: 'recovery_suggested' as const,
      message: 'You have crossed 8 hours of study today. Consider wrapping up and protecting sleep tonight.',
    };
  }
  return {
    level: 'balanced' as const,
    message: 'Steady pace. Keep regular hydration and short breaks between blocks.',
  };
}
