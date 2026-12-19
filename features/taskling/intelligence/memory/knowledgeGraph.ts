/**
 * Lightweight local structured knowledge graph with forgetting tombstones.
 * Zero remote vector database or external embeddings required.
 */

export type KnowledgeNodeType = 'subject' | 'habit' | 'routine' | 'preference' | 'word' | 'command' | 'concept';

export interface KnowledgeNode {
  id: string;
  type: KnowledgeNodeType;
  label: string;
  value?: string;
  source: 'explicit' | 'inferred';
  importance: number; // 0..1
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeEdge {
  id: string;
  from: string;
  to: string;
  relation: 'prefers_duration' | 'studies_at' | 'means' | 'triggers' | 'related_to';
  weight: number;
}

export interface KnowledgeGraphState {
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  deletedTombstones: string[]; // prevents stale sync records from resurrecting forgotten knowledge
}

export function createEmptyKnowledgeGraph(): KnowledgeGraphState {
  return {
    nodes: [],
    edges: [],
    deletedTombstones: [],
  };
}

export function upsertKnowledgeNode(
  graph: KnowledgeGraphState,
  node: Omit<KnowledgeNode, 'createdAt' | 'updatedAt'> & { nowIso?: string }
): KnowledgeGraphState {
  const nowIso = node.nowIso ?? new Date().toISOString();
  const existing = graph.nodes.find((n) => n.id === node.id);
  const nextNode: KnowledgeNode = {
    id: node.id,
    type: node.type,
    label: node.label,
    value: node.value,
    source: node.source,
    importance: Math.max(0.1, Math.min(1, node.importance)),
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  const nodes = existing
    ? graph.nodes.map((n) => (n.id === node.id ? nextNode : n))
    : [nextNode, ...graph.nodes].slice(0, 300);

  // Remove tombstone only when explicitly re-added by the user
  const deletedTombstones =
    node.source === 'explicit'
      ? graph.deletedTombstones.filter((id) => id !== node.id)
      : graph.deletedTombstones;

  if (node.source === 'inferred' && graph.deletedTombstones.includes(node.id)) {
    return graph;
  }

  return { ...graph, nodes, deletedTombstones };
}

export function upsertKnowledgeEdge(
  graph: KnowledgeGraphState,
  edge: KnowledgeEdge
): KnowledgeGraphState {
  const exists = graph.edges.some((e) => e.id === edge.id);
  const edges = exists
    ? graph.edges.map((e) => (e.id === edge.id ? edge : e))
    : [edge, ...graph.edges].slice(0, 500);
  return { ...graph, edges };
}

export function forgetKnowledgeNode(
  graph: KnowledgeGraphState,
  nodeId: string
): KnowledgeGraphState {
  return {
    nodes: graph.nodes.filter((n) => n.id !== nodeId),
    edges: graph.edges.filter((e) => e.from !== nodeId && e.to !== nodeId),
    deletedTombstones: Array.from(new Set([...graph.deletedTombstones, nodeId])).slice(-500),
  };
}

export function searchKnowledgeGraph(
  graph: KnowledgeGraphState,
  query: string,
  limit = 6
): KnowledgeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return graph.nodes
    .filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        (n.value ?? '').toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q)
    )
    .sort((a, b) => b.importance - a.importance)
    .slice(0, limit);
}

export function mergeWithTombstones<T extends { id: string }>(
  items: T[],
  tombstones: string[]
): T[] {
  const blocked = new Set(tombstones);
  return items.filter((item) => !blocked.has(item.id));
}
