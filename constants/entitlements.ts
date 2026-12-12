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
    name: '7ask Free',
    tagline: 'Everything you need for offline-first study and habit tracking.',
    priceLabel: 'Included',
    highlights: [
      'Pomodoro, Deep Work, Countdown & Stopwatch timers',
      'Unlimited subjects, tasks, flashcards, and study journal',
      'Full offline study tracking on your device',
      'Midnight Sage light & dark themes + motion profiles',
      'Productivity insights and CSV/JSON/PDF study reports',
    ],
  },
  premium: {
    id: 'premium',
    name: '7ask Plus',
    tagline: 'Cloud-connected intelligence, multi-device sync, and extended wellbeing controls.',
    priceLabel: 'Requires Google Play',
    highlights: [
      'Cross-device cloud sync & real-time study rooms',
      'AI Study Coach with personalized study roadmaps',
      'All 6 curated theme presets & custom accent studio',
      'Advanced Digital Wellbeing schedules & Digital Detox streaks',
      'Priority backup & printable PDF insights export',
    ],
  },
};

export const BILLING_CONFIGURATION = {
  provider: 'Google Play',
  isConfigured: Boolean(process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY),
  setupMessage:
    'In-app upgrades are turned off in this preview until store payments are connected.',
} as const;
