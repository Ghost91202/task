import type { TextSizePreference, ThemeColors } from './colors';
import type { ContentDensity, PreferredHomeStat } from '../stores/settingsStore';
import type { MotionProfile } from './motion';

export type ExperienceMode = 'student' | 'professional' | 'comfort' | 'minimal';

export interface ExperienceModeConfig {
  id: ExperienceMode;
  name: string;
  tagline: string;
  recommendedFor: string;
  defaultDensity: ContentDensity;
  defaultTextSize: TextSizePreference;
  defaultMotionProfile: MotionProfile;
  defaultReducedMotion: boolean;
  defaultHighContrast: boolean;
  defaultAvatarEnabled: boolean;
  defaultPreferredStat: PreferredHomeStat;
  minTouchTarget: number;
  textScaleMultiplier: number;
  showGamification: boolean;
  showStreaks: boolean;
  showExamShortcuts: boolean;
  showFlashcardShortcuts: boolean;
  showAdvancedAnalytics: boolean;
  simplifiedNavigation: boolean;
  visibleHomeWidgets: string[];
}

export const EXPERIENCE_MODES: Record<ExperienceMode, ExperienceModeConfig> = {
  student: {
    id: 'student',
    name: 'Playful',
    tagline: 'Expressive Taskling, adaptive study rhythm, and interactive progress',
    recommendedFor: 'School and college learners',
    defaultDensity: 'comfortable',
    defaultTextSize: 'normal',
    defaultMotionProfile: 'balanced',
    defaultReducedMotion: false,
    defaultHighContrast: false,
    defaultAvatarEnabled: true,
    defaultPreferredStat: 'focus_time',
    minTouchTarget: 48,
    textScaleMultiplier: 1.0,
    showGamification: true,
    showStreaks: true,
    showExamShortcuts: true,
    showFlashcardShortcuts: true,
    showAdvancedAnalytics: false,
    simplifiedNavigation: false,
    visibleHomeWidgets: [
      'focus_hero',
      'quick_actions',
      'next_task',
      'habits_goals',
      'subjects',
      'weekly_chart',
      'today_sessions',
    ],
  },
  professional: {
    id: 'professional',
    name: 'Professional',
    tagline: 'Compact dashboards, deep work, and focused analytics',
    recommendedFor: 'Working professionals and power users',
    defaultDensity: 'compact',
    defaultTextSize: 'normal',
    defaultMotionProfile: 'minimal',
    defaultReducedMotion: false,
    defaultHighContrast: false,
    defaultAvatarEnabled: false,
    defaultPreferredStat: 'weekly_minutes',
    minTouchTarget: 48,
    textScaleMultiplier: 0.98,
    showGamification: false,
    showStreaks: false,
    showExamShortcuts: false,
    showFlashcardShortcuts: false,
    showAdvancedAnalytics: true,
    simplifiedNavigation: false,
    visibleHomeWidgets: [
      'focus_hero',
      'quick_actions',
      'next_task',
      'weekly_chart',
      'today_sessions',
    ],
  },
  comfort: {
    id: 'comfort',
    name: 'Calm',
    tagline: 'Muted colors, gentle motion, larger type, and quiet companion presence',
    recommendedFor: 'Anyone preferring extra calm, readability, and simplicity',
    defaultDensity: 'comfortable',
    defaultTextSize: 'large',
    defaultMotionProfile: 'minimal',
    defaultReducedMotion: true,
    defaultHighContrast: true,
    defaultAvatarEnabled: true,
    defaultPreferredStat: 'focus_time',
    minTouchTarget: 52,
    textScaleMultiplier: 1.18,
    showGamification: false,
    showStreaks: true,
    showExamShortcuts: false,
    showFlashcardShortcuts: false,
    showAdvancedAnalytics: false,
    simplifiedNavigation: true,
    visibleHomeWidgets: [
      'focus_hero',
      'quick_actions',
      'next_task',
      'habits_goals',
    ],
  },
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    tagline: 'Distraction-free focus timer and essential tasks only',
    recommendedFor: 'Maximum calm and zero clutter',
    defaultDensity: 'compact',
    defaultTextSize: 'normal',
    defaultMotionProfile: 'minimal',
    defaultReducedMotion: true,
    defaultHighContrast: false,
    defaultAvatarEnabled: false,
    defaultPreferredStat: 'focus_time',
    minTouchTarget: 48,
    textScaleMultiplier: 1.0,
    showGamification: false,
    showStreaks: false,
    showExamShortcuts: false,
    showFlashcardShortcuts: false,
    showAdvancedAnalytics: false,
    simplifiedNavigation: true,
    visibleHomeWidgets: ['focus_hero', 'next_task'],
  },
};

export const EXPERIENCE_MODE_LIST: ExperienceModeConfig[] = [
  EXPERIENCE_MODES.student,
  EXPERIENCE_MODES.professional,
  EXPERIENCE_MODES.comfort,
  EXPERIENCE_MODES.minimal,
];

/**
 * Enhances foreground/border contrast to target WCAG 2.2 AA+ readability
 * without breaking theme identity.
 */
export function applyHighContrast(base: ThemeColors, isDark: boolean): ThemeColors {
  if (isDark) {
    return {
      ...base,
      text: '#FFFFFF',
      textSecondary: '#DCE6E4',
      textTertiary: '#B8C9C5',
      border: '#6C8A85',
      borderSubtle: '#4E6A66',
      surface: base.background === '#000000' ? '#0C0C0C' : base.surface,
      tabBarBorder: '#6C8A85',
    };
  }

  return {
    ...base,
    text: '#091115',
    textSecondary: '#223238',
    textTertiary: '#394D53',
    border: '#5E726D',
    borderSubtle: '#829590',
    tabBarBorder: '#5E726D',
  };
}
