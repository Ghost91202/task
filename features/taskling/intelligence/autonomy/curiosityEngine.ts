/**
 * Curiosity Engine — detects meaningful knowledge gaps without being intrusive.
 * Never asks for passwords, credentials, or sensitive personal attributes.
 */

import type { TasklingStateSnapshot } from '../../../../types/taskling';
import type { TasklingIntelligenceState } from '../core/intelligenceEngine';

export interface CuriosityQuestion {
  id: string;
  question: string;
  reason: string;
  targetRoute: string;
  priority: number;
}

export function detectKnowledgeGaps(
  snapshot: TasklingStateSnapshot,
  intel: TasklingIntelligenceState
): CuriosityQuestion[] {
  if (!snapshot.identity || !snapshot.identity.hasHatched) return [];
  const dismissed = new Set(intel.dismissedCuriosityIds ?? []);
  const questions: CuriosityQuestion[] = [];

  if (Object.keys(intel.distributions.hourWeights).length < 2) {
    questions.push({
      id: 'gap_study_hour',
      question: 'Do you usually prefer studying in the morning or evening?',
      reason: 'Not enough completed focus sessions yet to learn your peak study hour.',
      targetRoute: '/taskling/train',
      priority: 0.9,
    });
  }

  if (!intel.distributions.focusEwma || intel.distributions.focusEwma.count < 3) {
    questions.push({
      id: 'gap_focus_duration',
      question: 'What focus length feels most comfortable (25, 45, or 50 minutes)?',
      reason: 'Knowing your default duration helps prepare sessions cleanly.',
      targetRoute: '/taskling/train',
      priority: 0.82,
    });
  }

  if (snapshot.routines.length === 0) {
    questions.push({
      id: 'gap_first_routine',
      question: 'Would you like to teach me your favorite study routine?',
      reason: 'Saved routines let you launch multi-step setups with one tap.',
      targetRoute: '/taskling/train',
      priority: 0.78,
    });
  }

  if (Object.keys(intel.vocabulary).length === 0) {
    questions.push({
      id: 'gap_first_word',
      question: 'Is there a study term or nickname you want me to learn?',
      reason: 'Custom vocabulary helps me understand your phrases offline.',
      targetRoute: '/taskling/train',
      priority: 0.7,
    });
  }

  if (intel.distributions.drift?.drifted) {
    questions.push({
      id: 'gap_schedule_drift',
      question: `Your sessions shifted from ~${Math.round(intel.distributions.drift.baselineMean)}m to ~${Math.round(intel.distributions.drift.recentMean)}m. Should I update my default?`,
      reason: 'Detected a shift in your recent focus durations.',
      targetRoute: '/taskling/inside',
      priority: 0.95,
    });
  }

  return questions
    .filter((q) => !dismissed.has(q.id))
    .sort((a, b) => b.priority - a.priority);
}
