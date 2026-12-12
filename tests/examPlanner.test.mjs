import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExamBackwardPlan } from '../utils/examPlanner.ts';

test('buildExamBackwardPlan distributes syllabus topics backwards and adds final revision', () => {
  const result = buildExamBackwardPlan({
    examTitle: 'Algorithms Midterm',
    examDateIso: '2026-12-20',
    todayIso: '2026-12-12',
    topics: ['Divide & Conquer', 'Dynamic Programming', 'Greedy Algorithms', 'Graph Traversal'],
    hoursFreePerDay: 2,
    minutesPerTopic: 60,
  });

  assert.equal(result.daysAvailable, 8);
  assert.equal(result.warningMessage, null);
  assert.equal(result.tasks.length, 5);
  assert.equal(result.tasks[0].dueDate, '2026-12-12');
  assert.equal(result.tasks[result.tasks.length - 1].dueDate, '2026-12-19');
  assert.match(result.tasks[result.tasks.length - 1].title, /Final mock & revision/);
});

test('buildExamBackwardPlan warns clearly when free hours cannot cover syllabus', () => {
  const result = buildExamBackwardPlan({
    examTitle: 'Organic Chemistry Final',
    examDateIso: '2026-12-14',
    todayIso: '2026-12-12',
    topics: ['Alkanes', 'Alkenes', 'Aromatics', 'Carbonyls', 'Amines'],
    hoursFreePerDay: 1,
    minutesPerTopic: 90,
  });

  assert.equal(result.daysAvailable, 2);
  assert.ok(result.totalMinutesNeeded > result.totalMinutesAvailable);
  assert.ok(result.warningMessage !== null);
  assert.match(result.warningMessage, /not enough/i);
});
