import type { AvatarId } from '../utils/avatarEngine';

export type TasklingGrowthStage =
  | 'egg'
  | 'baby'
  | 'toddler'
  | 'kid'
  | 'teen'
  | 'adult'
  | 'guardian';

export type TasklingLearningMode = 'self_learning' | 'parent_training' | 'hybrid';

export type TasklingCommunicationStyle = 'gentle' | 'playful' | 'concise' | 'coach' | 'curious';

export type TasklingActivityIntensity = 'silent' | 'calm' | 'balanced' | 'playful' | 'training';

export type TasklingMood =
  | 'happy'
  | 'curious'
  | 'excited'
  | 'relaxed'
  | 'sleepy'
  | 'focused'
  | 'proud'
  | 'thoughtful';

export type TasklingAnimationState =
  | 'breathing'
  | 'blinking'
  | 'looking_around'
  | 'walking'
  | 'crawling'
  | 'running'
  | 'jumping'
  | 'landing'
  | 'falling'
  | 'climbing'
  | 'hanging'
  | 'swinging'
  | 'balancing'
  | 'sliding'
  | 'parkour'
  | 'pouncing'
  | 'hovering'
  | 'sitting'
  | 'sleeping'
  | 'waking_up'
  | 'yawning'
  | 'stretching'
  | 'reading'
  | 'writing'
  | 'thinking'
  | 'drinking_water'
  | 'eating'
  | 'dancing'
  | 'celebrating'
  | 'exploring'
  | 'playing'
  | 'studying'
  | 'meditating'
  | 'hiding'
  | 'waving'
  | 'high_five'
  | 'curious'
  | 'listening'
  | 'carrying_objects'
  | 'watering_plants';

export type PersonalityDimension =
  | 'curious'
  | 'calm'
  | 'playful'
  | 'disciplined'
  | 'creative'
  | 'organized'
  | 'encouraging'
  | 'adventurous'
  | 'independent'
  | 'thoughtful';

export type PersonalityTraits = Record<PersonalityDimension, number>;

export interface PersonalityEvolutionEntry {
  id: string;
  dimension: PersonalityDimension;
  delta: number;
  reason: string;
  timestamp: string;
}

export type TasklingEventType =
  | 'APP_OPENED'
  | 'FOCUS_PAUSED'
  | 'JOURNAL_SAVED'
  | 'PLAN_CREATED'
  | 'ROOM_JOINED'
  | 'SCREEN_VISITED'
  | 'TASK_CREATED'
  | 'TASK_COMPLETED'
  | 'TASK_POSTPONED'
  | 'FOCUS_STARTED'
  | 'FOCUS_COMPLETED'
  | 'FOCUS_CANCELLED'
  | 'BREAK_STARTED'
  | 'HABIT_COMPLETED'
  | 'GOAL_ACHIEVED'
  | 'RESTRICTION_ACTIVATED'
  | 'CHALLENGE_COMPLETED'
  | 'USER_FEEDBACK_RECEIVED'
  | 'COMPANION_INTERACTED'
  | 'ROUTINE_DEMONSTRATED';

export interface TasklingAppEvent {
  id: string;
  type: TasklingEventType;
  timestamp: string;
  userId: string;
  screen?: string;
  subject?: string;
  durationMinutes?: number;
  requestedDurationMinutes?: number;
  breakMinutes?: number;
  label?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export type FeedbackAction =
  | 'helpful'
  | 'not_helpful'
  | 'remember'
  | 'forget'
  | 'dont_suggest'
  | 'ask_later'
  | 'teach_different';

export interface TasklingFeedbackEntry {
  id: string;
  suggestionKey: string;
  action: FeedbackAction;
  note?: string;
  timestamp: string;
}

export interface LearnedPattern {
  id: string;
  key: string;
  kind:
    | 'preferred_study_hour'
    | 'frequent_subject'
    | 'avg_focus_duration'
    | 'preferred_break_duration'
    | 'productive_weekday'
    | 'timer_adjustment'
    | 'motivation_dismissal'
    | 'habit_consistency'
    | 'postponed_task_pattern'
    | 'feature_usage'
    | 'session_sequence';
  label: string;
  value: string;
  numericValue?: number;
  confidence: number; // 0..1
  evidenceCount: number;
  lastEvidenceAt: string;
  source: 'inferred' | 'explicit';
  explanation: string;
  suppressed?: boolean;
}

export interface TasklingPreference {
  id: string;
  category:
    | 'owner_name'
    | 'language'
    | 'routine'
    | 'study_subject'
    | 'goal'
    | 'deadline'
    | 'technique'
    | 'habit'
    | 'reminder'
    | 'motivation'
    | 'custom_command'
    | 'productivity_rule';
  key: string;
  value: string;
  source: 'explicit' | 'inferred';
  active: boolean;
  confidence: number;
  createdAt: string;
  updatedAt: string;
}

export type RoutineActionType =
  | 'start_focus_timer'
  | 'select_subject'
  | 'enable_restriction_preset'
  | 'set_break_duration'
  | 'open_screen'
  | 'add_reminder_note'
  | 'play_ambient_sound';

export interface RoutineStep {
  id: string;
  actionType: RoutineActionType;
  label: string;
  params: Record<string, string | number | boolean>;
}

export interface TasklingRoutine {
  id: string;
  name: string;
  triggerPhrase: string;
  category:
    | 'morning'
    | 'study'
    | 'exam_prep'
    | 'deep_work'
    | 'evening_review'
    | 'habit_checkin'
    | 'weekly_planning';
  steps: RoutineStep[];
  createdAt: string;
  lastUsedAt?: string;
  usageCount: number;
}

export type SkillCategory =
  | 'focus'
  | 'organization'
  | 'learning'
  | 'wellbeing'
  | 'creativity'
  | 'social';

export interface TasklingSkill {
  id: string;
  category: SkillCategory;
  name: string;
  description: string;
  unlockStage: TasklingGrowthStage;
  mastery: number; // 0..100
  unlocked: boolean;
  practiceCount: number;
  lastPracticedAt?: string;
  benefit: string;
  commandHint?: string;
}

export interface TasklingMemory {
  id: string;
  kind:
    | 'adoption'
    | 'first_focus'
    | 'first_habit'
    | 'streak_7'
    | 'study_plan'
    | 'challenge'
    | 'focus_100h'
    | 'evolution'
    | 'skill_taught'
    | 'custom';
  title: string;
  description: string;
  date: string;
  glyph: string;
  accentColor: string;
  userNote?: string;
  relatedAchievementId?: string;
  isPrivate: boolean;
}

export interface TasklingTrainingSession {
  id: string;
  topic: string;
  instruction: string;
  confirmationResponse: string;
  category: TasklingPreference['category'];
  createdAt: string;
  practicedCount: number;
}

export type AvatarFamily = 'human' | 'robot' | 'animal' | 'fantasy';

export type AvatarVariant =
  | 'classic'
  | 'athletic'
  | 'relaxed'
  | 'humanoid'
  | 'cyber'
  | 'synth'
  | 'monkey'
  | 'cat'
  | 'panda'
  | 'fox'
  | 'hero'
  | 'ninja'
  | 'astronaut'
  | 'adventurer';

export type AvatarHairStyle =
  | 'short_tousled'
  | 'side_part'
  | 'long_wavy'
  | 'curly_afro'
  | 'ponytail'
  | 'bob'
  | 'spiky'
  | 'bald';

export type AvatarOutfit =
  | 'hoodie'
  | 'jacket'
  | 'tshirt'
  | 'formal'
  | 'sportswear'
  | 'sleepwear'
  | 'hero_suit'
  | 'ninja_garb'
  | 'space_suit';

export type AvatarPresenceMode =
  | 'free_roam'
  | 'playful'
  | 'balanced'
  | 'calm'
  | 'study_together'
  | 'follow_me'
  | 'rest'
  | 'hidden'
  | 'learning_paused';

export interface AvatarStudioConfig {
  family: AvatarFamily;
  variant: AvatarVariant;
  faceShape: 'oval' | 'round' | 'angular' | 'heart';
  skinTone: string;
  eyeStyle: 'expressive' | 'bright' | 'calm' | 'sharp';
  eyeColor: string;
  eyebrowStyle: 'natural' | 'arched' | 'bold' | 'curious';
  mouthStyle: 'warm_smile' | 'grin' | 'calm' | 'smirk';
  facialHair: 'none' | 'stubble' | 'goatee' | 'beard';
  hairStyle: AvatarHairStyle;
  hairColor: string;
  bodyBuild: 'youth' | 'slim' | 'balanced' | 'broad';
  outfit: AvatarOutfit;
  outfitColor: string;
  pantsColor: string;
  footwear: 'sneakers' | 'boots' | 'slippers';
  hatOrHeadwear: 'none' | 'cap' | 'headphones' | 'beanie' | 'mask' | 'visor';
}

export interface TasklingAppearance {
  species: AvatarId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  accessory: 'none' | 'leaf_sprout' | 'tiny_glasses' | 'scarf' | 'headband' | 'star_pin' | 'crown' | 'headphones' | 'cap' | 'backpack' | 'mask';
  sleepwear: boolean;
  studio?: AvatarStudioConfig;
}

export type WeatherMood = 'clear' | 'rainy' | 'cloudy' | 'sunset' | 'starry';

export interface TasklingHomeEnvironment {
  theme: 'cozy_meadow' | 'warm_library' | 'zen_loft' | 'starlit_attic';
  wallpaper: 'cream' | 'sage' | 'lavender' | 'midnight' | 'peach';
  lighting: 'warm' | 'natural' | 'candle' | 'cool';
  windowStyle: 'arch' | 'bay' | 'skylight';
  furniture: {
    bed: 'cloud_nest' | 'wooden_cot' | 'loft_bed';
    desk: 'oak_desk' | 'minimal_desk' | 'drawing_table';
    bookshelf: 'low_shelf' | 'tall_library' | 'floating_shelves';
    garden: 'sprout_pots' | 'herb_box' | 'mini_bonsai';
  };
  decorations: string[];
  weatherMood: WeatherMood;
}

export interface TasklingControls {
  enabled: boolean;
  overlayVisible: boolean;
  overlayMinimized: boolean;
  presenceMode?: AvatarPresenceMode;
  intensity: TasklingActivityIntensity;
  quietHoursEnabled: boolean;
  quietStartHour: number;
  quietEndHour: number;
  focusSessionSilence: boolean;
  soundEnabled: boolean;
  lowBatteryMode: boolean;
  size: 'compact' | 'regular' | 'large';
  hiddenScreens: string[];
}

export interface TasklingIdentity {
  id: string;
  userId: string;
  name: string;
  birthday: string;
  adoptedAt: string;
  hasHatched: boolean;
  startedAs: 'egg' | 'baby';
  growthStage: TasklingGrowthStage;
  visualStageLock: TasklingGrowthStage | null;
  intelligenceXp: number;
  growthPoints: number;
  appearance: TasklingAppearance;
  communicationStyle: TasklingCommunicationStyle;
  learningMode: TasklingLearningMode;
  personality: PersonalityTraits;
  personalityHistory: PersonalityEvolutionEntry[];
  mood: TasklingMood;
  lastActiveAt: string;
  lastWelcomeAt: string;
  environment: TasklingHomeEnvironment;
  controls: TasklingControls;
  inventory: string[];
}

export interface TasklingSuggestion {
  key: string;
  title: string;
  body: string;
  reason: string;
  confidence: number;
  source: 'inferred' | 'explicit' | 'routine';
  actionLabel?: string;
  routineId?: string;
  recommendedMinutes?: number;
  recommendedSubject?: string;
}

export interface TasklingStateSnapshot {
  identity: TasklingIdentity | null;
  preferences: TasklingPreference[];
  patterns: LearnedPattern[];
  skills: TasklingSkill[];
  memories: TasklingMemory[];
  routines: TasklingRoutine[];
  trainingSessions: TasklingTrainingSession[];
  feedback: TasklingFeedbackEntry[];
  processedEventIds: string[];
  eventAggregates: {
    hourCounts: Record<number, number>;
    weekdayCounts: Record<number, number>;
    subjectCounts: Record<string, number>;
    focusDurations: number[];
    breakDurations: number[];
    timerAdjustments: { from: number; to: number; timestamp: string }[];
    motivationDismissals: number;
    motivationShown: number;
    postponedSubjects: Record<string, number>;
    completedTasks: number;
    completedFocusSessions: number;
    totalFocusMinutes: number;
    completedHabits: number;
    completedGoals: number;
    screenVisits: Record<string, number>;
    lastSessionSubject?: string;
    sequenceCounts: Record<string, number>;
  };
  updatedAt: string;
}

export const TASKLING_STAGE_ORDER: TasklingGrowthStage[] = [
  'egg',
  'baby',
  'toddler',
  'kid',
  'teen',
  'adult',
  'guardian',
];

export const TASKLING_STAGE_META: Record<
  TasklingGrowthStage,
  {
    label: string;
    minGrowthPoints: number;
    scale: number;
    description: string;
    vocabularyLevel: string;
    abilities: string[];
    defaultAccessory: TasklingAppearance['accessory'];
  }
> = {
  egg: {
    label: 'Egg',
    minGrowthPoints: 0,
    scale: 0.78,
    description: 'Warm, curious shell waiting for its first greeting.',
    vocabularyLevel: 'Soft chimes & wiggles',
    abilities: ['Responds to taps', 'Glows with attention'],
    defaultAccessory: 'none',
  },
  baby: {
    label: 'Baby',
    minGrowthPoints: 10,
    scale: 0.84,
    description: 'Crawls around, naps often, and learns its name.',
    vocabularyLevel: 'Simple words & cheerful sounds',
    abilities: ['Learns its name', 'Mimics simple actions', 'Tap reactions'],
    defaultAccessory: 'none',
  },
  toddler: {
    label: 'Toddler',
    minGrowthPoints: 100,
    scale: 0.9,
    description: 'Follows you between screens and recognizes completed tasks.',
    vocabularyLevel: 'Short friendly phrases',
    abilities: ['Basic routines', 'Celebrates finished tasks', 'Plays in home'],
    defaultAccessory: 'leaf_sprout',
  },
  kid: {
    label: 'Kid',
    minGrowthPoints: 300,
    scale: 0.96,
    description: 'Reads tiny books, learns subjects, and asks curious questions.',
    vocabularyLevel: 'Helpful questions & reminders',
    abilities: ['Subject awareness', 'Task organization hints', 'Reading mode'],
    defaultAccessory: 'tiny_glasses',
  },
  teen: {
    label: 'Teen',
    minGrowthPoints: 700,
    scale: 1.02,
    description: 'Strong personality traits and deeper study challenge support.',
    vocabularyLevel: 'Reflective suggestions',
    abilities: ['Routine refinements', 'Challenge partner', 'Pattern notes'],
    defaultAccessory: 'headband',
  },
  adult: {
    label: 'Adult',
    minGrowthPoints: 1400,
    scale: 1.08,
    description: 'Builds study schedules and adapts closely to your preferences.',
    vocabularyLevel: 'Structured planning guidance',
    abilities: ['Schedule drafts', 'Multi-step routines', 'Smart defaults'],
    defaultAccessory: 'scarf',
  },
  guardian: {
    label: 'Guardian',
    minGrowthPoints: 2600,
    scale: 1.14,
    description: 'Long-term mentor offering calm, sustainable productivity insights.',
    vocabularyLevel: 'Wise, supportive milestone insight',
    abilities: ['Long-term insights', 'Sustainable pacing', 'Milestone honors'],
    defaultAccessory: 'star_pin',
  },
};

export const PERSONALITY_DIMENSIONS: {
  key: PersonalityDimension;
  label: string;
  description: string;
  color: string;
}[] = [
  { key: 'curious', label: 'Curious', description: 'Asks thoughtful questions about patterns', color: '#4C9BE8' },
  { key: 'calm', label: 'Calm', description: 'Keeps interactions quiet and grounding', color: '#65B891' },
  { key: 'playful', label: 'Playful', description: 'Adds light cheer and lively motion', color: '#F09BB8' },
  { key: 'disciplined', label: 'Disciplined', description: 'Respects focus blocks and steady pacing', color: '#E9B96E' },
  { key: 'creative', label: 'Creative', description: 'Sparks fresh ways to practice and reflect', color: '#A68CF0' },
  { key: 'organized', label: 'Organized', description: 'Highlights routines, order, and clear steps', color: '#4FA8B8' },
  { key: 'encouraging', label: 'Encouraging', description: 'Offers warm, non-guilt support', color: '#70C17F' },
  { key: 'adventurous', label: 'Adventurous', description: 'Enjoys challenges and new study modes', color: '#E88A65' },
  { key: 'independent', label: 'Independent', description: 'Gives space during self-directed work', color: '#8A9EB8' },
  { key: 'thoughtful', label: 'Thoughtful', description: 'Reflects on progress and milestones', color: '#C09CD8' },
];
