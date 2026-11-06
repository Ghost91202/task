import { create } from 'zustand';
import { Appearance } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Colors, type ThemeColors } from '../theme/colors';
import { preferenceRepository } from '../repositories/preferenceRepository';
import type { ThemePreference, SoundTrack, UserPreferences } from '../types';

interface SettingsState {
  theme: ThemePreference;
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
  toggleHaptics: ( userId: string ) => Promise<void>;
  toggleNotifications: ( userId: string ) => Promise<void>;
  toggleKeepScreenAwake: ( userId: string ) => Promise<void>;
  toggleSound: ( userId: string ) => Promise<void>;
  setSelectedSound: ( sound: SoundTrack, userId: string ) => Promise<void>;
  setSoundVolume: ( volume: number, userId: string ) => Promise<void>;
  toggleAudioPlayback: () => Promise<void>;
  stopAudioPlayback: () => Promise<void>;
}

let soundObject: AudioPlayer | null = null;

function resolveColors( theme: ThemePreference ): { resolved: 'light' | 'dark'; colors: ThemeColors } {
  const isDark =
    theme === 'dark' || ( theme === 'system' && Appearance.getColorScheme() === 'dark' );
  return {
    resolved: isDark ? 'dark' : 'light',
    colors: isDark ? Colors.dark : Colors.light,
  };
}

async function persistPreferences( preferences: UserPreferences ): Promise<void> {
  await preferenceRepository.save( preferences );
}

export const useSettingsStore = create<SettingsState>( ( set, get ) => {
  const initial = resolveColors( 'system' );

  return {
    theme: 'system',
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
      try {
        const pref = await preferenceRepository.get( userId );
        const { resolved, colors } = resolveColors( pref.theme );
        set( {
          theme: pref.theme,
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
        console.error( '[Preferences] Could not load preferences:', error );
        const pref: UserPreferences = {
          user_id: userId,
          theme: 'system',
          haptics_enabled: true,
          notifications_enabled: true,
          keep_screen_awake: true,
          sound_enabled: false,
          selected_sound: 'rain',
          sound_volume: 0.5,
          updated_at: new Date().toISOString(),
        };
        const { resolved, colors } = resolveColors( pref.theme );
        set( {
          theme: pref.theme,
          resolvedTheme: resolved,
          colors,
          hapticsEnabled: pref.haptics_enabled,
          notificationsEnabled: pref.notifications_enabled,
          keepScreenAwake: pref.keep_screen_awake,
          soundEnabled: pref.sound_enabled,
          selectedSound: pref.selected_sound,
          soundVolume: pref.sound_volume,
        } );
      }
    },

    setTheme: async ( theme: ThemePreference, userId: string ) => {
      const { resolved, colors } = resolveColors( theme );
      set( { theme, resolvedTheme: resolved, colors } );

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

// Update colors when OS appearance changes
Appearance.addChangeListener( ( { colorScheme } ) => {
  const store = useSettingsStore.getState();
  if ( store.theme === 'system' ) {
    const isDark = colorScheme === 'dark';
    useSettingsStore.setState( {
      resolvedTheme: isDark ? 'dark' : 'light',
      colors: isDark ? Colors.dark : Colors.light,
    } );
  }
} );
