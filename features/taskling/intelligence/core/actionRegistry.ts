export type SafeActionType =
  | 'prepare_focus_session'
  | 'suggest_task'
  | 'open_screen'
  | 'prepare_routine'
  | 'create_task_draft'
  | 'create_habit_draft'
  | 'show_progress_summary'
  | 'recommend_break'
  | 'retrieve_preferences'
  | 'display_pending_goals'
  | 'prepare_flashcard_revision'
  | 'suggest_exam_prep'
  | 'stay_silent';

export interface SafeActionDescriptor {
  type: SafeActionType;
  label: string;
  requiresConfirmation: boolean;
  allowedScreens?: string[];
  description: string;
}

export const SAFE_ACTION_REGISTRY: Record<SafeActionType, SafeActionDescriptor> = {
  prepare_focus_session: {
    type: 'prepare_focus_session',
    label: 'Prepare focus session',
    requiresConfirmation: true,
    description: 'Sets timer duration and optional subject without starting silently.',
  },
  suggest_task: {
    type: 'suggest_task',
    label: 'Suggest a task',
    requiresConfirmation: false,
    description: 'Highlights one pending task as a gentle next step.',
  },
  open_screen: {
    type: 'open_screen',
    label: 'Open screen',
    requiresConfirmation: false,
    allowedScreens: [
      '/(tabs)',
      '/(tabs)/timer',
      '/(tabs)/tasks',
      '/(tabs)/subjects',
      '/learn/cards',
      '/learn/exams',
      '/insights',
      '/planner',
      '/taskling',
      '/taskling/train',
      '/taskling/world',
      '/taskling/memories',
      '/taskling/skills',
      '/taskling/inside',
    ],
    description: 'Navigates to an allowlisted in-app route.',
  },
  prepare_routine: {
    type: 'prepare_routine',
    label: 'Prepare saved routine',
    requiresConfirmation: true,
    description: 'Shows the saved routine steps before launching.',
  },
  create_task_draft: {
    type: 'create_task_draft',
    label: 'Draft a task',
    requiresConfirmation: true,
    description: 'Creates a task draft for user approval.',
  },
  create_habit_draft: {
    type: 'create_habit_draft',
    label: 'Draft a habit',
    requiresConfirmation: true,
    description: 'Creates a habit draft for user approval.',
  },
  show_progress_summary: {
    type: 'show_progress_summary',
    label: 'Show progress summary',
    requiresConfirmation: false,
    description: 'Displays real local counts from recorded activity.',
  },
  recommend_break: {
    type: 'recommend_break',
    label: 'Recommend a break',
    requiresConfirmation: false,
    description: 'Offers a short stretch or hydration pause.',
  },
  retrieve_preferences: {
    type: 'retrieve_preferences',
    label: 'Show learned preferences',
    requiresConfirmation: false,
    description: 'Lists explicit and inferred preferences transparently.',
  },
  display_pending_goals: {
    type: 'display_pending_goals',
    label: 'Display pending goals',
    requiresConfirmation: false,
    description: 'Shows current active focus and study goals.',
  },
  prepare_flashcard_revision: {
    type: 'prepare_flashcard_revision',
    label: 'Prepare flashcard review',
    requiresConfirmation: true,
    description: 'Opens flashcard review after user confirms.',
  },
  suggest_exam_prep: {
    type: 'suggest_exam_prep',
    label: 'Suggest exam preparation',
    requiresConfirmation: true,
    description: 'Suggests opening exam planner with a revision block.',
  },
  stay_silent: {
    type: 'stay_silent',
    label: 'Stay silent',
    requiresConfirmation: false,
    description: 'Respects focus, quiet hours, or low-interaction preferences.',
  },
};

export interface ProposedAction {
  type: SafeActionType;
  params?: Record<string, string | number | boolean>;
  reason: string;
}

export function validateAction(action: ProposedAction): { valid: boolean; reason?: string } {
  const descriptor = SAFE_ACTION_REGISTRY[action.type];
  if (!descriptor) {
    return { valid: false, reason: `Unknown action type: ${String(action.type)}` };
  }
  if (action.type === 'open_screen') {
    const target = typeof action.params?.screen === 'string' ? action.params.screen : '';
    if (!descriptor.allowedScreens?.includes(target)) {
      return { valid: false, reason: `Route "${target}" is not in the safe allowlist.` };
    }
  }
  if (action.type === 'prepare_focus_session') {
    const mins = action.params?.minutes;
    if (mins !== undefined && (typeof mins !== 'number' || mins < 1 || mins > 240)) {
      return { valid: false, reason: 'Focus duration must be between 1 and 240 minutes.' };
    }
  }
  return { valid: true };
}
