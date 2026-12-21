// Project Adaptive 2.0 — Role Intelligence & Dynamic Workspace Types
// Three independent dimensions:
//   1. UserPersona (student | professional)
//   2. ProfessionalJobRole (15 professions + custom)
//   3. ExperienceMode (playful | calm | professional | minimal)
// FocusProfile remains independent.

import type { FocusProfileKind, PriorityLevel, UserPersona } from './adaptive';

export type ProfessionalJobRole =
  | 'software_developer'
  | 'ui_ux_designer'
  | 'graphic_designer'
  | 'freelancer'
  | 'entrepreneur'
  | 'product_manager'
  | 'project_manager'
  | 'marketing'
  | 'content_creator'
  | 'sales'
  | 'researcher'
  | 'consultant'
  | 'remote_worker'
  | 'general_professional'
  | 'custom_profession';

export type WorkStyle = 'deep_blocks' | 'balanced' | 'collaborative';

export type KanbanStatus =
  | 'backlog'
  | 'todo'
  | 'in_progress'
  | 'review'
  | 'done'
  | 'blocked'
  | 'cancelled';

export interface DynamicFieldDef {
  key: string;
  label: string;
  placeholder: string;
  kind: 'text' | 'multiline' | 'number' | 'select';
  options?: string[];
  required?: boolean;
}

export interface TaskTypeDefinition {
  id: string;
  label: string;
  icon: string;
  color: string;
  defaultMinutes: number;
  fields: DynamicFieldDef[];
}

export interface FocusPreset {
  id: string;
  label: string;
  minutes: number;
  breakMinutes: number;
  description: string;
  recommendedProfile: FocusProfileKind;
}

export interface QuickToolConfig {
  id: string;
  label: string;
  icon: string;
  route: string;
  tab?: string;
}

export interface ProjectTemplateConfig {
  id: string;
  name: string;
  description: string;
  defaultMilestones: string[];
  defaultTaskTitles: string[];
}

export interface RoleConfig {
  id: ProfessionalJobRole;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  recommendedFocusProfile: FocusProfileKind;
  dashboardHeadline: string;
  primaryCtaLabel: string;
  workspaceModules: string[];
  quickTools: QuickToolConfig[];
  taskTypes: TaskTypeDefinition[];
  projectTemplates: ProjectTemplateConfig[];
  focusPresets: FocusPreset[];
  feedCategories: string[];
  roomCategories: string[];
  leaderboardCategories: string[];
  statusPresets: Array<{ id: string; label: string; icon: string }>;
  tasklingNudge: {
    startWork: string;
    milestoneDone: string;
    longSessionBreak: string;
    backlogHint: string;
  };
  analyticsLabels: string[];
}

export interface SemanticVocabulary {
  persona: UserPersona;
  guestDisplayName: string;
  entitySingular: string;
  entityPlural: string;
  selectEntity: string;
  workspaceSpaceLabel: string;
  sessionLabel: string;
  goalLabel: string;
  statusActionLabel: string;
  roomHeading: string;
  roomSubtitle: string;
  journeyHeading: string;
  coachTitle: string;
  materialsTitle: string;
  recapTitle: string;
  passportTitle: string;
  journalTitle: string;
  plannerTitle: string;
  habitsTitle: string;
  consistencyTitle: string;
  recommendationTitle: string;
  chooseTaskTitle: string;
  emptyPlanTitle: string;
  offlineRoomNote: string;
  shareEmptyTitle: string;
  shareEmptyDesc: string;
}

export interface ParsedWorkTask {
  rawInput: string;
  title: string;
  taskTypeId: string;
  taskTypeLabel: string;
  priority: PriorityLevel;
  dueDate: string | null; // YYYY-MM-DD
  dueTime: string | null; // HH:mm
  estimatedMinutes: number | null;
  recurrence: 'daily' | 'weekly' | 'monthly' | null;
  ambiguous: boolean;
  ambiguityNote: string | null;
}

export interface ProfessionalTaskItem {
  horizon?: import('../utils/horizon').Schedule;
  goalId?: string | null;
  dependsOn?: string[];
  milestoneId?: string | null;
  parentTaskId?: string | null;
  id: string;
  userId: string;
  projectId: string | null;
  title: string;
  taskTypeId: string;
  kanbanStatus: KanbanStatus;
  priority: PriorityLevel;
  dueDate: string | null;
  dueTime: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  notes: string;
  customFields: Record<string, string>;
  checklist: Array<{ id: string; text: string; done: boolean }>;
  labels: string[];
  recurrence: 'daily' | 'weekly' | 'monthly' | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}
