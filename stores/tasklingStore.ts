import { create } from 'zustand';
import type {
  FeedbackAction,
  PersonalityDimension,
  TasklingAnimationState,
  TasklingAppearance,
  TasklingAppEvent,
  TasklingControls,
  TasklingGrowthStage,
  TasklingHomeEnvironment,
  TasklingLearningMode,
  TasklingMemory,
  TasklingPreference,
  TasklingRoutine,
  TasklingStateSnapshot,
  TasklingSuggestion,
  TasklingTrainingSession,
} from '../types/taskling';
import {
  buildReturnWelcome,
  createEmptyEventAggregates,
  createTasklingSnapshot,
  type CreateTasklingInput,
  nudgePersonality,
  syncSkillsWithStage,
} from '../utils/tasklingEngine';
import {
  applyFeedbackToSnapshot,
  buildTasklingSuggestions,
  parseParentInstruction,
  processTasklingEvent,
} from '../utils/tasklingLearning';
import { tasklingRepository } from '../repositories/tasklingRepository';
import {
  attributeFeedbackToExistingDecision,
  chatWithTaskling,
  createInitialIntelligenceState,
  decideNextAction,
  forgetKnowledgeById,
  observeEventInIntelligence,
  teachIntentExample,
  teachVocabularyEntry,
  type LearningControls,
  type TasklingIntelligenceState,
} from '../features/taskling/intelligence/core/intelligenceEngine';
import type { DialogueReply } from '../features/taskling/intelligence/language/dialogueManager';
import type { TasklingIntent } from '../features/taskling/intelligence/language/intentClassifier';
import { useAvatarStore } from './avatarStore';
import { useSettingsStore } from './settingsStore';

interface TasklingStoreState {
  activeUserId: string | null;
  hydrated: boolean;
  snapshot: TasklingStateSnapshot | null;
  intelligence: TasklingIntelligenceState;
  suggestions: TasklingSuggestion[];
  currentAnimation: TasklingAnimationState;
  lastGreeting: string;

  hydrate: (userId: string) => Promise<void>;
  adopt: (input: Omit<CreateTasklingInput, 'id' | 'userId'>) => Promise<void>;
  hatch: () => Promise<void>;
  emitEvent: (event: Omit<TasklingAppEvent, 'id' | 'userId' | 'timestamp'> & { id?: string; timestamp?: string }) => Promise<void>;
  setLearningMode: (mode: TasklingLearningMode) => Promise<void>;
  setVisualStageLock: (stage: TasklingGrowthStage | null) => Promise<void>;
  updateControls: (partial: Partial<TasklingControls>) => Promise<void>;
  updateAppearance: (partial: Partial<TasklingAppearance>) => Promise<void>;
  updateEnvironment: (partial: Partial<TasklingHomeEnvironment>) => Promise<void>;
  adjustTrait: (dimension: PersonalityDimension, value: number, reason?: string) => Promise<void>;
  teachInstruction: (rawInstruction: string) => Promise<TasklingTrainingSession | null>;
  forgetPreference: (prefIdOrKey: string) => Promise<void>;
  saveRoutine: (routine: Omit<TasklingRoutine, 'id' | 'createdAt' | 'usageCount'>) => Promise<TasklingRoutine | null>;
  markRoutineUsed: (routineId: string) => Promise<void>;
  deleteRoutine: (routineId: string) => Promise<void>;
  practiceSkill: (skillId: string) => Promise<void>;
  addMemory: (memory: Omit<TasklingMemory, 'id' | 'date'>) => Promise<void>;
  updateMemoryNote: (memoryId: string, userNote: string) => Promise<void>;
  deleteMemory: (memoryId: string) => Promise<void>;
  submitFeedback: (suggestionKey: string, action: FeedbackAction, note?: string) => Promise<void>;
  setAnimation: (animation: TasklingAnimationState) => void;
  exportData: () => string | null;
  restoreData: (jsonString: string) => Promise<boolean>;
  removeTaskling: () => Promise<void>;
  sendChatMessage: (message: string, pendingTaskTitles?: string[]) => Promise<DialogueReply | null>;
  teachWord: (term: string, meaning: string) => Promise<void>;
  teachIntent: (utterance: string, intent: TasklingIntent) => Promise<void>;
  forgetKnowledgeNode: (nodeId: string) => Promise<void>;
  updateLearningControls: (partial: { paused?: boolean; categories?: Partial<LearningControls['categories']> }) => Promise<void>;
  resetIntelligence: () => Promise<void>;
  undoLastTraining: () => Promise<void>;
  presentSuggestionDecision: (suggestionKey: string) => Promise<void>;
  dismissCuriosity: (questionId: string) => Promise<void>;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const useTasklingStore = create<TasklingStoreState>((set, get) => {
  const persist = async (userId: string, next: TasklingStateSnapshot) => {
    if (get().activeUserId !== userId) return;
    set({
      snapshot: next,
      suggestions: buildTasklingSuggestions(next),
    });
    await tasklingRepository.save(userId, next);
  };

  const persistIntel = async (userId: string, nextIntel: TasklingIntelligenceState) => {
    if (get().activeUserId !== userId) return;
    set({ intelligence: nextIntel });
    await tasklingRepository.saveIntelligence(userId, nextIntel);
  };

  return {
    activeUserId: null,
    hydrated: false,
    snapshot: null,
    intelligence: createInitialIntelligenceState(),
    suggestions: [],
    currentAnimation: 'breathing',
    lastGreeting: '',

    hydrate: async (userId) => {
      const safeUser = userId || 'guest_user';
      if (get().activeUserId === safeUser && get().hydrated) return;
      set({
        activeUserId: safeUser,
        hydrated: false,
        snapshot: null,
        intelligence: createInitialIntelligenceState(),
        suggestions: [],
        lastGreeting: '',
      });
      const [loaded, loadedIntel] = await Promise.all([
        tasklingRepository.load(safeUser),
        tasklingRepository.loadIntelligence(safeUser),
      ]);
      if (get().activeUserId !== safeUser) return;
      const greeting = loaded?.identity ? buildReturnWelcome(loaded.identity) : '';
      set({
        activeUserId: safeUser,
        hydrated: true,
        snapshot: loaded,
        intelligence: loadedIntel ?? createInitialIntelligenceState(),
        suggestions: loaded ? buildTasklingSuggestions(loaded) : [],
        lastGreeting: greeting,
        currentAnimation: loaded?.identity?.hasHatched ? 'waving' : 'breathing',
      });
      if (loaded?.identity) {
        useAvatarStore.getState().syncPersona(loaded.identity.appearance.species);
      }
    },

    adopt: async (input) => {
      const userId = get().activeUserId || 'guest_user';
      const next = createTasklingSnapshot({
        ...input,
        id: makeId('tkl'),
        userId,
      });
      await persist(userId, next);
      await useSettingsStore.getState().setAvatarPreferences(
        {
          avatarId: input.species,
          avatarName: next.identity?.name ?? input.name,
          avatarEnabled: true,
        },
        userId
      );
      useAvatarStore.getState().syncPersona(input.species);
      set({
        currentAnimation: next.identity?.hasHatched ? 'celebrating' : 'breathing',
        lastGreeting: next.identity ? buildReturnWelcome(next.identity) : '',
      });
    },

    hatch: async () => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nowIso = new Date().toISOString();
      const identity = {
        ...snapshot.identity,
        hasHatched: true,
        growthStage: 'baby' as const,
        growthPoints: Math.max(12, snapshot.identity.growthPoints),
        mood: 'happy' as const,
        lastActiveAt: nowIso,
      };
      const hatchMemory: TasklingMemory = {
        id: `mem_hatch_${identity.id}`,
        kind: 'evolution',
        title: `${identity.name} hatched!`,
        description: `${identity.name} opened its eyes, looked around, and greeted you for the first time.`,
        date: nowIso,
        glyph: '🐣',
        accentColor: identity.appearance.primaryColor,
        isPrivate: true,
      };
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity,
        skills: syncSkillsWithStage(snapshot.skills, 'baby'),
        memories: [hatchMemory, ...snapshot.memories],
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
      set({
        currentAnimation: 'waving',
        lastGreeting: `Hi! I'm ${identity.name}. Nice to meet you!`,
      });
    },

    emitEvent: async (event) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const fullEvent: TasklingAppEvent = {
        ...event,
        id: event.id ?? makeId('evt'),
        userId: activeUserId,
        timestamp: event.timestamp ?? new Date().toISOString(),
      };
      const next = processTasklingEvent(snapshot, fullEvent);
      if (next !== snapshot) {
        await persist(activeUserId, next);
        const nextIntel = observeEventInIntelligence(
          get().intelligence,
          fullEvent,
          snapshot.identity.learningMode
        );
        if (nextIntel !== get().intelligence) {
          await persistIntel(activeUserId, nextIntel);
        }
      }
    },

    setLearningMode: async (mode) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, learningMode: mode },
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    setVisualStageLock: async (stage) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, visualStageLock: stage },
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    updateControls: async (partial) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nextControls = { ...snapshot.identity.controls, ...partial };
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, controls: nextControls },
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
      if (typeof partial.enabled === 'boolean') {
        void useSettingsStore.getState().setAvatarPreferences({ avatarEnabled: partial.enabled }, activeUserId);
      }
    },

    updateAppearance: async (partial) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nextAppearance = { ...snapshot.identity.appearance, ...partial };
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, appearance: nextAppearance },
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
      if (partial.species) {
        void useSettingsStore.getState().setAvatarPreferences({ avatarId: partial.species }, activeUserId);
        useAvatarStore.getState().syncPersona(partial.species);
      }
    },

    updateEnvironment: async (partial) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nextEnv = {
        ...snapshot.identity.environment,
        ...partial,
        furniture: {
          ...snapshot.identity.environment.furniture,
          ...(partial.furniture ?? {}),
        },
      };
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: { ...snapshot.identity, environment: nextEnv },
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    adjustTrait: async (dimension, value, reason = 'Adjusted manually in Personality Dashboard') => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nowIso = new Date().toISOString();
      const clamped = Math.max(5, Math.min(100, Math.round(value)));
      const delta = clamped - snapshot.identity.personality[dimension];
      const { entry } = nudgePersonality(snapshot.identity.personality, dimension, delta, reason, nowIso);
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: {
          ...snapshot.identity,
          personality: { ...snapshot.identity.personality, [dimension]: clamped },
          personalityHistory: [entry, ...snapshot.identity.personalityHistory].slice(0, 40),
        },
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
    },

    teachInstruction: async (rawInstruction) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity || !rawInstruction.trim()) return null;
      const nowIso = new Date().toISOString();
      const parsed = parseParentInstruction(rawInstruction);
      const pref: TasklingPreference = {
        id: makeId('pref'),
        category: parsed.category,
        key: parsed.key,
        value: parsed.value,
        source: 'explicit',
        active: true,
        confidence: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const session: TasklingTrainingSession = {
        id: makeId('train'),
        topic: parsed.category.replace(/_/g, ' '),
        instruction: rawInstruction.trim(),
        confirmationResponse: parsed.confirmation,
        category: parsed.category,
        createdAt: nowIso,
        practicedCount: 1,
      };
      const filteredPrefs = snapshot.preferences.filter((p) => p.key !== parsed.key);
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: {
          ...snapshot.identity,
          intelligenceXp: snapshot.identity.intelligenceXp + 8,
          growthPoints: snapshot.identity.growthPoints + 5,
        },
        preferences: [pref, ...filteredPrefs],
        trainingSessions: [session, ...snapshot.trainingSessions].slice(0, 100),
        memories: [
          {
            id: makeId('mem_taught'),
            kind: 'skill_taught',
            title: 'Taught a new instruction',
            description: rawInstruction.trim(),
            date: nowIso,
            glyph: '📘',
            accentColor: '#4C9BE8',
            isPrivate: true,
          },
          ...snapshot.memories,
        ],
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
      return session;
    },

    forgetPreference: async (prefIdOrKey) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        preferences: snapshot.preferences.filter((p) => p.id !== prefIdOrKey && p.key !== prefIdOrKey),
        patterns: snapshot.patterns.map((p) =>
          p.key === prefIdOrKey || p.id === prefIdOrKey ? { ...p, suppressed: true } : p
        ),
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    saveRoutine: async (routineInput) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return null;
      const nowIso = new Date().toISOString();
      const routine: TasklingRoutine = {
        ...routineInput,
        id: makeId('rtn'),
        createdAt: nowIso,
        usageCount: 0,
      };
      const withRoutine: TasklingStateSnapshot = {
        ...snapshot,
        routines: [routine, ...snapshot.routines],
        updatedAt: nowIso,
      };
      const next = processTasklingEvent(withRoutine, {
        id: `evt_rtn_${routine.id}`,
        type: 'ROUTINE_DEMONSTRATED',
        userId: activeUserId,
        timestamp: nowIso,
        label: routine.name,
      });
      await persist(activeUserId, next);
      return routine;
    },

    markRoutineUsed: async (routineId) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const nowIso = new Date().toISOString();
      const next: TasklingStateSnapshot = {
        ...snapshot,
        routines: snapshot.routines.map((r) =>
          r.id === routineId ? { ...r, usageCount: r.usageCount + 1, lastUsedAt: nowIso } : r
        ),
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
    },

    deleteRoutine: async (routineId) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        routines: snapshot.routines.filter((r) => r.id !== routineId),
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    practiceSkill: async (skillId) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot?.identity) return;
      const nowIso = new Date().toISOString();
      const next: TasklingStateSnapshot = {
        ...snapshot,
        identity: {
          ...snapshot.identity,
          intelligenceXp: snapshot.identity.intelligenceXp + 6,
        },
        skills: snapshot.skills.map((s) =>
          s.id === skillId
            ? {
                ...s,
                unlocked: true,
                practiceCount: s.practiceCount + 1,
                mastery: Math.min(100, s.mastery + 12),
                lastPracticedAt: nowIso,
              }
            : s
        ),
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
    },

    addMemory: async (memory) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const nowIso = new Date().toISOString();
      const next: TasklingStateSnapshot = {
        ...snapshot,
        memories: [{ ...memory, id: makeId('mem'), date: nowIso }, ...snapshot.memories],
        updatedAt: nowIso,
      };
      await persist(activeUserId, next);
    },

    updateMemoryNote: async (memoryId, userNote) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        memories: snapshot.memories.map((m) => (m.id === memoryId ? { ...m, userNote } : m)),
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    deleteMemory: async (memoryId) => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        memories: snapshot.memories.filter((m) => m.id !== memoryId),
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    submitFeedback: async (suggestionKey, action, note) => {
      const { activeUserId, snapshot, intelligence } = get();
      if (!activeUserId || !snapshot) return;
      const next = applyFeedbackToSnapshot(snapshot, suggestionKey, action, note);
      await persist(activeUserId, next);
      const mapped =
        action === 'helpful'
          ? 'helpful'
          : action === 'not_helpful'
          ? 'not_helpful'
          : action === 'dont_suggest'
          ? 'dont_suggest'
          : null;
      if (mapped) {
        // Strictly attribute reward ONLY to an already-presented, unrewarded decision.
        // Never fabricate a historical decision during submitFeedback.
        const { intel: nextIntel } = attributeFeedbackToExistingDecision(
          intelligence,
          suggestionKey,
          mapped
        );
        if (nextIntel !== intelligence) {
          await persistIntel(activeUserId, nextIntel);
        }
      }
    },

    setAnimation: (animation) => set({ currentAnimation: animation }),

    exportData: () => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot) return null;
      return JSON.stringify(tasklingRepository.exportBackup(activeUserId, snapshot), null, 2);
    },

    restoreData: async (jsonString) => {
      const userId = get().activeUserId || 'guest_user';
      try {
        const parsed = JSON.parse(jsonString);
        const restored = tasklingRepository.validateBackup(parsed, userId);
        if (!restored) return false;
        if (!restored.eventAggregates) restored.eventAggregates = createEmptyEventAggregates();
        await persist(userId, restored);
        return true;
      } catch {
        return false;
      }
    },

    removeTaskling: async () => {
      const userId = get().activeUserId || 'guest_user';
      await tasklingRepository.clear(userId);
      set({
        snapshot: null,
        suggestions: [],
        lastGreeting: '',
        currentAnimation: 'breathing',
      });
      await useSettingsStore.getState().setAvatarPreferences({ avatarEnabled: false }, userId);
    },

    sendChatMessage: async (message, pendingTaskTitles = []) => {
      const { activeUserId, snapshot, intelligence } = get();
      if (!activeUserId || !snapshot) return null;
      const { reply, intel } = chatWithTaskling(intelligence, snapshot, message, pendingTaskTitles);
      await persistIntel(activeUserId, intel);
      return reply;
    },

    teachWord: async (term, meaning) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      await persistIntel(activeUserId, teachVocabularyEntry(intelligence, term, meaning));
    },

    teachIntent: async (utterance, intent) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      await persistIntel(activeUserId, teachIntentExample(intelligence, utterance, intent));
    },

    forgetKnowledgeNode: async (nodeId) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      await persistIntel(activeUserId, forgetKnowledgeById(intelligence, nodeId));
    },

    updateLearningControls: async (partial) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      const nextIntel: TasklingIntelligenceState = {
        ...intelligence,
        learningControls: {
          paused: partial.paused ?? intelligence.learningControls.paused,
          categories: {
            ...intelligence.learningControls.categories,
            ...(partial.categories ?? {}),
          },
        },
        lastCheckpointAt: new Date().toISOString(),
      };
      await persistIntel(activeUserId, nextIntel);
    },

    resetIntelligence: async () => {
      const userId = get().activeUserId || 'guest_user';
      await persistIntel(userId, createInitialIntelligenceState());
    },

    undoLastTraining: async () => {
      const { activeUserId, snapshot } = get();
      if (!activeUserId || !snapshot || snapshot.trainingSessions.length === 0) return;
      const [removed, ...restSessions] = snapshot.trainingSessions;
      const next: TasklingStateSnapshot = {
        ...snapshot,
        trainingSessions: restSessions,
        preferences: snapshot.preferences.filter((p) => p.value !== removed.instruction),
        updatedAt: new Date().toISOString(),
      };
      await persist(activeUserId, next);
    },

    presentSuggestionDecision: async (suggestionKey) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      const alreadyPending = intelligence.decisionLog.some(
        (d) => !d.rewarded && d.suggestionKey === suggestionKey
      );
      if (alreadyPending) return;
      const { intel } = decideNextAction(intelligence, {
        screen: '/taskling',
        suggestionKey,
      });
      await persistIntel(activeUserId, intel);
    },

    dismissCuriosity: async (questionId) => {
      const { activeUserId, intelligence } = get();
      if (!activeUserId) return;
      const nextIds = Array.from(
        new Set([...(intelligence.dismissedCuriosityIds ?? []), questionId])
      );
      await persistIntel(activeUserId, {
        ...intelligence,
        dismissedCuriosityIds: nextIds,
        lastCheckpointAt: new Date().toISOString(),
      });
    },
  };
});
