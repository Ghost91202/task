import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { computeWeeklyRecap, STUDY_PASSPORT_MILESTONES } = await import('../utils/weeklyRecap.ts');
const {
  formatVoiceDuration,
  normalizeWaveformSamples,
  validateVoiceRecording,
  canAutoDownloadAttachment,
  getNextPlaybackRate,
} = await import('../utils/voiceMessageUtils.ts');
const {
  resolveNotificationRoute,
  setPendingNotificationTarget,
  consumePendingNotificationTarget,
} = await import('../utils/deepLinkRouter.ts');
const { EMOJI_CATALOG, DEFAULT_QUICK_REACTIONS } = await import('../utils/emojiData.ts');

test('EMOJI_CATALOG includes comprehensive searchable categories beyond quick reactions', () => {
  assert.ok(EMOJI_CATALOG.length >= 180, `Expected >= 180 emojis, got ${EMOJI_CATALOG.length}`);
  const categories = new Set(EMOJI_CATALOG.map((e) => e.category));
  for (const required of ['reactions', 'smileys', 'gestures', 'study', 'celebrate', 'nature', 'food', 'objects']) {
    assert.ok(categories.has(required), `Missing category ${required}`);
  }
  assert.equal(DEFAULT_QUICK_REACTIONS.length, 8);
});

test('computeWeeklyRecap aggregates sessions, tasks, subjects, flashcards, and WoW delta', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');
  const recap = computeWeeklyRecap({
    now,
    weeklyGoalMinutes: 180,
    subjects: [
      { id: 's1', name: 'Calculus' },
      { id: 's2', name: 'Biology' },
    ],
    sessions: [
      { start_time: '2026-12-12T10:00:00.000Z', duration_seconds: 3600, status: 'completed', session_type: 'focus', subject_id: 's1' },
      { start_time: '2026-12-10T10:00:00.000Z', duration_seconds: 5400, status: 'completed', session_type: 'deep_work', subject_id: 's2' },
      { start_time: '2026-12-10T11:30:00.000Z', duration_seconds: 300, status: 'completed', session_type: 'break', subject_id: 's2' },
      { start_time: '2026-12-03T10:00:00.000Z', duration_seconds: 3600, status: 'completed', session_type: 'focus', subject_id: 's1' },
    ],
    tasks: [
      { completed_at: '2026-12-11T09:00:00.000Z' },
      { completed_at: '2026-12-12T09:00:00.000Z' },
      { completed_at: null },
    ],
    flashcards: [
      { updated_at: '2026-12-12T08:00:00.000Z', correct_count: 2, incorrect_count: 1 },
      { updated_at: '2026-12-01T08:00:00.000Z', correct_count: 5, incorrect_count: 0 },
    ],
  });

  assert.equal(recap.totalFocusMinutes, 150);
  assert.equal(recap.completedSessions, 2);
  assert.equal(recap.tasksCompleted, 2);
  assert.equal(recap.flashcardsReviewed, 1);
  assert.equal(recap.previousWeekMinutes, 60);
  assert.equal(recap.weekOverWeekDeltaPercent, 150);
  assert.equal(recap.goalCompletionPercent, 83);
  assert.equal(recap.topSubjects[0].subjectName, 'Biology');
  assert.equal(recap.topSubjects[0].minutes, 90);
});

test('STUDY_PASSPORT_MILESTONES evaluates earned milestones accurately', () => {
  const earned = STUDY_PASSPORT_MILESTONES.filter((m) =>
    m.isEarned({
      totalFocusMinutes: 650,
      completedSessions: 12,
      streakDays: 7,
      subjectsCount: 3,
      completedExams: 1,
      detoxMinutes: 45,
      collaborativeSessions: 1,
      challengesCompleted: 1,
    })
  );
  assert.equal(earned.length, 8);
});

test('voiceMessageUtils validates recording limits, normalizes waveform, and enforces download prefs', () => {
  assert.equal(formatVoiceDuration(75), '1:15');
  assert.equal(validateVoiceRecording(0).valid, false);
  assert.equal(validateVoiceRecording(121).valid, false);
  assert.equal(validateVoiceRecording(20, 6 * 1024 * 1024).valid, false);
  assert.equal(validateVoiceRecording(25, 250000).valid, true);

  const wave = normalizeWaveformSamples([0.1, 0.9, 0.4, 0.6], 8);
  assert.equal(wave.length, 8);
  assert.ok(wave.every((v) => v >= 0.15 && v <= 1));

  assert.equal(canAutoDownloadAttachment('ask', 'wifi', 1024), false);
  assert.equal(canAutoDownloadAttachment('wifi_only', 'cellular', 2 * 1024 * 1024), false);
  assert.equal(canAutoDownloadAttachment('wifi_only', 'wifi', 2 * 1024 * 1024), true);
  assert.equal(canAutoDownloadAttachment('always', 'cellular', 2 * 1024 * 1024), true);
  assert.equal(getNextPlaybackRate(1), 1.5);
  assert.equal(getNextPlaybackRate(1.5), 2);
  assert.equal(getNextPlaybackRate(2), 1);
});

test('deepLinkRouter resolves routes safely across entities and buffers unauthenticated targets', () => {
  assert.equal(
    resolveNotificationRoute({ entityType: 'conversation', entityId: 'conv-1', userId: 'u1' }, 'u1'),
    '/messages/conv-1'
  );
  assert.equal(
    resolveNotificationRoute({ entityType: 'conversation', entityId: 'conv-1', userId: 'u2' }, 'u1'),
    null
  );
  assert.equal(resolveNotificationRoute({ entityType: 'study_event', entityId: 'ev-9' }, 'u1'), '/events/create?eventId=ev-9');
  assert.equal(resolveNotificationRoute({ entityType: 'group', entityId: 'grp-3' }, 'u1'), '/groups/grp-3');

  setPendingNotificationTarget({ entityType: 'study_event', entityId: 'ev-9' });
  const consumed = consumePendingNotificationTarget();
  assert.equal(consumed?.entityId, 'ev-9');
  assert.equal(consumePendingNotificationTarget(), null);
});
