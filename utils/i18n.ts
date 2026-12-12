// Localization & Locale-Aware Formatting Architecture
// Default: English ('en'). Optional secondary language: Hindi ('hi').

export type SupportedLocale = 'en' | 'hi';
export type TimeFormatPreference = 'system' | '12h' | '24h';

export interface TranslationDictionary {
  homeTitle: string;
  startFocus: string;
  openTimer: string;
  todaysPlan: string;
  quickCapture: string;
  plannerTitle: string;
  learnTitle: string;
  communityTitle: string;
  profileTitle: string;
  settingsTitle: string;
  offlineReady: string;
  noTasksScheduled: string;
}

const EN: TranslationDictionary = {
  homeTitle: 'Today',
  startFocus: 'Start focus',
  openTimer: 'Open focus timer',
  todaysPlan: 'Today’s plan',
  quickCapture: 'Quick Capture',
  plannerTitle: 'Planner',
  learnTitle: 'Learn',
  communityTitle: 'Community',
  profileTitle: 'Profile',
  settingsTitle: 'Settings',
  offlineReady: 'Offline ready',
  noTasksScheduled: 'No tasks scheduled',
};

const HI: TranslationDictionary = {
  homeTitle: 'आज',
  startFocus: 'फ़ोकस शुरू करें',
  openTimer: 'फ़ोकस टाइमर खोलें',
  todaysPlan: 'आज की योजना',
  quickCapture: 'त्वरित नोट',
  plannerTitle: 'प्लानर',
  learnTitle: 'अध्ययन',
  communityTitle: 'समुदाय',
  profileTitle: 'प्रोफ़ाइल',
  settingsTitle: 'सेटिंग्स',
  offlineReady: 'ऑफ़लाइन उपलब्ध',
  noTasksScheduled: 'कोई कार्य निर्धारित नहीं है',
};

const DICTIONARIES: Record<SupportedLocale, TranslationDictionary> = {
  en: EN,
  hi: HI,
};

export function t( key: keyof TranslationDictionary, locale: SupportedLocale = 'en' ): string {
  return DICTIONARIES[ locale ]?.[ key ] ?? EN[ key ];
}

export function formatLocaleNumber( value: number, locale: SupportedLocale = 'en' ): string {
  const tag = locale === 'hi' ? 'hi-IN' : 'en-US';
  try {
    return new Intl.NumberFormat( tag ).format( value );
  } catch {
    return String( value );
  }
}

export function formatLocaleTime(
  dateInput: Date | string,
  locale: SupportedLocale = 'en',
  timeFormat: TimeFormatPreference = 'system'
): string {
  const date = typeof dateInput === 'string' ? new Date( dateInput ) : dateInput;
  if ( Number.isNaN( date.getTime() ) ) return '';
  const tag = locale === 'hi' ? 'hi-IN' : undefined;
  const hour12 = timeFormat === '12h' ? true : timeFormat === '24h' ? false : undefined;
  try {
    return date.toLocaleTimeString( tag, {
      hour: 'numeric',
      minute: '2-digit',
      ...( hour12 !== undefined ? { hour12 } : {} ),
    } );
  } catch {
    return date.toTimeString().slice( 0, 5 );
  }
}

export function formatLocaleDate(
  dateInput: Date | string,
  locale: SupportedLocale = 'en'
): string {
  const date = typeof dateInput === 'string' ? new Date( dateInput ) : dateInput;
  if ( Number.isNaN( date.getTime() ) ) return '';
  const tag = locale === 'hi' ? 'hi-IN' : undefined;
  try {
    return date.toLocaleDateString( tag, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    } );
  } catch {
    return date.toDateString();
  }
}
