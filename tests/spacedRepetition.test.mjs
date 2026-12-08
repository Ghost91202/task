import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateSM2,
  isCardDue,
  calculateMastery,
} from '../utils/spacedRepetition.ts';

test('SM-2 progresses without resetting on "hard"', () => {
  const result = calculateSM2({
    rating: 'hard',
    repetitions: 3,
    intervalDays: 10,
    easeFactor: 2.5,
  });
  assert.equal(result.repetitions, 4);
  assert.ok(result.intervalDays >= 10);
  assert.ok(result.easeFactor >= 1.3 && result.easeFactor < 2.5);
});

test('SM-2 resets repetitions and interval on "again"', () => {
  const result = calculateSM2({
    rating: 'again',
    repetitions: 3,
    intervalDays: 10,
    easeFactor: 2.5,
  });
  assert.equal(result.repetitions, 0);
  assert.equal(result.intervalDays, 1);
  assert.ok(result.easeFactor >= 1.3);
});

test('SM-2 progresses interval normally on "good"', () => {
  const first = calculateSM2({
    rating: 'good',
    repetitions: 0,
    intervalDays: 1,
    easeFactor: 2.5,
  });
  assert.equal(first.repetitions, 1);
  assert.equal(first.intervalDays, 1);

  const second = calculateSM2({
    rating: 'good',
    repetitions: 1,
    intervalDays: 1,
    easeFactor: 2.5,
  });
  assert.equal(second.repetitions, 2);
  assert.equal(second.intervalDays, 3);
});

test('SM-2 grants bonus ease and interval on "easy"', () => {
  const result = calculateSM2({
    rating: 'easy',
    repetitions: 1,
    intervalDays: 1,
    easeFactor: 2.5,
  });
  assert.equal(result.repetitions, 2);
  assert.equal(result.intervalDays, 4);
  assert.ok(result.easeFactor > 2.5);
});

test('isCardDue accurately identifies due vs upcoming cards', () => {
  assert.equal(isCardDue(null), true);
  assert.equal(isCardDue(undefined), true);
  assert.equal(isCardDue('2020-01-01T00:00:00Z'), true);
  assert.equal(isCardDue('2099-01-01T00:00:00Z'), false);
});

test('calculateMastery outputs normalized percentage between 0 and 100', () => {
  assert.equal(calculateMastery(0, 0, 0), 0);
  assert.ok(calculateMastery(5, 10, 0) >= 90);
  assert.ok(calculateMastery(1, 1, 9) <= 30);
});
