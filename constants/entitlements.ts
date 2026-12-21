// Project Adaptive — Centralized Entitlements System
// Independent of User Persona selection: switching Student <-> Professional
// NEVER removes access to previously purchased features.
// Does NOT hardcode final pricing or fabricate successful purchases.

import type { UserPersona } from '../types/adaptive';

export type SubscriptionTier = 'free' | 'premium';

export type AdaptivePlanId =
  | 'free'
  | 'exam_season_pass_3m'
  | 'exam_season_pass_6m'
  | 'student_plus_annual'
  | 'professional_plus_annual'
  | 'team_plus_future';

export type EntitlementCapability =
  | 'core_focus'
  | 'smart_shield_basic'
  | 'advanced_study_planner'
  | 'extended_exam_analytics'
  | 'advanced_shield_schedules'
  | 'enhanced_revision_intelligence'
  | 'extended_report_history'
  | 'calendar_sync'
  | 'advanced_time_tracking'
  | 'client_project_exports'
  | 'advanced_focus_dna'
  | 'team_integrations';

export interface PlanEntitlement {
  id: SubscriptionTier;
  name: string;
  tagline: string;
  priceLabel: string;
  highlights: string[];
}

export interface AdaptivePlanCatalogItem {
  id: AdaptivePlanId;
  name: string;
  audience: UserPersona | 'all' | 'team';
  durationLabel: string;
  availableForPurchase: boolean;
  priceLabel: string;
  tagline: string;
  capabilities: EntitlementCapability[];
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTier, PlanEntitlement> = {
  free: {
    id: 'free',
    name: '7ask Free',
    tagline: 'Everything you need for offline-first study and deep work tracking.',
    priceLabel: 'Included',
    highlights: [
      'Pomodoro, Deep Work, Countdown & Stopwatch timers',
      'Unlimited subjects, projects, tasks, flashcards, and journal',
      'Full offline tracking on your device',
      'Core Smart Shield & Focus DNA summary',
      'CSV/JSON exports & local backup',
    ],
  },
  premium: {
    id: 'premium',
    name: '7ask Plus',
    tagline: 'Cloud-connected intelligence, multi-device sync, and extended analytics.',
    priceLabel: 'Requires Google Play',
    highlights: [
      'Cross-device cloud sync & real-time focus rooms',
      'Advanced study planning & extended exam analytics',
      'Calendar intelligence, billable timesheets & exports',
      'Advanced Focus DNA & extended history',
      'All curated theme presets & custom accent studio',
    ],
  },
};

export const ADAPTIVE_PLAN_CATALOG: AdaptivePlanCatalogItem[] = [
  {
    id: 'free',
    name: 'Free',
    audience: 'all',
    durationLabel: 'Forever',
    availableForPurchase: false,
    priceLabel: 'Included',
    tagline: 'Core focus, Smart Shield, syllabus/Big 3, and offline-first tracking.',
    capabilities: ['core_focus', 'smart_shield_basic'],
  },
  {
    id: 'exam_season_pass_3m',
    name: 'Exam Season Pass (3 Months)',
    audience: 'student',
    durationLabel: '3 months',
    availableForPurchase: false,
    priceLabel: 'Store pricing pending',
    tagline: 'Intensive exam planning, extended mock analytics, and advanced Shield.',
    capabilities: [
      'core_focus',
      'smart_shield_basic',
      'advanced_study_planner',
      'extended_exam_analytics',
      'advanced_shield_schedules',
      'enhanced_revision_intelligence',
    ],
  },
  {
    id: 'exam_season_pass_6m',
    name: 'Exam Season Pass (6 Months)',
    audience: 'student',
    durationLabel: '6 months',
    availableForPurchase: false,
    priceLabel: 'Store pricing pending',
    tagline: 'Full-season exam preparation with extended report history.',
    capabilities: [
      'core_focus',
      'smart_shield_basic',
      'advanced_study_planner',
      'extended_exam_analytics',
      'advanced_shield_schedules',
      'enhanced_revision_intelligence',
      'extended_report_history',
    ],
  },
  {
    id: 'student_plus_annual',
    name: 'Student Plus Annual',
    audience: 'student',
    durationLabel: 'Annual',
    availableForPurchase: false,
    priceLabel: 'Store pricing pending',
    tagline: 'Year-round academic preparation, revision intelligence, and analytics.',
    capabilities: [
      'core_focus',
      'smart_shield_basic',
      'advanced_study_planner',
      'extended_exam_analytics',
      'advanced_shield_schedules',
      'enhanced_revision_intelligence',
      'extended_report_history',
      'advanced_focus_dna',
    ],
  },
  {
    id: 'professional_plus_annual',
    name: 'Professional Plus Annual',
    audience: 'professional',
    durationLabel: 'Annual',
    availableForPurchase: false,
    priceLabel: 'Store pricing pending',
    tagline: 'Calendar sync, client time tracking, CSV exports, and deep Focus DNA.',
    capabilities: [
      'core_focus',
      'smart_shield_basic',
      'advanced_shield_schedules',
      'calendar_sync',
      'advanced_time_tracking',
      'client_project_exports',
      'advanced_focus_dna',
      'extended_report_history',
    ],
  },
  {
    id: 'team_plus_future',
    name: 'Team Plus (Coming Later)',
    audience: 'team',
    durationLabel: 'Annual / seat',
    availableForPurchase: false,
    priceLabel: 'Not yet released',
    tagline: 'Shared team focus rooms, aggregate analytics, and Slack sync.',
    capabilities: ['team_integrations'],
  },
];

export function hasCapabilityForTier(
  tier: SubscriptionTier,
  capability: EntitlementCapability,
  activePlanIds: AdaptivePlanId[] = []
): boolean {
  if (capability === 'core_focus' || capability === 'smart_shield_basic') return true;
  if (tier === 'premium') return capability !== 'team_integrations';
  return activePlanIds.some((planId) =>
    ADAPTIVE_PLAN_CATALOG.find((p) => p.id === planId)?.capabilities.includes(capability)
  );
}

export const BILLING_CONFIGURATION = {
  provider: 'Google Play',
  isConfigured: Boolean(process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY),
  setupMessage:
    'In-app upgrades are turned off in this preview until store payments are connected.',
} as const;
