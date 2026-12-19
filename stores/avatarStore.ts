import { create } from 'zustand';
import {
  AVATAR_PERSONAS,
  getContextualPersonaGreeting,
  resolveAvatarTransition,
  type AvatarEvent,
  type AvatarId,
  type AvatarState,
} from '../utils/avatarEngine';
import { useSettingsStore } from './settingsStore';

interface AvatarStoreState {
  state: AvatarState;
  message: string;
  quiet: boolean;
  lastInteractionMs: number;
  stateEnteredMs: number;
  dispatch: (event: AvatarEvent, isFocusActive?: boolean) => void;
  syncPersona: (personaId: AvatarId) => void;
}

let resetTimer: ReturnType<typeof setTimeout> | null = null;

export const useAvatarStore = create<AvatarStoreState>((set, get) => ({
  state: 'idle',
  message: getContextualPersonaGreeting('zen', new Date().getHours()),
  quiet: false,
  lastInteractionMs: 0,
  stateEnteredMs: 0,

  dispatch: (event, isFocusActive = false) => {
    const settings = useSettingsStore.getState();
    const personaId = settings.avatarId || 'zen';
    const current = get();
    const nowMs = event.nowMs ?? Date.now();

    const result = resolveAvatarTransition(
      {
        state: current.state,
        lastInteractionMs: current.lastInteractionMs,
        stateEnteredMs: current.stateEnteredMs,
        isFocusActive,
        personaId,
      },
      { ...event, nowMs }
    );

    // Completion events belong to the saved task/session, not avatar animations.
    if (event.type === 'app_opened' || event.type === 'user_tapped') {
      const type = event.type === 'app_opened' ? 'APP_OPENED' : 'COMPANION_INTERACTED';
      void import('./tasklingStore').then(({useTasklingStore}) => {
        const store = useTasklingStore.getState();
        if (store.snapshot?.identity?.controls.enabled && !store.intelligence.learningControls.paused) {
          return store.emitEvent({type, timestamp:new Date(nowMs).toISOString()});
        }
      }).catch(()=>{});
    }

    if (!result.shouldUpdate) return;

    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }

    set({
      state: result.state,
      message: result.message,
      quiet: result.quiet,
      lastInteractionMs: event.type === 'user_tapped' ? nowMs : current.lastInteractionMs,
      stateEnteredMs: nowMs,
    });

    if (result.autoResetAfterMs && result.autoResetAfterMs > 0) {
      resetTimer = setTimeout(() => {
        resetTimer = null;
        get().dispatch({ type: 'reset_idle' }, isFocusActive);
      }, result.autoResetAfterMs);
    }
  },

  syncPersona: (personaId) => {
    const persona = AVATAR_PERSONAS[personaId] || AVATAR_PERSONAS.zen;
    const current = get();
    if (current.state === 'focusing') {
      set({ message: persona.focusLine });
    } else if (current.state === 'break_time') {
      set({ message: persona.breakLine });
    } else {
      set({ message: persona.greetings[0] });
    }
  },
}));
