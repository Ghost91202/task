// Project Horizon 1.0 — Offline-First Multi-Horizon Repository
// Single canonical store for HorizonObjectives, HorizonTasks, and ScheduledFocusBlocks.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  HorizonObjective,
  HorizonTask,
  ScheduledFocusBlock,
} from '../types/horizon';

export interface HorizonStoreData {
  objectives: HorizonObjective[];
  tasks: HorizonTask[];
  blocks: ScheduledFocusBlock[];
  weekStartDay: 0 | 1; // 0=Sunday, 1=Monday
  dailyCapacityMinutes: number;
}

const defaultHorizonData = (): HorizonStoreData => ({
  objectives: [],
  tasks: [],
  blocks: [],
  weekStartDay: 1,
  dailyCapacityMinutes: 240,
});

const keyFor = (userId: string) => `horizon_planner:v1:${userId || 'guest_user'}`;

export async function loadHorizonData(userId: string): Promise<HorizonStoreData> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return defaultHorizonData();
    const parsed = JSON.parse(raw) as Partial<HorizonStoreData>;
    return {
      ...defaultHorizonData(),
      ...parsed,
    };
  } catch {
    return defaultHorizonData();
  }
}

export async function saveHorizonData(userId: string, data: HorizonStoreData): Promise<void> {
  await AsyncStorage.setItem(keyFor(userId), JSON.stringify(data));
}

export async function updateHorizonData(
  userId: string,
  updater: (current: HorizonStoreData) => HorizonStoreData
): Promise<HorizonStoreData> {
  const cur = await loadHorizonData(userId);
  const next = updater(cur);
  await saveHorizonData(userId, next);
  return next;
}

export async function upsertHorizonObjective(
  userId: string,
  objective: HorizonObjective
): Promise<HorizonStoreData> {
  return updateHorizonData(userId, (cur) => ({
    ...cur,
    objectives: [objective, ...cur.objectives.filter((o) => o.id !== objective.id)],
  }));
}

export async function upsertHorizonTask(
  userId: string,
  task: HorizonTask,
  generatedBlocks?: ScheduledFocusBlock[]
): Promise<HorizonStoreData> {
  return updateHorizonData(userId, (cur) => {
    const otherBlocks = generatedBlocks
      ? cur.blocks.filter((b) => b.taskId !== task.id || b.locked || b.completed)
      : cur.blocks;
    const mergedBlocks = generatedBlocks
      ? [...otherBlocks, ...generatedBlocks]
      : cur.blocks;
    return {
      ...cur,
      tasks: [task, ...cur.tasks.filter((t) => t.id !== task.id)],
      blocks: mergedBlocks,
    };
  });
}

export async function toggleHorizonTaskComplete(
  userId: string,
  taskId: string
): Promise<HorizonStoreData> {
  const nowIso = new Date().toISOString();
  return updateHorizonData(userId, (cur) => ({
    ...cur,
    tasks: cur.tasks.map((t) =>
      t.id === taskId ? { ...t, completed: !t.completed, updatedAt: nowIso } : t
    ),
  }));
}

export async function updateHorizonBlock(
  userId: string,
  blockId: string,
  patch: Partial<ScheduledFocusBlock>
): Promise<HorizonStoreData> {
  const nowIso = new Date().toISOString();
  return updateHorizonData(userId, (cur) => ({
    ...cur,
    blocks: cur.blocks.map((b) =>
      b.id === blockId ? { ...b, ...patch, updatedAt: nowIso } : b
    ),
  }));
}

export async function clearHorizonData(userId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(userId));
}
