/**
 * Bounded multi-turn conversation state machine for Tasklings 3.0.
 * Handles slot filling, entity corrections ("make it 30 instead"),
 * confirmation ("yes", "haan"), cancellation ("cancel", "rehne do"),
 * and 10-minute context expiration.
 */

import type { ProposedAction } from '../core/actionRegistry';
import { extractEntities } from './entityExtractor';

export interface DialogueContextState {
  pendingIntent: 'prepare_focus' | null;
  slots: {
    subject?: string;
    durationMinutes?: number;
  };
  awaitingSlot: 'duration' | 'subject' | 'confirm' | null;
  updatedAtMs: number;
}

export const DIALOGUE_TTL_MS = 10 * 60_000;

export function createEmptyDialogueState(): DialogueContextState {
  return {
    pendingIntent: null,
    slots: {},
    awaitingSlot: null,
    updatedAtMs: 0,
  };
}

export interface MultiTurnOutcome {
  handled: boolean;
  nextState: DialogueContextState;
  text?: string;
  proposedAction?: ProposedAction;
  confidence?: number;
}

export function tryContinueDialogue(
  state: DialogueContextState,
  message: string,
  nowMs = Date.now()
): MultiTurnOutcome {
  if (!state.pendingIntent || nowMs - state.updatedAtMs > DIALOGUE_TTL_MS) {
    return { handled: false, nextState: createEmptyDialogueState() };
  }

  const lower = message.trim().toLowerCase();

  // Cancellation
  if (/\b(cancel|never\s*mind|stop|forget it|rehne do|nahi)\b/.test(lower) || lower.includes('रहने दो')) {
    return {
      handled: true,
      nextState: createEmptyDialogueState(),
      text: 'Okay, cancelled. Let me know whenever you want to plan a session.',
      confidence: 0.95,
    };
  }

  // Confirmation
  if (
    state.awaitingSlot === 'confirm' &&
    /\b(yes|yeah|yep|ok|okay|sure|start|go ahead|haan|ha|theek hai)\b/.test(lower)
  ) {
    const mins = state.slots.durationMinutes ?? 25;
    const subj = state.slots.subject ?? 'Study';
    return {
      handled: true,
      nextState: createEmptyDialogueState(),
      text: `Ready! Preparing a ${mins}-minute ${subj} focus session.`,
      proposedAction: {
        type: 'prepare_focus_session',
        params: { minutes: mins, subject: subj },
        reason: 'Confirmed multi-turn focus session',
      },
      confidence: 0.96,
    };
  }

  const entities = extractEntities(message);

  // Bare number or correction ("make it 30 instead")
  if (
    state.pendingIntent === 'prepare_focus' &&
    (entities.durationMinutes !== undefined || entities.subject !== undefined)
  ) {
    const nextSlots = {
      subject: entities.subject ?? state.slots.subject,
      durationMinutes: entities.durationMinutes ?? state.slots.durationMinutes,
    };
    const isCorrection =
      state.slots.durationMinutes !== undefined &&
      entities.durationMinutes !== undefined &&
      entities.durationMinutes !== state.slots.durationMinutes;

    if (nextSlots.subject && nextSlots.durationMinutes) {
      return {
        handled: true,
        nextState: {
          pendingIntent: 'prepare_focus',
          slots: nextSlots,
          awaitingSlot: 'confirm',
          updatedAtMs: nowMs,
        },
        text: isCorrection
          ? `Updated to ${nextSlots.durationMinutes} minutes for ${nextSlots.subject}. Ready when you are.`
          : `Should I prepare a ${nextSlots.durationMinutes}-minute ${nextSlots.subject} focus session?`,
        proposedAction: {
          type: 'prepare_focus_session',
          params: { minutes: nextSlots.durationMinutes, subject: nextSlots.subject },
          reason: isCorrection ? 'Updated focus duration from follow-up' : 'Filled multi-turn slots',
        },
        confidence: 0.94,
      };
    }

    if (nextSlots.subject && !nextSlots.durationMinutes) {
      return {
        handled: true,
        nextState: {
          pendingIntent: 'prepare_focus',
          slots: nextSlots,
          awaitingSlot: 'duration',
          updatedAtMs: nowMs,
        },
        text: `How long would you like to study ${nextSlots.subject}?`,
        confidence: 0.92,
      };
    }
  }

  return { handled: false, nextState: state };
}
