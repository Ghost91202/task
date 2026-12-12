import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks( {
  resolve( specifier, context, nextResolve ) {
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

const {
  computeExamReminderOccurrences,
  computeTaskReminderOccurrences,
  getNextReminderOccurrence,
  parseRecurrenceRule,
  serializeRecurrenceRule,
} = await import( '../utils/reminderSchedule.ts' );
const {
  getCityCoords,
  getCountryAliases,
  getCountryCoords,
  normalizeCountryName,
} = await import( '../utils/worldGlobeMath.ts' );

test( 'monthly recurrence clamps end-of-month across leap and non-leap years', () => {
  // 2024 is leap year
  const jan31Leap = new Date( 2024, 0, 31, 8, 30, 0 );
  const febLeap = getNextReminderOccurrence( jan31Leap, 'MONTHLY', [], 31 );
  assert.equal( febLeap.getFullYear(), 2024 );
  assert.equal( febLeap.getMonth(), 1 );
  assert.equal( febLeap.getDate(), 29 );

  const marLeap = getNextReminderOccurrence( febLeap, 'MONTHLY', [], 31 );
  assert.equal( marLeap.getMonth(), 2 );
  assert.equal( marLeap.getDate(), 31 );

  // 2025 is non-leap year
  const jan31Std = new Date( 2025, 0, 31, 8, 30, 0 );
  const febStd = getNextReminderOccurrence( jan31Std, 'MONTHLY', [], 31 );
  assert.equal( febStd.getMonth(), 1 );
  assert.equal( febStd.getDate(), 28 );
} );

test( 'custom weekdays and weekend recurrence step strictly to valid days', () => {
  // Friday 2026-12-11 -> next weekend is Saturday 2026-12-12 -> Sunday 2026-12-13 -> Saturday 2026-12-19
  const friday = new Date( 2026, 11, 11, 9, 0, 0 );
  const sat = getNextReminderOccurrence( friday, 'WEEKENDS' );
  assert.equal( sat.getDay(), 6 );
  const sun = getNextReminderOccurrence( sat, 'WEEKENDS' );
  assert.equal( sun.getDay(), 0 );
  const nextSat = getNextReminderOccurrence( sun, 'WEEKENDS' );
  assert.equal( nextSat.getDay(), 6 );
  assert.equal( nextSat.getDate(), 19 );

  // Mon (1), Wed (3), Fri (5) starting Monday -> Wednesday -> Friday -> Monday
  const mon = new Date( 2026, 11, 14, 7, 30, 0 );
  const wed = getNextReminderOccurrence( mon, 'CUSTOM_DAYS', [ 1, 3, 5 ] );
  assert.equal( wed.getDay(), 3 );
  const fri = getNextReminderOccurrence( wed, 'CUSTOM_DAYS', [ 1, 3, 5 ] );
  assert.equal( fri.getDay(), 5 );
  const nextMon = getNextReminderOccurrence( fri, 'CUSTOM_DAYS', [ 1, 3, 5 ] );
  assert.equal( nextMon.getDay(), 1 );

  const encoded = serializeRecurrenceRule( 'CUSTOM_DAYS', [ 5, 1, 3, 1 ] );
  assert.equal( encoded, 'CUSTOM_DAYS:1,3,5' );
  assert.deepEqual( parseRecurrenceRule( encoded ), { recurrence: 'CUSTOM_DAYS', customDays: [ 1, 3, 5 ] } );
} );

test( 'computeTaskReminderOccurrences and computeExamReminderOccurrences filter past offsets accurately', () => {
  const nowMs = new Date( 2026, 11, 12, 18, 0, 0 ).getTime(); // Dec 12 18:00
  const dueAt = new Date( 2026, 11, 12, 19, 0, 0 ); // Dec 12 19:00

  const taskOccs = computeTaskReminderOccurrences( dueAt, [ 1440, 60, 15, 0 ], nowMs );
  // 1440m & 60m before (18:00) are not > nowMs, while 15m (18:45) and 0m (19:00) remain
  assert.deepEqual( taskOccs.map( ( o ) => o.offsetMinutes ), [ 15, 0 ] );
  assert.equal( taskOccs[ 0 ].label, 'starts in 15 minutes' );

  const examOccs = computeExamReminderOccurrences( '2026-12-20', '09:00', [ '30d', '7d', '1d', '1h' ], nowMs );
  assert.deepEqual( examOccs.map( ( o ) => o.intervalKey ), [ '7d', '1d', '1h' ] );
} );

test( 'normalizeCountryName converts codes/demonyms cleanly and preserves Global rooms without region', () => {
  assert.equal( normalizeCountryName( 'in' ), 'India' );
  assert.equal( normalizeCountryName( 'Indian' ), 'India' );
  assert.equal( normalizeCountryName( 'usa' ), 'United States' );
  assert.equal( normalizeCountryName( 'UK' ), 'United Kingdom' );
  assert.equal( normalizeCountryName( 'Global' ), null );
  assert.equal( normalizeCountryName( '   ' ), null );

  assert.deepEqual( getCountryCoords( 'in' ), getCountryCoords( 'India' ) );
  const mumbai = getCityCoords( 'India', 'Mumbai' );
  assert.equal( mumbai.lat, 19.07 );
  assert.equal( mumbai.lon, 72.87 );

  const kanpur = getCityCoords( 'India', 'Kanpur' );
  assert.equal( kanpur.lat, 26.45 );
  assert.equal( kanpur.lon, 80.33 );

  const indiaAliases = getCountryAliases( 'India' );
  assert.equal( indiaAliases.includes( 'India' ), true );
  assert.equal( indiaAliases.includes( 'Indian' ), true );
} );
