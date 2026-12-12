import { requireOptionalNativeModule } from 'expo';

export interface AppUsageSnapshot {
	packageName: string;
	foregroundMillis: number;
	launches: number;
}

export interface AndroidPermissionHealth {
	accessibilityEnabled: boolean;
	usageAccessEnabled: boolean;
	ignoringBatteryOptimizations: boolean;
}

interface DigitalWellbeingNativeModule {
	hasAccessibilityAccess(): boolean;
	hasUsageAccess(): boolean;
	isIgnoringBatteryOptimizations(): boolean;
	getPermissionHealth(): AndroidPermissionHealth;
	setAccessibilityConsent(consented: boolean): void;
	openAccessibilitySettings(): void;
	openUsageAccessSettings(): void;
	openBatteryOptimizationSettings(): void;
	setBlockingRules(
		blockedPackages: string[],
		schedulesJson: string,
		dailyLimitsJson: string,
		temporaryBlocksJson: string,
	): void;
	setStrictFocusUntil(untilTimestamp: number): void;
	setDetoxUntil(untilTimestamp: number): void;
	updateWidgetSnapshot(snapshotJson: string): void;
	getBlockedAttemptsCount(): number;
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

export async function getPermissionHealth(): Promise<AndroidPermissionHealth> {
	return nativeModule?.getPermissionHealth() ?? {
		accessibilityEnabled: false,
		usageAccessEnabled: false,
		ignoringBatteryOptimizations: false,
	};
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

export function openBatteryOptimizationSettings(): void {
	nativeModule?.openBatteryOptimizationSettings();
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

export function setDetoxUntil(untilTimestamp: number): void {
	nativeModule?.setDetoxUntil(untilTimestamp);
}

export function updateWidgetSnapshot(snapshot: Record<string, unknown>): void {
	nativeModule?.updateWidgetSnapshot(JSON.stringify(snapshot));
}

export function getBlockedAttemptsCount(): number {
	return nativeModule?.getBlockedAttemptsCount() ?? 0;
}

export async function getInstalledApps(): Promise<Array<{ packageName: string; label: string }>> {
	return nativeModule?.getInstalledApps() ?? [];
}

export async function getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]> {
	return nativeModule?.getDailyUsage(packageNames) ?? [];
}
