export const ONBOARDING_STATE_VERSION = 2;

export const ONBOARDING_SCENE_IDS = [
	'awakening',
	'distractions',
	'goals',
	'screenTime',
	'companion',
	'experience',
	'routine',
	'wellbeing',
	'plan',
	'welcome',
] as const;

export type OnboardingSceneId = ( typeof ONBOARDING_SCENE_IDS )[ number ];
export type ExperienceModeId = 'calm' | 'playful' | 'professional' | 'minimal';

export interface OnboardingState {
	version: number;
	sceneIndex: number;
	completed: boolean;
	revisiting: boolean;
	quickPath: boolean;
	challenges: string[];
	goals: string[];
	estimatedScreenMinutes: number;
	companionName: string;
	companionId: string;
	companionColor: string;
	experienceMode: ExperienceModeId;
	focusMinutes: number;
	breakMinutes: number;
	dailyFocusMinutes: number;
	preferredStudyTime: 'morning' | 'afternoon' | 'evening' | 'flexible';
	narrationEnabled: boolean;
	wellbeingChoice: 'now' | 'later' | 'skip';
}

export function createOnboardingState( overrides: Partial<OnboardingState> = {} ): OnboardingState {
	return {
		version: ONBOARDING_STATE_VERSION,
		sceneIndex: 0,
		completed: false,
		revisiting: false,
		quickPath: false,
		challenges: [],
		goals: [],
		estimatedScreenMinutes: 180,
		companionName: 'Zen',
		companionId: 'zen',
		companionColor: '#67CDB5',
		experienceMode: 'playful',
		focusMinutes: 25,
		breakMinutes: 5,
		dailyFocusMinutes: 120,
		preferredStudyTime: 'flexible',
		narrationEnabled: false,
		wellbeingChoice: 'later',
		...overrides,
	};
}

export function normalizeOnboardingState( raw: unknown ): OnboardingState {
	if ( !raw || typeof raw !== 'object' ) return createOnboardingState();
	const candidate = raw as Partial<OnboardingState>;
	const state = createOnboardingState( candidate );
	state.version = ONBOARDING_STATE_VERSION;
	state.sceneIndex = Math.max(
		0,
		Math.min(
			ONBOARDING_SCENE_IDS.length - 1,
			Number.isInteger( candidate.sceneIndex ) ? candidate.sceneIndex as number : 0,
		),
	);
	state.completed = candidate.completed === true;
	state.revisiting = candidate.revisiting === true;
	state.quickPath = candidate.quickPath === true;
	state.challenges = Array.isArray( candidate.challenges )
		? candidate.challenges.filter( ( value ): value is string => typeof value === 'string' )
		: [];
	state.goals = Array.isArray( candidate.goals )
		? candidate.goals.filter( ( value ): value is string => typeof value === 'string' )
		: [];
	return state;
}

export function getSceneId( state: OnboardingState ): OnboardingSceneId {
	return ONBOARDING_SCENE_IDS[ state.sceneIndex ] ?? 'awakening';
}

export function getVisibleSceneIds( state: OnboardingState ): OnboardingSceneId[] {
	if ( state.quickPath ) {
		return [ 'awakening', 'goals', 'routine', 'plan', 'welcome' ];
	}
	return [ ...ONBOARDING_SCENE_IDS ];
}

export function getNextSceneIndex( state: OnboardingState ): number {
	const scenes = getVisibleSceneIds( state );
	const sceneId = getSceneId( state );
	const visibleIndex = scenes.indexOf( sceneId );
	if ( visibleIndex < 0 ) return 0;
	return Math.min( visibleIndex + 1, scenes.length - 1 );
}
