import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { AccessibilityInfo, Appearance } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import {
  THEME_PALETTES,
  type ThemePalette,
  type AppearanceMode,
  type TextSizePreference,
  type ThemeColors,
} from '../theme/colors';
import type { MotionProfile } from '../theme/motion';
import { getContrastTextColor, hexToRgba, lightenColor } from '../utils/colorUtils';
import { preferenceRepository } from '../repositories/preferenceRepository';
import type { ThemePreference, SoundTrack, UserPreferences } from '../types';

export type TimerAppearance = 'circular' | 'minimal' | 'progress_bar' | 'fullscreen';
export type FocusBackgroundStyle = 'none' | 'sage_mist' | 'deep_calm' | 'warm_paper';
export type DashboardWidgetId = 'focus_hero' | 'quick_actions' | 'next_task' | 'habits_goals' | 'subjects' | 'weekly_chart' | 'today_sessions';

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
  timerAppearance: TimerAppearance;
  focusBackground: FocusBackgroundStyle;
  dashboardWidgets: Array<{ id: DashboardWidgetId; label: string; visible: boolean }>;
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
  notificationCategories: {
    focus: boolean;
    breaks: boolean;
    tasks: boolean;
    exams: boolean;
    flashcards: boolean;
    habits: boolean;
    wellbeing: boolean;
  };
}

const defaultDisplay: DisplayPreferencesPayload = {
  themePalette: 'midnightSage',
  customAccentColor: null,
  textSize: 'normal',
  reducedMotion: false,
  motionProfile: 'balanced',
  timerAppearance: 'circular',
  focusBackground: 'none',
  dashboardWidgets: DEFAULT_DASHBOARD_WIDGETS,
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
  notificationCategories: {
    focus: true,
    breaks: true,
    tasks: true,
    exams: true,
    flashcards: true,
    habits: true,
    wellbeing: true,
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
  setTimerAppearance: ( appearance: TimerAppearance, userId: string ) => Promise<void>;
  setFocusBackground: ( bg: FocusBackgroundStyle, userId: string ) => Promise<void>;
  setDashboardWidgets: ( widgets: DisplayPreferencesPayload['dashboardWidgets'], userId: string ) => Promise<void>;
  updateTimerDefaults: (
    updates: Partial<Pick<DisplayPreferencesPayload, 'defaultFocusMinutes' | 'defaultShortBreakMinutes' | 'defaultLongBreakMinutes' | 'longBreakInterval' | 'autoStartBreaks'>>,
    userId: string
  ) => Promise<void>;
  setHideProductivityScore: ( hide: boolean, userId: string ) => Promise<void>;
  setJournalLockPin: ( pin: string | null, userId: string ) => Promise<void>;
  updateNotificationSettings: (
    updates: Partial<Pick<DisplayPreferencesPayload, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd' | 'notificationCategories'>>,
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
    timerAppearance: state.timerAppearance,
    focusBackground: state.focusBackground,
    dashboardWidgets: state.dashboardWidgets,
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
    notificationCategories: state.notificationCategories,
  };
}

async function saveDisplay( userId: string, state: SettingsState ) {
  await AsyncStorage.setItem( displayKey( userId ), JSON.stringify( extractDisplayPayload( state ) ) );
}

let preferenceLoad = 0;
let soundObject: AudioPlayer | null = null;

function resolveEffectiveColors(
  palette: ThemePalette = 'midnightSage',
  appearance: AppearanceMode = 'system',
  customAccent: string | null = null
): { resolved: 'light' | 'dark'; colors: ThemeColors } {
  const isDark =
    appearance === 'dark' || ( appearance === 'system' && Appearance.getColorScheme() === 'dark' );
  const modeKey: 'light' | 'dark' = isDark ? 'dark' : 'light';
  const paletteConfig = THEME_PALETTES[ palette ] || THEME_PALETTES.midnightSage;
  const baseColors = { ...paletteConfig[ modeKey ] };

  if ( customAccent ) {
    baseColors.accent = customAccent;
    baseColors.onAccent = getContrastTextColor( customAccent );
    baseColors.accentLight = hexToRgba( customAccent, isDark ? 0.22 : 0.14 );
    baseColors.accentMuted = isDark ? lightenColor( customAccent, 0.25 ) : customAccent;
    baseColors.timerRing = customAccent;
    baseColors.timerRingBg = hexToRgba( customAccent, isDark ? 0.24 : 0.16 );
    baseColors.tabBarActivePill = hexToRgba( customAccent, isDark ? 0.18 : 0.14 );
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
  const initial = resolveEffectiveColors( 'midnightSage', 'system', null );

  return {
    ...defaultDisplay,
    theme: 'system',
    appearanceMode: 'system',
    systemReducedMotion: false,
    resolvedTheme: initial.resolved,
    colors: initial.colors,
    hapticsEnabled: true,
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
          dashboardWidgets: Array.isArray( parsedRaw.dashboardWidgets ) && parsedRaw.dashboardWidgets.length > 0
            ? parsedRaw.dashboardWidgets
            : DEFAULT_DASHBOARD_WIDGETS,
          notificationCategories: {
            ...defaultDisplay.notificationCategories,
            ...( parsedRaw.notificationCategories ?? {} ),
          },
        };
        const appearance: AppearanceMode = ( pref.theme as AppearanceMode ) || 'system';
        const { resolved, colors } = resolveEffectiveColors( display.themePalette, appearance, display.customAccentColor );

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
        console.error( '[Preferences] Could not load preferences:', error );
        const appearance: AppearanceMode = 'system';
        const { resolved, colors } = resolveEffectiveColors( 'midnightSage', appearance, null );
        set( {
          ...defaultDisplay,
          theme: 'system',
          appearanceMode: 'system',
          resolvedTheme: resolved,
          colors,
          hapticsEnabled: true,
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
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, appearance, get().customAccentColor );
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
      const { resolved, colors } = resolveEffectiveColors( palette, get().appearanceMode, get().customAccentColor );
      set( { themePalette: palette, resolvedTheme: resolved, colors } );
      await saveDisplay( userId, get() );
    },

    setAppearanceMode: async ( mode: AppearanceMode, userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, mode, get().customAccentColor );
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
      const { resolved, colors } = resolveEffectiveColors( get().themePalette, get().appearanceMode, accent );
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
    },

    resetToDefault: async ( userId: string ) => {
      const { resolved, colors } = resolveEffectiveColors( 'midnightSage', 'system', null );
      set( {
        ...defaultDisplay,
        theme: 'system',
        appearanceMode: 'system',
        resolvedTheme: resolved,
        colors,
        hapticsEnabled: true,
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

      try {
        await setAudioModeAsync( {
          playsInSilentMode: true,
          shouldPlayInBackground: true,
        } );

        if ( soundObject ) {
          soundObject.remove();
        }
        const audioUrls: Record<SoundTrack, string> = {
          rain: 'https://actions.google.com/sounds/v1/weather/rain_heavy.ogg',
          forest: 'https://actions.google.com/sounds/v1/nature/wind_through_trees.ogg',
          white_noise: 'https://actions.google.com/sounds/v1/weather/gentle_rain_and_water.ogg',
          brown_noise: 'https://actions.google.com/sounds/v1/ambiences/humming_room_tone.ogg',
          fireplace: 'https://actions.google.com/sounds/v1/foley/fire.ogg',
          ocean: 'https://actions.google.com/sounds/v1/water/ocean_waves.ogg',
        };

        const currentSound = get().selectedSound;
        const uri = audioUrls[ currentSound ] || audioUrls.rain;

        soundObject = createAudioPlayer( uri );
        soundObject.loop = true;
        soundObject.volume = soundVolume;
        soundObject.play();

        set( { isPlayingSound: true } );
      } catch ( err ) {
        console.warn( 'Could not start ambient audio stream:', err );
        set( { isPlayingSound: false } );
      }
    },

    stopAudioPlayback: async () => {
      try {
        if ( soundObject ) {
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
