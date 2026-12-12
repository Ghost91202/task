import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const asyncStoreMap = new Map();
const widgetCalls = [];
let mockPlatformOs = 'android';

globalThis.__TEST_ASYNC_STORE__ = asyncStoreMap;
globalThis.__TEST_WIDGET_CALLS__ = widgetCalls;
globalThis.__TEST_GET_PLATFORM_OS__ = () => mockPlatformOs;

const reactNativeMockUrl = `data:text/javascript,${ encodeURIComponent( `
export const Platform = {
  get OS() { return globalThis.__TEST_GET_PLATFORM_OS__(); }
};
` ) }`;

const digitalWellbeingMockUrl = `data:text/javascript,${ encodeURIComponent( `
export function updateWidgetSnapshot(payload) {
  globalThis.__TEST_WIDGET_CALLS__.push(payload);
}
` ) }`;

const asyncStorageMockUrl = `data:text/javascript,${ encodeURIComponent( `
export default {
  async setItem(key, value) { globalThis.__TEST_ASYNC_STORE__.set(key, String(value)); },
  async getItem(key) { return globalThis.__TEST_ASYNC_STORE__.has(key) ? globalThis.__TEST_ASYNC_STORE__.get(key) : null; },
  async removeItem(key) { globalThis.__TEST_ASYNC_STORE__.delete(key); },
};
` ) }`;

registerHooks( {
  resolve( specifier, context, nextResolve ) {
    if ( specifier === 'react-native' ) {
      return { url: reactNativeMockUrl, shortCircuit: true };
    }
    if ( specifier === '@react-native-async-storage/async-storage' ) {
      return { url: asyncStorageMockUrl, shortCircuit: true };
    }
    if ( specifier.endsWith( '/modules/digital-wellbeing' ) || specifier === '../modules/digital-wellbeing' ) {
      return { url: digitalWellbeingMockUrl, shortCircuit: true };
    }
    if (
      ( specifier.startsWith( './' ) || specifier.startsWith( '../' ) ) &&
      !/\.[a-z]+$/i.test( specifier ) &&
      context.parentURL?.startsWith( 'file://' )
    ) {
      const parentDir = path.dirname( fileURLToPath( context.parentURL ) );
      const candidate = path.resolve( parentDir, `${ specifier }.ts` );
      if ( fs.existsSync( candidate ) ) {
        return nextResolve( pathToFileURL( candidate ).href, context );
      }
    }
    return nextResolve( specifier, context );
  },
} );

const { serializeWidgetSnapshot, syncAndroidWidgets } = await import( '../utils/widgetSync.ts' );
const { buildHomeContextSummary } = await import( '../utils/homeContext.ts' );
const { saveDraft, loadDraft, clearDraft } = await import( '../utils/draftStorage.ts' );
const { formatLocaleDate, formatLocaleNumber, formatLocaleTime, t } = await import( '../utils/i18n.ts' );
const { recordSanitizedError, setAnalyticsConsent } = await import( '../utils/observability.ts' );

test( 'serializeWidgetSnapshot clamps bounds, rounds values, and truncates long strings', () => {
  const longTitle = 'A'.repeat( 110 );
  const serialized = serializeWidgetSnapshot( {
    defaultFocusMinutes: 0.2,
    todayMinutes: -12,
    dailyGoalMinutes: 0,
    openTasksCount: -4,
    nextTaskTitle: longTitle,
    nextExamTitle: `Exam: ${ longTitle }`,
    nextExamDaysLeft: 2.6,
    hidePrivateDetails: true,
  } );

  const parsed = JSON.parse( serialized );
  assert.equal( parsed.defaultFocusMinutes, 1 );
  assert.equal( parsed.todayMinutes, 0 );
  assert.equal( parsed.dailyGoalMinutes, 1 );
  assert.equal( parsed.openTasksCount, 0 );
  assert.equal( parsed.nextTaskTitle.length, 80 );
  assert.equal( parsed.nextExamTitle.length, 80 );
  assert.equal( parsed.nextExamDaysLeft, 3 );
  assert.equal( parsed.hidePrivateDetails, true );
} );

test( 'syncAndroidWidgets dispatches on Android only and skips web/iOS', () => {
  widgetCalls.length = 0;
  const payload = {
    defaultFocusMinutes: 25,
    todayMinutes: 45,
    dailyGoalMinutes: 90,
    openTasksCount: 3,
    nextTaskTitle: 'Revise Calculus',
    nextExamTitle: 'Math Midterm',
    nextExamDaysLeft: 4,
    hidePrivateDetails: false,
  };

  mockPlatformOs = 'web';
  syncAndroidWidgets( payload );
  assert.equal( widgetCalls.length, 0 );

  mockPlatformOs = 'android';
  syncAndroidWidgets( payload );
  assert.equal( widgetCalls.length, 1 );
  assert.equal( widgetCalls[ 0 ].defaultFocusMinutes, 25 );
  assert.equal( widgetCalls[ 0 ].nextTaskTitle, 'Revise Calculus' );
} );

test( 'buildHomeContextSummary handles singular vs plural open task grammar in evening mode', () => {
  const baseParams = {
    now: new Date( '2026-12-12T20:30:00' ),
    isOffline: false,
    timerStatus: 'idle',
    timerRemainingSeconds: 1500,
    exams: [],
    habits: [],
    habitCompletions: [],
    dueCardsCount: 0,
    todayMinutes: 20,
    dailyGoalMinutes: 60,
    subjects: [],
  };

  const oneTask = buildHomeContextSummary( {
    ...baseParams,
    tasks: [ { id: 't1', title: 'Read chapter 4', completed_at: null } ],
  } );
  assert.equal( oneTask.situation, 'evening' );
  assert.match( oneTask.subline, /^1 open task ·/ );

  const twoTasks = buildHomeContextSummary( {
    ...baseParams,
    tasks: [
      { id: 't1', title: 'Read chapter 4', completed_at: null },
      { id: 't2', title: 'Solve problems', completed_at: null },
    ],
  } );
  assert.match( twoTasks.subline, /^2 open tasks ·/ );
} );

test( 'draftStorage isolates drafts per account and scope and recovers safely', async () => {
  asyncStoreMap.clear();
  await saveDraft( 'exam', 'user-a', 'new', { title: 'Physics Final', topicCount: 6 } );
  await saveDraft( 'exam', 'user-b', 'new', { title: 'Chemistry Final', topicCount: 4 } );
  await saveDraft( 'study_plan', 'user-a', 'new', { title: 'Weekly Plan' } );

  const userAExam = await loadDraft( 'exam', 'user-a', 'new' );
  const userBExam = await loadDraft( 'exam', 'user-b', 'new' );
  const userAPlan = await loadDraft( 'study_plan', 'user-a', 'new' );

  assert.deepEqual( userAExam, { title: 'Physics Final', topicCount: 6 } );
  assert.deepEqual( userBExam, { title: 'Chemistry Final', topicCount: 4 } );
  assert.deepEqual( userAPlan, { title: 'Weekly Plan' } );

  await clearDraft( 'exam', 'user-a', 'new' );
  assert.equal( await loadDraft( 'exam', 'user-a', 'new' ), null );
  assert.deepEqual( await loadDraft( 'exam', 'user-b', 'new' ), { title: 'Chemistry Final', topicCount: 4 } );

  asyncStoreMap.set( 'draft:exam:user-a:corrupt', '{not-valid-json' );
  assert.equal( await loadDraft( 'exam', 'user-a', 'corrupt' ), null );
} );

test( 'i18n preserves non-empty parity between en and hi keys and formats time/numbers safely', () => {
  const keys = [
    'homeTitle',
    'startFocus',
    'openTimer',
    'todaysPlan',
    'quickCapture',
    'plannerTitle',
    'learnTitle',
    'communityTitle',
    'profileTitle',
    'settingsTitle',
    'offlineReady',
    'noTasksScheduled',
  ];

  for ( const key of keys ) {
    const enVal = t( key, 'en' );
    const hiVal = t( key, 'hi' );
    assert.ok( typeof enVal === 'string' && enVal.trim().length > 0, `en missing ${ key }` );
    assert.ok( typeof hiVal === 'string' && hiVal.trim().length > 0, `hi missing ${ key }` );
  }

  assert.equal( formatLocaleNumber( 1250, 'en' ), '1,250' );
  assert.ok( formatLocaleTime( '2026-12-12T19:30:00', 'en', '24h' ).includes( '19:30' ) );
  assert.equal( formatLocaleTime( 'invalid-date', 'en', '12h' ), '' );
  assert.equal( formatLocaleDate( 'invalid-date', 'hi' ), '' );
} );

test( 'observability remote reporting honors consent, strips PII, and rejects non-HTTPS endpoints', () => {
  const originalFetch = globalThis.fetch;
  const originalEndpoint = process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT;
  const sentBodies = [];

  globalThis.fetch = async ( _url, init ) => {
    sentBodies.push( JSON.parse( init.body ) );
    return { ok: true };
  };

  try {
    process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT = 'http://insecure.example.com/logs';
    setAnalyticsConsent( true );
    recordSanitizedError( 'sync', new Error( 'Token Bearer secret_123 for alice@example.com' ), 'error' );
    assert.equal( sentBodies.length, 0 );

    process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT = 'https://telemetry.example.com/logs';
    setAnalyticsConsent( false );
    recordSanitizedError( 'sync', new Error( 'User bob@example.com failed with Bearer abc.xyz' ), 'error' );
    assert.equal( sentBodies.length, 0 );

    setAnalyticsConsent( true );
    recordSanitizedError( 'sync', new Error( 'User bob@example.com failed with Bearer abc.xyz sb_secret_test123' ), 'error' );
    assert.equal( sentBodies.length, 1 );
    assert.equal( sentBodies[ 0 ].app, '7ask' );
    assert.equal( sentBodies[ 0 ].message.includes( 'bob@example.com' ), false );
    assert.equal( sentBodies[ 0 ].message.includes( 'abc.xyz' ), false );
    assert.equal( sentBodies[ 0 ].message.includes( 'sb_secret_test123' ), false );
  } finally {
    globalThis.fetch = originalFetch;
    if ( originalEndpoint === undefined ) {
      delete process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT;
    } else {
      process.env.EXPO_PUBLIC_ERROR_REPORTING_ENDPOINT = originalEndpoint;
    }
    setAnalyticsConsent( true );
  }
} );
