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
  KANBAN_COLUMNS,
  PROFESSIONAL_ROLE_LIST,
  ROLE_REGISTRY,
  computeProjectProgressFromTasks,
  computeSustainableLeaderboardScore,
  getRoleConfig,
  getVocabulary,
  parseNaturalLanguageWorkTask,
} = await import('../utils/roleIntelligence.ts');

test('Role Registry defines all 15 professional job roles with full config', () => {
  assert.equal(PROFESSIONAL_ROLE_LIST.length, 15);
  for (const role of [
    'software_developer',
    'ui_ux_designer',
    'graphic_designer',
    'freelancer',
    'entrepreneur',
    'product_manager',
    'project_manager',
    'marketing',
    'content_creator',
    'sales',
    'researcher',
    'consultant',
    'remote_worker',
    'general_professional',
    'custom_profession',
  ]) {
    const cfg = ROLE_REGISTRY[role];
    assert.ok(cfg, `Missing role ${role}`);
    assert.ok(cfg.quickTools.length >= 4);
    assert.ok(cfg.taskTypes.length >= 4);
    assert.ok(cfg.focusPresets.length >= 3);
    assert.ok(cfg.roomCategories.length >= 5);
    assert.ok(cfg.leaderboardCategories.length >= 5);
  }
});

test('Semantic vocabulary isolates Professional persona from student-only terms', () => {
  const proVocab = getVocabulary('professional', 'software_developer');
  assert.equal(proVocab.entitySingular, 'Project');
  assert.equal(proVocab.selectEntity, 'Select project');
  assert.equal(proVocab.roomHeading, 'Focus Together');
  assert.equal(proVocab.statusActionLabel, '+ Set focus status');
  assert.equal(proVocab.journeyHeading, 'Professional journey');
  assert.equal(proVocab.passportTitle, 'Focus passport');
  assert.equal(proVocab.recapTitle, 'Weekly work recap');
  assert.equal(proVocab.consistencyTitle, '30-Day Focus Consistency');
  assert.doesNotMatch(
    JSON.stringify(proVocab),
    /study subject|study session|study journey|study passport|set study status|study together/i
  );

  const studentVocab = getVocabulary('student');
  assert.equal(studentVocab.entitySingular, 'Subject');
  assert.equal(studentVocab.roomHeading, 'Study Together');
});

test('Developer task types reveal Bug repro fields without cluttering Documentation tasks', () => {
  const dev = getRoleConfig('software_developer');
  const bug = dev.taskTypes.find((t) => t.id === 'bug');
  const docs = dev.taskTypes.find((t) => t.id === 'documentation');
  assert.ok(bug.fields.some((f) => f.key === 'reproSteps'));
  assert.ok(bug.fields.some((f) => f.key === 'severity'));
  assert.equal(docs.fields.some((f) => f.key === 'reproSteps'), false);
});

test('Natural language work task parser extracts type, priority, date, time, and duration', () => {
  const parsed = parseNaturalLanguageWorkTask(
    'Fix login API bug tomorrow at 10 AM, high priority, 45 minutes',
    'software_developer',
    new Date('2026-12-20T09:00:00Z')
  );
  assert.equal(parsed.taskTypeId, 'bug');
  assert.equal(parsed.priority, 'high');
  assert.equal(parsed.dueDate, '2026-12-21');
  assert.equal(parsed.dueTime, '10:00');
  assert.equal(parsed.estimatedMinutes, 45);
  assert.equal(parsed.ambiguous, false);
  assert.match(parsed.title, /Fix login API bug/i);

  const ambiguous = parseNaturalLanguageWorkTask(
    'Review PR at 3',
    'software_developer',
    new Date('2026-12-20T09:00:00Z')
  );
  assert.equal(ambiguous.ambiguous, true);
  assert.ok(ambiguous.ambiguityNote);
});

test('Kanban workflow, calculated project progress, and sustainable leaderboard fairness', () => {
  assert.deepEqual(
    KANBAN_COLUMNS.map((c) => c.id),
    ['backlog', 'todo', 'in_progress', 'review', 'done']
  );

  // Project with no tasks returns null percent (never invented!)
  assert.equal(computeProjectProgressFromTasks([], 'p1').percent, null);

  const progress = computeProjectProgressFromTasks(
    [
      { id: '1', userId: 'u', projectId: 'p1', title: 'A', taskTypeId: 'feature', kanbanStatus: 'done', priority: 'high', dueDate: null, dueTime: null, estimatedMinutes: 60, actualMinutes: 60, notes: '', customFields: {}, checklist: [], labels: [], recurrence: null, archived: false, createdAt: '', updatedAt: '' },
      { id: '2', userId: 'u', projectId: 'p1', title: 'B', taskTypeId: 'bug', kanbanStatus: 'in_progress', priority: 'medium', dueDate: null, dueTime: null, estimatedMinutes: 30, actualMinutes: 10, notes: '', customFields: {}, checklist: [], labels: [], recurrence: null, archived: false, createdAt: '', updatedAt: '' },
    ],
    'p1'
  );
  assert.equal(progress.done, 1);
  assert.equal(progress.total, 2);
  assert.equal(progress.percent, 50);

  // Capped sustainable leaderboard score prevents rewarding excessive overwork
  const normal = computeSustainableLeaderboardScore({
    activeDaysThisWeek: 7,
    personalGoalCompletionRatio: 1.0,
    distractionFreeSessions: 14,
    completedChallenges: 5,
  });
  const overworked = computeSustainableLeaderboardScore({
    activeDaysThisWeek: 7,
    personalGoalCompletionRatio: 3.5,
    distractionFreeSessions: 80,
    completedChallenges: 5,
  });
  assert.equal(normal.score, overworked.score);
  assert.ok(normal.formula.includes('min('));
});
