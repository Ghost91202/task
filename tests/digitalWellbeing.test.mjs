import test from 'node:test';
import assert from 'node:assert/strict';
import {
	deriveDistractionShieldStatus,
	evaluateNativeBlockingRule,
	isEssentialPackageName,
	isRestrictionActiveAt,
} from '../utils/digitalWellbeing.ts';

test( 'deriveDistractionShieldStatus distinguishes unavailable, connected, not-connected, and setup-required', () => {
	assert.deepEqual(
		deriveDistractionShieldStatus( { accessibilityEnabled: true, accessibilityConnected: true }, false ),
		{ status: 'unavailable', label: 'Unavailable on this device' },
	);
	assert.deepEqual(
		deriveDistractionShieldStatus( { accessibilityEnabled: true, accessibilityConnected: true }, true ),
		{ status: 'enabled', label: 'Enabled' },
	);
	assert.deepEqual(
		deriveDistractionShieldStatus( { accessibilityEnabled: true, accessibilityConnected: false }, true ),
		{ status: 'enabled_not_connected', label: 'Enabled, not connected' },
	);
	assert.deepEqual(
		deriveDistractionShieldStatus( { accessibilityEnabled: false, accessibilityConnected: false }, true ),
		{ status: 'setup_required', label: 'Setup required' },
	);
} );

test( 'isEssentialPackageName protects settings, emergency dialers, keyboards, and 7ask itself', () => {
	assert.equal( isEssentialPackageName( 'com.anonymous.APP', 'com.anonymous.APP' ), true );
	assert.equal( isEssentialPackageName( 'com.android.settings', 'com.anonymous.APP' ), true );
	assert.equal( isEssentialPackageName( 'com.samsung.android.dialer', 'com.anonymous.APP' ), true );
	assert.equal( isEssentialPackageName( 'com.android.emergency', 'com.anonymous.APP' ), true );
	assert.equal( isEssentialPackageName( 'com.samsung.android.honeyboard.service', 'com.anonymous.APP' ), true );
	assert.equal( isEssentialPackageName( 'com.instagram.android', 'com.anonymous.APP' ), false );
} );

test( 'evaluateNativeBlockingRule enforces consent, temporary exceptions, and explicit rules only', () => {
	const now = Date.UTC( 2026, 11, 14, 10, 0, 0 );
	const base = {
		packageName: 'com.instagram.android',
		nowMs: now,
		accessibilityConsent: true,
		blockedPackages: [ 'com.instagram.android' ],
		schedules: [],
		dailyLimits: {},
		dailyUsageMinutes: {},
		temporaryBlocks: {},
		temporaryExceptions: {},
		strictFocusUntil: now + 60_000,
		detoxUntil: 0,
		ownPackageName: 'com.anonymous.APP',
	};

	// Blocked during active Strict Focus
	assert.equal( evaluateNativeBlockingRule( base ).blocked, true );

	// Unconfigured app is never blocked even during Strict Focus
	assert.equal(
		evaluateNativeBlockingRule( { ...base, packageName: 'com.spotify.music' } ).blocked,
		false,
	);

	// Permission / consent revocation stops blocking immediately
	assert.equal(
		evaluateNativeBlockingRule( { ...base, accessibilityConsent: false } ).blocked,
		false,
	);

	// Temporary exception overrides active Strict Focus
	assert.equal(
		evaluateNativeBlockingRule( {
			...base,
			temporaryExceptions: { 'com.instagram.android': now + 300_000 },
		} ).blocked,
		false,
	);

	// Expired Strict Focus no longer blocks
	assert.equal(
		evaluateNativeBlockingRule( { ...base, strictFocusUntil: now - 1 } ).blocked,
		false,
	);
} );

test( 'isRestrictionActiveAt handles overnight schedules crossing midnight and expiration', () => {
	const overnightSchedule = {
		name: 'Night Study',
		enabled: true,
		start_time: '22:00',
		end_time: '06:00',
		days: [ 1 ], // Monday
		package_names: [ 'com.google.android.youtube' ],
		timezone: 'UTC',
	};

	// Monday 23:00 UTC -> active
	assert.equal(
		isRestrictionActiveAt( overnightSchedule, new Date( Date.UTC( 2026, 11, 14, 23, 0, 0 ) ), 'com.google.android.youtube' ),
		true,
	);
	// Tuesday 05:30 UTC -> still active from Monday overnight window
	assert.equal(
		isRestrictionActiveAt( overnightSchedule, new Date( Date.UTC( 2026, 11, 15, 5, 30, 0 ) ), 'com.google.android.youtube' ),
		true,
	);
	// Tuesday 06:00 UTC -> expired
	assert.equal(
		isRestrictionActiveAt( overnightSchedule, new Date( Date.UTC( 2026, 11, 15, 6, 0, 0 ) ), 'com.google.android.youtube' ),
		false,
	);
} );

test( 'evaluateNativeBlockingRule prioritizes daily limits and handles overlapping rules cleanly', () => {
	const now = Date.UTC( 2026, 11, 14, 14, 0, 0 );
	const result = evaluateNativeBlockingRule( {
		packageName: 'com.zhiliaoapp.musically',
		nowMs: now,
		accessibilityConsent: true,
		blockedPackages: [ 'com.zhiliaoapp.musically' ],
		schedules: [],
		dailyLimits: { 'com.zhiliaoapp.musically': 30 },
		dailyUsageMinutes: { 'com.zhiliaoapp.musically': 35 },
		temporaryBlocks: { 'com.zhiliaoapp.musically': now + 60_000 },
		temporaryExceptions: {},
		strictFocusUntil: now + 60_000,
		detoxUntil: 0,
		ownPackageName: 'com.anonymous.APP',
	} );
	assert.equal( result.blocked, true );
	assert.equal( result.ruleLabel, 'Daily Usage Limit' );
} );
