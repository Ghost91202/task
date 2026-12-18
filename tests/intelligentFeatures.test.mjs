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

const { parseNaturalLanguageTask } = await import( '../utils/naturalLanguageTask.ts' );
const { buildSmartScheduleProposal } = await import( '../utils/smartSchedule.ts' );
const {
  exportFlashcardsToCsv,
  exportFlashcardsToJson,
  parseFlashcardImport,
} = await import( '../utils/flashcardImportExport.ts' );
const { buildHomeContextSummary } = await import( '../utils/homeContext.ts' );
const { buildFocusRecommendation } = await import( '../utils/focusRecommendations.ts' );
const { formatLocaleNumber, t } = await import( '../utils/i18n.ts' );
const { getObservabilitySummary, measureOperation, recordSanitizedError } = await import( '../utils/observability.ts' );

test( 'parseNaturalLanguageTask extracts title, date, time, duration, recurrence, and subject', () => {
  const now = new Date( '2026-12-12T10:00:00' ); // Saturday
  const subjects = [ { id: 'sub-1', name: 'Mathematics' }, { id: 'sub-2', name: 'React Native' } ];

  const ex1 = parseNaturalLanguageTask( 'Study mathematics tomorrow at 7 PM', subjects, now );
  assert.equal( ex1.title, 'Study mathematics' );
  assert.equal( ex1.dueDate, '2026-12-13' );
  assert.equal( ex1.dueTime, '19:00' );
  assert.equal( ex1.subjectId, 'sub-1' );
  assert.equal( ex1.confidence, 'high' );

  const ex2 = parseNaturalLanguageTask( 'Revise React Native on Monday for 45 minutes', subjects, now );
  assert.equal( ex2.title, 'Revise React Native' );
  assert.equal( ex2.dueDate, '2026-12-14' );
  assert.equal( ex2.durationMinutes, 45 );
  assert.equal( ex2.subjectId, 'sub-2' );

  const ex3 = parseNaturalLanguageTask( 'Read for 30 minutes every day', subjects, now );
  assert.equal( ex3.title, 'Read' );
  assert.equal( ex3.durationMinutes, 30 );
  assert.equal( ex3.recurrenceRule, 'DAILY' );
} );

test( 'buildSmartScheduleProposal respects occupied blocks, includes breaks, and flags unplaced tasks', () => {
  const tasks = [
    {
      id: 't-fixed',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: null,
      title: 'Existing Block',
      details: null,
      due_at: null,
      priority: 1,
      estimated_minutes: 60,
      completed_at: null,
      sort_order: 0,
      scheduled_start: '2026-12-12T09:00:00',
      scheduled_end: '2026-12-12T10:00:00',
      created_at: '2026-12-12T08:00:00Z',
      updated_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 't-1',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: 'sub-exam',
      title: 'Exam revision',
      details: null,
      due_at: null,
      priority: 2,
      estimated_minutes: 60,
      completed_at: null,
      sort_order: 1,
      created_at: '2026-12-12T08:00:00Z',
      updated_at: '2026-12-12T08:00:00Z',
    },
    {
      id: 't-2',
      user_id: 'u1',
      plan_id: null,
      parent_task_id: null,
      subject_id: null,
      title: 'Extra reading',
      details: null,
      due_at: null,
      priority: 3,
      estimated_minutes: 90,
      completed_at: null,
      sort_order: 2,
      created_at: '2026-12-12T08:00:00Z',
      updated_at: '2026-12-12T08:00:00Z',
    },
  ];
  const exams = [
    {
      id: 'e-1',
      user_id: 'u1',
      subject_id: 'sub-exam',
      title: 'Physics Midterm',
      exam_date: '2026-12-15',
      created_at: '2026-12-12T08:00:00Z',
      updated_at: '2026-12-12T08:00:00Z',
    },
  ];

  const result = buildSmartScheduleProposal( {
    dateKey: '2026-12-12',
    tasks,
    exams,
    availableHours: 1.5,
  } );

  assert.equal( result.blocks.length, 1 );
  assert.equal( result.blocks[ 0 ].taskId, 't-1' );
  // Skips 09:00–10:00 occupied slot + 10m break => starts at 10:10
  assert.equal( result.blocks[ 0 ].scheduledStartIso, '2026-12-12T10:10:00' );
  assert.equal( result.unplacedTasks.length, 1 );
  assert.equal( result.unplacedTasks[ 0 ].id, 't-2' );
} );

test( 'parseFlashcardImport validates rows, skips duplicates, and roundtrips CSV/JSON exports', () => {
  const existing = [ { question: 'What is BFS?' } ];
  const csv = [
    'question,answer,topic',
    'What is BFS?,Breadth-first search,Graphs',
    'What is DFS?,Depth-first search,Graphs',
    'InvalidRowWithoutAnswer,,',
  ].join( '\n' );

  const parsed = parseFlashcardImport( csv, existing );
  assert.equal( parsed.validRows.length, 1 );
  assert.equal( parsed.validRows[ 0 ].question, 'What is DFS?' );
  assert.equal( parsed.skippedDuplicates, 1 );
  assert.equal( parsed.invalidRows, 1 );

  const jsonExport = exportFlashcardsToJson( [
    {
      id: 'c1',
      user_id: 'u1',
      subject_id: null,
      topic: 'Graphs',
      question: 'What is DFS?',
      answer: 'Depth-first search',
      due_at: '2026-12-12',
      interval_days: 1,
      correct_count: 0,
      incorrect_count: 0,
      is_difficult: false,
      created_at: '2026-12-12',
      updated_at: '2026-12-12',
    },
  ] );
  const reparsed = parseFlashcardImport( jsonExport, [] );
  assert.equal( reparsed.validRows.length, 1 );
  assert.equal( reparsed.validRows[ 0 ].answer, 'Depth-first search' );

  const csvOut = exportFlashcardsToCsv( [
    {
      id: 'c1',
      user_id: 'u1',
      subject_id: null,
      topic: 'Graphs',
      question: 'What is "DFS"?',
      answer: 'Depth-first search',
      due_at: '2026-12-12',
      interval_days: 1,
      correct_count: 0,
      incorrect_count: 0,
      is_difficult: false,
      created_at: '2026-12-12',
      updated_at: '2026-12-12',
    },
  ] );
  assert.match( csvOut, /""DFS""/ );
} );

test( 'buildHomeContextSummary prioritizes active focus, offline state, exams, and time of day', () => {
  const base = {
    isOffline: false,
    timerStatus: 'idle',
    timerRemainingSeconds: 0,
    tasks: [],
    exams: [],
    habits: [],
    habitCompletions: [],
    dueCardsCount: 3,
    todayMinutes: 40,
    dailyGoalMinutes: 120,
    subjects: [],
  };

  const active = buildHomeContextSummary( { ...base, timerStatus: 'running', timerRemainingSeconds: 600 } );
  assert.equal( active.situation, 'active_focus' );

  const offline = buildHomeContextSummary( { ...base, isOffline: true } );
  assert.equal( offline.situation, 'offline' );

  const morning = buildHomeContextSummary( { ...base, now: new Date( '2026-12-12T08:30:00' ) } );
  assert.equal( morning.situation, 'morning' );

  const evening = buildHomeContextSummary( { ...base, now: new Date( '2026-12-12T20:00:00' ) } );
  assert.equal( evening.situation, 'evening' );
  for (const hour of [0, 4, 21, 23]) {
    const night = buildHomeContextSummary({ ...base, now: new Date(2026, 11, 12, hour) });
    assert.equal(night.situation, 'night');
    assert.equal(night.primaryRoute, '/learn/journal');
  }
} );

test( 'buildFocusRecommendation adapts duration from history and prioritizes exam subject', () => {
  const sessions = [ 1, 2, 3 ].map( ( i ) => ( {
    id: `s-${ i }`,
    user_id: 'u1',
    subject_id: 's1',
    start_time: '2026-12-12T09:00:00Z',
    end_time: '2026-12-12T10:30:00Z',
    duration_seconds: 5400,
    status: 'completed',
    session_type: 'deep_work',
    focus_mode: 'deep_work',
    productivity_rating: 5,
    notes: null,
    created_at: '2026-12-12T09:00:00Z',
  } ) );
  const subjects = [
    { id: 's1', user_id: 'u1', name: 'Maths', color: '#000', icon: null, goal_minutes_per_week: 300, total_seconds: 7200, created_at: '', updated_at: '' },
    { id: 's2', user_id: 'u1', name: 'Physics', color: '#000', icon: null, goal_minutes_per_week: 300, total_seconds: 600, created_at: '', updated_at: '' },
  ];
  const exams = [
    { id: 'e1', user_id: 'u1', subject_id: 's2', title: 'Physics Quiz', exam_date: '2026-12-14', created_at: '', updated_at: '' },
  ];

  const rec = buildFocusRecommendation( {
    sessions,
    subjects,
    exams,
    now: new Date( '2026-12-12T10:00:00Z' ),
  } );
  assert.equal( rec.recommendedMode, 'deep_work' );
  assert.equal( rec.suggestedSubject?.id, 's2' );
} );

test( 'i18n and observability sanitize PII and compute operation stats', async () => {
  assert.equal( t( 'startFocus', 'en' ), 'Start focus' );
  assert.ok( t( 'startFocus', 'hi' ).length > 0 );
  assert.equal( formatLocaleNumber( 1200, 'en' ), '1,200' );

  recordSanitizedError( 'sync', new Error( 'Failed for user@example.com with Bearer secretToken123' ) );
  await measureOperation( 'unit_op', async () => 'ok' );
  const summary = getObservabilitySummary();
  assert.ok( summary.diagnostics[ 0 ].message.includes( '[email]' ) );
  assert.ok( summary.diagnostics[ 0 ].message.includes( 'Bearer [redacted]' ) );
  assert.ok( summary.operationStats.some( ( s ) => s.operation === 'unit_op' ) );
} );
