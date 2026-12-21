// Project Adaptive — Domain Types
// Clean, additive types shared across Student and Professional personas.

import type { ExperienceMode } from '../theme/experienceModes';

// ─── A. User Persona ──────────────────────────────────────────────────────────
export type UserPersona = 'student' | 'professional';

export type StudentSubtype =
  | 'school'
  | 'college'
  | 'competitive_exam'
  | 'independent_learner';

export type ProfessionalSubtype =
  | 'employee'
  | 'developer'
  | 'freelancer'
  | 'entrepreneur'
  | 'remote_worker';

export type PersonaSubtype = StudentSubtype | ProfessionalSubtype;

// ─── B. Experience Mode (canonical personality aliases) ───────────────────────
export type ExperiencePersonality = 'playful' | 'calm' | 'professional' | 'minimal';

// ─── C. Focus Profile (distraction management) ────────────────────────────────
export type FocusProfileKind =
  | 'study'
  | 'exam_prep'
  | 'work'
  | 'deep_work'
  | 'after_hours'
  | 'night_lock'
  | 'custom';

export interface FocusProfileDefinition {
  id: FocusProfileKind;
  name: string;
  description: string;
  icon: string;
  recommendedPersonas: UserPersona[];
  defaultShieldProfileName: string;
  allowsApprovedComms: boolean;
  isNightProtection: boolean;
  suggestedDurationMinutes: number;
}

// ─── Feature Visibility ───────────────────────────────────────────────────────
export type AdaptiveFeatureKey =
  | 'exams'
  | 'subjects'
  | 'flashcards'
  | 'syllabus'
  | 'mockExams'
  | 'mistakeNotebook'
  | 'pyqTracker'
  | 'semesterMode'
  | 'bigThree'
  | 'projects'
  | 'calendar'
  | 'timeTracking'
  | 'billableTime'
  | 'clientExports'
  | 'weeklyReview'
  | 'shutdownRitual'
  | 'upskilling'
  | 'focusTimer'
  | 'smartShield'
  | 'planner'
  | 'taskling'
  | 'focusDna'
  | 'community'
  | 'focusWorld'
  | 'notifications'
  | 'widgets'
  | 'backupExport'
  | 'profileSettings';

export type FeatureVisibility = 'visible' | 'optional' | 'hidden';

// ─── Adaptive Onboarding Profile ──────────────────────────────────────────────
export interface AdaptiveOnboardingProfile {
  persona: UserPersona;
  subtype: PersonaSubtype;
  updatedAt: string;
  // Student fields (optional)
  educationLevel?: string;
  targetExamOrSemester?: string;
  targetExamDate?: string; // YYYY-MM-DD
  subjects?: string[];
  dailyStudyHours?: number;
  preferredStudySchedule?: 'morning' | 'afternoon' | 'evening' | 'night' | 'flexible';
  preparationLevel?: 'beginner' | 'intermediate' | 'advanced';
  accountabilityOptIn?: boolean;
  // Professional fields (optional)
  workingDays?: number[]; // 0=Sun..6=Sat
  workStartTime?: string; // HH:mm
  workEndTime?: string; // HH:mm
  primaryWorkGoals?: string[];
  projectNames?: string[];
  deepWorkMinutes?: number;
  meetingLoad?: 'low' | 'moderate' | 'heavy';
  calendarIntegrationOptIn?: boolean;
  // Shared
  primaryDistractions?: string[];
  recommendedFocusProfile: FocusProfileKind;
}

// ─── Student: Exam Templates & Hierarchical Syllabus ──────────────────────────
export type SyllabusNodeType = 'exam' | 'subject' | 'unit' | 'chapter' | 'topic' | 'subtopic';
export type SyllabusNodeState = 'not_started' | 'learning' | 'completed' | 'revision_needed';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export interface ExamTemplateMeta {
  id: string;
  name: string;
  shortName: string;
  category: 'competitive' | 'board' | 'college' | 'custom';
  examYear: number;
  templateVersion: string;
  source: string;
  verifiedDate: string | null;
  isVerifiedOfficial: boolean;
  disclaimer: string;
  defaultSubjects: Array<{
    name: string;
    color: string;
    sampleUnits: Array<{
      name: string;
      chapters: string[];
    }>;
  }>;
}

export interface SyllabusNode {
  id: string;
  userId: string;
  examId: string;
  parentId: string | null;
  type: SyllabusNodeType;
  title: string;
  orderIndex: number;
  state: SyllabusNodeState;
  estimatedMinutes: number;
  actualMinutes: number;
  difficulty: DifficultyLevel;
  priority: PriorityLevel;
  confidence: number; // 1-5
  questionsSolved: number;
  notes: string;
  linkedFlashcardIds: string[];
  linkedMistakeIds: string[];
  dependsOnIds: string[];
  revisionHistory: Array<{
    reviewedAt: string;
    recallAccuracy: number; // 0-1
    confidence: number; // 1-5
    nextDueAt: string;
  }>;
  nextRevisionDueAt: string | null;
  updatedAt: string;
}

// ─── Student: Study Planner ───────────────────────────────────────────────────
export interface PlannedStudyBlock {
  id: string;
  date: string; // YYYY-MM-DD
  nodeId: string;
  title: string;
  subjectId?: string;
  subjectName: string;
  durationMinutes: number;
  kind: 'study' | 'revision' | 'practice' | 'buffer';
  priority: PriorityLevel;
  reason: string;
  locked: boolean;
  completed: boolean;
  missed: boolean;
}

export interface StudyPlanResult {
  generatedAt: string;
  examId: string;
  examName: string;
  examDate: string | null;
  daysRemaining: number;
  totalRequiredMinutes: number;
  totalAvailableMinutes: number;
  bufferMinutes: number;
  isFeasible: boolean;
  capacityMessage: string;
  blocks: PlannedStudyBlock[];
  recommendations: string[];
}

// ─── Student: Revision Queue ──────────────────────────────────────────────────
export interface UnifiedRevisionItem {
  id: string;
  kind: 'topic' | 'flashcard';
  sourceId: string;
  title: string;
  subjectName: string;
  dueAt: string;
  intervalDays: number;
  priorityScore: number;
  reason: string;
}

// ─── Student: Mock Examinations ───────────────────────────────────────────────
export interface MockExamSubjectScore {
  subject: string;
  totalMarks: number;
  obtainedMarks: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  timeMinutes: number;
}

export interface MockExamRecord {
  id: string;
  userId: string;
  examName: string;
  takenAt: string; // YYYY-MM-DD
  totalMarks: number;
  obtainedMarks: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  timeTakenMinutes: number;
  subjectScores: MockExamSubjectScore[];
  notes: string;
  createdAt: string;
}

// ─── Student: Mistake Notebook ────────────────────────────────────────────────
export type MistakeCategory =
  | 'conceptual'
  | 'calculation'
  | 'silly'
  | 'time_pressure'
  | 'interpretation'
  | 'guessing'
  | 'memory';

export interface MistakeRecord {
  id: string;
  userId: string;
  topicNodeId: string | null;
  subjectName: string;
  category: MistakeCategory;
  questionRef: string;
  summary: string;
  correctionNote: string;
  imageUri?: string | null;
  linkedFlashcardId?: string | null;
  resolved: boolean;
  occurrences: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Student: Question Practice & PYQ Tracker ─────────────────────────────────
export interface QuestionPracticeLog {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  subjectName: string;
  topicName: string;
  sourceType: 'practice' | 'pyq' | 'mock';
  pyqYear?: number | null;
  attempted: number;
  correct: number;
  incorrect: number;
  timeMinutes: number;
  createdAt: string;
}

// ─── Student: Semester & College Mode ─────────────────────────────────────────
export interface SemesterItem {
  id: string;
  userId: string;
  kind: 'class' | 'assignment' | 'internal_exam' | 'practical' | 'semester_exam';
  title: string;
  subjectName: string;
  dueDate?: string | null; // YYYY-MM-DD
  dayOfWeek?: number | null; // 0-6
  startTime?: string | null; // HH:mm
  endTime?: string | null; // HH:mm
  credits?: number | null;
  attendedClasses?: number;
  totalClasses?: number;
  completed: boolean;
  createdAt: string;
}

// ─── Student: Opt-In Accountability Report Sharing ────────────────────────────
export interface ReportSharingSettings {
  enabled: boolean;
  recipientLabel: string;
  shareFocusMinutes: boolean;
  shareSyllabusProgress: boolean;
  shareRevisionCount: boolean;
  shareMockTrends: boolean;
  // Never shared by default
  shareSleepCheckIns: boolean;
  shareStressCheckIns: boolean;
  shareAppUsage: boolean;
  sharePrivateNotes: boolean;
  updatedAt: string;
}

// ─── Professional: Big 3 Daily Outcomes ───────────────────────────────────────
export interface BigThreeItem {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  rank: 1 | 2 | 3;
  title: string;
  linkedTaskId: string | null;
  projectId: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  completed: boolean;
  carriedForwardFrom: string | null;
  updatedAt: string;
}

// ─── Professional: Projects & Clients ─────────────────────────────────────────
export interface ClientRecord {
  id: string;
  userId: string;
  name: string;
  defaultHourlyRate: number;
  currency: string;
  archived: boolean;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  clientId: string | null;
  name: string;
  color: string;
  description: string;
  deadline: string | null; // YYYY-MM-DD
  estimatedHours: number;
  billableDefault: boolean;
  hourlyRate: number | null;
  milestones: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    completed: boolean;
  }>;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimeEntryRecord {
  workTaskId?: string | null;
  id: string;
  userId: string;
  projectId: string | null;
  clientId: string | null;
  taskTitle: string;
  sourceSessionId: string | null;
  startedAt: string; // ISO
  endedAt: string; // ISO
  durationMinutes: number;
  billable: boolean;
  hourlyRate: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// ─── Professional: Calendar Focus Intelligence ────────────────────────────────
export interface CalendarEventLite {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
  isRecurring?: boolean;
  timeZone?: string;
}

export interface FocusWindowSuggestion {
  startIso: string;
  endIso: string;
  durationMinutes: number;
  quality: 'deep' | 'short' | 'buffer';
  reason: string;
}

// ─── Shared: Energy Check-In & Shutdown Ritual ────────────────────────────────
export interface EnergyCheckIn {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  hourOfDay: number; // 0-23
  energyLevel: number; // 1-5
  stressLevel?: number; // 1-5 optional
  sleepHours?: number; // optional
  note?: string;
  createdAt: string;
}

export interface ShutdownRitualRecord {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  completedOutcomesCount: number;
  unfinishedTasksCount: number;
  unresolvedThought: string;
  tomorrowBigThree: string[];
  workDurationMinutes: number;
  afterHoursShieldRecommended: boolean;
  completedAt: string;
}

// ─── Shared: Focus DNA Report ─────────────────────────────────────────────────
export interface FocusDnaMetricExplanation {
  label: string;
  value: number | null;
  unit: string;
  formula: string;
  dataBasis: 'measured' | 'estimated' | 'insufficient_data';
  note: string;
}

export interface FocusDnaReport {
  persona: UserPersona;
  period: 'daily' | 'weekly' | 'monthly';
  generatedAt: string;
  totalFocusMinutes: number;
  deepWorkMinutes: number;
  sessionsCompleted: number;
  hasSufficientData: boolean;
  headline: string;
  metrics: FocusDnaMetricExplanation[];
  strengths: string[];
  recommendations: string[];
}

export type ExperienceModeCompat = ExperienceMode;
