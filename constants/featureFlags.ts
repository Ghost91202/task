// Lightweight Feature Flags for Externally Dependent or Optional Capabilities

export interface FeatureFlags {
  focusWorld: boolean;
  aiStudyCoach: boolean;
  experimentalMotion: boolean;
  studyBuddyDiscovery: boolean;
  redesignV2NavAndHome: boolean;
  redesignV2TasksAndFocus: boolean;
  redesignV2LearnAndFlashcards: boolean;
  redesignV2CommunityAndSettings: boolean;
  // Project Adaptive flags (unfinished external integrations stay OFF by default)
  googleCalendarSync: boolean;
  teamFocusRooms: boolean;
  slackStatusSync: boolean;
  organizationSubscriptions: boolean;
  upskillingTrack: boolean;
}

function readEnvFlag( envKey: string, defaultValue: boolean ): boolean {
  const raw = process.env[ envKey ]?.trim().toLowerCase();
  if ( raw === 'false' || raw === '0' || raw === 'off' ) return false;
  if ( raw === 'true' || raw === '1' || raw === 'on' ) return true;
  return defaultValue;
}

export const FEATURE_FLAGS: FeatureFlags = {
  focusWorld: readEnvFlag( 'EXPO_PUBLIC_FLAG_FOCUS_WORLD', true ),
  aiStudyCoach: readEnvFlag( 'EXPO_PUBLIC_FLAG_AI_COACH', true ),
  experimentalMotion: readEnvFlag( 'EXPO_PUBLIC_FLAG_EXPERIMENTAL_MOTION', true ),
  studyBuddyDiscovery: readEnvFlag( 'EXPO_PUBLIC_FLAG_STUDY_BUDDY', true ),
  redesignV2NavAndHome: readEnvFlag( 'EXPO_PUBLIC_FLAG_REDESIGN_V2_NAV_HOME', true ),
  redesignV2TasksAndFocus: readEnvFlag( 'EXPO_PUBLIC_FLAG_REDESIGN_V2_TASKS_FOCUS', true ),
  redesignV2LearnAndFlashcards: readEnvFlag( 'EXPO_PUBLIC_FLAG_REDESIGN_V2_LEARN', true ),
  redesignV2CommunityAndSettings: readEnvFlag( 'EXPO_PUBLIC_FLAG_REDESIGN_V2_COMMUNITY', true ),
  googleCalendarSync: readEnvFlag( 'EXPO_PUBLIC_FLAG_GOOGLE_CALENDAR_SYNC', false ),
  teamFocusRooms: readEnvFlag( 'EXPO_PUBLIC_FLAG_TEAM_FOCUS_ROOMS', false ),
  slackStatusSync: readEnvFlag( 'EXPO_PUBLIC_FLAG_SLACK_STATUS_SYNC', false ),
  organizationSubscriptions: readEnvFlag( 'EXPO_PUBLIC_FLAG_ORG_SUBSCRIPTIONS', false ),
  upskillingTrack: readEnvFlag( 'EXPO_PUBLIC_FLAG_UPSKILLING_TRACK', true ),
};

export function isFeatureEnabled( flag: keyof FeatureFlags ): boolean {
  return FEATURE_FLAGS[ flag ];
}
