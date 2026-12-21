// Project Adaptive — Centralized Persona Configuration Engine
// Single source of truth for vocabulary, navigation labels, dashboard modules,
// subtypes, templates, Focus Profiles, and feature visibility.
// Keeps Experience Mode (how the app feels) and Focus Profile (blocking) orthogonal.

import type { ExperienceMode } from '../theme/experienceModes';
import type {
  AdaptiveFeatureKey,
  ExperiencePersonality,
  FeatureVisibility,
  FocusProfileDefinition,
  FocusProfileKind,
  PersonaSubtype,
  ProfessionalSubtype,
  StudentSubtype,
  UserPersona,
} from '../types/adaptive';

export interface SubtypeConfig {
  id: PersonaSubtype;
  persona: UserPersona;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  recommendedFocusProfile: FocusProfileKind;
  recommendedFocusMinutes: number;
  defaultDailyGoalMinutes: number;
  suggestedTemplates: string[];
}

export interface PersonaNavigationLabels {
  today: string;
  plan: string;
  focus: string;
  workspace: string; // Student: Learn, Professional: Projects
  workspaceIconActive: string;
  workspaceIconInactive: string;
  growth: string;
  community: string;
  profile: string;
}

export interface PersonaConfig {
  id: UserPersona;
  label: string;
  headline: string;
  onboardingTitle: string;
  onboardingDescription: string;
  heroQuestion: string;
  primaryCta: string;
  workspaceTitle: string;
  workspaceSubtitle: string;
  entitySingular: string; // Subject vs Project
  entityPlural: string; // Subjects vs Projects
  sessionLabel: string; // Study session vs Deep work block
  recommendedFocusProfile: FocusProfileKind;
  defaultDashboardOrder: string[];
  navigation: PersonaNavigationLabels;
  featureVisibility: Record<AdaptiveFeatureKey, FeatureVisibility>;
  subtypes: SubtypeConfig[];
}

export const STUDENT_SUBTYPES: SubtypeConfig[] = [
  {
    id: 'school',
    persona: 'student',
    label: 'School Student',
    shortLabel: 'School',
    description: 'Boards, homework, class schedules, and steady revision.',
    icon: 'school-outline',
    recommendedFocusProfile: 'study',
    recommendedFocusMinutes: 25,
    defaultDailyGoalMinutes: 120,
    suggestedTemplates: ['CBSE / Boards', 'Custom Exam'],
  },
  {
    id: 'college',
    persona: 'student',
    label: 'College Student',
    shortLabel: 'College',
    description: 'Semesters, timetables, assignments, attendance, and internals.',
    icon: 'library-outline',
    recommendedFocusProfile: 'study',
    recommendedFocusMinutes: 40,
    defaultDailyGoalMinutes: 180,
    suggestedTemplates: ['College Semester', 'Custom Exam'],
  },
  {
    id: 'competitive_exam',
    persona: 'student',
    label: 'Competitive Exam Aspirant',
    shortLabel: 'Exam Prep',
    description: 'JEE, NEET, UPSC, GATE, CAT — syllabus, mocks, PYQs, and mistakes.',
    icon: 'trophy-outline',
    recommendedFocusProfile: 'exam_prep',
    recommendedFocusMinutes: 50,
    defaultDailyGoalMinutes: 300,
    suggestedTemplates: ['JEE Main & Advanced', 'NEET', 'UPSC', 'GATE', 'CAT'],
  },
  {
    id: 'independent_learner',
    persona: 'student',
    label: 'Independent Learner',
    shortLabel: 'Self-Learner',
    description: 'Courses, skills, reading, flashcards, and self-paced mastery.',
    icon: 'compass-outline',
    recommendedFocusProfile: 'study',
    recommendedFocusMinutes: 30,
    defaultDailyGoalMinutes: 90,
    suggestedTemplates: ['Custom Exam'],
  },
];

export const PROFESSIONAL_SUBTYPES: SubtypeConfig[] = [
  {
    id: 'employee',
    persona: 'professional',
    label: 'Working Professional',
    shortLabel: 'Employee',
    description: 'Big 3 outcomes, meeting windows, and balanced workdays.',
    icon: 'briefcase-outline',
    recommendedFocusProfile: 'work',
    recommendedFocusMinutes: 45,
    defaultDailyGoalMinutes: 180,
    suggestedTemplates: ['Weekly Sprint', 'Client Delivery'],
  },
  {
    id: 'developer',
    persona: 'professional',
    label: 'Software Developer',
    shortLabel: 'Developer',
    description: 'Uninterrupted deep coding blocks, low context switching, upskilling.',
    icon: 'code-slash-outline',
    recommendedFocusProfile: 'deep_work',
    recommendedFocusMinutes: 60,
    defaultDailyGoalMinutes: 240,
    suggestedTemplates: ['Deep Coding Block', 'Architecture Review'],
  },
  {
    id: 'freelancer',
    persona: 'professional',
    label: 'Freelancer',
    shortLabel: 'Freelancer',
    description: 'Clients, projects, billable time tracking, and CSV exports.',
    icon: 'receipt-outline',
    recommendedFocusProfile: 'work',
    recommendedFocusMinutes: 50,
    defaultDailyGoalMinutes: 210,
    suggestedTemplates: ['Client Retainer', 'Billable Sprint'],
  },
  {
    id: 'entrepreneur',
    persona: 'professional',
    label: 'Entrepreneur / Founder',
    shortLabel: 'Founder',
    description: 'High-leverage Big 3, strategic blocks, and shutdown rituals.',
    icon: 'rocket-outline',
    recommendedFocusProfile: 'deep_work',
    recommendedFocusMinutes: 50,
    defaultDailyGoalMinutes: 240,
    suggestedTemplates: ['Founder Focus Week', 'Quarterly OKRs'],
  },
  {
    id: 'remote_worker',
    persona: 'professional',
    label: 'Remote Worker',
    shortLabel: 'Remote',
    description: 'Strong work-life boundaries, After Hours Shield, and async focus.',
    icon: 'home-outline',
    recommendedFocusProfile: 'after_hours',
    recommendedFocusMinutes: 45,
    defaultDailyGoalMinutes: 180,
    suggestedTemplates: ['Async Deep Work', 'Shutdown Ritual'],
  },
];

export const FOCUS_PROFILES: Record<FocusProfileKind, FocusProfileDefinition> = {
  study: {
    id: 'study',
    name: 'Study',
    description: 'Block distracting apps during study sessions while keeping essential tools open.',
    icon: 'book-outline',
    recommendedPersonas: ['student'],
    defaultShieldProfileName: 'Deep Study',
    allowsApprovedComms: false,
    isNightProtection: false,
    suggestedDurationMinutes: 45,
  },
  exam_prep: {
    id: 'exam_prep',
    name: 'Exam Preparation',
    description: 'Stricter distraction protection for mock tests and intensive revision blocks.',
    icon: 'shield-checkmark-outline',
    recommendedPersonas: ['student'],
    defaultShieldProfileName: 'Exam Mode',
    allowsApprovedComms: false,
    isNightProtection: false,
    suggestedDurationMinutes: 90,
  },
  work: {
    id: 'work',
    name: 'Work',
    description: 'Restrict selected distractions while permitting approved work communication apps.',
    icon: 'briefcase-outline',
    recommendedPersonas: ['professional'],
    defaultShieldProfileName: 'Social Detox',
    allowsApprovedComms: true,
    isNightProtection: false,
    suggestedDurationMinutes: 45,
  },
  deep_work: {
    id: 'deep_work',
    name: 'Deep Work',
    description: 'Maximum focus protection for committed uninterrupted deep work sessions.',
    icon: 'flash-outline',
    recommendedPersonas: ['professional'],
    defaultShieldProfileName: 'Exam Mode',
    allowsApprovedComms: false,
    isNightProtection: false,
    suggestedDurationMinutes: 60,
  },
  after_hours: {
    id: 'after_hours',
    name: 'After Hours',
    description: 'Help disconnect from selected work apps outside your working hours.',
    icon: 'sunset-outline',
    recommendedPersonas: ['professional'],
    defaultShieldProfileName: 'Night Routine',
    allowsApprovedComms: true,
    isNightProtection: true,
    suggestedDurationMinutes: 120,
  },
  night_lock: {
    id: 'night_lock',
    name: 'Night Lock',
    description: 'Gentle overnight wind-down protection to support healthy sleep routines.',
    icon: 'moon-outline',
    recommendedPersonas: ['student', 'professional'],
    defaultShieldProfileName: 'Night Routine',
    allowsApprovedComms: false,
    isNightProtection: true,
    suggestedDurationMinutes: 480,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    description: 'Configure your own apps, schedules, breaks, and restriction intensity.',
    icon: 'options-outline',
    recommendedPersonas: ['student', 'professional'],
    defaultShieldProfileName: 'Custom Profile',
    allowsApprovedComms: true,
    isNightProtection: false,
    suggestedDurationMinutes: 30,
  },
};

export const FOCUS_PROFILE_LIST: FocusProfileDefinition[] = [
  FOCUS_PROFILES.study,
  FOCUS_PROFILES.exam_prep,
  FOCUS_PROFILES.work,
  FOCUS_PROFILES.deep_work,
  FOCUS_PROFILES.after_hours,
  FOCUS_PROFILES.night_lock,
  FOCUS_PROFILES.custom,
];

const SHARED_VISIBILITY: Pick<
  Record<AdaptiveFeatureKey, FeatureVisibility>,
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
  | 'profileSettings'
> = {
  focusTimer: 'visible',
  smartShield: 'visible',
  planner: 'visible',
  taskling: 'visible',
  focusDna: 'visible',
  community: 'visible',
  focusWorld: 'visible',
  notifications: 'visible',
  widgets: 'visible',
  backupExport: 'visible',
  profileSettings: 'visible',
};

export const PERSONA_CONFIGS: Record<UserPersona, PersonaConfig> = {
  student: {
    id: 'student',
    label: 'Student',
    headline: 'Intelligent exam & study preparation',
    onboardingTitle: 'I want to study better',
    onboardingDescription:
      'Prepare for exams, master subjects, improve consistency and eliminate distractions.',
    heroQuestion: 'What should I study next, and why?',
    primaryCta: 'Start study session',
    workspaceTitle: 'Learn',
    workspaceSubtitle: 'Subjects, syllabus, revisions, mocks & mistakes',
    entitySingular: 'Subject',
    entityPlural: 'Subjects',
    sessionLabel: 'Study session',
    recommendedFocusProfile: 'study',
    defaultDashboardOrder: [
      'persona_hero',
      'focus_hero',
      'quick_actions',
      'next_task',
      'habits_goals',
      'subjects',
      'weekly_chart',
      'today_sessions',
    ],
    navigation: {
      today: 'Today',
      plan: 'Plan',
      focus: 'Focus',
      workspace: 'Learn',
      workspaceIconActive: 'book',
      workspaceIconInactive: 'book-outline',
      growth: 'Insights',
      community: 'Community',
      profile: 'Profile',
    },
    featureVisibility: {
      ...SHARED_VISIBILITY,
      exams: 'visible',
      subjects: 'visible',
      flashcards: 'visible',
      syllabus: 'visible',
      mockExams: 'visible',
      mistakeNotebook: 'visible',
      pyqTracker: 'visible',
      semesterMode: 'visible',
      bigThree: 'hidden',
      projects: 'hidden',
      calendar: 'hidden',
      timeTracking: 'hidden',
      billableTime: 'hidden',
      clientExports: 'hidden',
      weeklyReview: 'optional',
      shutdownRitual: 'optional',
      upskilling: 'hidden',
    },
    subtypes: STUDENT_SUBTYPES,
  },
  professional: {
    id: 'professional',
    label: 'Professional',
    headline: 'Deep work & outcome-driven operating system',
    onboardingTitle: 'I want to work better',
    onboardingDescription:
      'Complete meaningful work, manage projects, protect deep focus and maintain work-life balance.',
    heroQuestion: 'What is the most valuable thing I can accomplish next?',
    primaryCta: 'Start deep work',
    workspaceTitle: 'Projects',
    workspaceSubtitle: 'Big 3, projects, clients, time logs & weekly reviews',
    entitySingular: 'Project',
    entityPlural: 'Projects',
    sessionLabel: 'Deep work block',
    recommendedFocusProfile: 'work',
    defaultDashboardOrder: [
      'persona_hero',
      'focus_hero',
      'next_task',
      'quick_actions',
      'weekly_chart',
      'today_sessions',
      'subjects',
      'habits_goals',
    ],
    navigation: {
      today: 'Today',
      plan: 'Plan',
      focus: 'Focus',
      workspace: 'Projects',
      workspaceIconActive: 'briefcase',
      workspaceIconInactive: 'briefcase-outline',
      growth: 'Insights',
      community: 'Community',
      profile: 'Profile',
    },
    featureVisibility: {
      ...SHARED_VISIBILITY,
      exams: 'hidden',
      subjects: 'optional',
      flashcards: 'hidden',
      syllabus: 'hidden',
      mockExams: 'hidden',
      mistakeNotebook: 'hidden',
      pyqTracker: 'hidden',
      semesterMode: 'hidden',
      bigThree: 'visible',
      projects: 'visible',
      calendar: 'visible',
      timeTracking: 'visible',
      billableTime: 'visible',
      clientExports: 'visible',
      weeklyReview: 'visible',
      shutdownRitual: 'visible',
      upskilling: 'optional',
    },
    subtypes: PROFESSIONAL_SUBTYPES,
  },
};

export function getPersonaConfig(persona: UserPersona): PersonaConfig {
  return PERSONA_CONFIGS[persona] ?? PERSONA_CONFIGS.student;
}

export function getSubtypeConfig(subtype: PersonaSubtype): SubtypeConfig {
  const all = [...STUDENT_SUBTYPES, ...PROFESSIONAL_SUBTYPES];
  return all.find((item) => item.id === subtype) ?? STUDENT_SUBTYPES[0];
}

export function getDefaultSubtype(persona: UserPersona): PersonaSubtype {
  return persona === 'professional' ? 'employee' : 'college';
}

export function isSubtypeValidForPersona(persona: UserPersona, subtype: PersonaSubtype): boolean {
  return getPersonaConfig(persona).subtypes.some((item) => item.id === subtype);
}

export function coerceStudentSubtype(raw: string | undefined): StudentSubtype {
  const valid: StudentSubtype[] = ['school', 'college', 'competitive_exam', 'independent_learner'];
  return valid.includes(raw as StudentSubtype) ? (raw as StudentSubtype) : 'college';
}

export function coerceProfessionalSubtype(raw: string | undefined): ProfessionalSubtype {
  const valid: ProfessionalSubtype[] = ['employee', 'developer', 'freelancer', 'entrepreneur', 'remote_worker'];
  return valid.includes(raw as ProfessionalSubtype) ? (raw as ProfessionalSubtype) : 'employee';
}

export function getFeatureVisibility(
  persona: UserPersona,
  feature: AdaptiveFeatureKey
): FeatureVisibility {
  return getPersonaConfig(persona).featureVisibility[feature] ?? 'hidden';
}

export function isFeatureVisible(
  persona: UserPersona,
  feature: AdaptiveFeatureKey,
  includeOptional = false
): boolean {
  const v = getFeatureVisibility(persona, feature);
  return v === 'visible' || (includeOptional && v === 'optional');
}

export function getDeepLinkGuardInfo(persona: UserPersona, feature: AdaptiveFeatureKey): {
  allowed: boolean;
  visibility: FeatureVisibility;
  alternatePersona: UserPersona;
  explanation: string;
  ctaLabel: string;
} {
  const visibility = getFeatureVisibility(persona, feature);
  const alternatePersona: UserPersona = persona === 'student' ? 'professional' : 'student';
  if (visibility !== 'hidden') {
    return {
      allowed: true,
      visibility,
      alternatePersona,
      explanation: '',
      ctaLabel: '',
    };
  }
  const featureName = feature.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  return {
    allowed: false,
    visibility,
    alternatePersona,
    explanation: `${featureName} is hidden in your ${PERSONA_CONFIGS[persona].label} workspace, but all of your saved data is preserved.`,
    ctaLabel: `Switch to ${PERSONA_CONFIGS[alternatePersona].label} workspace`,
  };
}

/**
 * Orthogonal mapping between existing ExperienceMode keys and canonical personalities.
 * Never links persona selection to experience mode!
 */
export function experienceModeToPersonality(mode: ExperienceMode): ExperiencePersonality {
  switch (mode) {
    case 'student':
      return 'playful';
    case 'comfort':
      return 'calm';
    case 'professional':
      return 'professional';
    case 'minimal':
      return 'minimal';
    default:
      return 'playful';
  }
}

export function personalityToExperienceMode(personality: ExperiencePersonality): ExperienceMode {
  switch (personality) {
    case 'playful':
      return 'student';
    case 'calm':
      return 'comfort';
    case 'professional':
      return 'professional';
    case 'minimal':
      return 'minimal';
    default:
      return 'student';
  }
}

export function inferPersonaFromLegacyMode(mode: ExperienceMode): UserPersona {
  return mode === 'professional' ? 'professional' : 'student';
}

export function getRecommendedFocusProfiles(persona: UserPersona): FocusProfileDefinition[] {
  return FOCUS_PROFILE_LIST.filter((profile) => profile.recommendedPersonas.includes(persona));
}
