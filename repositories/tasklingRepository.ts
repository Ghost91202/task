import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDb, runDbTransaction } from '../database/localDb';
import type { TasklingStateSnapshot } from '../types/taskling';
import type {
  ChatMessage,
  TasklingIntelligenceState,
} from '../features/taskling/intelligence/core/intelligenceEngine';
import type { KnowledgeNode } from '../features/taskling/intelligence/memory/knowledgeGraph';
import type { DecisionLogEntry } from '../features/taskling/intelligence/learning/reinforcementLearner';

const STORAGE_PREFIX = '@7ask/taskling_v1/';
const INTEL_PREFIX = '@7ask/taskling_intel_v2/';

function storageKey(userId: string): string {
  const safe = (userId || 'guest_user').trim() || 'guest_user';
  return `${STORAGE_PREFIX}${safe}`;
}

function intelKey(userId: string): string {
  const safe = (userId || 'guest_user').trim() || 'guest_user';
  return `${INTEL_PREFIX}${safe}`;
}

export interface TasklingBackupPayload {
  version: 1;
  exportedAt: string;
  userId: string;
  snapshot: TasklingStateSnapshot;
}

export const tasklingRepository = {
  async load(userId: string): Promise<TasklingStateSnapshot | null> {
    const safeUser = (userId || 'guest_user').trim() || 'guest_user';
    try {
      const db = await getDb();
      const row = await db.getFirstAsync<{ snapshot_json: string }>(
        'SELECT snapshot_json FROM local_taskling_snapshots WHERE user_id = ?',
        [safeUser]
      );
      if (row?.snapshot_json) {
        return JSON.parse(row.snapshot_json) as TasklingStateSnapshot;
      }
    } catch {
      // Fallback gracefully if SQLite is unavailable (e.g., unit test or secondary tab)
    }

    // Legacy AsyncStorage read + idempotent SQLite backfill
    try {
      const raw = await AsyncStorage.getItem(storageKey(safeUser));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TasklingStateSnapshot;
      if (!parsed || typeof parsed !== 'object') return null;
      void this.save(safeUser, parsed);
      return parsed;
    } catch (error) {
      console.warn('[tasklingRepository.load]', error);
      return null;
    }
  },

  async save(userId: string, snapshot: TasklingStateSnapshot): Promise<void> {
    const safeUser = (userId || 'guest_user').trim() || 'guest_user';
    const json = JSON.stringify(snapshot);
    try {
      await runDbTransaction(async (tx) => {
        await tx.runAsync(
          `INSERT INTO local_taskling_snapshots (user_id, snapshot_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             snapshot_json = excluded.snapshot_json,
             updated_at = excluded.updated_at`,
          [safeUser, json, snapshot.updatedAt || new Date().toISOString()]
        );
      });
    } catch {
      // Mirror to AsyncStorage when SQLite write cannot proceed
    }
    try {
      await AsyncStorage.setItem(storageKey(safeUser), json);
    } catch (error) {
      console.warn('[tasklingRepository.save]', error);
    }
  },

  async clear(userId: string): Promise<void> {
    const safeUser = (userId || 'guest_user').trim() || 'guest_user';
    try {
      await runDbTransaction(async (tx) => {
        await tx.runAsync('DELETE FROM local_taskling_snapshots WHERE user_id = ?', [safeUser]);
        await tx.runAsync('DELETE FROM local_taskling_intel_state WHERE user_id = ?', [safeUser]);
        await tx.runAsync('DELETE FROM local_taskling_knowledge_nodes WHERE user_id = ?', [safeUser]);
        await tx.runAsync('DELETE FROM local_taskling_decisions WHERE user_id = ?', [safeUser]);
        await tx.runAsync('DELETE FROM local_taskling_chat WHERE user_id = ?', [safeUser]);
      });
    } catch {
      // Ignore if SQLite not mounted
    }
    try {
      await AsyncStorage.removeItem(storageKey(safeUser));
      await AsyncStorage.removeItem(intelKey(safeUser));
    } catch (error) {
      console.warn('[tasklingRepository.clear]', error);
    }
  },

  async loadIntelligence(userId: string): Promise<TasklingIntelligenceState | null> {
    const safeUser = (userId || 'guest_user').trim() || 'guest_user';
    try {
      const db = await getDb();
      const row = await db.getFirstAsync<{
        distributions_json: string;
        bandit_json: string;
        classifier_json: string;
        vocabulary_json: string;
        controls_json: string;
        tombstones_json: string;
        extra_json: string;
        checkpoint_at: string;
      }>('SELECT * FROM local_taskling_intel_state WHERE user_id = ?', [safeUser]);

      if (row) {
        const nodeRows = await db.getAllAsync<{
          id: string;
          node_type: KnowledgeNode['type'];
          label: string;
          value: string | null;
          source: KnowledgeNode['source'];
          importance: number;
          created_at: string;
          updated_at: string;
        }>(
          'SELECT * FROM local_taskling_knowledge_nodes WHERE user_id = ? ORDER BY importance DESC, updated_at DESC LIMIT 600',
          [safeUser]
        );
        const decisionRows = await db.getAllAsync<{
          id: string;
          suggestion_key: string | null;
          context_bucket: string;
          arm: DecisionLogEntry['arm'];
          rewarded: number;
          reward_value: number | null;
          explored: number;
          reason: string;
          created_at: string;
        }>(
          'SELECT * FROM local_taskling_decisions WHERE user_id = ? ORDER BY created_at DESC LIMIT 200',
          [safeUser]
        );
        const chatRows = await db.getAllAsync<{
          id: string;
          role: ChatMessage['role'];
          text: string;
          intent: ChatMessage['intent'] | null;
          confidence: number | null;
          can_teach: number;
          created_at: string;
        }>(
          'SELECT * FROM local_taskling_chat WHERE user_id = ? ORDER BY created_at ASC LIMIT 250',
          [safeUser]
        );

        const extra = JSON.parse(row.extra_json || '{}') as Partial<TasklingIntelligenceState>;
        return {
          version: 2,
          distributions: JSON.parse(row.distributions_json),
          bandit: JSON.parse(row.bandit_json),
          classifier: JSON.parse(row.classifier_json),
          vocabulary: JSON.parse(row.vocabulary_json),
          learningControls: JSON.parse(row.controls_json),
          knowledgeGraph: {
            nodes: nodeRows.map((n) => ({
              id: n.id,
              type: n.node_type,
              label: n.label,
              value: n.value ?? undefined,
              source: n.source,
              importance: n.importance,
              createdAt: n.created_at,
              updatedAt: n.updated_at,
            })),
            edges: extra.knowledgeGraph?.edges ?? [],
            deletedTombstones: JSON.parse(row.tombstones_json || '[]'),
          },
          decisionLog: decisionRows.map((d) => ({
            id: d.id,
            suggestionKey: d.suggestion_key ?? undefined,
            contextBucket: d.context_bucket,
            arm: d.arm,
            rewarded: d.rewarded === 1,
            rewardValue: d.reward_value ?? undefined,
            explored: d.explored === 1,
            reason: d.reason,
            timestamp: d.created_at,
          })),
          chatHistory: chatRows.map((c) => ({
            id: c.id,
            role: c.role,
            text: c.text,
            intent: c.intent ?? undefined,
            confidence: c.confidence ?? undefined,
            canTeach: c.can_teach === 1,
            timestamp: c.created_at,
          })),
          unmatchedFeedback: extra.unmatchedFeedback ?? [],
          dismissedCuriosityIds: extra.dismissedCuriosityIds ?? [],
          dialogueState: extra.dialogueState ?? {
            pendingIntent: null,
            slots: {},
            awaitingSlot: null,
            updatedAtMs: 0,
          },
          lastCheckpointAt: row.checkpoint_at,
        };
      }
    } catch {
      // Fallback to AsyncStorage migration path
    }

    try {
      const raw = await AsyncStorage.getItem(intelKey(safeUser));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as TasklingIntelligenceState;
      if (!parsed || parsed.version !== 2) return null;
      void this.saveIntelligence(safeUser, parsed);
      return parsed;
    } catch (error) {
      console.warn('[tasklingRepository.loadIntelligence]', error);
      return null;
    }
  },

  async saveIntelligence(userId: string, state: TasklingIntelligenceState): Promise<void> {
    const safeUser = (userId || 'guest_user').trim() || 'guest_user';
    try {
      await runDbTransaction(async (tx) => {
        await tx.runAsync(
          `INSERT INTO local_taskling_intel_state (
             user_id, distributions_json, bandit_json, classifier_json,
             vocabulary_json, controls_json, tombstones_json, extra_json, checkpoint_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             distributions_json = excluded.distributions_json,
             bandit_json = excluded.bandit_json,
             classifier_json = excluded.classifier_json,
             vocabulary_json = excluded.vocabulary_json,
             controls_json = excluded.controls_json,
             tombstones_json = excluded.tombstones_json,
             extra_json = excluded.extra_json,
             checkpoint_at = excluded.checkpoint_at`,
          [
            safeUser,
            JSON.stringify(state.distributions),
            JSON.stringify(state.bandit),
            JSON.stringify(state.classifier),
            JSON.stringify(state.vocabulary),
            JSON.stringify(state.learningControls),
            JSON.stringify(state.knowledgeGraph.deletedTombstones),
            JSON.stringify({
              knowledgeGraph: { edges: state.knowledgeGraph.edges },
              unmatchedFeedback: state.unmatchedFeedback ?? [],
              dismissedCuriosityIds: state.dismissedCuriosityIds ?? [],
              dialogueState: state.dialogueState,
            }),
            state.lastCheckpointAt,
          ]
        );

        await tx.runAsync('DELETE FROM local_taskling_knowledge_nodes WHERE user_id = ?', [safeUser]);
        for (const n of state.knowledgeGraph.nodes.slice(0, 600)) {
          await tx.runAsync(
            `INSERT INTO local_taskling_knowledge_nodes
             (user_id, id, node_type, label, value, source, importance, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [safeUser, n.id, n.type, n.label, n.value ?? null, n.source, n.importance, n.createdAt, n.updatedAt]
          );
        }

        await tx.runAsync('DELETE FROM local_taskling_decisions WHERE user_id = ?', [safeUser]);
        for (const d of state.decisionLog.slice(0, 200)) {
          await tx.runAsync(
            `INSERT INTO local_taskling_decisions
             (user_id, id, suggestion_key, context_bucket, arm, rewarded, reward_value, explored, reason, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              safeUser,
              d.id,
              d.suggestionKey ?? null,
              d.contextBucket,
              d.arm,
              d.rewarded ? 1 : 0,
              d.rewardValue ?? null,
              d.explored ? 1 : 0,
              d.reason,
              d.timestamp,
            ]
          );
        }

        await tx.runAsync('DELETE FROM local_taskling_chat WHERE user_id = ?', [safeUser]);
        for (const c of state.chatHistory.slice(-250)) {
          await tx.runAsync(
            `INSERT INTO local_taskling_chat
             (user_id, id, role, text, intent, confidence, can_teach, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              safeUser,
              c.id,
              c.role,
              c.text,
              c.intent ?? null,
              c.confidence ?? null,
              c.canTeach ? 1 : 0,
              c.timestamp,
            ]
          );
        }
      });
    } catch {
      // Fallback safely
    }

    try {
      await AsyncStorage.setItem(intelKey(safeUser), JSON.stringify(state));
    } catch (error) {
      console.warn('[tasklingRepository.saveIntelligence]', error);
    }
  },

  exportBackup(userId: string, snapshot: TasklingStateSnapshot): TasklingBackupPayload {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      userId,
      snapshot,
    };
  },

  validateBackup(payload: unknown, targetUserId: string): TasklingStateSnapshot | null {
    if (!payload || typeof payload !== 'object') return null;
    const candidate = payload as Partial<TasklingBackupPayload>;
    if (candidate.version !== 1 || !candidate.snapshot || typeof candidate.snapshot !== 'object') {
      return null;
    }
    const snap = candidate.snapshot as TasklingStateSnapshot;
    if (!snap.identity) return null;
    return {
      ...snap,
      identity: {
        ...snap.identity,
        userId: targetUserId,
      },
      updatedAt: new Date().toISOString(),
    };
  },
};
