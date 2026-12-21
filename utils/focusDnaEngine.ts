// Project Adaptive — Unified Focus DNA Intelligence Engine
// Single behavioral engine serving both Student and Professional personas.
// Every metric explicitly exposes its formula & data basis. Zero fabricated analytics.

import type { FocusDnaMetricExplanation, FocusDnaReport, UserPersona } from '../types/adaptive';

export interface FocusDnaInput {
  persona: UserPersona;
  period: 'daily' | 'weekly' | 'monthly';
  totalFocusMinutes: number;
  deepWorkMinutes: number;
  sessionsCompleted: number;
  targetMinutes: number;
  activeDays: number;
  expectedDays: number;
  // Student optional measured inputs
  syllabusPercent?: number | null;
  revisionsCompleted?: number;
  revisionsDue?: number;
  mockAccuracyPercent?: number | null;
  // Professional optional measured inputs
  bigThreeCompleted?: number;
  bigThreeTotal?: number;
  contextSwitches?: number | null;
  longestBlockMinutes?: number;
}

export function buildFocusDnaReport(input: FocusDnaInput): FocusDnaReport {
  const hasSufficientData = input.sessionsCompleted > 0 || input.totalFocusMinutes > 0;
  const consistencyPercent =
    input.expectedDays > 0
      ? Math.min(100, Math.round((input.activeDays / input.expectedDays) * 100))
      : null;
  const targetRatio =
    input.targetMinutes > 0
      ? Math.min(150, Math.round((input.totalFocusMinutes / input.targetMinutes) * 100))
      : null;

  const metrics: FocusDnaMetricExplanation[] = [
    {
      label: 'Target Adherence',
      value: hasSufficientData ? targetRatio : null,
      unit: '%',
      formula: '(totalFocusMinutes / targetMinutes) × 100',
      dataBasis: hasSufficientData && input.targetMinutes > 0 ? 'measured' : 'insufficient_data',
      note: 'Measures actual completed focus minutes against your chosen target.',
    },
    {
      label: 'Consistency',
      value: hasSufficientData ? consistencyPercent : null,
      unit: '%',
      formula: '(activeDays / expectedDays) × 100',
      dataBasis: hasSufficientData ? 'measured' : 'insufficient_data',
      note: 'Counts distinct days with at least one completed focus session.',
    },
  ];

  const strengths: string[] = [];
  const recommendations: string[] = [];

  if (input.persona === 'student') {
    const revRate =
      (input.revisionsDue ?? 0) > 0
        ? Math.min(100, Math.round(((input.revisionsCompleted ?? 0) / (input.revisionsDue ?? 1)) * 100))
        : null;

    metrics.push(
      {
        label: 'Syllabus Completion',
        value: input.syllabusPercent ?? null,
        unit: '%',
        formula: '(completedLeafTopics / totalLeafTopics) × 100',
        dataBasis: input.syllabusPercent != null ? 'measured' : 'insufficient_data',
        note: 'Calculated directly from your exam syllabus tracker.',
      },
      {
        label: 'Revision Follow-Through',
        value: revRate,
        unit: '%',
        formula: '(revisionsCompleted / revisionsDue) × 100',
        dataBasis: revRate !== null ? 'measured' : 'insufficient_data',
        note: 'Tracks how many due Day 1/3/7/21 revisions were completed.',
      }
    );

    if (input.mockAccuracyPercent != null) {
      metrics.push({
        label: 'Mock Accuracy',
        value: input.mockAccuracyPercent,
        unit: '%',
        formula: '(correct / (correct + incorrect)) × 100',
        dataBasis: 'measured',
        note: 'Based only on your logged mock tests. No predicted ranks included.',
      });
    }

    if ((consistencyPercent ?? 0) >= 70) strengths.push('Strong study consistency across the period.');
    if ((revRate ?? 0) >= 80) strengths.push('Keeping up well with spaced revisions.');
    if (!hasSufficientData) recommendations.push('Complete your first 25-minute study session to unlock Focus DNA.');
    else if (revRate !== null && revRate < 60) recommendations.push('Clear overdue revisions before adding new chapters.');
    else recommendations.push('Maintain steady daily blocks and log mistakes after practice sets.');
  } else {
    const big3Rate =
      (input.bigThreeTotal ?? 0) > 0
        ? Math.min(100, Math.round(((input.bigThreeCompleted ?? 0) / (input.bigThreeTotal ?? 1)) * 100))
        : null;
    const deepShare =
      input.totalFocusMinutes > 0
        ? Math.round((input.deepWorkMinutes / input.totalFocusMinutes) * 100)
        : null;

    metrics.push(
      {
        label: 'Deep Work Share',
        value: hasSufficientData ? deepShare : null,
        unit: '%',
        formula: '(deepWorkMinutes / totalFocusMinutes) × 100',
        dataBasis: hasSufficientData ? 'measured' : 'insufficient_data',
        note: 'Share of focus time spent in protected deep work blocks (≥45m).',
      },
      {
        label: 'Big 3 Completion',
        value: big3Rate,
        unit: '%',
        formula: '(bigThreeCompleted / bigThreeTotal) × 100',
        dataBasis: big3Rate !== null ? 'measured' : 'insufficient_data',
        note: 'Measures execution on your top 3 chosen daily outcomes.',
      }
    );

    if (input.contextSwitches != null) {
      metrics.push({
        label: 'Context Switches',
        value: input.contextSwitches,
        unit: 'switches',
        formula: 'Measured foreground app transitions during work hours',
        dataBasis: 'measured',
        note: 'Requires explicit Android Usage Access permission.',
      });
    }

    if ((deepShare ?? 0) >= 50) strengths.push('Half or more of your focus time was deep work.');
    if ((big3Rate ?? 0) >= 70) strengths.push('Strong execution on high-impact Big 3 outcomes.');
    if (!hasSufficientData) recommendations.push('Log your Big 3 and complete one deep work block to unlock Focus DNA.');
    else if ((input.contextSwitches ?? 0) >= 40) recommendations.push('Batch messages into scheduled windows to reduce switching.');
    else recommendations.push('Protect your peak hour for your #1 outcome and close with a Shutdown Ritual.');
  }

  const headline = !hasSufficientData
    ? 'Complete a focus session to generate your first Focus DNA snapshot.'
    : input.persona === 'student'
      ? `${input.totalFocusMinutes} min studied across ${input.sessionsCompleted} sessions.`
      : `${input.deepWorkMinutes} min deep work (${input.totalFocusMinutes} min total focus).`;

  return {
    persona: input.persona,
    period: input.period,
    generatedAt: new Date().toISOString(),
    totalFocusMinutes: input.totalFocusMinutes,
    deepWorkMinutes: input.deepWorkMinutes,
    sessionsCompleted: input.sessionsCompleted,
    hasSufficientData,
    headline,
    metrics,
    strengths,
    recommendations,
  };
}
