import { requireOptionalNativeModule } from 'expo';

export interface AppUsageSnapshot {
	packageName: string;
	foregroundMillis: number;
	launches: number;
}

interface DigitalWellbeingNativeModule {
	hasAccessibilityAccess(): boolean;
	hasUsageAccess(): boolean;
	openAccessibilitySettings(): void;
	openUsageAccessSettings(): void;
	setBlockingRules(blockedPackages: string[], schedulesJson: string): void;
	setStrictFocusUntil(untilTimestamp: number): void;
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

export function openAccessibilitySettings(): void {
	nativeModule?.openAccessibilitySettings();
}

export function openUsageAccessSettings(): void {
	nativeModule?.openUsageAccessSettings();
}

export function setBlockingRules(blockedPackages: string[], schedules: unknown[]): void {
	nativeModule?.setBlockingRules(blockedPackages, JSON.stringify(schedules));
}

export function setStrictFocusUntil(untilTimestamp: number): void {
	nativeModule?.setStrictFocusUntil(untilTimestamp);
}

export async function getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]> {
	return nativeModule?.getDailyUsage(packageNames) ?? [];
}
