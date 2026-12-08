export type SubscriptionTier = 'free' | 'premium';

export interface PlanEntitlement {
  id: SubscriptionTier;
  name: string;
  tagline: string;
  priceLabel: string;
  highlights: string[];
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTier, PlanEntitlement> = {
  free: {
    id: 'free',
    name: 'Focus Free',
    tagline: 'Everything you need for offline-first study and habit tracking.',
    priceLabel: 'Included',
    highlights: [
      'Pomodoro, Deep Work, Countdown & Stopwatch timers',
      'Unlimited subjects, tasks, flashcards (SM-2), and study journal',
      'Local-first SQLite storage with guest mode support',
      'Midnight Sage light & dark themes + motion profiles',
      'Productivity Score, Focus DNA, and CSV/JSON/HTML reports',
    ],
  },
  premium: {
    id: 'premium',
    name: 'Focus Plus',
    tagline: 'Cloud-connected intelligence, multi-device sync, and extended wellbeing controls.',
    priceLabel: 'Requires Google Play Billing',
    highlights: [
      'Cross-device encrypted Supabase cloud sync & real-time Focus Rooms',
      'AI Study Coach with personalized weekly study plans',
      'All 6 curated theme presets & custom accent studio',
      'Advanced Digital Wellbeing schedules & Digital Detox streaks',
      'Priority backup & printable PDF insights export',
    ],
  },
};

export const BILLING_CONFIGURATION = {
  provider: 'Google Play Billing / RevenueCat',
  isConfigured: Boolean(process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY),
  setupMessage:
    'In-app purchases are disabled in this build until store billing credentials (Google Play Console product IDs and EXPO_PUBLIC_REVENUECAT_ANDROID_KEY) are configured.',
} as const;
