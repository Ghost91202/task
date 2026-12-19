import type {
  AvatarFamily,
  AvatarStudioConfig,
  AvatarVariant,
  PersonalityDimension,
  PersonalityTraits,
  TasklingAnimationState,
  TasklingAppearance,
  TasklingCommunicationStyle,
  TasklingControls,
  TasklingGrowthStage,
  TasklingHomeEnvironment,
  TasklingIdentity,
  TasklingLearningMode,
  TasklingMemory,
  TasklingMood,
  TasklingSkill,
  TasklingStateSnapshot,
} from '../types/taskling';
import { TASKLING_STAGE_META, TASKLING_STAGE_ORDER } from '../types/taskling';
import { AVATAR_PERSONAS, getTimeOfDayGreeting, getTimeOfDayPeriod, type AvatarId } from './avatarEngine';

export function createDefaultPersonality(
  initialFocus?: Partial<PersonalityTraits>
): PersonalityTraits {
  return {
    curious: 50,
    calm: 55,
    playful: 50,
    disciplined: 50,
    creative: 48,
    organized: 50,
    encouraging: 60,
    adventurous: 45,
    independent: 48,
    thoughtful: 52,
    ...initialFocus,
  };
}

export function createDefaultEnvironment(
  theme: TasklingHomeEnvironment['theme'] = 'cozy_meadow'
): TasklingHomeEnvironment {
  const wallpaperByTheme: Record<TasklingHomeEnvironment['theme'], TasklingHomeEnvironment['wallpaper']> = {
    cozy_meadow: 'sage',
    warm_library: 'cream',
    zen_loft: 'lavender',
    starlit_attic: 'midnight',
  };
  return {
    theme,
    wallpaper: wallpaperByTheme[theme],
    lighting: theme === 'starlit_attic' ? 'candle' : 'natural',
    windowStyle: theme === 'warm_library' ? 'arch' : theme === 'starlit_attic' ? 'skylight' : 'bay',
    furniture: {
      bed: 'cloud_nest',
      desk: 'oak_desk',
      bookshelf: 'low_shelf',
      garden: 'sprout_pots',
    },
    decorations: ['desk_lamp', 'mini_plant'],
    weatherMood: 'clear',
  };
}

export function createDefaultStudioConfig(
  family: AvatarFamily = 'human',
  variant?: AvatarVariant
): AvatarStudioConfig {
  const defaultVariant: Record<AvatarFamily, AvatarVariant> = {
    human: 'classic',
    robot: 'humanoid',
    animal: 'fox',
    fantasy: 'hero',
  };
  const v = variant ?? defaultVariant[family];
  return {
    family,
    variant: v,
    faceShape: family === 'animal' ? 'round' : 'oval',
    skinTone:
      family === 'robot'
        ? '#B8D0DC'
        : family === 'animal'
        ? v === 'panda'
          ? '#F3F5F6'
          : v === 'cat'
          ? '#F2CFA8'
          : v === 'monkey'
          ? '#D19A6B'
          : '#E88A52'
        : '#E8B892',
    eyeStyle: family === 'fantasy' ? 'sharp' : 'expressive',
    eyeColor: family === 'robot' ? '#38BDF8' : '#2E4057',
    eyebrowStyle: 'natural',
    mouthStyle: 'warm_smile',
    facialHair: 'none',
    hairStyle: family === 'human' ? 'short_tousled' : family === 'fantasy' ? 'spiky' : 'bald',
    hairColor: family === 'fantasy' ? '#2B3A67' : '#2C221E',
    bodyBuild: 'youth',
    outfit:
      family === 'fantasy'
        ? v === 'ninja'
          ? 'ninja_garb'
          : v === 'astronaut'
          ? 'space_suit'
          : 'hero_suit'
        : 'hoodie',
    outfitColor: family === 'fantasy' ? '#4C9BE8' : '#3AB596',
    pantsColor: '#293548',
    footwear: 'sneakers',
    hatOrHeadwear: family === 'fantasy' && v === 'hero' ? 'mask' : 'none',
  };
}

export function resolveStudioConfig(appearance: TasklingAppearance): AvatarStudioConfig {
  if (appearance.studio) return appearance.studio;
  // Backward-compatible mapping from legacy species
  if (appearance.species === 'nova' || appearance.species === 'pixel') {
    return {
      ...createDefaultStudioConfig('robot', appearance.species === 'pixel' ? 'cyber' : 'humanoid'),
      outfitColor: appearance.primaryColor,
    };
  }
  if (appearance.species === 'mochi' || appearance.species === 'bloom') {
    return {
      ...createDefaultStudioConfig('animal', appearance.species === 'mochi' ? 'cat' : 'fox'),
      outfitColor: appearance.primaryColor,
    };
  }
  if (appearance.species === 'atlas') {
    return {
      ...createDefaultStudioConfig('fantasy', 'hero'),
      outfitColor: appearance.primaryColor,
    };
  }
  return {
    ...createDefaultStudioConfig('human', 'classic'),
    outfitColor: appearance.primaryColor,
  };
}

export function createDefaultControls(): TasklingControls {
  return {
    enabled: true,
    overlayVisible: true,
    overlayMinimized: false,
    presenceMode: 'free_roam',
    intensity: 'balanced',
    quietHoursEnabled: true,
    quietStartHour: 22,
    quietEndHour: 7,
    focusSessionSilence: true,
    soundEnabled: true,
    lowBatteryMode: false,
    size: 'regular',
    hiddenScreens: ['/messages'],
  };
}

export function createDefaultSkills(): TasklingSkill[] {
  return [
    // Focus
    {
      id: 'focus_pomodoro',
      category: 'focus',
      name: 'Pomodoro Buddy',
      description: 'Tracks your preferred focus and break rhythm.',
      unlockStage: 'baby',
      mastery: 10,
      unlocked: true,
      practiceCount: 0,
      benefit: 'Suggests your best session length',
      commandHint: 'Start focus',
    },
    {
      id: 'focus_prep',
      category: 'focus',
      name: 'Session Setup',
      description: 'Prepares a quiet desk and optional restriction reminder.',
      unlockStage: 'toddler',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'One-tap saved study setup',
    },
    {
      id: 'focus_breaks',
      category: 'focus',
      name: 'Smart Break Guide',
      description: 'Learns when you prefer short or long pauses.',
      unlockStage: 'kid',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Adapts break reminders cleanly',
    },
    {
      id: 'focus_shield',
      category: 'focus',
      name: 'Distraction Guard',
      description: 'Pairs routines with your selected wellbeing shield.',
      unlockStage: 'teen',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Reminds you of shield presets',
    },
    // Organization
    {
      id: 'org_checklist',
      category: 'organization',
      name: 'Tiny Checklist',
      description: 'Celebrates finished tasks without clutter.',
      unlockStage: 'baby',
      mastery: 5,
      unlocked: true,
      practiceCount: 0,
      benefit: 'Contextual task reactions',
    },
    {
      id: 'org_prioritize',
      category: 'organization',
      name: 'Priority Helper',
      description: 'Highlights frequently postponed tasks gently.',
      unlockStage: 'kid',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Surfaces one next step',
    },
    {
      id: 'org_deadlines',
      category: 'organization',
      name: 'Deadline Lookout',
      description: 'Points gently to upcoming dates on Calendar.',
      unlockStage: 'teen',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Calendar deadline cues',
    },
    {
      id: 'org_schedule',
      category: 'organization',
      name: 'Schedule Architect',
      description: 'Drafts study blocks around your peak hours.',
      unlockStage: 'adult',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Personalized schedule hints',
    },
    // Learning
    {
      id: 'learn_subjects',
      category: 'learning',
      name: 'Subject Spotter',
      description: 'Remembers the subjects you study most often.',
      unlockStage: 'toddler',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Subject-aware prompts',
    },
    {
      id: 'learn_flashcards',
      category: 'learning',
      name: 'Flashcard Practice',
      description: 'Encourages quick spaced-repetition reviews.',
      unlockStage: 'kid',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Review nudge after sessions',
    },
    {
      id: 'learn_summaries',
      category: 'learning',
      name: 'Reflection Notes',
      description: 'Collects structured post-session milestones.',
      unlockStage: 'adult',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Weekly learning takeaways',
    },
    // Wellbeing
    {
      id: 'well_stretch',
      category: 'wellbeing',
      name: 'Stretch & Breathe',
      description: 'Joins you for calming break animations.',
      unlockStage: 'baby',
      mastery: 10,
      unlocked: true,
      practiceCount: 0,
      benefit: 'Break-time stretch prompts',
    },
    {
      id: 'well_hydrate',
      category: 'wellbeing',
      name: 'Water Check-in',
      description: 'Sips water beside you between blocks.',
      unlockStage: 'toddler',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Hydration cues on breaks',
    },
    {
      id: 'well_sustainable',
      category: 'wellbeing',
      name: 'Sustainable Pace',
      description: 'Encourages rest and celebrates long-term balance.',
      unlockStage: 'guardian',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Rest-friendly milestone recaps',
    },
    // Creativity
    {
      id: 'create_prompts',
      category: 'creativity',
      name: 'Journal Prompts',
      description: 'Writes quietly alongside you without reading private notes.',
      unlockStage: 'kid',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Optional reflection starters',
    },
    {
      id: 'create_challenges',
      category: 'creativity',
      name: 'Study Quests',
      description: 'Turns goals into playful, low-pressure sprints.',
      unlockStage: 'teen',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Custom focus mini-goals',
    },
    // Social
    {
      id: 'social_table',
      category: 'social',
      name: 'Co-Study Table',
      description: 'Sits quietly next to friends’ Tasklings in Focus Rooms.',
      unlockStage: 'toddler',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Shared study room presence',
    },
    {
      id: 'social_highfive',
      category: 'social',
      name: 'Virtual High-Five',
      description: 'Celebrates shared milestones without sending DMs.',
      unlockStage: 'teen',
      mastery: 0,
      unlocked: false,
      practiceCount: 0,
      benefit: 'Safe co-study cheers',
    },
  ];
}

export function createEmptyEventAggregates(): TasklingStateSnapshot['eventAggregates'] {
  return {
    hourCounts: {},
    weekdayCounts: {},
    subjectCounts: {},
    focusDurations: [],
    breakDurations: [],
    timerAdjustments: [],
    motivationDismissals: 0,
    motivationShown: 0,
    postponedSubjects: {},
    completedTasks: 0,
    completedFocusSessions: 0,
    totalFocusMinutes: 0,
    completedHabits: 0,
    completedGoals: 0,
    screenVisits: {},
    sequenceCounts: {},
  };
}

export interface CreateTasklingInput {
  id: string;
  userId: string;
  name: string;
  species: AvatarId;
  startedAs: 'egg' | 'baby';
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  studio?: AvatarStudioConfig;
  initialStage?: TasklingGrowthStage;
  communicationStyle: TasklingCommunicationStyle;
  learningMode: TasklingLearningMode;
  initialPersonality?: Partial<PersonalityTraits>;
  homeTheme?: TasklingHomeEnvironment['theme'];
  nowIso?: string;
}

export function createTasklingSnapshot(input: CreateTasklingInput): TasklingStateSnapshot {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const persona = AVATAR_PERSONAS[input.species] || AVATAR_PERSONAS.zen;
  // Direct creation defaults to youthful/toddler avatar (no forced egg or robot)
  const startedAs = input.startedAs ?? 'baby';
  const growthStage: TasklingGrowthStage =
    input.initialStage ?? (startedAs === 'egg' ? 'egg' : 'toddler');
  const growthPoints = TASKLING_STAGE_META[growthStage].minGrowthPoints;

  const identity: TasklingIdentity = {
    id: input.id,
    userId: input.userId,
    name: input.name.trim() || persona.defaultName,
    birthday: nowIso,
    adoptedAt: nowIso,
    hasHatched: growthStage !== 'egg',
    startedAs,
    growthStage,
    visualStageLock: null,
    intelligenceXp: 0,
    growthPoints,
    appearance: {
      species: input.species,
      primaryColor: input.studio?.outfitColor || input.primaryColor || persona.primaryColor,
      secondaryColor: input.secondaryColor || persona.glowColor,
      accentColor: input.accentColor || persona.accentColor,
      accessory: 'none',
      sleepwear: false,
      studio: input.studio ?? createDefaultStudioConfig('human', 'classic'),
    },
    communicationStyle: input.communicationStyle,
    learningMode: input.learningMode,
    personality: createDefaultPersonality(input.initialPersonality),
    personalityHistory: [
      {
        id: `pe_init_${input.id}`,
        dimension: input.communicationStyle === 'gentle' ? 'calm' : 'curious',
        delta: 0,
        reason: 'Adopted with initial personality profile',
        timestamp: nowIso,
      },
    ],
    mood: input.startedAs === 'egg' ? 'sleepy' : 'curious',
    lastActiveAt: nowIso,
    lastWelcomeAt: nowIso,
    environment: createDefaultEnvironment(input.homeTheme ?? 'cozy_meadow'),
    controls: createDefaultControls(),
    inventory: ['starter_blanket', 'tiny_lamp', 'sprout_pot'],
  };

  const adoptionMemory: TasklingMemory = {
    id: `mem_adopt_${input.id}`,
    kind: 'adoption',
    title: `Adopted ${identity.name}`,
    description:
      input.startedAs === 'egg'
        ? `${identity.name} began as a mysterious egg ready to hatch.`
        : `${identity.name} joined your study world as a newborn Taskling.`,
    date: nowIso,
    glyph: '🥚',
    accentColor: identity.appearance.primaryColor,
    isPrivate: true,
  };

  return {
    identity,
    preferences: [],
    patterns: [],
    skills: createDefaultSkills(),
    memories: [adoptionMemory],
    routines: [],
    trainingSessions: [],
    feedback: [],
    processedEventIds: [],
    eventAggregates: createEmptyEventAggregates(),
    updatedAt: nowIso,
  };
}

export function computeGrowthStage(growthPoints: number): TasklingGrowthStage {
  let stage: TasklingGrowthStage = 'egg';
  for (const s of TASKLING_STAGE_ORDER) {
    if (growthPoints >= TASKLING_STAGE_META[s].minGrowthPoints) {
      stage = s;
    }
  }
  return stage;
}

export function getUnlockedStages(growthStage: TasklingGrowthStage): TasklingGrowthStage[] {
  const idx = TASKLING_STAGE_ORDER.indexOf(growthStage);
  return TASKLING_STAGE_ORDER.slice(0, Math.max(0, idx) + 1);
}

export function getEffectiveVisualStage(identity: TasklingIdentity): TasklingGrowthStage {
  if (!identity.visualStageLock) return identity.growthStage;
  const unlocked = getUnlockedStages(identity.growthStage);
  return unlocked.includes(identity.visualStageLock) ? identity.visualStageLock : identity.growthStage;
}

export function getNextStageInfo(growthPoints: number): {
  current: TasklingGrowthStage;
  next: TasklingGrowthStage | null;
  progress: number;
  pointsToNext: number;
} {
  const current = computeGrowthStage(growthPoints);
  const idx = TASKLING_STAGE_ORDER.indexOf(current);
  const next = idx < TASKLING_STAGE_ORDER.length - 1 ? TASKLING_STAGE_ORDER[idx + 1] : null;
  if (!next) {
    return { current, next: null, progress: 1, pointsToNext: 0 };
  }
  const start = TASKLING_STAGE_META[current].minGrowthPoints;
  const end = TASKLING_STAGE_META[next].minGrowthPoints;
  const span = Math.max(1, end - start);
  const progress = Math.max(0, Math.min(1, (growthPoints - start) / span));
  return {
    current,
    next,
    progress,
    pointsToNext: Math.max(0, end - growthPoints),
  };
}

export function syncSkillsWithStage(
  skills: TasklingSkill[],
  growthStage: TasklingGrowthStage
): TasklingSkill[] {
  const unlockedStages = new Set(getUnlockedStages(growthStage));
  return skills.map((skill) =>
    unlockedStages.has(skill.unlockStage) && !skill.unlocked
      ? { ...skill, unlocked: true, mastery: Math.max(skill.mastery, 5) }
      : skill
  );
}

export function isInQuietHours(controls: TasklingControls, hour: number): boolean {
  if (!controls.quietHoursEnabled) return false;
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const start = controls.quietStartHour;
  const end = controls.quietEndHour;
  if (start === end) return false;
  if (start < end) return h >= start && h < end;
  return h >= start || h < end;
}

export function resolveScreenAnimation(
  screen: string,
  hour: number,
  isFocusActive: boolean,
  isBreakActive: boolean,
  hasHatched: boolean
): TasklingAnimationState {
  if (!hasHatched) return 'breathing';
  const period = getTimeOfDayPeriod(hour);
  if (isBreakActive) return hour % 2 === 0 ? 'drinking_water' : 'stretching';
  if (isFocusActive) return 'studying';
  if (period === 'night' && hour >= 23) return 'sleeping';
  if (screen.includes('timer')) return 'sitting';
  if (screen.includes('tasks') || screen.includes('planner')) return 'carrying_objects';
  if (screen.includes('journal')) return 'writing';
  if (screen.includes('wellbeing')) return 'meditating';
  if (screen.includes('calendar')) return 'looking_around';
  if (screen.includes('learn') || screen.includes('subjects')) return 'reading';
  if (screen.includes('world') || screen.includes('community')) return 'exploring';
  if (screen.includes('profile')) return 'waving';
  if (screen.includes('habit')) return 'watering_plants';
  if (period === 'morning' && hour < 8) return 'waking_up';
  return 'breathing';
}

export function getHomeAutonomousActivity(hour: number): {
  animation: TasklingAnimationState;
  label: string;
  period: 'morning' | 'afternoon' | 'evening' | 'night';
} {
  const period = getTimeOfDayPeriod(hour);
  if (period === 'morning') {
    if (hour < 8) return { animation: 'stretching', label: 'Waking up and stretching', period };
    return { animation: 'reading', label: 'Preparing study desk for the day', period };
  }
  if (period === 'afternoon') {
    if (hour < 15) return { animation: 'writing', label: 'Drawing and working on miniature tasks', period };
    return { animation: 'reading', label: 'Reading quietly by the window', period };
  }
  if (period === 'evening') {
    if (hour < 19) return { animation: 'watering_plants', label: 'Watering the little garden', period };
    return { animation: 'sitting', label: 'Organizing books and relaxing', period };
  }
  return { animation: 'sleeping', label: 'Lights low, resting softly for the night', period };
}

export function buildReturnWelcome(identity: TasklingIdentity, nowMs = Date.now()): string {
  const hour = new Date(nowMs).getHours();
  const greeting = getTimeOfDayGreeting(hour);
  const lastMs = Date.parse(identity.lastActiveAt);
  const daysAway = Number.isFinite(lastMs) ? Math.floor((nowMs - lastMs) / 86_400_000) : 0;
  if (daysAway >= 7) {
    return `${greeting}! Welcome back whenever you're ready — everything here stayed safe for you.`;
  }
  if (daysAway >= 2) {
    return `${greeting}! Good to see you again. Pick one gentle step when you feel like it.`;
  }
  if (identity.growthStage === 'baby') {
    return `${greeting}! ${identity.name} blinks happily and tilts its head.`;
  }
  return `${greeting}! Ready when you are.`;
}

export function nudgePersonality(
  traits: PersonalityTraits,
  dimension: PersonalityDimension,
  delta: number,
  reason: string,
  timestamp: string
): { traits: PersonalityTraits; entry: { id: string; dimension: PersonalityDimension; delta: number; reason: string; timestamp: string } } {
  const nextVal = Math.max(5, Math.min(100, Math.round(traits[dimension] + delta)));
  return {
    traits: { ...traits, [dimension]: nextVal },
    entry: {
      id: `pe_${dimension}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dimension,
      delta,
      reason,
      timestamp,
    },
  };
}

export function deriveMoodFromContext(
  isFocusActive: boolean,
  isBreakActive: boolean,
  hour: number,
  recentCelebration: boolean
): TasklingMood {
  if (recentCelebration) return 'proud';
  if (isBreakActive) return 'relaxed';
  if (isFocusActive) return 'focused';
  const period = getTimeOfDayPeriod(hour);
  if (period === 'night') return 'sleepy';
  if (period === 'morning') return 'curious';
  return 'happy';
}

export const TASKLING_ACCESSORY_LABELS: Record<TasklingAppearance['accessory'], string> = {
  none: 'None',
  leaf_sprout: 'Leaf sprout',
  tiny_glasses: 'Glasses',
  scarf: 'Cozy scarf',
  headband: 'Headband',
  star_pin: 'Star pin',
  crown: 'Crown',
  headphones: 'Headphones',
  cap: 'Cap',
  backpack: 'Backpack',
  mask: 'Hero Mask',
};

export const TASKLING_COLOR_PRESETS = [
  { name: 'Sage', primary: '#65D6B0', secondary: '#A7EAD3', accent: '#176B58' },
  { name: 'Sky', primary: '#4C9BE8', secondary: '#98C7F5', accent: '#1E64B4' },
  { name: 'Blossom', primary: '#F0B6D5', secondary: '#FAD9EB', accent: '#A64D79' },
  { name: 'Honey', primary: '#E9B96E', secondary: '#F6DCAC', accent: '#9E5C2E' },
  { name: 'Lavender', primary: '#B4A2F0', secondary: '#E0D8FA', accent: '#5A46A8' },
  { name: 'Mint Pebble', primary: '#A3B8B4', secondary: '#DCE7E2', accent: '#293F47' },
] as const;

export const TASKLING_SAFETY_RULES = [
  'Never dies or loses earned progress from inactivity.',
  'Never uses guilt, shame, or abandonment messaging.',
  'Never reads private journal text or direct messages without permission.',
  'Never executes arbitrary code from suggestions or routines.',
  'Explicit user instructions always override inferred patterns.',
] as const;
