export type AvatarId = 'zen' | 'nova' | 'mochi' | 'atlas' | 'bloom' | 'pixel';

export type AvatarState =
  | 'idle'
  | 'greeting'
  | 'thinking'
  | 'listening'
  | 'studying'
  | 'focusing'
  | 'sleeping'
  | 'celebrating'
  | 'encouraging'
  | 'reminding'
  | 'break_time'
  | 'loading'
  | 'offline'
  | 'error_recovery';

export type AvatarEventType =
  | 'app_opened'
  | 'focus_started'
  | 'focus_paused'
  | 'focus_completed'
  | 'break_started'
  | 'task_completed'
  | 'goal_reached'
  | 'goal_missed'
  | 'offline_changed'
  | 'error_occurred'
  | 'user_tapped'
  | 'loading_started'
  | 'loading_finished'
  | 'reset_idle';

export interface AvatarEvent {
  type: AvatarEventType;
  nowMs?: number;
  offline?: boolean;
  label?: string;
}

export interface AvatarPersona {
  id: AvatarId;
  defaultName: string;
  title: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  glowColor: string;
  badgeGlyph: string;
  isPremium?: boolean;
  greetings: string[];
  tapLines: string[];
  focusLine: string;
  breakLine: string;
  celebrateLine: string;
  encourageLine: string;
}

export type BloomGrowthStage = 'seed' | 'sprout' | 'bud' | 'bloom';

export interface BloomGrowthInfo {
  stage: BloomGrowthStage;
  label: string;
  glyph: string;
  progress: number;
  nextMilestone: string;
}

export function getTimeOfDayPeriod(hour: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h < 5 || h >= 21) return 'night';
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

export function getTimeOfDayGreeting(hour: number): string {
  const period = getTimeOfDayPeriod(hour);
  if (period === 'morning') return 'Good morning';
  if (period === 'afternoon') return 'Good afternoon';
  if (period === 'evening') return 'Good evening';
  return 'Good night';
}

export function computeBloomGrowthStage(
  streakDays: number,
  totalFocusMinutes: number
): BloomGrowthInfo {
  const score = Math.max(0, streakDays) * 30 + Math.max(0, totalFocusMinutes);
  if (score >= 1200) {
    return {
      stage: 'bloom',
      label: 'Full Bloom',
      glyph: '✿',
      progress: 1,
      nextMilestone: 'Thriving study rhythm',
    };
  }
  if (score >= 480) {
    return {
      stage: 'bud',
      label: 'Bud',
      glyph: '🌷',
      progress: (score - 480) / (1200 - 480),
      nextMilestone: `${Math.max(1, 1200 - score)} pts to Full Bloom`,
    };
  }
  if (score >= 120) {
    return {
      stage: 'sprout',
      label: 'Sprout',
      glyph: '🌱',
      progress: (score - 120) / (480 - 120),
      nextMilestone: `${Math.max(1, 480 - score)} pts to Bud`,
    };
  }
  return {
    stage: 'seed',
    label: 'Seed',
    glyph: '🌰',
    progress: score / 120,
    nextMilestone: `${Math.max(1, 120 - score)} pts to Sprout`,
  };
}

export function getContextualPersonaGreeting(
  personaId: AvatarId,
  hour: number,
  streakDays = 0
): string {
  const period = getTimeOfDayPeriod(hour);
  const greeting = getTimeOfDayGreeting(hour);
  const streakNote = streakDays <= 0 ? 'Day 1 starts now.' : `${streakDays}d streak going strong.`;
  if (period === 'night') {
    return `${greeting}. Keep sessions gentle tonight — ${streakNote}`;
  }
  const persona = AVATAR_PERSONAS[personaId] || AVATAR_PERSONAS.bloom;
  return `${greeting}. ${persona.greetings[0]} ${streakNote}`;
}

export const AVATAR_PERSONAS: Record<AvatarId, AvatarPersona> = {
  zen: {
    id: 'zen',
    defaultName: 'Zen',
    title: 'Calm focus companion',
    description: 'Unhurried, grounding, and quiet during deep work.',
    primaryColor: '#65D6B0',
    accentColor: '#176B58',
    glowColor: '#A7EAD3',
    badgeGlyph: '🌿',
    greetings: ['Ready when you are.', 'Take a calm breath, then pick one step.'],
    tapLines: ['Steady progress beats rushing.', 'One calm block at a time.'],
    focusLine: 'Quietly focusing with you.',
    breakLine: 'Unwind your eyes and stretch for a moment.',
    celebrateLine: 'Well done. That time was well spent.',
    encourageLine: 'A fresh start is always right here. Pick one small win.',
  },
  nova: {
    id: 'nova',
    defaultName: 'Nova',
    title: 'Intelligent assistant',
    description: 'Crisp, structured guidance for clear momentum.',
    primaryColor: '#4C9BE8',
    accentColor: '#1E64B4',
    glowColor: '#98C7F5',
    badgeGlyph: '✦',
    greetings: ['Workspace synced. What is your top priority?', 'Systems ready for a clean sprint.'],
    tapLines: ['Tip: pair one task with one timer block.', 'Small iterations compound quickly.'],
    focusLine: 'Tracking your deep-work block.',
    breakLine: 'Short reset recommended to keep recall sharp.',
    celebrateLine: 'Objective complete. Nice execution.',
    encourageLine: 'Schedules shift. Adjust the next block and keep moving.',
  },
  mochi: {
    id: 'mochi',
    defaultName: 'Mochi',
    title: 'Friendly companion',
    description: 'Warm, upbeat encouragement without pressure.',
    primaryColor: '#F0B6D5',
    accentColor: '#A64D79',
    glowColor: '#FAD9EB',
    badgeGlyph: '◕',
    greetings: ['Hey! Good to see you today.', 'Let us make today a little lighter.'],
    tapLines: ['You are doing better than you think!', 'Cheering quietly from the corner.'],
    focusLine: 'Heads down together — you got this!',
    breakLine: 'Sip some water and shake out your shoulders!',
    celebrateLine: 'Woohoo! High five for finishing that!',
    encourageLine: 'No stress at all. Tomorrow is wide open.',
  },
  atlas: {
    id: 'atlas',
    defaultName: 'Atlas',
    title: 'Disciplined coach',
    description: 'Focused, practical reminders that respect your time.',
    primaryColor: '#E9B96E',
    accentColor: '#9E5C2E',
    glowColor: '#F6DCAC',
    badgeGlyph: '◈',
    isPremium: true,
    greetings: ['Pick one clear deliverable for this block.', 'Protect your next 25 minutes.'],
    tapLines: ['Consistency wins over intensity.', 'Start before you feel completely ready.'],
    focusLine: 'Locked in on the session.',
    breakLine: 'Step away cleanly so you return sharp.',
    celebrateLine: 'Solid rep completed. Momentum built.',
    encourageLine: 'Missed target noted. Reset and execute the next step.',
  },
  bloom: {
    id: 'bloom',
    defaultName: 'Bloom',
    title: 'Nature companion',
    description: 'Gentle growth metaphors rooted in steady habits.',
    primaryColor: '#65B891',
    accentColor: '#236E4E',
    glowColor: '#A8DEC4',
    badgeGlyph: '✿',
    isPremium: true,
    greetings: ['Time to nurture one steady habit.', 'Small roots grow strong routines.'],
    tapLines: ['Every quiet minute counts.', 'Rest is part of steady growth.'],
    focusLine: 'Growing this focus block calmly.',
    breakLine: 'Take a breath of fresh air.',
    celebrateLine: 'A lovely step forward today.',
    encourageLine: 'Even slow seasons build strength. Try a short block.',
  },
  pixel: {
    id: 'pixel',
    defaultName: 'Pixel',
    title: 'Minimalist buddy',
    description: 'Compact, distraction-free companion for minimalists.',
    primaryColor: '#A3B8B4',
    accentColor: '#293F47',
    glowColor: '#DCE7E2',
    badgeGlyph: '▪',
    isPremium: true,
    greetings: ['Ready.', 'Start one block.'],
    tapLines: ['Less noise, more output.', '1 task · 1 timer.'],
    focusLine: 'Focusing.',
    breakLine: 'Break.',
    celebrateLine: 'Done.',
    encourageLine: 'Reset ready.',
  },
};

export const AVATAR_LIST: AvatarPersona[] = [
  AVATAR_PERSONAS.zen,
  AVATAR_PERSONAS.nova,
  AVATAR_PERSONAS.mochi,
  AVATAR_PERSONAS.atlas,
  AVATAR_PERSONAS.bloom,
  AVATAR_PERSONAS.pixel,
];

export const AVATAR_STATE_LABELS: Record<AvatarState, string> = {
  idle: 'Resting quietly',
  greeting: 'Saying hello',
  thinking: 'Thinking',
  listening: 'Listening',
  studying: 'Studying alongside you',
  focusing: 'In deep focus',
  sleeping: 'Resting for the night',
  celebrating: 'Celebrating your progress',
  encouraging: 'Encouraging you',
  reminding: 'Gentle reminder',
  break_time: 'Break time',
  loading: 'Loading',
  offline: 'Offline ready',
  error_recovery: 'Helping recover',
};

const STATE_PRIORITY: Record<AvatarState, number> = {
  error_recovery: 90,
  celebrating: 80,
  focusing: 70,
  studying: 70,
  break_time: 65,
  offline: 60,
  loading: 50,
  reminding: 45,
  encouraging: 40,
  greeting: 35,
  thinking: 30,
  listening: 30,
  sleeping: 20,
  idle: 10,
};

export const TAP_COOLDOWN_MS = 4_000;
export const CELEBRATE_DURATION_MS = 8_000;

export interface AvatarTransitionContext {
  state: AvatarState;
  lastInteractionMs: number;
  stateEnteredMs: number;
  isFocusActive: boolean;
  personaId: AvatarId;
  hourOfDay?: number;
}

export interface AvatarTransitionResult {
  state: AvatarState;
  message: string;
  shouldUpdate: boolean;
  quiet: boolean;
  autoResetAfterMs: number | null;
}

/**
 * Deterministic finite state machine for the interactive avatar companion.
 * Zero AI API dependency. Enforces quiet behavior during deep focus,
 * cooldowns against spammy reactions, and constructive non-guilt messages.
 */
export function resolveAvatarTransition(
  ctx: AvatarTransitionContext,
  event: AvatarEvent
): AvatarTransitionResult {
  const nowMs = event.nowMs ?? Date.now();
  const persona = AVATAR_PERSONAS[ctx.personaId] || AVATAR_PERSONAS.zen;
  const hour = ctx.hourOfDay ?? new Date(nowMs).getHours();

  const make = (
    nextState: AvatarState,
    message: string,
    autoResetAfterMs: number | null = null,
    force = false
  ): AvatarTransitionResult => {
    const incomingPriority = STATE_PRIORITY[nextState];
    const currentPriority = STATE_PRIORITY[ctx.state];
    const celebrationActive =
      ctx.state === 'celebrating' && nowMs - ctx.stateEnteredMs < CELEBRATE_DURATION_MS;

    if (!force && celebrationActive && incomingPriority < currentPriority) {
      return {
        state: ctx.state,
        message: persona.celebrateLine,
        shouldUpdate: false,
        quiet: false,
        autoResetAfterMs: null,
      };
    }

    return {
      state: nextState,
      message,
      shouldUpdate: true,
      quiet: nextState === 'focusing' || nextState === 'sleeping',
      autoResetAfterMs,
    };
  };

  switch (event.type) {
    case 'error_occurred':
      return make(
        'error_recovery',
        event.label || 'Something hit a snag. Your local progress is safe.',
        10_000,
        true
      );

    case 'focus_started':
      return make('focusing', persona.focusLine, null, true);

    case 'break_started':
      return make('break_time', persona.breakLine, null, true);

    case 'focus_paused':
      return make('thinking', 'Paused whenever you need a breather.', null, true);

    case 'focus_completed':
      return make('celebrating', persona.celebrateLine, CELEBRATE_DURATION_MS, true);

    case 'goal_reached':
      return make(
        'celebrating',
        event.label || `${persona.celebrateLine} Goal reached!`,
        CELEBRATE_DURATION_MS,
        true
      );

    case 'task_completed':
      if (ctx.isFocusActive) {
        return {
          state: ctx.state,
          message: persona.focusLine,
          shouldUpdate: false,
          quiet: true,
          autoResetAfterMs: null,
        };
      }
      return make(
        'celebrating',
        event.label ? `Finished "${event.label}".` : persona.celebrateLine,
        6_000,
        true
      );

    case 'goal_missed':
      return make('encouraging', persona.encourageLine, 12_000, false);

    case 'offline_changed':
      if (event.offline) {
        return make('offline', 'Offline mode — your study data stays saved locally.', null, false);
      }
      return make(
        ctx.isFocusActive ? 'focusing' : 'idle',
        ctx.isFocusActive ? persona.focusLine : persona.greetings[0],
        null,
        true
      );

    case 'loading_started':
      return make('loading', 'Syncing your workspace…', null, false);

    case 'loading_finished':
      return make(
        ctx.isFocusActive ? 'focusing' : 'idle',
        ctx.isFocusActive ? persona.focusLine : persona.greetings[0],
        null,
        true
      );

    case 'app_opened': {
      if (ctx.isFocusActive) return make('focusing', persona.focusLine, null, true);
      if (hour >= 23 || hour < 5) {
        return make(
          'sleeping',
          `${getTimeOfDayGreeting(hour)} — keep sessions gentle and get good rest.`,
          null,
          false
        );
      }
      return make('greeting', getContextualPersonaGreeting(ctx.personaId, hour), 9_000, false);
    }

    case 'user_tapped': {
      if (ctx.isFocusActive) {
        // Stay calm and quiet during deep focus
        return {
          state: 'focusing',
          message: persona.focusLine,
          shouldUpdate: false,
          quiet: true,
          autoResetAfterMs: null,
        };
      }
      if (nowMs - ctx.lastInteractionMs < TAP_COOLDOWN_MS) {
        return {
          state: ctx.state,
          message: persona.tapLines[0],
          shouldUpdate: false,
          quiet: false,
          autoResetAfterMs: null,
        };
      }
      const line = persona.tapLines[Math.floor(nowMs / 1000) % persona.tapLines.length];
      return make('encouraging', line, 6_000, true);
    }

    case 'reset_idle':
      if (ctx.isFocusActive) return make('focusing', persona.focusLine, null, true);
      return make(
        hour >= 23 || hour < 5 ? 'sleeping' : 'idle',
        hour >= 23 || hour < 5
          ? `${getTimeOfDayGreeting(hour)} — resting quietly.`
          : getContextualPersonaGreeting(ctx.personaId, hour),
        null,
        true
      );
  }
}
