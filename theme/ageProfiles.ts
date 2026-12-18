/**
 * Centralized Age-Adaptive Profile Configuration.
 *
 * One codebase, one design system — behavior, copy tone, and child-safety gates
 * are driven centrally here so Google Play Families Policy and India's DPDP Act
 * adjustments can be made in a single place without shipping separate apps.
 *
 * Comfort mode (accessibility) is independent and available to every age group.
 */

export type AgeProfileId = 'junior' | 'teen' | 'adult';

export interface AgeProfilePolicy {
  id: AgeProfileId;
  label: string;
  ageRangeLabel: string;
  description: string;
  // Child-safety & privacy flags
  communityEnabled: boolean;
  publicFeedEnabled: boolean;
  dmsEnabled: boolean;
  publicLeaderboardEnabled: boolean;
  externalLinksEnabled: boolean;
  behavioralTrackingEnabled: boolean;
  adsEnabled: boolean;
  parentLinkRequired: boolean;
  moderationStrict: boolean;
  // Experience defaults
  gamificationLevel: 'high' | 'balanced' | 'minimal';
  bloomProminence: 'high' | 'medium' | 'subtle';
  insightsDepth: 'simple' | 'standard' | 'deep';
  toneStyle: 'playful' | 'encouraging' | 'neutral';
  recommendedExperienceMode: 'student' | 'professional';
}

export const AGE_PROFILES: Record<AgeProfileId, AgeProfilePolicy> = {
  junior: {
    id: 'junior',
    label: 'Junior',
    ageRangeLabel: 'Under 13',
    description:
      'Playful focus with Bloom. Community, DMs, public leaderboards, ads, and behavioral tracking are OFF.',
    communityEnabled: false,
    publicFeedEnabled: false,
    dmsEnabled: false,
    publicLeaderboardEnabled: false,
    externalLinksEnabled: false,
    behavioralTrackingEnabled: false,
    adsEnabled: false,
    parentLinkRequired: true,
    moderationStrict: true,
    gamificationLevel: 'high',
    bloomProminence: 'high',
    insightsDepth: 'simple',
    toneStyle: 'playful',
    recommendedExperienceMode: 'student',
  },
  teen: {
    id: 'teen',
    label: 'Teen',
    ageRangeLabel: '13–17',
    description:
      'Streaks, badges, and private friend/group study spaces with strict moderation and report/block.',
    communityEnabled: true,
    publicFeedEnabled: false,
    dmsEnabled: false,
    publicLeaderboardEnabled: false,
    externalLinksEnabled: false,
    behavioralTrackingEnabled: false,
    adsEnabled: false,
    parentLinkRequired: false,
    moderationStrict: true,
    gamificationLevel: 'high',
    bloomProminence: 'medium',
    insightsDepth: 'standard',
    toneStyle: 'encouraging',
    recommendedExperienceMode: 'student',
  },
  adult: {
    id: 'adult',
    label: 'Adult',
    ageRangeLabel: '18+',
    description:
      'Calm, minimal, and data-forward with full Insights, Community, and deep-work controls.',
    communityEnabled: true,
    publicFeedEnabled: true,
    dmsEnabled: true,
    publicLeaderboardEnabled: true,
    externalLinksEnabled: true,
    behavioralTrackingEnabled: false,
    adsEnabled: false,
    parentLinkRequired: false,
    moderationStrict: false,
    gamificationLevel: 'minimal',
    bloomProminence: 'subtle',
    insightsDepth: 'deep',
    toneStyle: 'neutral',
    recommendedExperienceMode: 'professional',
  },
};

export const AGE_PROFILE_LIST: AgeProfilePolicy[] = [
  AGE_PROFILES.junior,
  AGE_PROFILES.teen,
  AGE_PROFILES.adult,
];

export function formatStreakCopy(streakDays: number): string {
  if (!Number.isFinite(streakDays) || streakDays <= 0) return 'Day 1 starts now';
  return `${Math.floor(streakDays)}d streak`;
}
