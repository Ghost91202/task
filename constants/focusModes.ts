import type { FocusModeConfig, SoundTrack } from '../types';

export const FOCUS_MODES: FocusModeConfig[] = [
  {
    id: 'pomodoro',
    name: 'Pomodoro',
    durationMinutes: 25,
    breakMinutes: 5,
    description: 'Classic 25-minute focus with 5-minute break',
    icon: '🍅',
  },
  {
    id: 'deep_work',
    name: 'Deep Work',
    durationMinutes: 90,
    breakMinutes: 15,
    description: '90-minute deep focus for complex tasks',
    icon: '🔥',
  },
  {
    id: 'short_focus',
    name: 'Short Focus',
    durationMinutes: 15,
    breakMinutes: 5,
    description: 'Quick 15-minute sprint',
    icon: '⚡',
  },
  {
    id: 'long_focus',
    name: 'Long Focus',
    durationMinutes: 60,
    breakMinutes: 10,
    description: '60-minute focused session',
    icon: '🎯',
  },
  {
    id: 'countdown',
    name: 'Countdown',
    durationMinutes: 30,
    breakMinutes: 5,
    description: 'Focused countdown block',
    icon: '⏳',
  },
  {
    id: 'stopwatch',
    name: 'Stopwatch',
    durationMinutes: 0,
    breakMinutes: 5,
    description: 'Open-ended count-up focus session',
    icon: '⏱️',
  },
  {
    id: 'custom',
    name: 'Custom',
    durationMinutes: 45,
    breakMinutes: 10,
    description: 'Set your own duration',
    icon: '⚙️',
  },
];

export const DURATION_OPTIONS = [ 15, 25, 30, 45, 60, 90 ];
export const BREAK_DURATION_OPTIONS = [ 5, 10, 15 ];

export const SUBJECT_COLORS = [
  '#176B58', // Midnight Sage
  '#3B82F6', // Blue
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#06B6D4', // Cyan
  '#10B981', // Emerald
  '#F97316', // Orange
  '#6B7280', // Gray
];

export const DEFAULT_SUBJECTS = [
  { name: 'Mathematics', color: '#3B82F6', icon: '📐' },
  { name: 'Reading', color: '#10B981', icon: '📖' },
  { name: 'Computer Science', color: '#8B5CF6', icon: '💻' },
  { name: 'Deep Work', color: '#176B58', icon: '🔥' },
];

export const SOUND_TRACKS: { id: SoundTrack; name: string; icon: string; description: string }[] = [
  { id: 'rain', name: 'Rain', icon: '🌧️', description: 'Gentle rainfall' },
  { id: 'forest', name: 'Forest', icon: '🌲', description: 'Forest ambience' },
  { id: 'white_noise', name: 'White Noise', icon: '〰️', description: 'Pure white noise' },
  { id: 'brown_noise', name: 'Brown Noise', icon: '🟫', description: 'Deep brown noise' },
  { id: 'fireplace', name: 'Fireplace', icon: '🔥', description: 'Crackling fire' },
  { id: 'ocean', name: 'Ocean', icon: '🌊', description: 'Ocean waves' },
];
