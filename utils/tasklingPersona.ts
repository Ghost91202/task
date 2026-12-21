// Project Adaptive — Persona-Aware Taskling Behavior Helper
// Adapts Taskling nudges and reactions to Student vs Professional persona
// while preserving identity, customization, progression, and quiet focus rules.

import type { ExperienceMode } from '../theme/experienceModes';
import type { UserPersona } from '../types/adaptive';

export type TasklingMoment =
  | 'welcome'
  | 'chapter_or_project_done'
  | 'revision_or_big3'
  | 'break_reminder'
  | 'shutdown_or_night'
  | 'streak_milestone';

export function getTasklingPersonaLine(input: {
  persona: UserPersona;
  experienceMode: ExperienceMode;
  moment: TasklingMoment;
  isFocusActive?: boolean;
}): string | null {
  // Never interrupt an active focus session with companion prompts
  if (input.isFocusActive) return null;

  const isQuiet = input.experienceMode === 'minimal' || input.experienceMode === 'professional';

  const studentLines: Record<TasklingMoment, string> = {
    welcome: isQuiet ? 'Ready for your next study block.' : 'Ready to knock out one focused chapter together?',
    chapter_or_project_done: isQuiet ? 'Chapter complete.' : 'Chapter complete! Nice steady momentum.',
    revision_or_big3: isQuiet ? 'Due revisions waiting.' : 'A quick revision now locks this in for later.',
    break_reminder: 'Step away for 5 minutes — rest helps recall.',
    shutdown_or_night: 'Night Lock is ready whenever you want to wind down.',
    streak_milestone: isQuiet ? 'Study streak active.' : 'Another consistent day on your prep streak!',
  };

  const professionalLines: Record<TasklingMoment, string> = {
    welcome: isQuiet ? 'Big 3 ready when you are.' : 'Let’s pick your Big 3 and protect one deep block.',
    chapter_or_project_done: isQuiet ? 'Outcome complete.' : 'Milestone shipped! Clean execution.',
    revision_or_big3: isQuiet ? 'Prioritize your Big 3.' : 'Lock your top outcome before the meeting window opens.',
    break_reminder: 'Good time for a short reset before your next block.',
    shutdown_or_night: 'Ready to close the workday with your Shutdown Ritual?',
    streak_milestone: isQuiet ? 'Deep work rhythm steady.' : 'Consistent deep work week!',
  };

  return input.persona === 'professional'
    ? professionalLines[input.moment]
    : studentLines[input.moment];
}
