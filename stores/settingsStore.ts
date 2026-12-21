import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { AccessibilityInfo, Appearance, Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import {
  THEME_PALETTES,
  type ThemePalette,
  type AppearanceMode,
  type TextSizePreference,
  type ThemeColors,
} from '../theme/colors';
import { applyHighContrast, EXPERIENCE_MODES, type ExperienceMode } from '../theme/experienceModes';
import { getDefaultSubtype, inferPersonaFromLegacyMode, isSubtypeValidForPersona } from '../utils/personaEngine';
import type {
  AdaptiveOnboardingProfile,
  FocusProfileKind,
  PersonaSubtype,
  UserPersona,
} from '../types/adaptive';
import type { ProfessionalJobRole, WorkStyle } from '../types/roleIntelligence';
import type { AgeProfileId } from '../theme/ageProfiles';
import type { AvatarId } from '../utils/avatarEngine';
import type { MotionProfile } from '../theme/motion';
import { getContrastTextColor, hexToRgba, lightenColor } from '../utils/colorUtils';
import { preferenceRepository } from '../repositories/preferenceRepository';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';
import { StudyStorageTabConflictError } from '../utils/persistentDatabase';
import type { ThemePreference, SoundTrack, UserPreferences } from '../types';
import type { ChatWallpaperStyle, ChatAccentId, ChatSpacingMode, MediaDownloadMode } from '../types/messaging';

export type TimerAppearance = 'circular' | 'minimal' | 'progress_bar' | 'fullscreen';
export type FocusBackgroundStyle = 'none' | 'sage_mist' | 'deep_calm' | 'warm_paper';
export type ContentDensity = 'comfortable' | 'compact';
export type PreferredHomeStat = 'focus_time' | 'streak' | 'tasks_done' | 'weekly_minutes';
export type AppearanceAutomation = 'manual' | 'system' | 'scheduled' | 'focus_dark' | 'amoled_focus';
export type DashboardWidgetId = 'focus_hero' | 'quick_actions' | 'next_task' | 'habits_goals' | 'subjects' | 'weekly_chart' | 'today_sessions';

const LOCAL_SOUND_ASSETS: Record<SoundTrack, number> = {
  rain: require( '../assets/audio/rain.wav' ),
  forest: require( '../assets/audio/forest.wav' ),
  white_noise: require( '../assets/audio/white_noise.wav' ),
  brown_noise: require( '../assets/audio/brown_noise.wav' ),
  fireplace: require( '../assets/audio/fireplace.wav' ),
  ocean: require( '../assets/audio/ocean.wav' ),
};

export const DEFAULT_DASHBOARD_WIDGETS: Array<{ id: DashboardWidgetId; label: string; visible: boolean }> = [
  { id: 'focus_hero', label: 'Daily focus ring', visible: true },
  { id: 'quick_actions', label: 'Quick actions', visible: true },
  { id: 'next_task', label: 'Next study task', visible: true },
  { id: 'habits_goals', label: 'Habits & daily goals', visible: true },
  { id: 'subjects', label: 'Subjects', visible: true },
  { id: 'weekly_chart', label: 'Weekly activity', visible: true },
  { id: 'today_sessions', label: 'Today’s sessions', visible: true },
];

interface DisplayPreferencesPayload {
  themePalette: ThemePalette;
  customAccentColor: string | null;
  textSize: TextSizePreference;
  reducedMotion: boolean;
  motionProfile: MotionProfile;
  experienceMode: ExperienceMode;
  // Project Adaptive: Three independent personalization systems
  userPersona: UserPersona;
  personaSubtype: PersonaSubtype;
  personaSelected: boolean;
  personaPromptDismissed: boolean;
  activeFocusProfile: FocusProfileKind;
  onboardingProfile: AdaptiveOnboardingProfile | null;
  // Project Adaptive 2.0: Role Intelligence
  jobRole: ProfessionalJobRole;
  customRoleName: string;
  workStyle: WorkStyle;
  secondaryInterests: string[];
  ageProfile: AgeProfileId;
  highContrastMode: boolean;
  avatarId: AvatarId;
  avatarName: string;
  avatarEnabled: boolean;
  timerAppearance: TimerAppearance;
  focusBackground: FocusBackgroundStyle;
  dashboardWidgets: Array<{ id: DashboardWidgetId; label: string; visible: boolean }>;
  contentDensity: ContentDensity;
  contextualHomeEnabled: boolean;
  preferredHomeStat: PreferredHomeStat;
  pinnedSubjectIds: string[];
  pinnedPlanIds: string[];
  communityDailyLimitMinutes: number | null;
  locale: 'en' | 'hi';
  timeFormat: 'system' | '12h' | '24h';
  appearanceAutomation: AppearanceAutomation;
  lightModeStartHour: number;
  darkModeStartHour: number;
  analyticsConsentEnabled: boolean;
  seenGuides: string[];
  defaultFocusMinutes: number;
  defaultShortBreakMinutes: number;
  defaultLongBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreaks: boolean;
  hideProductivityScore: boolean;
  journalLockPin: string | null;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  dailyReminderTime: string;
  morningAgendaEnabled: boolean;
  defaultSnoozeMinutes: number;
  defaultAlarmSound: 'gentle' | 'standard' | 'strong' | 'silent';
  alarmVibrationEnabled: boolean;
  notificationPreviewPrivacy: 'full' | 'hide_sensitive' | 'generic';
  suppressSocialDuringFocus: boolean;
  chatWallpaper: ChatWallpaperStyle;
  chatAccentId: ChatAccentId;
  chatSpacing: ChatSpacingMode;
  mediaDownloadMode: MediaDownloadMode;
  chatSoundEnabled: boolean;
  notificationCategories: {
    focus: boolean;
    breaks: boolean;
    tasks: boolean;
    planner: boolean;
    exams: boolean;
    flashcards: boolean;
    habits: boolean;
    goals: boolean;
    wellbeing: boolean;
    social: boolean;
    studyRooms: boolean;
    groups: boolean;
    achievements: boolean;
    weeklySummary: boolean;
  };
}

const defaultDisplay: DisplayPreferencesPayload = {
  themePalette: 'elysium',
  customAccentColor: null,
  textSize: 'normal',
  reducedMotion: false,
  motionProfile: 'balanced',
  experienceMode: 'student',
  userPersona: 'student',
  personaSubtype: 'college',
  personaSelected: false,
  personaPromptDismissed: false,
  activeFocusProfile: 'study',
  onboardingProfile: null,
  jobRole: 'software_developer',
  customRoleName: '',
  workStyle: 'deep_blocks',
  secondaryInterests: [],
  ageProfile: 'adult',
  highContrastMode: false,
  avatarId: 'zen',
  avatarName: '',
  avatarEnabled: true,
  timerAppearance: 'circular',
  focusBackground: 'none',
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
  contentDensity: 'comfortable',
  contextualHomeEnabled: true,
  preferredHomeStat: 'focus_time',
  pinnedSubjectIds: [],
  pinnedPlanIds: [],
  communityDailyLimitMinutes: null,
  locale: 'en',
  timeFormat: 'system',
  appearanceAutomation: 'system',
  lightModeStartHour: 7,
  darkModeStartHour: 19,
  analyticsConsentEnabled: true,
  seenGuides: [],
  defaultFocusMinutes: 25,
  defaultShortBreakMinutes: 5,
  defaultLongBreakMinutes: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  hideProductivityScore: false,
  journalLockPin: null,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  dailyReminderTime: '08:30',
  morningAgendaEnabled: true,
  defaultSnoozeMinutes: 10,
  defaultAlarmSound: 'standard',
  alarmVibrationEnabled: true,
  notificationPreviewPrivacy: 'hide_sensitive',
  suppressSocialDuringFocus: true,
  chatWallpaper: 'default',
  chatAccentId: 'sage',
  chatSpacing: 'comfortable',
  mediaDownloadMode: 'wifi_only',
  chatSoundEnabled: true,
  notificationCategories: {
    focus: true,
    breaks: true,
    tasks: true,
    planner: true,
    exams: true,
    flashcards: true,
    habits: true,
    goals: true,
    wellbeing: true,
    social: true,
    studyRooms: true,
    groups: true,
    achievements: true,
    weeklySummary: true,
  },
};

interface SettingsState extends DisplayPreferencesPayload {
  theme: ThemePreference;
  appearanceMode: AppearanceMode;
  systemReducedMotion: boolean;
  resolvedTheme: 'light' | 'dark';
  colors: ThemeColors;
  hapticsEnabled: boolean;
  notificationsEnabled: boolean;
  keepScreenAwake: boolean;
  soundEnabled: boolean;
  selectedSound: SoundTrack;
  soundVolume: number;
  isPlayingSound: boolean;

  // Actions
  loadPreferences: ( userId: string ) => Promise<void>;
  setTheme: ( theme: ThemePreference, userId: string ) => Promise<void>;
  setThemePalette: ( palette: ThemePalette, userId: string ) => Promise<void>;
  setAppearanceMode: ( mode: AppearanceMode, userId: string ) => Promise<void>;
  setCustomAccentColor: ( accent: string | null, userId: string ) => Promise<void>;
  setTextSize: ( size: TextSizePreference, userId: string ) => Promise<void>;
  toggleReducedMotion: ( userId: string ) => Promise<void>;
  setMotionProfile: ( profile: MotionProfile, userId: string ) => Promise<void>;
  setExperienceMode: ( mode: ExperienceMode, userId: string, applyDefaults?: boolean ) => Promise<void>;
  setUserPersona: ( persona: UserPersona, userId: string, subtype?: PersonaSubtype ) => Promise<void>;
  setPersonaSubtype: ( subtype: PersonaSubtype, userId: string ) => Promise<void>;
  setActiveFocusProfile: ( profile: FocusProfileKind, userId: string ) => Promise<void>;
  dismissPersonaPrompt: ( userId: string ) => Promise<void>;
  saveOnboardingProfile: ( profile: AdaptiveOnboardingProfile, userId: string ) => Promise<void>;
  setJobRole: ( role: ProfessionalJobRole, userId: string, customName?: string ) => Promise<void>;
  setWorkStyle: ( style: WorkStyle, userId: string ) => Promise<void>;
  setSecondaryInterests: ( interests: string[], userId: string ) => Promise<void>;
  setAgeProfile: ( profile: AgeProfileId, userId: string ) => Promise<void>;
  setHighContrastMode: ( enabled: boolean, userId: string ) => Promise<void>;
  setAvatarPreferences: (
    updates: Partial<Pick<DisplayPreferencesPayload, 'avatarId' | 'avatarName' | 'avatarEnabled'>>,
    userId: string
  ) => Promise<void>;
  setTimerAppearance: ( appearance: TimerAppearance, userId: string ) => Promise<void>;
  setFocusBackground: ( bg: FocusBackgroundStyle, userId: string ) => Promise<void>;
  setDashboardWidgets: ( widgets: DisplayPreferencesPayload['dashboardWidgets'], userId: string ) => Promise<void>;
  setContentDensity: ( density: ContentDensity, userId: string ) => Promise<void>;
  setContextualHomeEnabled: ( enabled: boolean, userId: string ) => Promise<void>;
  setPreferredHomeStat: ( stat: PreferredHomeStat, userId: string ) => Promise<void>;
  togglePinnedSubject: ( subjectId: string, userId: string ) => Promise<void>;
  togglePinnedPlan: ( planId: string, userId: string ) => Promise<void>;
  setCommunityDailyLimit: ( minutes: number | null, userId: string ) => Promise<void>;
  setLocalePreference: ( locale: 'en' | 'hi', userId: string ) => Promise<void>;
  setTimeFormat: ( fmt: 'system' | '12h' | '24h', userId: string ) => Promise<void>;
  setAppearanceAutomation: ( automation: AppearanceAutomation, userId: string, hours?: { lightStart?: number; darkStart?: number } ) => Promise<void>;
  setAnalyticsConsentEnabled: ( enabled: boolean, userId: string ) => Promise<void>;
  markGuideSeen: ( guideKey: string, userId: string ) => Promise<void>;
  updateTimerDefaults: (
    updates: Partial<Pick<DisplayPreferencesPayload, 'defaultFocusMinutes' | 'defaultShortBreakMinutes' | 'defaultLongBreakMinutes' | 'longBreakInterval' | 'autoStartBreaks'>>,
    userId: string
  ) => Promise<void>;
  setHideProductivityScore: ( hide: boolean, userId: string ) => Promise<void>;
  setJournalLockPin: ( pin: string | null, userId: string ) => Promise<void>;
  updateNotificationSettings: (
    updates: Partial<
      Pick<
        DisplayPreferencesPayload,
        | 'quietHoursEnabled'
        | 'quietHoursStart'
        | 'quietHoursEnd'
        | 'dailyReminderTime'
        | 'morningAgendaEnabled'
        | 'defaultSnoozeMinutes'
        | 'defaultAlarmSound'
        | 'alarmVibrationEnabled'
        | 'notificationPreviewPrivacy'
        | 'suppressSocialDuringFocus'
        | 'notificationCategories'
      >
    >,
    userId: string
  ) => Promise<void>;
  updateChatPersonalization: (
    updates: Partial<
      Pick<
        DisplayPreferencesPayload,
        'chatWallpaper' | 'chatAccentId' | 'chatSpacing' | 'mediaDownloadMode' | 'chatSoundEnabled'
      >
    >,
    userId: string
  ) => Promise<void>;
  resetToDefault: ( userId: string ) => Promise<void>;
  toggleHaptics: ( userId: string ) => Promise<void>;
  toggleNotifications: ( userId: string ) => Promise<void>;
  toggleKeepScreenAwake: ( userId: string ) => Promise<void>;
  toggleSound: ( userId: string ) => Promise<void>;
  setSelectedSound: ( sound: SoundTrack, userId: string ) => Promise<void>;
  setSoundVolume: ( volume: number, userId: string ) => Promise<void>;
  toggleAudioPlayback: () => Promise<void>;
  previewSound: ( sound: SoundTrack ) => Promise<void>;
  stopAudioPlayback: () => Promise<void>;
}

const displayKey = ( userId: string ) => `focus_display:${ userId }`;
export function clearDisplayPreferences( userId: string ) {
  return AsyncStorage.removeItem( displayKey( userId ) );
}

function extractDisplayPayload( state: SettingsState ): DisplayPreferencesPayload {
  return {
    themePalette: state.themePalette,
    customAccentColor: state.customAccentColor,
    textSize: state.textSize,
    reducedMotion: state.reducedMotion,
    motionProfile: state.motionProfile,
    experienceMode: state.experienceMode,
    userPersona: state.userPersona,
    personaSubtype: state.personaSubtype,
    personaSelected: state.personaSelected,
    personaPromptDismissed: state.personaPromptDismissed,
    activeFocusProfile: state.activeFocusProfile,
    onboardingProfile: state.onboardingProfile,
    jobRole: state.jobRole,
    customRoleName: state.customRoleName,
    workStyle: state.workStyle,
    secondaryInterests: state.secondaryInterests,
    ageProfile: state.ageProfile,
    highContrastMode: state.highContrastMode,
    avatarId: state.avatarId,
    avatarName: state.avatarName,
    avatarEnabled: state.avatarEnabled,
    timerAppearance: state.timerAppearance,
    focusBackground: state.focusBackground,
    dashboardWidgets: state.dashboardWidgets,
    contentDensity: state.contentDensity,
    contextualHomeEnabled: state.contextualHomeEnabled,
    preferredHomeStat: state.preferredHomeStat,
    pinnedSubjectIds: state.pinnedSubjectIds,
    pinnedPlanIds: state.pinnedPlanIds,
    communityDailyLimitMinutes: state.communityDailyLimitMinutes,
    locale: state.locale,
    timeFormat: state.timeFormat,
    appearanceAutomation: state.appearanceAutomation,
    lightModeStartHour: state.lightModeStartHour,
    darkModeStartHour: state.darkModeStartHour,
    analyticsConsentEnabled: state.analyticsConsentEnabled,
    seenGuides: state.seenGuides,
    defaultFocusMinutes: state.defaultFocusMinutes,
    defaultShortBreakMinutes: state.defaultShortBreakMinutes,
    defaultLongBreakMinutes: state.defaultLongBreakMinutes,
    longBreakInterval: state.longBreakInterval,
    autoStartBreaks: state.autoStartBreaks,
    hideProductivityScore: state.hideProductivityScore,
    journalLockPin: state.journalLockPin,
    quietHoursEnabled: state.quietHoursEnabled,
    quietHoursStart: state.quietHoursStart,
    quietHoursEnd: state.quietHoursEnd,
    dailyReminderTime: state.dailyReminderTime,
    morningAgendaEnabled: state.morningAgendaEnabled,
    defaultSnoozeMinutes: state.defaultSnoozeMinutes,
    defaultAlarmSound: state.defaultAlarmSound,
    alarmVibrationEnabled: state.alarmVibrationEnabled,
    notificationPreviewPrivacy: state.notificationPreviewPrivacy,
    suppressSocialDuringFocus: state.suppressSocialDuringFocus,
    chatWallpaper: state.chatWallpaper,
    chatAccentId: state.chatAccentId,
    chatSpacing: state.chatSpacing,
    mediaDownloadMode: state.mediaDownloadMode,
    chatSoundEnabled: state.chatSoundEnabled,
    notificationCategories: state.notificationCategories,
  };
}

async function saveDisplay( userId: string, state: SettingsState ) {
  await AsyncStorage.setItem( displayKey( userId ), JSON.stringify( extractDisplayPayload( state ) ) );
}

let preferenceLoad = 0;
let soundObject: AudioPlayer | null = null;
let webAudioCleanup: ( () => void ) | null = null;
let webAudioFadeOut: ( () => Promise<void> ) | null = null;
let previewStopTimer: ReturnType<typeof setTimeout> | null = null;

function resolveEffectiveColors(
  palette: ThemePalette = 'elysium',
  appearance: AppearanceMode = 'system',
  customAccent: string | null = null,
  highContrast = false
): { resolved: 'light' | 'dark'; colors: ThemeColors } {
  const isDark =
    appearance === 'dark' || ( appearance === 'system' && Appearance.getColorScheme() === 'dark' );
  const modeKey: 'light' | 'dark' = isDark ? 'dark' : 'light';
  const paletteConfig = THEME_PALETTES[ palette ] || THEME_PALETTES.midnightSage;
  let baseColors = { ...paletteConfig[ modeKey ] };

  if ( customAccent ) {
    baseColors.accent = customAccent;
    baseColors.onAccent = getContrastTextColor( customAccent );
    baseColors.accentLight = hexToRgba( customAccent, isDark ? 0.22 : 0.14 );
    baseColors.accentMuted = isDark ? lightenColor( customAccent, 0.25 ) : customAccent;
    baseColors.timerRing = customAccent;
    baseColors.timerRingBg = hexToRgba( customAccent, isDark ? 0.24 : 0.16 );
    baseColors.tabBarActivePill = hexToRgba( customAccent, isDark ? 0.18 : 0.14 );
  }

  if ( highContrast ) {
    baseColors = applyHighContrast( baseColors, isDark );
  }

  return {
    resolved: modeKey,
    colors: baseColors,
  };
}

async function persistPreferences( preferences: UserPreferences ): Promise<void> {
  await preferenceRepository.save( preferences );
}

export const useSettingsStore = create<SettingsState>( ( set, get ) => {
  const initial = resolveEffectiveColors( 'elysium', 'system', null );

  return {
    ...defaultDisplay,
    theme: 'system',
    appearanceMode: 'system',
    systemReducedMotion: false,
    resolvedTheme: initial.resolved,
    colors: initial.colors,
    hapticsEnabled: false,
    notificationsEnabled: true,
    keepScreenAwake: true,
    soundEnabled: false,
    selectedSound: 'rain',
    soundVolume: 0.5,
    isPlayingSound: false,

    loadPreferences: async ( userId: string ) => {
      const version = ++preferenceLoad;
      try {
        const [ pref, raw, osReduceMotion ] = await Promise.all( [
          preferenceRepository.get( userId ),
          AsyncStorage.getItem( displayKey( userId ) ),
          AccessibilityInfo.isReduceMotionEnabled().catch( () => false ),
        ] );
        if ( version !== preferenceLoad ) return;
        const parsedRaw = raw ? ( JSON.parse( raw ) as Partial<DisplayPreferencesPayload> ) : {};
        const display: DisplayPreferencesPayload = {
          ...defaultDisplay,
          ...parsedRaw,
          userPersona:
            parsedRaw.userPersona === 'student' || parsedRaw.userPersona === 'professional'
              ? parsedRaw.userPersona
              : inferPersonaFromLegacyMode( parsedRaw.experienceMode ?? defaultDisplay.experienceMode ),
          personaSubtype: parsedRaw.personaSubtype
            ? parsedRaw.personaSubtype
            : getDefaultSubtype(
                parsedRaw.userPersona === 'student' || parsedRaw.userPersona === 'professional'
                  ? parsedRaw.userPersona
                  : inferPersonaFromLegacyMode( parsedRaw.experienceMode ?? defaultDisplay.experienceMode )
              ),
          dashboardWidgets: Array.isArray( parsedRaw.dashboardWidgets ) && parsedRaw.dashboardWidgets.length > 0
            ? parsedRaw.dashboardWidgets
            : DEFAULT_DASHBOARD_WIDGETS,
          notificationCategories: {
            ...defaultDisplay.notificationCategories,
            ...( parsedRaw.notificationCategories ?? {} ),
          },
        };
        const appearance: AppearanceMode = ( pref.theme as AppearanceMode ) || 'system';
        const { resolved, colors } = resolveEffectiveColors( display.themePalette, appearance, display.customAccentColor, display.highContrastMode );

        set( {
          ...display,
          systemReducedMotion: osReduceMotion,
          theme: pref.theme,
          appearanceMode: appearance,
          resolvedTheme: resolved,
          colors,
          hapticsEnabled: pref.haptics_enabled,
          notificationsEnabled: pref.notifications_enabled,
          keepScreenAwake: pref.keep_screen_awake,
          soundEnabled: pref.sound_enabled,
          selectedSound: pref.selected_sound,
          soundVolume: pref.sound_volume,
        } );
      } catch ( error ) {
        if ( version !== preferenceLoad ) return;
        if ( !( error instanceof StudyStorageTabConflictError ) ) {
          console.error( '[Preferences] Could not load preferences:', error );
        }
        const appearance: AppearanceMode = 'system';
        const { resolved, colors } = resolveEffectiveColors( 'midnightSage', appearance, null );
        set( {
          ...defaultDisplay,
          theme: 'system',
          appearanceMode: 'system',
          resolvedTheme: resolved,
          colors,
          hapticsEnabled: false,
          notificationsEnabled: true,
          keepScreenAwake: true,
          soundEnabled: false,
          selectedSound: 'rain',
          soundVolume: 0.5,
        } );
      }
    },

    setTheme: async ( theme: ThemePreference, userId: string ) => {
      const appearance: AppearanceMode = theme as AppearanceMode;
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, appearance, get().customAccentColor, get().highContrastMode );
      set( { theme, appearanceMode: appearance, resolvedTheme: resolved, colors } );

      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    setThemePalette: async ( palette: ThemePalette, userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( palette, get().appearanceMode, get().customAccentColor, get().highContrastMode );
      set( { themePalette: palette, resolvedTheme: resolved, colors } );
      await saveDisplay( userId, get() );
    },

    setAppearanceMode: async ( mode: AppearanceMode, userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, mode, get().customAccentColor, get().highContrastMode );
      set( { appearanceMode: mode, theme: mode, resolvedTheme: resolved, colors } );

      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: mode,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    setCustomAccentColor: async ( accent: string | null, userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, get().appearanceMode, accent, get().highContrastMode );
      set( { customAccentColor: accent, resolvedTheme: resolved, colors } );
      await saveDisplay( userId, get() );
    },

    setTextSize: async ( size: TextSizePreference, userId: string ) => {
      set( { textSize: size } );
      await saveDisplay( userId, get() );
    },

    toggleReducedMotion: async ( userId: string ) => {
      set( { reducedMotion: !get().reducedMotion } );
      await saveDisplay( userId, get() );
    },

    setMotionProfile: async ( profile: MotionProfile, userId: string ) => {
      set( { motionProfile: profile } );
      await saveDisplay( userId, get() );
    },

    setExperienceMode: async ( experienceMode: ExperienceMode, userId: string, applyDefaults = true ) => {
      const cfg = EXPERIENCE_MODES[ experienceMode ];
      if ( !applyDefaults ) {
        set( { experienceMode } );
        await saveDisplay( userId, get() );
        return;
      }
      const nextWidgets = DEFAULT_DASHBOARD_WIDGETS.map( ( widget ) => ( {
        ...widget,
        visible: cfg.visibleHomeWidgets.includes( widget.id ),
      } ) );
      const { resolved, colors } = resolveEffectiveColors(
        get().themePalette,
        get().appearanceMode,
        get().customAccentColor,
        cfg.defaultHighContrast
      );
      set( {
        experienceMode,
        contentDensity: cfg.defaultDensity,
        textSize: cfg.defaultTextSize,
        motionProfile: cfg.defaultMotionProfile,
        reducedMotion: cfg.defaultReducedMotion,
        highContrastMode: cfg.defaultHighContrast,
        avatarEnabled: cfg.defaultAvatarEnabled,
        preferredHomeStat: cfg.defaultPreferredStat,
        dashboardWidgets: nextWidgets,
        resolvedTheme: resolved,
        colors,
      } );
      await saveDisplay( userId, get() );
    },

    setUserPersona: async ( userPersona: UserPersona, userId: string, subtype?: PersonaSubtype ) => {
      const currentSubtype = get().personaSubtype;
      const nextSubtype =
        subtype && isSubtypeValidForPersona( userPersona, subtype )
          ? subtype
          : isSubtypeValidForPersona( userPersona, currentSubtype )
            ? currentSubtype
            : getDefaultSubtype( userPersona );
      // Intentionally preserves experienceMode, tasks, sessions, subjects, subscriptions & Taskling progression.
      set( {
        userPersona,
        personaSubtype: nextSubtype,
        personaSelected: true,
        personaPromptDismissed: true,
      } );
      await saveDisplay( userId, get() );
    },

    setPersonaSubtype: async ( personaSubtype: PersonaSubtype, userId: string ) => {
      if ( !isSubtypeValidForPersona( get().userPersona, personaSubtype ) ) return;
      set( { personaSubtype, personaSelected: true } );
      await saveDisplay( userId, get() );
    },

    setActiveFocusProfile: async ( activeFocusProfile: FocusProfileKind, userId: string ) => {
      // Never silently activates Android blocking or requests permissions.
      set( { activeFocusProfile } );
      await saveDisplay( userId, get() );
    },

    dismissPersonaPrompt: async ( userId: string ) => {
      set( { personaPromptDismissed: true } );
      await saveDisplay( userId, get() );
    },

    saveOnboardingProfile: async ( onboardingProfile: AdaptiveOnboardingProfile, userId: string ) => {
      set( {
        onboardingProfile,
        userPersona: onboardingProfile.persona,
        personaSubtype: onboardingProfile.subtype,
        activeFocusProfile: onboardingProfile.recommendedFocusProfile,
        personaSelected: true,
        personaPromptDismissed: true,
      } );
      await saveDisplay( userId, get() );
    },

    setJobRole: async ( jobRole: ProfessionalJobRole, userId: string, customName?: string ) => {
      set( {
        jobRole,
        customRoleName: customName !== undefined ? customName : get().customRoleName,
        personaSelected: true,
      } );
      await saveDisplay( userId, get() );
    },

    setWorkStyle: async ( workStyle: WorkStyle, userId: string ) => {
      set( { workStyle } );
      await saveDisplay( userId, get() );
    },

    setSecondaryInterests: async ( secondaryInterests: string[], userId: string ) => {
      set( { secondaryInterests } );
      await saveDisplay( userId, get() );
    },

    setHighContrastMode: async ( highContrastMode: boolean, userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors(
        get().themePalette,
        get().appearanceMode,
        get().customAccentColor,
        highContrastMode
      );
      set( { highContrastMode, resolvedTheme: resolved, colors } );
      await saveDisplay( userId, get() );
    },

    setAgeProfile: async ( ageProfile: AgeProfileId, userId: string ) => {
      set( { ageProfile } );
      await saveDisplay( userId, get() );
    },

    setAvatarPreferences: async ( updates, userId ) => {
      set( updates );
      await saveDisplay( userId, get() );
    },

    setTimerAppearance: async ( timerAppearance: TimerAppearance, userId: string ) => {
      set( { timerAppearance } );
      await saveDisplay( userId, get() );
    },

    setFocusBackground: async ( focusBackground: FocusBackgroundStyle, userId: string ) => {
      set( { focusBackground } );
      await saveDisplay( userId, get() );
    },

    setDashboardWidgets: async ( dashboardWidgets, userId ) => {
      set( { dashboardWidgets } );
      await saveDisplay( userId, get() );
    },

    setContentDensity: async ( contentDensity, userId ) => {
      set( { contentDensity } );
      await saveDisplay( userId, get() );
    },

    setContextualHomeEnabled: async ( contextualHomeEnabled, userId ) => {
      set( { contextualHomeEnabled } );
      await saveDisplay( userId, get() );
    },

    setPreferredHomeStat: async ( preferredHomeStat, userId ) => {
      set( { preferredHomeStat } );
      await saveDisplay( userId, get() );
    },

    togglePinnedSubject: async ( subjectId, userId ) => {
      const current = get().pinnedSubjectIds;
      const next = current.includes( subjectId )
        ? current.filter( ( id ) => id !== subjectId )
        : [ ...current, subjectId ];
      set( { pinnedSubjectIds: next } );
      await saveDisplay( userId, get() );
    },

    togglePinnedPlan: async ( planId, userId ) => {
      const current = get().pinnedPlanIds;
      const next = current.includes( planId )
        ? current.filter( ( id ) => id !== planId )
        : [ ...current, planId ];
      set( { pinnedPlanIds: next } );
      await saveDisplay( userId, get() );
    },

    setCommunityDailyLimit: async ( communityDailyLimitMinutes, userId ) => {
      set( { communityDailyLimitMinutes } );
      await saveDisplay( userId, get() );
    },

    setLocalePreference: async ( locale, userId ) => {
      set( { locale } );
      await saveDisplay( userId, get() );
    },

    setTimeFormat: async ( timeFormat, userId ) => {
      set( { timeFormat } );
      await saveDisplay( userId, get() );
    },

    setAppearanceAutomation: async ( appearanceAutomation, userId, hours ) => {
      const lightModeStartHour = hours?.lightStart ?? get().lightModeStartHour;
      const darkModeStartHour = hours?.darkStart ?? get().darkModeStartHour;
      let nextAppearance: AppearanceMode = get().appearanceMode;
      let nextPalette: ThemePalette = get().themePalette;

      if ( appearanceAutomation === 'system' ) {
        nextAppearance = 'system';
      } else if ( appearanceAutomation === 'scheduled' ) {
        const currentHour = new Date().getHours();
        const isDay = lightModeStartHour < darkModeStartHour
          ? currentHour >= lightModeStartHour && currentHour < darkModeStartHour
          : currentHour >= lightModeStartHour || currentHour < darkModeStartHour;
        nextAppearance = isDay ? 'light' : 'dark';
      } else if ( appearanceAutomation === 'amoled_focus' ) {
        nextPalette = 'amoledBlack';
        nextAppearance = 'dark';
      } else if ( appearanceAutomation === 'focus_dark' ) {
        nextAppearance = 'dark';
      }

      const { resolved, colors } = resolveEffectiveColors( nextPalette, nextAppearance, get().customAccentColor, get().highContrastMode );
      set( {
        appearanceAutomation,
        lightModeStartHour,
        darkModeStartHour,
        themePalette: nextPalette,
        appearanceMode: nextAppearance,
        theme: nextAppearance,
        resolvedTheme: resolved,
        colors,
      } );
      await saveDisplay( userId, get() );
    },

    setAnalyticsConsentEnabled: async ( analyticsConsentEnabled, userId ) => {
      set( { analyticsConsentEnabled } );
      void import( '../utils/observability' ).then( ( m ) => m.setAnalyticsConsent( analyticsConsentEnabled ) );
      await saveDisplay( userId, get() );
    },

    markGuideSeen: async ( guideKey, userId ) => {
      const current = get().seenGuides;
      if ( current.includes( guideKey ) ) return;
      set( { seenGuides: [ ...current, guideKey ] } );
      await saveDisplay( userId, get() );
    },

    updateTimerDefaults: async ( updates, userId ) => {
      set( updates );
      await saveDisplay( userId, get() );
    },

    setHideProductivityScore: async ( hideProductivityScore, userId ) => {
      set( { hideProductivityScore } );
      await saveDisplay( userId, get() );
    },

    setJournalLockPin: async ( journalLockPin, userId ) => {
      set( { journalLockPin } );
      await saveDisplay( userId, get() );
    },

    updateNotificationSettings: async ( updates, userId ) => {
      set( updates );
      await saveDisplay( userId, get() );
      const state = get();
      if ( isSupabaseConfigured && isUuid( userId ) ) {
        void supabase
          .from( 'notification_preferences' )
          .upsert( {
            user_id: userId,
            social_enabled: state.notificationCategories.social,
            study_rooms_enabled: state.notificationCategories.studyRooms,
            groups_enabled: state.notificationCategories.groups,
            achievements_enabled: state.notificationCategories.achievements,
            quiet_hours_enabled: state.quietHoursEnabled,
            quiet_hours_start: state.quietHoursStart,
            quiet_hours_end: state.quietHoursEnd,
            preview_privacy: state.notificationPreviewPrivacy,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            updated_at: new Date().toISOString(),
          } )
          .then( () => { }, () => { } );
      }
    },

    updateChatPersonalization: async ( updates, userId ) => {
      set( updates );
      await saveDisplay( userId, get() );
    },

    resetToDefault: async ( userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( 'elysium', 'system', null );
      set( {
        ...defaultDisplay,
        theme: 'system',
        appearanceMode: 'system',
        resolvedTheme: resolved,
        colors,
        hapticsEnabled: false,
        notificationsEnabled: true,
        keepScreenAwake: true,
        soundEnabled: false,
        selectedSound: 'rain',
        soundVolume: 0.5,
      } );
      await saveDisplay( userId, get() );
      await persistPreferences( {
        user_id: userId,
        theme: 'system',
        haptics_enabled: true,
        notifications_enabled: true,
        keep_screen_awake: true,
        sound_enabled: false,
        selected_sound: 'rain',
        sound_volume: 0.5,
        updated_at: new Date().toISOString(),
      } );
    },

    toggleHaptics: async ( userId: string ) => {
      const next = !get().hapticsEnabled;
      set( { hapticsEnabled: next } );
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: next,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    toggleNotifications: async ( userId: string ) => {
      const next = !get().notificationsEnabled;
      set( { notificationsEnabled: next } );
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: next,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    toggleKeepScreenAwake: async ( userId: string ) => {
      const next = !get().keepScreenAwake;
      set( { keepScreenAwake: next } );
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: next,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    toggleSound: async ( userId: string ) => {
      const next = !get().soundEnabled;
      set( { soundEnabled: next } );
      if ( !next && get().isPlayingSound ) {
        await get().stopAudioPlayback();
      }
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: next,
        selected_sound: current.selectedSound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    setSelectedSound: async ( sound: SoundTrack, userId: string ) => {
      set( { selectedSound: sound } );
      if ( get().isPlayingSound ) {
        await get().stopAudioPlayback();
        await get().toggleAudioPlayback();
      }
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: sound,
        sound_volume: current.soundVolume,
        updated_at: new Date().toISOString(),
      } );
    },

    setSoundVolume: async ( volume: number, userId: string ) => {
      set( { soundVolume: volume } );
      if ( soundObject ) {
        soundObject.volume = volume;
      }
      const current = get();
      await persistPreferences( {
        user_id: userId,
        theme: current.theme,
        haptics_enabled: current.hapticsEnabled,
        notifications_enabled: current.notificationsEnabled,
        keep_screen_awake: current.keepScreenAwake,
        sound_enabled: current.soundEnabled,
        selected_sound: current.selectedSound,
        sound_volume: volume,
        updated_at: new Date().toISOString(),
      } );
    },

    toggleAudioPlayback: async () => {
      const { isPlayingSound, soundVolume } = get();

      if ( isPlayingSound ) {
        await get().stopAudioPlayback();
        return;
      }

      if ( previewStopTimer ) {
        clearTimeout( previewStopTimer );
        previewStopTimer = null;
      }
      await get().stopAudioPlayback();

      if ( Platform.OS === 'web' ) {
        try {
          const AudioCtx = ( globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext } ).AudioContext
            ?? ( globalThis as { webkitAudioContext?: typeof AudioContext } ).webkitAudioContext;
          if ( AudioCtx ) {
            const ctx = new AudioCtx();
            const sampleRate = ctx.sampleRate;
            const bufferSize = sampleRate * 2;
            const buffer = ctx.createBuffer( 1, bufferSize, sampleRate );
            const data = buffer.getChannelData( 0 );
            let lastOut = 0;
            for ( let i = 0; i < bufferSize; i++ ) {
              const white = Math.random() * 2 - 1;
              lastOut = ( lastOut + 0.02 * white ) / 1.02;
              data[ i ] = get().selectedSound === 'white_noise' ? white * 0.25 : lastOut * 2.2;
            }
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = get().selectedSound === 'ocean' ? 420 : get().selectedSound === 'rain' ? 1200 : 800;
            const gain = ctx.createGain();
            const targetGain = Math.max( 0.02, Math.min( 0.35, soundVolume * 0.3 ) );
            gain.gain.setValueAtTime( 0.001, ctx.currentTime );
            gain.gain.linearRampToValueAtTime( targetGain, ctx.currentTime + 0.6 );
            source.connect( filter );
            filter.connect( gain );
            gain.connect( ctx.destination );
            source.start( 0 );

            const cleanup = () => {
              try { source.stop(); } catch { }
              try { void ctx.close(); } catch { }
            };
            webAudioCleanup = cleanup;
            webAudioFadeOut = async () => {
              try {
                gain.gain.setValueAtTime( gain.gain.value, ctx.currentTime );
                gain.gain.linearRampToValueAtTime( 0.0001, ctx.currentTime + 0.28 );
                await new Promise( ( r ) => setTimeout( r, 300 ) );
              } catch { }
              cleanup();
            };
          }
          set( { isPlayingSound: true } );
        } catch ( err ) {
          console.warn( 'Could not start web ambient sound:', err );
          set( { isPlayingSound: false } );
        }
        return;
      }

      try {
        await setAudioModeAsync( {
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'duckOthers',
        } );

        if ( soundObject ) {
          soundObject.remove();
          soundObject = null;
        }
        const currentSound = get().selectedSound;
        const assetModule = LOCAL_SOUND_ASSETS[ currentSound ] ?? LOCAL_SOUND_ASSETS.rain;

        soundObject = createAudioPlayer( assetModule );
        soundObject.loop = true;
        soundObject.volume = 0.05;
        soundObject.play();
        const targetVol = Math.max( 0.05, Math.min( 1, soundVolume ) );
        setTimeout( () => { if ( soundObject ) soundObject.volume = targetVol * 0.5; }, 120 );
        setTimeout( () => { if ( soundObject ) soundObject.volume = targetVol; }, 260 );

        set( { isPlayingSound: true } );
      } catch ( err ) {
        console.warn( 'Could not start ambient audio stream:', err );
        set( { isPlayingSound: false } );
      }
    },

    previewSound: async ( sound: SoundTrack ) => {
      if ( previewStopTimer ) {
        clearTimeout( previewStopTimer );
        previewStopTimer = null;
      }
      set( { selectedSound: sound } );
      if ( get().isPlayingSound ) {
        await get().stopAudioPlayback();
      }
      await get().toggleAudioPlayback();
      previewStopTimer = setTimeout( () => {
        previewStopTimer = null;
        void get().stopAudioPlayback();
      }, 3500 );
    },

    stopAudioPlayback: async () => {
      if ( previewStopTimer ) {
        clearTimeout( previewStopTimer );
        previewStopTimer = null;
      }
      try {
        if ( webAudioFadeOut ) {
          const fadeFn = webAudioFadeOut;
          webAudioFadeOut = null;
          webAudioCleanup = null;
          await fadeFn();
        } else if ( webAudioCleanup ) {
          webAudioCleanup();
          webAudioCleanup = null;
        }
        if ( soundObject ) {
          try {
            soundObject.volume = Math.max( 0.02, soundObject.volume * 0.35 );
          } catch { }
          soundObject.pause();
          soundObject.remove();
          soundObject = null;
        }
      } catch ( error ) {
        console.warn( 'Could not stop ambient audio playback:', error );
      }
      set( { isPlayingSound: false } );
    },
  };
} );

// Update colors when OS appearance or Reduce Motion changes
Appearance.addChangeListener( ( { colorScheme } ) => {
  const store = useSettingsStore.getState();
  if ( store.appearanceMode === 'system' ) {
    const isDark = colorScheme === 'dark';
    const { colors } = resolveEffectiveColors( store.themePalette, 'system', store.customAccentColor );
    useSettingsStore.setState( {
      resolvedTheme: isDark ? 'dark' : 'light',
      colors,
    } );
  }
} );

AccessibilityInfo.addEventListener( 'reduceMotionChanged', ( enabled ) => {
  useSettingsStore.setState( { systemReducedMotion: enabled } );
} );
