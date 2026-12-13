import { requireOptionalNativeModule } from 'expo';

export interface AppUsageSnapshot {
	packageName: string;
	foregroundMillis: number;
	launches: number;
}

export interface MostUsedAppSnapshot extends AppUsageSnapshot {
	label: string;
}

export interface InstalledAppInfo {
	packageName: string;
	label: string;
	iconUri?: string | null;
}

export interface BlockedFeedbackPayload {
	packageName: string;
	label: string;
	reason: string;
	ruleLabel: string;
	remainingMillis: number;
}

export interface AndroidPermissionHealth {
	accessibilityEnabled: boolean;
	accessibilityConnected: boolean;
	accessibilityConsent?: boolean;
	usageAccessEnabled: boolean;
	notificationEnabled: boolean;
	ignoringBatteryOptimizations: boolean;
	exactAlarmAccess: boolean;
}

interface DigitalWellbeingNativeModule {
	hasAccessibilityAccess(): boolean;
	hasUsageAccess(): boolean;
	isIgnoringBatteryOptimizations(): boolean;
	getPermissionHealth(): AndroidPermissionHealth;
	setAccessibilityConsent(consented: boolean): void;
	openAccessibilitySettings(): void;
	openAppInfoSettings(): void;
	openNotificationSettings(): void;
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
	setTemporaryException(packageName: string, untilTimestamp: number): void;
	emergencyExitFocus(): void;
	consumePendingBlockedFeedback(): BlockedFeedbackPayload | null;
	updateWidgetSnapshot(snapshotJson: string): void;
	getBlockedAttemptsCount(): number;
	getInstalledApps(): Promise<InstalledAppInfo[]>;
	getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]>;
	getMostUsedApps(days: number): Promise<MostUsedAppSnapshot[]>;
	writeTempShareImage(base64Data: string, fileName: string, format: 'png' | 'jpeg'): Promise<string>;
	saveGalleryShareImage(base64Data: string, fileName: string, format: 'png' | 'jpeg'): Promise<string>;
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
		accessibilityConnected: false,
		accessibilityConsent: false,
		usageAccessEnabled: false,
		notificationEnabled: false,
		ignoringBatteryOptimizations: false,
		exactAlarmAccess: true,
	};
}

export function setAccessibilityConsent( consented: boolean ): void {
	nativeModule?.setAccessibilityConsent( consented );
}

export function openAccessibilitySettings(): void {
	nativeModule?.openAccessibilitySettings();
}

export function openAppInfoSettings(): void {
	nativeModule?.openAppInfoSettings();
}

export function openNotificationSettings(): void {
	nativeModule?.openNotificationSettings();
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

export function setTemporaryException(packageName: string, untilTimestamp: number): void {
	nativeModule?.setTemporaryException?.(packageName, untilTimestamp);
}

export function emergencyExitFocus(): void {
	nativeModule?.emergencyExitFocus?.();
}

export function consumePendingBlockedFeedback(): BlockedFeedbackPayload | null {
	return nativeModule?.consumePendingBlockedFeedback?.() ?? null;
}

export function updateWidgetSnapshot(snapshot: Record<string, unknown>): void {
	nativeModule?.updateWidgetSnapshot(JSON.stringify(snapshot));
}

export function getBlockedAttemptsCount(): number {
	return nativeModule?.getBlockedAttemptsCount() ?? 0;
}

export async function writeTempShareImage(
	base64Data: string,
	fileName: string,
	format: 'png' | 'jpeg' = 'png',
): Promise<string | null> {
	if (!nativeModule?.writeTempShareImage) return null;
	return nativeModule.writeTempShareImage(base64Data, fileName, format);
}

export async function saveGalleryShareImage(
	base64Data: string,
	fileName: string,
	format: 'png' | 'jpeg' = 'png',
): Promise<string | null> {
	if (!nativeModule?.saveGalleryShareImage) return null;
	return nativeModule.saveGalleryShareImage(base64Data, fileName, format);
}

export async function getInstalledApps(): Promise<InstalledAppInfo[]> {
	return nativeModule?.getInstalledApps() ?? [];
}

export async function getDailyUsage(packageNames: string[]): Promise<AppUsageSnapshot[]> {
	return nativeModule?.getDailyUsage(packageNames) ?? [];
}

export async function getMostUsedApps(days = 1): Promise<MostUsedAppSnapshot[]> {
	return nativeModule?.getMostUsedApps?.(days) ?? [];
}
