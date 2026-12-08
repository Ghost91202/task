// Centralized Design System Themes & Color Tokens

export type ThemePalette = 'midnightSage' | 'oceanBlue' | 'lavenderFocus' | 'warmMinimal';
export type AppearanceMode = 'system' | 'light' | 'dark';
export type TextSizePreference = 'small' | 'normal' | 'large';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceSecondary: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentLight: string;
  accentMuted: string;
  danger: string;
  dangerLight: string;
  warning: string;
  warningLight: string;
  success: string;
  successLight: string;
  tabBar: string;
  tabBarBorder: string;
  tabBarActivePill: string;
  card: string;
  shadow: string;
  overlay: string;
  timerRing: string;
  timerRingBg: string;
  breakRing: string;
  breakRingBg: string;
}

export const THEME_PALETTES: Record<ThemePalette, { name: string; description: string; light: ThemeColors; dark: ThemeColors }> = {
  midnightSage: {
    name: 'Midnight Sage',
    description: 'Calm forest green tones with deep natural contrasts',
    dark: {
      background: '#0D1410',
      surface: '#15201A',
      surfaceSecondary: '#1E2C24',
      border: '#27382D',
      borderSubtle: '#1C2920',
      text: '#F2F7F4',
      textSecondary: '#A4B5A9',
      textTertiary: '#6F8275',
      accent: '#4EAA7A',
      accentLight: '#183124',
      accentMuted: '#68BA8F',
      danger: '#F26D6D',
      dangerLight: '#351818',
      warning: '#F5A623',
      warningLight: '#33230C',
      success: '#10B981',
      successLight: '#0E2E20',
      tabBar: '#121A15',
      tabBarBorder: '#202D24',
      tabBarActivePill: 'rgba(78, 170, 122, 0.16)',
      card: '#15201A',
      shadow: 'rgba(0, 0, 0, 0.35)',
      overlay: 'rgba(0, 0, 0, 0.75)',
      timerRing: '#4EAA7A',
      timerRingBg: '#1B2C21',
      breakRing: '#38BDF8',
      breakRingBg: '#132838',
    },
    light: {
      background: '#F6F8F6',
      surface: '#FFFFFF',
      surfaceSecondary: '#EBF1ED',
      border: '#D5DFD8',
      borderSubtle: '#E4ECE6',
      text: '#132118',
      textSecondary: '#4F6355',
      textTertiary: '#778C7E',
      accent: '#26734D',
      accentLight: '#E3F2E9',
      accentMuted: '#3D8C64',
      danger: '#C53030',
      dangerLight: '#FDE8E8',
      warning: '#D97706',
      warningLight: '#FEF3C7',
      success: '#059669',
      successLight: '#D1FAE5',
      tabBar: '#FFFFFF',
      tabBarBorder: '#D8E2DB',
      tabBarActivePill: '#E5F3EC',
      card: '#FFFFFF',
      shadow: 'rgba(0, 0, 0, 0.05)',
      overlay: 'rgba(0, 0, 0, 0.45)',
      timerRing: '#26734D',
      timerRingBg: '#E3F2E9',
      breakRing: '#0284C7',
      breakRingBg: '#E0F2FE',
    },
  },

  oceanBlue: {
    name: 'Ocean Blue',
    description: 'Crisp deep navy and sapphire tones for focused clarity',
    dark: {
      background: '#0B111D',
      surface: '#131B2B',
      surfaceSecondary: '#1C273C',
      border: '#24344E',
      borderSubtle: '#182438',
      text: '#F1F5F9',
      textSecondary: '#94A3B8',
      textTertiary: '#64748B',
      accent: '#3B82F6',
      accentLight: '#172B4D',
      accentMuted: '#60A5FA',
      danger: '#F87171',
      dangerLight: '#381A1A',
      warning: '#FBBF24',
      warningLight: '#33260A',
      success: '#34D399',
      successLight: '#0E2E20',
      tabBar: '#0F1624',
      tabBarBorder: '#1E2C42',
      tabBarActivePill: 'rgba(59, 130, 246, 0.16)',
      card: '#131B2B',
      shadow: 'rgba(0, 0, 0, 0.4)',
      overlay: 'rgba(0, 0, 0, 0.75)',
      timerRing: '#3B82F6',
      timerRingBg: '#192C48',
      breakRing: '#38BDF8',
      breakRingBg: '#142E40',
    },
    light: {
      background: '#F4F7FB',
      surface: '#FFFFFF',
      surfaceSecondary: '#E8F0FA',
      border: '#D0DFEE',
      borderSubtle: '#E2ECF7',
      text: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#64748B',
      accent: '#2563EB',
      accentLight: '#EFF6FF',
      accentMuted: '#3B82F6',
      danger: '#DC2626',
      dangerLight: '#FEE2E2',
      warning: '#D97706',
      warningLight: '#FEF3C7',
      success: '#059669',
      successLight: '#D1FAE5',
      tabBar: '#FFFFFF',
      tabBarBorder: '#D2E1F0',
      tabBarActivePill: '#E8F0FE',
      card: '#FFFFFF',
      shadow: 'rgba(0, 0, 0, 0.05)',
      overlay: 'rgba(0, 0, 0, 0.45)',
      timerRing: '#2563EB',
      timerRingBg: '#EFF6FF',
      breakRing: '#0284C7',
      breakRingBg: '#E0F2FE',
    },
  },

  lavenderFocus: {
    name: 'Lavender Focus',
    description: 'Deep violet and calming orchid shades for creative work',
    dark: {
      background: '#110D1B',
      surface: '#1A1429',
      surfaceSecondary: '#251D3A',
      border: '#32264D',
      borderSubtle: '#211836',
      text: '#F8F6FC',
      textSecondary: '#A79BC2',
      textTertiary: '#766891',
      accent: '#A855F7',
      accentLight: '#2C1B42',
      accentMuted: '#C084FC',
      danger: '#F87171',
      dangerLight: '#381A1A',
      warning: '#FBBF24',
      warningLight: '#33260A',
      success: '#34D399',
      successLight: '#0E2E20',
      tabBar: '#151022',
      tabBarBorder: '#291F3E',
      tabBarActivePill: 'rgba(168, 85, 247, 0.16)',
      card: '#1A1429',
      shadow: 'rgba(0, 0, 0, 0.4)',
      overlay: 'rgba(0, 0, 0, 0.75)',
      timerRing: '#A855F7',
      timerRingBg: '#2A1A40',
      breakRing: '#38BDF8',
      breakRingBg: '#152538',
    },
    light: {
      background: '#F9F7FC',
      surface: '#FFFFFF',
      surfaceSecondary: '#F1EBF9',
      border: '#DFD4F2',
      borderSubtle: '#ECE4F7',
      text: '#1C132C',
      textSecondary: '#56466F',
      textTertiary: '#83729F',
      accent: '#8B5CF6',
      accentLight: '#F5F3FF',
      accentMuted: '#A78BFA',
      danger: '#DC2626',
      dangerLight: '#FEE2E2',
      warning: '#D97706',
      warningLight: '#FEF3C7',
      success: '#059669',
      successLight: '#D1FAE5',
      tabBar: '#FFFFFF',
      tabBarBorder: '#E2D8F3',
      tabBarActivePill: '#F2EDFC',
      card: '#FFFFFF',
      shadow: 'rgba(0, 0, 0, 0.05)',
      overlay: 'rgba(0, 0, 0, 0.45)',
      timerRing: '#8B5CF6',
      timerRingBg: '#F5F3FF',
      breakRing: '#0284C7',
      breakRingBg: '#E0F2FE',
    },
  },

  warmMinimal: {
    name: 'Warm Minimal',
    description: 'Warm earth, amber accents and gentle paper tones',
    dark: {
      background: '#13110E',
      surface: '#1C1915',
      surfaceSecondary: '#292520',
      border: '#3A342D',
      borderSubtle: '#26221C',
      text: '#FAF7F2',
      textSecondary: '#BDB1A3',
      textTertiary: '#82776A',
      accent: '#D97706',
      accentLight: '#30210E',
      accentMuted: '#F59E0B',
      danger: '#F87171',
      dangerLight: '#381A1A',
      warning: '#FBBF24',
      warningLight: '#33260A',
      success: '#34D399',
      successLight: '#0E2E20',
      tabBar: '#181512',
      tabBarBorder: '#2E2923',
      tabBarActivePill: 'rgba(217, 119, 6, 0.16)',
      card: '#1C1915',
      shadow: 'rgba(0, 0, 0, 0.4)',
      overlay: 'rgba(0, 0, 0, 0.75)',
      timerRing: '#D97706',
      timerRingBg: '#2E2214',
      breakRing: '#38BDF8',
      breakRingBg: '#132838',
    },
    light: {
      background: '#FBF9F5',
      surface: '#FFFFFF',
      surfaceSecondary: '#F3EFE7',
      border: '#E2DDD3',
      borderSubtle: '#ECE7DD',
      text: '#221D17',
      textSecondary: '#63594D',
      textTertiary: '#8E8272',
      accent: '#B45309',
      accentLight: '#FEF3C7',
      accentMuted: '#D97706',
      danger: '#DC2626',
      dangerLight: '#FEE2E2',
      warning: '#D97706',
      warningLight: '#FEF3C7',
      success: '#059669',
      successLight: '#D1FAE5',
      tabBar: '#FFFFFF',
      tabBarBorder: '#E5DFD4',
      tabBarActivePill: '#F6EEDB',
      card: '#FFFFFF',
      shadow: 'rgba(0, 0, 0, 0.05)',
      overlay: 'rgba(0, 0, 0, 0.45)',
      timerRing: '#B45309',
      timerRingBg: '#FEF3C7',
      breakRing: '#0284C7',
      breakRingBg: '#E0F2FE',
    },
  },
};

export const ACCENT_COLOR_OPTIONS = [
  { id: 'default', label: 'Theme Default', color: '#4EAA7A' },
  { id: 'emerald', label: 'Emerald', color: '#10B981' },
  { id: 'sapphire', label: 'Sapphire', color: '#3B82F6' },
  { id: 'amethyst', label: 'Amethyst', color: '#8B5CF6' },
  { id: 'amber', label: 'Amber', color: '#F59E0B' },
  { id: 'rose', label: 'Rose', color: '#F43F5E' },
];

export const Colors = {
  light: THEME_PALETTES.midnightSage.light,
  dark: THEME_PALETTES.midnightSage.dark,
};

export type ColorScheme = 'light' | 'dark';
