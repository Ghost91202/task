import { requireOptionalNativeModule } from 'expo';

export interface AppUsageSnapshot {
	packageName: string;
	foregroundMillis: number;
	launches: number;
}

interface DigitalWellbeingNativeModule {
	hasAccessibilityAccess(): boolean;
	hasUsageAccess(): boolean;
	setAccessibilityConsent(consented: boolean): void;
	openAccessibilitySettings(): void;
	openUsageAccessSettings(): void;
	setBlockingRules(
		blockedPackages: string[],
		schedulesJson: string,
		dailyLimitsJson: string,
		temporaryBlocksJson: string,
	): void;
	setStrictFocusUntil(untilTimestamp: number): void;
	getInstalledApps(): Promise<Array<{ packageName: string; label: string }>>;
	getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]>;
}

const nativeModule = requireOptionalNativeModule<DigitalWellbeingNativeModule>('DigitalWellbeing');

export const isDigitalWellbeingModuleAvailable = nativeModule !== null;

export async function hasAccessibilityAccess(): Promise<boolean> {
	return nativeModule?.hasAccessibilityAccess() ?? false;
}

export async function hasUsageAccess(): Promise<boolean> {
	return nativeModule?.hasUsageAccess() ?? false;
}

export function setAccessibilityConsent( consented: boolean ): void {
	nativeModule?.setAccessibilityConsent( consented );
}

export function openAccessibilitySettings(): void {
	nativeModule?.openAccessibilitySettings();
}

export function openUsageAccessSettings(): void {
	nativeModule?.openUsageAccessSettings();
}

export function setBlockingRules(
	blockedPackages: string[],
	schedules: unknown[],
	dailyLimits: Record<string, number> = {},
	temporaryBlocks: Record<string, number> = {},
): void {
	nativeModule?.setBlockingRules(
		blockedPackages,
		JSON.stringify(schedules),
		JSON.stringify(dailyLimits),
		JSON.stringify(temporaryBlocks),
	);
}

export function setStrictFocusUntil(untilTimestamp: number): void {
	nativeModule?.setStrictFocusUntil(untilTimestamp);
}

export async function getInstalledApps(): Promise<Array<{ packageName: string; label: string }>> {
	return nativeModule?.getInstalledApps() ?? [];
}

export async function getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]> {
	return nativeModule?.getDailyUsage(packageNames) ?? [];
}
