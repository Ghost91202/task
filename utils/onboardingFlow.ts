export const ONBOARDING_STEPS = {
	welcome: 0,
	permissions: 1,
	goals: 2,
	dailyGoal: 3,
	cadence: 4,
	theme: 5,
	featureTour: 6,
	ready: 7,
} as const;

export const ONBOARDING_REVISIT_STEPS = {
	goals: 1,
	dailyGoal: 2,
	cadence: 3,
	theme: 4,
	last: 4,
} as const;

export function getOnboardingSkipDestination( step: number, isRevisit: boolean ) {
	if ( isRevisit ) return 'close' as const;
	return step < ONBOARDING_STEPS.permissions ? 'permissions' as const : 'finish' as const;
}
