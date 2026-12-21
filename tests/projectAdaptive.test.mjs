import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  FOCUS_PROFILES,
  PERSONA_CONFIGS,
  PROFESSIONAL_SUBTYPES,
  STUDENT_SUBTYPES,
  experienceModeToPersonality,
  getDeepLinkGuardInfo,
  getFeatureVisibility,
  isFeatureVisible,
  isSubtypeValidForPersona,
  personalityToExperienceMode,
} = await import('../utils/personaEngine.ts');

const {
  EXAM_TEMPLATES,
  analyzeMistakePatterns,
  analyzeMockExams,
  buildSharedProgressSummary,
  buildUnifiedRevisionQueue,
  computeNextRevisionIntervalDays,
  computeSyllabusStats,
  defaultReportSharingSettings,
  evaluateStudyWellbeing,
  generateDeterministicStudyPlan,
  instantiateTemplateNodes,
  rescheduleMissedBlocks,
  summarizeQuestionPractice,
} = await import('../utils/adaptiveStudentEngine.ts');

const {
  analyzeCalendarFocusWindows,
  deduplicateTimeEntries,
  estimatePeakEnergyHours,
  evaluateBurnoutGuard,
  exportTimeEntriesCsv,
  generateWeeklyReview,
  getCarryForwardBigThree,
  reorderBigThree,
  summarizeTimeEntries,
} = await import('../utils/adaptiveProfessionalEngine.ts');

const { buildFocusDnaReport } = await import('../utils/focusDnaEngine.ts');
const { getTasklingPersonaLine } = await import('../utils/tasklingPersona.ts');
const { ADAPTIVE_PLAN_CATALOG, hasCapabilityForTier } = await import('../constants/entitlements.ts');
const { normalizeOnboardingState, ONBOARDING_STATE_VERSION } = await import('../utils/onboardingState.ts');

test('persona engine keeps Student/Professional orthogonal from Experience Mode', () => {
  assert.equal(STUDENT_SUBTYPES.length, 4);
  assert.equal(PROFESSIONAL_SUBTYPES.length, 5);
  assert.equal(isSubtypeValidForPersona('student', 'competitive_exam'), true);
  assert.equal(isSubtypeValidForPersona('student', 'freelancer'), false);
  assert.equal(isSubtypeValidForPersona('professional', 'developer'), true);
  assert.equal(isSubtypeValidForPersona('professional', 'school'), false);

  // Student can use Professional experience mode and Professional can use Playful mode
  assert.equal(experienceModeToPersonality('professional'), 'professional');
  assert.equal(personalityToExperienceMode('playful'), 'student');
  assert.equal(personalityToExperienceMode('calm'), 'comfort');
  assert.ok(FOCUS_PROFILES.study && FOCUS_PROFILES.exam_prep && FOCUS_PROFILES.work && FOCUS_PROFILES.deep_work && FOCUS_PROFILES.after_hours && FOCUS_PROFILES.night_lock && FOCUS_PROFILES.custom);
});

test('feature visibility matrix and deep-link guards preserve hidden data', () => {
  assert.equal(isFeatureVisible('student', 'exams'), true);
  assert.equal(isFeatureVisible('student', 'billableTime'), false);
  assert.equal(isFeatureVisible('professional', 'bigThree'), true);
  assert.equal(isFeatureVisible('professional', 'exams'), false);
  assert.equal(getFeatureVisibility('professional', 'upskilling'), 'optional');
  assert.equal(isFeatureVisible('professional', 'upskilling', true), true);

  const guard = getDeepLinkGuardInfo('professional', 'mockExams');
  assert.equal(guard.allowed, false);
  assert.equal(guard.alternatePersona, 'student');
  assert.match(guard.explanation, /preserved/i);
});

test('onboarding v2 migrates cleanly to v3 with adaptive persona defaults', () => {
  const migrated = normalizeOnboardingState({
    version: 2,
    sceneIndex: 3,
    challenges: ['scrolling'],
    goals: ['exam'],
    completed: true,
  });
  assert.equal(migrated.version, ONBOARDING_STATE_VERSION);
  assert.equal(migrated.completed, true);
  assert.equal(migrated.userPersona, 'student');
  assert.deepEqual(migrated.workingDays, [1, 2, 3, 4, 5]);
});

test('exam templates never claim unverified starter outlines as official', () => {
  assert.ok(EXAM_TEMPLATES.length >= 8);
  for (const tpl of EXAM_TEMPLATES) {
    assert.equal(tpl.isVerifiedOfficial, false);
    assert.ok(tpl.templateVersion.length > 0);
    assert.ok(tpl.source.length > 0);
    assert.ok(tpl.disclaimer.length > 0);
  }
});

test('hierarchical syllabus rollup, study planner feasibility, and missed-task rescheduling', () => {
  const nodes = instantiateTemplateNodes('jee_main_adv', 'u1', 'ex1');
  const chapters = nodes.filter((n) => n.type === 'chapter');
  assert.ok(chapters.length >= 10);

  // Mark 2 chapters completed
  chapters[0].state = 'completed';
  chapters[1].state = 'completed';
  const stats = computeSyllabusStats(nodes);
  assert.equal(stats.completedLeafNodes, 2);
  assert.equal(stats.completionPercent, Math.round((2 / chapters.length) * 100));

  // Tight impossible deadline should report infeasible honestly
  const tightPlan = generateDeterministicStudyPlan({
    examId: 'ex1',
    examName: 'JEE',
    examDate: '2026-12-22',
    todayDate: '2026-12-20',
    dailyAvailableMinutes: 60,
    nodes,
  });
  assert.equal(tightPlan.isFeasible, false);
  assert.match(tightPlan.capacityMessage, /Capacity alert/i);

  // Rescheduling preserves locked blocks and avoids duplicates
  const rescheduled = rescheduleMissedBlocks(
    [
      {
        id: 'locked_1',
        date: '2026-12-19',
        nodeId: 'n_locked',
        title: 'Locked Review',
        subjectName: 'Physics',
        durationMinutes: 30,
        kind: 'revision',
        priority: 'high',
        reason: 'Manual lock',
        locked: true,
        completed: false,
        missed: true,
      },
      {
        id: 'missed_1',
        date: '2026-12-19',
        nodeId: 'n_miss',
        title: 'Missed Chapter',
        subjectName: 'Math',
        durationMinutes: 45,
        kind: 'study',
        priority: 'medium',
        reason: 'Missed',
        locked: false,
        completed: false,
        missed: true,
      },
    ],
    '2026-12-20',
    180
  );
  assert.equal(rescheduled.find((b) => b.id === 'locked_1')?.date, '2026-12-19');
  assert.equal(rescheduled.find((b) => b.nodeId === 'n_miss')?.date, '2026-12-20');
});

test('adaptive revision intervals and deduplicated unified queue', () => {
  const strong = computeNextRevisionIntervalDays({
    currentStepIndex: 0,
    recallAccuracy: 0.95,
    confidence: 5,
    repeatedMistakes: 0,
    difficulty: 'easy',
    daysToExam: 60,
  });
  assert.equal(strong.intervalDays, 3);

  const urgent = computeNextRevisionIntervalDays({
    currentStepIndex: 3,
    recallAccuracy: 0.9,
    confidence: 5,
    repeatedMistakes: 0,
    difficulty: 'medium',
    daysToExam: 7,
  });
  assert.ok(urgent.intervalDays <= 3);

  const nodes = instantiateTemplateNodes('neet_ug', 'u1', 'ex_n');
  const ch = nodes.find((n) => n.type === 'chapter');
  ch.state = 'revision_needed';
  ch.linkedFlashcardIds = ['c1'];
  const queue = buildUnifiedRevisionQueue({
    nodes,
    flashcards: [
      { id: 'c1', question: 'Linked Q', subjectName: 'Biology', dueAt: '2026-12-01T00:00:00Z' },
      { id: 'c2', question: 'Standalone Q', subjectName: 'Biology', dueAt: '2026-12-01T00:00:00Z' },
    ],
    nowIso: '2026-12-20T00:00:00Z',
  });
  // c1 is deduplicated under parent topic revision; c2 remains standalone
  assert.equal(queue.filter((q) => q.kind === 'flashcard').length, 1);
  assert.equal(queue.filter((q) => q.kind === 'topic').length, 1);
});

test('mock analytics, mistake patterns, PYQ summary, and privacy-first sharing', () => {
  const mocks = analyzeMockExams([
    {
      id: 'm1', userId: 'u1', examName: 'Mock 1', takenAt: '2026-12-01',
      totalMarks: 100, obtainedMarks: 60, correct: 15, incorrect: 5, unattempted: 5, timeTakenMinutes: 60,
      subjectScores: [{ subject: 'Physics', totalMarks: 50, obtainedMarks: 20, correct: 5, incorrect: 3, unattempted: 2, timeMinutes: 30 }],
      notes: '', createdAt: '',
    },
    {
      id: 'm2', userId: 'u1', examName: 'Mock 2', takenAt: '2026-12-10',
      totalMarks: 100, obtainedMarks: 75, correct: 18, incorrect: 2, unattempted: 5, timeTakenMinutes: 60,
      subjectScores: [], notes: '', createdAt: '',
    },
  ]);
  assert.equal(mocks.scoreTrendDelta, 15);
  assert.equal(mocks.latestAccuracyPercent, 90);
  assert.match(mocks.disclaimer, /no unvalidated rank/i);

  const mistakes = analyzeMistakePatterns([
    {
      id: 'mk1', userId: 'u1', topicNodeId: null, subjectName: 'Physics', category: 'calculation',
      questionRef: '', summary: 'Sign error', correctionNote: '', resolved: false, occurrences: 3, createdAt: '', updatedAt: '',
    },
  ]);
  assert.equal(mistakes.topCategory, 'calculation');

  const pyq = summarizeQuestionPractice([
    { id: 'q1', userId: 'u1', date: '2026-12-20', subjectName: 'Math', topicName: 'Calc', sourceType: 'pyq', pyqYear: 2024, attempted: 20, correct: 16, incorrect: 4, timeMinutes: 40, createdAt: '' },
  ]);
  assert.equal(pyq.accuracyPercent, 80);
  assert.equal(pyq.totalPyq, 20);

  const sharing = defaultReportSharingSettings();
  assert.equal(sharing.enabled, false);
  assert.equal(sharing.shareSleepCheckIns, false);
  assert.equal(sharing.shareStressCheckIns, false);
  assert.equal(sharing.shareAppUsage, false);
  assert.equal(buildSharedProgressSummary(sharing, { focusMinutes: 120, syllabusPercent: 40, revisionsCompleted: 5 }), null);

  assert.equal(evaluateStudyWellbeing(500, 30).level, 'recovery_suggested');
});

test('Professional Big 3, calendar focus windows, deduped time CSV, peak energy, burnout & weekly review', () => {
  const reordered = reorderBigThree(
    [
      { id: '1', userId: 'u', date: '2026-12-20', rank: 1, title: 'A', linkedTaskId: null, projectId: null, estimatedMinutes: 60, actualMinutes: 0, completed: false, carriedForwardFrom: null, updatedAt: '' },
      { id: '2', userId: 'u', date: '2026-12-20', rank: 2, title: 'B', linkedTaskId: null, projectId: null, estimatedMinutes: 60, actualMinutes: 0, completed: false, carriedForwardFrom: null, updatedAt: '' },
    ],
    0,
    1
  );
  assert.equal(reordered[0].title, 'B');
  assert.equal(reordered[0].rank, 1);

  const carry = getCarryForwardBigThree(reordered, '2026-12-21');
  assert.equal(carry.length, 2);
  assert.equal(carry[0].carriedForwardFrom, '2026-12-20');

  const cal = analyzeCalendarFocusWindows({
    date: '2026-12-20',
    workStartTime: '09:00',
    workEndTime: '17:00',
    events: [
      { id: 'e1', title: 'Standup', startIso: '2026-12-20T10:00:00', endIso: '2026-12-20T10:30:00' },
      { id: 'e2', title: 'Overlap', startIso: '2026-12-20T10:15:00', endIso: '2026-12-20T11:00:00' },
    ],
  });
  assert.equal(cal.conflicts.length, 1);
  assert.ok(cal.focusWindows.some((w) => w.quality === 'deep'));

  const entries = deduplicateTimeEntries([
    { id: 't1', userId: 'u', projectId: 'p1', clientId: null, taskTitle: 'API', sourceSessionId: 's1', startedAt: '2026-12-20T09:00:00Z', endedAt: '2026-12-20T10:00:00Z', durationMinutes: 60, billable: true, hourlyRate: 100, notes: '', createdAt: '', updatedAt: '' },
    { id: 't2', userId: 'u', projectId: 'p1', clientId: null, taskTitle: 'API dup', sourceSessionId: 's1', startedAt: '2026-12-20T09:00:00Z', endedAt: '2026-12-20T10:00:00Z', durationMinutes: 60, billable: true, hourlyRate: 100, notes: '', createdAt: '', updatedAt: '' },
  ]);
  assert.equal(entries.length, 1);
  const summary = summarizeTimeEntries(entries);
  assert.equal(summary.estimatedEarnings, 100);
  const csv = exportTimeEntriesCsv(entries, []);
  assert.match(csv, /Billable/);
  assert.match(csv, /100\.00/);

  const peak = estimatePeakEnergyHours({
    sessions: [{ startTimeIso: '2026-12-20T09:15:00', durationMinutes: 60, completed: true }],
  });
  assert.equal(peak.peakHour, 9);
  assert.match(peak.disclaimer, /not a medical assessment/i);

  assert.equal(evaluateBurnoutGuard({ todayWorkMinutes: 500, dailyLimitMinutes: 480, continuousSessionMinutes: 20, unfinishedCarryOvers: 1 }).status, 'wrap_up');
  const review = generateWeeklyReview({
    weekStartDate: '2026-12-14',
    totalFocusMinutes: 400,
    deepWorkMinutes: 200,
    bigThreeCompleted: 3,
    bigThreeTotal: 5,
    projectMinutes: [{ projectName: 'Core', minutes: 400 }],
    contextSwitches: 50,
    meetingMinutes: 120,
    peakLabel: '09:00–11:00',
  });
  assert.equal(review.bigThreeRatePercent, 60);
  assert.ok(review.recommendations.length >= 1);
});

test('Focus DNA explains formulas, Taskling stays quiet during focus, and entitlements are persona-independent', () => {
  const dna = buildFocusDnaReport({
    persona: 'student',
    period: 'weekly',
    totalFocusMinutes: 0,
    deepWorkMinutes: 0,
    sessionsCompleted: 0,
    targetMinutes: 600,
    activeDays: 0,
    expectedDays: 7,
  });
  assert.equal(dna.hasSufficientData, false);
  assert.ok(dna.metrics.every((m) => m.formula.length > 0));

  assert.equal(getTasklingPersonaLine({ persona: 'student', experienceMode: 'student', moment: 'welcome', isFocusActive: true }), null);
  assert.ok(getTasklingPersonaLine({ persona: 'professional', experienceMode: 'professional', moment: 'shutdown_or_night', isFocusActive: false }));

  assert.equal(hasCapabilityForTier('free', 'core_focus'), true);
  assert.equal(hasCapabilityForTier('premium', 'calendar_sync'), true);
  assert.equal(hasCapabilityForTier('premium', 'team_integrations'), false);
  assert.ok(ADAPTIVE_PLAN_CATALOG.every((p) => p.availableForPurchase === false));
});
