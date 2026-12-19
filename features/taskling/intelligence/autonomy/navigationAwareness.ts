import type { PersonalityDimension, PersonalityTraits } from '../../../../types/taskling';

export type ScreenBehavior = {
  screenKey: string;
  title: string;
  activity: 'studying' | 'carrying_objects' | 'writing' | 'meditating' | 'looking_around' | 'reading' | 'exploring' | 'waving' | 'watering_plants' | 'breathing' | 'sitting' | 'sleeping';
  behaviorNote: string;
  allowProactiveTip: boolean;
  minimal: boolean;
};

const SCREEN_BEHAVIOR_MAP: { match: string; behavior: ScreenBehavior }[] = [
  {
    match: '/(tabs)/timer',
    behavior: { screenKey: 'timer', title: 'Focus Timer', activity: 'studying', behaviorNote: 'Studies silently beside you.', allowProactiveTip: false, minimal: false },
  },
  {
    match: '/(tabs)/tasks',
    behavior: { screenKey: 'tasks', title: 'Tasks', activity: 'carrying_objects', behaviorNote: 'Helps organize and prioritize one next step.', allowProactiveTip: true, minimal: false },
  },
  {
    match: '/(tabs)/subjects',
    behavior: { screenKey: 'subjects', title: 'Subjects', activity: 'reading', behaviorNote: 'Learns which subjects you study most.', allowProactiveTip: true, minimal: false },
  },
  {
    match: '/learn/cards',
    behavior: { screenKey: 'flashcards', title: 'Flashcards', activity: 'reading', behaviorNote: 'Practices quietly with miniature cards.', allowProactiveTip: true, minimal: false },
  },
  {
    match: '/learn/exams',
    behavior: { screenKey: 'exams', title: 'Exams', activity: 'reading', behaviorNote: 'Helps prepare calm revision routines.', allowProactiveTip: true, minimal: false },
  },
  {
    match: '/journal',
    behavior: { screenKey: 'journal', title: 'Journal', activity: 'writing', behaviorNote: 'Writes in its own notebook without reading yours.', allowProactiveTip: false, minimal: true },
  },
  {
    match: '/insights',
    behavior: { screenKey: 'analytics', title: 'Analytics', activity: 'looking_around', behaviorNote: 'Explains observed productivity patterns.', allowProactiveTip: true, minimal: false },
  },
  {
    match: '/rooms',
    behavior: { screenKey: 'focus_room', title: 'Focus Room', activity: 'studying', behaviorNote: 'Optional quiet co-study companion.', allowProactiveTip: false, minimal: false },
  },
  {
    match: '/profile',
    behavior: { screenKey: 'profile', title: 'Profile', activity: 'waving', behaviorNote: 'Displays growth and personality milestones.', allowProactiveTip: false, minimal: false },
  },
  {
    match: '/settings',
    behavior: { screenKey: 'settings', title: 'Settings', activity: 'sitting', behaviorNote: 'Helps explain configuration options.', allowProactiveTip: false, minimal: true },
  },
  {
    match: '/community',
    behavior: { screenKey: 'community', title: 'Community', activity: 'exploring', behaviorNote: 'Non-disruptive presence only.', allowProactiveTip: false, minimal: true },
  },
  {
    match: '/messages',
    behavior: { screenKey: 'messages', title: 'Messages', activity: 'sleeping', behaviorNote: 'Hidden to protect private conversations.', allowProactiveTip: false, minimal: true },
  },
];

export function resolveNavigationBehavior(pathname: string): ScreenBehavior {
  const path = (pathname || '/').toLowerCase();
  for (const entry of SCREEN_BEHAVIOR_MAP) {
    if (path.startsWith(entry.match.toLowerCase()) || path.includes(entry.match.toLowerCase())) {
      return entry.behavior;
    }
  }
  return {
    screenKey: 'home',
    title: 'Home',
    activity: 'waving',
    behaviorNote: 'Greets you and suggests relevant priorities.',
    allowProactiveTip: true,
    minimal: false,
  };
}

/**
 * Simple deterministic behavior tree for autonomous room & screen activities.
 */
export function selectAutonomousActivity(input: {
  hour: number;
  isFocusActive: boolean;
  isBreakActive: boolean;
  isQuietHours: boolean;
  personality: PersonalityTraits;
}): { activity: ScreenBehavior['activity']; label: string; dominantTrait: PersonalityDimension } {
  const dominant = (Object.entries(input.personality) as [PersonalityDimension, number][]).sort(
    (a, b) => b[1] - a[1]
  )[0]?.[0] ?? 'calm';

  if (input.isQuietHours || input.hour >= 23 || input.hour < 5) {
    return { activity: 'sleeping', label: 'Resting softly during quiet hours', dominantTrait: dominant };
  }
  if (input.isFocusActive) {
    return { activity: 'studying', label: 'Studying quietly alongside you', dominantTrait: dominant };
  }
  if (input.isBreakActive) {
    return { activity: 'meditating', label: 'Stretching and pausing for a breath', dominantTrait: dominant };
  }
  if (input.hour < 9) {
    return { activity: 'waving', label: 'Greeting the morning and organizing desk', dominantTrait: dominant };
  }
  if (dominant === 'curious' || dominant === 'creative') {
    return { activity: 'writing', label: 'Sketching ideas and reviewing curiosity notes', dominantTrait: dominant };
  }
  if (dominant === 'organized' || dominant === 'disciplined') {
    return { activity: 'reading', label: 'Reviewing routines and study cards', dominantTrait: dominant };
  }
  if (dominant === 'adventurous' || dominant === 'playful') {
    return { activity: 'exploring', label: 'Exploring its little world', dominantTrait: dominant };
  }
  return { activity: 'watering_plants', label: 'Tending the little garden peacefully', dominantTrait: dominant };
}
