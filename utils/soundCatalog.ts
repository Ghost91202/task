import { Platform } from 'react-native';

export type SoundCategory = 'notification' | 'reminder' | 'alarm' | 'focus';

export type SoundToneId =
  | 'soft_chime'
  | 'crystal_drop'
  | 'digital_pulse'
  | 'minimal_bell'
  | 'gentle_pop'
  | 'gentle_reminder'
  | 'zen_bell'
  | 'soft_morning'
  | 'study_signal'
  | 'calm_wave'
  | 'morning_rise'
  | 'classic_alarm'
  | 'deep_focus_bell'
  | 'gradual_wake'
  | 'digital_alarm'
  | 'session_start'
  | 'session_complete'
  | 'break_start'
  | 'break_complete'
  | 'silent';

export interface SoundToneSpec {
  id: Exclude<SoundToneId, 'silent'>;
  category: SoundCategory;
  label: string;
  fileName: string;
}

export const BUNDLED_SOUND_TONES: SoundToneSpec[] = [
  { id: 'soft_chime', category: 'notification', label: 'Soft Chime', fileName: 'soft_chime.wav' },
  { id: 'crystal_drop', category: 'notification', label: 'Crystal Drop', fileName: 'crystal_drop.wav' },
  { id: 'digital_pulse', category: 'notification', label: 'Digital Pulse', fileName: 'digital_pulse.wav' },
  { id: 'minimal_bell', category: 'notification', label: 'Minimal Bell', fileName: 'minimal_bell.wav' },
  { id: 'gentle_pop', category: 'notification', label: 'Gentle Pop', fileName: 'gentle_pop.wav' },

  { id: 'gentle_reminder', category: 'reminder', label: 'Gentle Reminder', fileName: 'gentle_reminder.wav' },
  { id: 'zen_bell', category: 'reminder', label: 'Zen Bell', fileName: 'zen_bell.wav' },
  { id: 'soft_morning', category: 'reminder', label: 'Soft Morning', fileName: 'soft_morning.wav' },
  { id: 'study_signal', category: 'reminder', label: 'Study Signal', fileName: 'study_signal.wav' },
  { id: 'calm_wave', category: 'reminder', label: 'Calm Wave', fileName: 'calm_wave.wav' },

  { id: 'morning_rise', category: 'alarm', label: 'Morning Rise', fileName: 'morning_rise.wav' },
  { id: 'classic_alarm', category: 'alarm', label: 'Classic Alarm', fileName: 'classic_alarm.wav' },
  { id: 'deep_focus_bell', category: 'alarm', label: 'Deep Focus Bell', fileName: 'deep_focus_bell.wav' },
  { id: 'gradual_wake', category: 'alarm', label: 'Gradual Wake', fileName: 'gradual_wake.wav' },
  { id: 'digital_alarm', category: 'alarm', label: 'Digital Alarm', fileName: 'digital_alarm.wav' },

  { id: 'session_start', category: 'focus', label: 'Session Start', fileName: 'session_start.wav' },
  { id: 'session_complete', category: 'focus', label: 'Session Complete', fileName: 'session_complete.wav' },
  { id: 'break_start', category: 'focus', label: 'Break Start', fileName: 'break_start.wav' },
  { id: 'break_complete', category: 'focus', label: 'Break Complete', fileName: 'break_complete.wav' },
];

function getBundledToneAsset(toneId: Exclude<SoundToneId, 'silent'>): number {
  switch (toneId) {
    case 'soft_chime': return require('../assets/audio/soft_chime.wav');
    case 'crystal_drop': return require('../assets/audio/crystal_drop.wav');
    case 'digital_pulse': return require('../assets/audio/digital_pulse.wav');
    case 'minimal_bell': return require('../assets/audio/minimal_bell.wav');
    case 'gentle_pop': return require('../assets/audio/gentle_pop.wav');
    case 'gentle_reminder': return require('../assets/audio/gentle_reminder.wav');
    case 'zen_bell': return require('../assets/audio/zen_bell.wav');
    case 'soft_morning': return require('../assets/audio/soft_morning.wav');
    case 'study_signal': return require('../assets/audio/study_signal.wav');
    case 'calm_wave': return require('../assets/audio/calm_wave.wav');
    case 'morning_rise': return require('../assets/audio/morning_rise.wav');
    case 'classic_alarm': return require('../assets/audio/classic_alarm.wav');
    case 'deep_focus_bell': return require('../assets/audio/deep_focus_bell.wav');
    case 'gradual_wake': return require('../assets/audio/gradual_wake.wav');
    case 'digital_alarm': return require('../assets/audio/digital_alarm.wav');
    case 'session_start': return require('../assets/audio/session_start.wav');
    case 'session_complete': return require('../assets/audio/session_complete.wav');
    case 'break_start': return require('../assets/audio/break_start.wav');
    case 'break_complete': return require('../assets/audio/break_complete.wav');
  }
}

export function getTonesForCategory(category: SoundCategory): SoundToneSpec[] {
  return BUNDLED_SOUND_TONES.filter((t) => t.category === category);
}

/**
 * Resolves legacy alarm/reminder keys ('gentle', 'standard', 'strong', 'default', 'silent')
 * plus full tone IDs to a real bundled WAV file and Android notification channel ID.
 */
export function resolveNotificationSound(
  soundKey: string | undefined | null,
  mode: 'alarm' | 'reminder' | 'notification'
): {
  channelId: string;
  soundValue: string | false;
  toneSpec: SoundToneSpec | null;
} {
  if (soundKey === 'silent') {
    return {
      channelId: mode === 'alarm' ? 'alarms_silent_v2' : 'reminders_silent_v2',
      soundValue: false,
      toneSpec: null,
    };
  }

  let mappedId: Exclude<SoundToneId, 'silent'>;
  if (soundKey === 'gentle') {
    mappedId = mode === 'alarm' ? 'soft_morning' : 'gentle_reminder';
  } else if (soundKey === 'strong') {
    mappedId = mode === 'alarm' ? 'classic_alarm' : 'study_signal';
  } else if (!soundKey || soundKey === 'default' || soundKey === 'standard') {
    mappedId = mode === 'alarm' ? 'morning_rise' : mode === 'reminder' ? 'gentle_reminder' : 'soft_chime';
  } else {
    const found = BUNDLED_SOUND_TONES.find((t) => t.id === soundKey);
    mappedId = found
      ? found.id
      : mode === 'alarm'
        ? 'morning_rise'
        : mode === 'reminder'
          ? 'gentle_reminder'
          : 'soft_chime';
  }

  const spec = BUNDLED_SOUND_TONES.find((t) => t.id === mappedId) ?? BUNDLED_SOUND_TONES[0];
  // Channel ID includes tone ID so changing sound migrates to a fresh channel
  // (Android notification channel sounds are immutable after creation).
  const channelId = `${mode}s_v2_${spec.id}`;
  return {
    channelId,
    soundValue: spec.fileName,
    toneSpec: spec,
  };
}

let activePreviewPlayer: { remove?: () => void; pause?: () => void } | null = null;
let previewCleanupTimer: ReturnType<typeof setTimeout> | null = null;

export function stopTonePreview(): void {
  if (previewCleanupTimer) {
    clearTimeout(previewCleanupTimer);
    previewCleanupTimer = null;
  }
  if (activePreviewPlayer) {
    try {
      activePreviewPlayer.pause?.();
      activePreviewPlayer.remove?.();
    } catch { }
    activePreviewPlayer = null;
  }
}

export async function previewBundledTone(
  soundKey: string,
  customUri?: string | null,
  volume = 0.85
): Promise<boolean> {
  stopTonePreview();
  if (soundKey === 'silent') return false;
  if (Platform.OS === 'web') return false;

  const { createAudioPlayer, setAudioModeAsync } = await import('expo-audio');
  const spec = BUNDLED_SOUND_TONES.find((t) => t.id === soundKey) ?? resolveNotificationSound(soundKey, 'alarm').toneSpec;
  const source = customUri && customUri.trim().length > 0 ? { uri: customUri } : (spec ? getBundledToneAsset(spec.id) : undefined);
  if (!source) return false;

  try {
    await setAudioModeAsync({ playsInSilentMode: true });
  } catch { }

  const player = createAudioPlayer(source);
  player.volume = Math.max(0.05, Math.min(1, volume));
  activePreviewPlayer = player;
  player.play();

  previewCleanupTimer = setTimeout(() => {
    stopTonePreview();
  }, 3500);
  return true;
}

export interface CategorySoundPreferences {
  notificationTone: SoundToneId;
  reminderTone: SoundToneId;
  alarmTone: SoundToneId;
  focusTone: SoundToneId;
  silentMode: boolean;
}

export const DEFAULT_SOUND_PREFERENCES: CategorySoundPreferences = {
  notificationTone: 'soft_chime',
  reminderTone: 'gentle_reminder',
  alarmTone: 'morning_rise',
  focusTone: 'session_start',
  silentMode: false,
};

function soundPrefKey(userId: string): string {
  return `7ask:sound_prefs:${userId || 'guest_user'}`;
}

export async function loadCategorySoundPreferences(userId: string): Promise<CategorySoundPreferences> {
  try {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    const raw = await AsyncStorage.getItem(soundPrefKey(userId));
    if (!raw) return DEFAULT_SOUND_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<CategorySoundPreferences>;
    return {
      ...DEFAULT_SOUND_PREFERENCES,
      ...parsed,
    };
  } catch {
    return DEFAULT_SOUND_PREFERENCES;
  }
}

export async function saveCategorySoundPreferences(
  userId: string,
  prefs: CategorySoundPreferences
): Promise<void> {
  try {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    await AsyncStorage.setItem(soundPrefKey(userId), JSON.stringify(prefs));
  } catch { }
}
