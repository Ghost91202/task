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
	category: string;
	androidCategory: number;
	eligible: boolean;
	restricted?: boolean;
  usageMillis?: number | null;
  lastUsed?: number | null;
  launches?: number | null;
	recommended: boolean;
	stamp: string;
}

export interface BlockedFeedbackPayload {
	packageName: string;
	label: string;
	reason: string;
	ruleLabel: string;
	remainingMillis: number;
  endsAt?: number;
  style?: string;
}

export interface AndroidPermissionHealth {
	accessibilityEnabled: boolean;
	accessibilityConnected: boolean;
	accessibilityConsent?: boolean;
  mixedWindow?: boolean;
  allowance?: {seconds:number;requests:number;next:number;options:number[]};
  windowAvailable?: boolean;
  windowConsent?: boolean;
  windowCovers?: number;
  smartAvailable?: boolean;
  smartEnabled?: boolean;
  smartRunning?: boolean;
  overlayAllowed?: boolean;
  advancedAvailable?: boolean;
  filterCount?: number;
  filteredPackages?: string[];
  studyUntil?: number;
  breakUntil?: number;
  detoxUntil?: number;
  manualBlock?: boolean;
  quickUntil?: Record<string, number>;
  lastBlock?: number;
  lastBlockPackage?: string;
	usageAccessEnabled: boolean;
	notificationEnabled: boolean;
	ignoringBatteryOptimizations: boolean;
	exactAlarmAccess: boolean;
}

interface DigitalWellbeingNativeModule {
  openOverlaySettings?(): void;
  setSmartShield?(owner: string, enabled: boolean): boolean;
  workspacePreview?(): Promise<string | null>;
  studyArea?(): Promise<string | null>;
	hasAccessibilityAccess(): boolean;
	hasUsageAccess(): boolean;
	isIgnoringBatteryOptimizations(): boolean;
	getAllowanceHistory?(owner: string): Promise<string>;
  getPermissionHealth(): AndroidPermissionHealth;
	setAccessibilityConsent(consented: boolean): void;
	openAccessibilitySettings(): void;
	openAppInfoSettings(): void;
	openNotificationSettings(): void;
	openUsageAccessSettings(): void;
	openBatteryOptimizationSettings(): void;
  addListener(name: 'appsChanged', callback: () => void): { remove(): void };
  getAppIcon(name: string): Promise<string | null>;
  todayUsage(names: string[]): Promise<{ total: number; rows: MostUsedAppSnapshot[] } | null>;
  setShieldOwner(owner: string): void;
  configureShield(owner: string, raw: string): Promise<string[]>;
  pauseShield(until: number): void;
  setStrictFocusUntil(untilTimestamp: number, subject: string, onBreak: boolean): void;
	setDetoxUntil(owner: string, untilTimestamp: number): boolean;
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

export const openOverlaySettings = () => nativeModule?.openOverlaySettings?.();
export const setSmartShield = (owner: string, enabled: boolean) =>
  nativeModule?.setSmartShield?.(owner, enabled) ?? false;

export function openNotificationSettings(): void {
	nativeModule?.openNotificationSettings();
}

export function openUsageAccessSettings(): void {
	nativeModule?.openUsageAccessSettings();
}

export function openBatteryOptimizationSettings(): void {
	nativeModule?.openBatteryOptimizationSettings();
}

export const observeAppChanges = (fn: () => void) => nativeModule?.addListener?.('appsChanged', fn);
export const getAppIcon = async (name: string) => nativeModule?.getAppIcon?.(name) ?? null;
export const todayUsage = async (names: string[]) => nativeModule?.todayUsage?.(names) ?? null;
export const setShieldOwner = (owner: string) => nativeModule?.setShieldOwner?.(owner);
export const pauseShield = (until: number) => nativeModule?.pauseShield?.(until);
export const configureShield = async (owner: string, config: object): Promise<string[]> =>
  nativeModule?.configureShield?.(owner, JSON.stringify(config)) ?? [];

export function setStrictFocusUntil(untilTimestamp: number, subject?: string | null, onBreak = false): void {
  nativeModule?.setStrictFocusUntil(untilTimestamp, subject ?? '', onBreak);
}

export function setDetoxUntil(owner: string, untilTimestamp: number): boolean {
  return nativeModule?.setDetoxUntil(owner, untilTimestamp) ?? false;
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

export const workspacePreview = async () => nativeModule?.workspacePreview?.() ?? null;
export const studyArea = async () => nativeModule?.studyArea?.() ?? null;


export async function allowanceHistory(owner: string) {
  const raw = await nativeModule?.getAllowanceHistory?.(owner);
  return raw ? JSON.parse(raw) as import('../../utils/fortressInsights').History : null;
}
