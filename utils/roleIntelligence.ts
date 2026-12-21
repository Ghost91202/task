// Project Adaptive 2.0 — Centralized Role Intelligence Engine
// Single typed registry controlling dashboard composition, workspace modules,
// task types + conditional custom fields, project templates, focus presets,
// vocabulary, coworking categories, leaderboards, and local NL task parsing.

import type { PriorityLevel, UserPersona } from '../types/adaptive';
import type {
  DynamicFieldDef,
  KanbanStatus,
  ParsedWorkTask,
  ProfessionalJobRole,
  ProfessionalTaskItem,
  RoleConfig,
  SemanticVocabulary,
  TaskTypeDefinition,
} from '../types/roleIntelligence';

// ─── Canonical Kanban Workflow ────────────────────────────────────────────────
export const KANBAN_COLUMNS: Array<{ id: KanbanStatus; label: string; color: string }> = [
  { id: 'backlog', label: 'Backlog', color: '#8A94A6' },
  { id: 'todo', label: 'To Do', color: '#5B8DEF' },
  { id: 'in_progress', label: 'In Progress', color: '#E0A458' },
  { id: 'review', label: 'Review', color: '#9C7AE5' },
  { id: 'done', label: 'Done', color: '#4CAF93' },
];

export const EXTRA_TASK_STATUSES: Array<{ id: KanbanStatus; label: string }> = [
  { id: 'blocked', label: 'Blocked' },
  { id: 'cancelled', label: 'Cancelled' },
];

// ─── Developer Task Types (with conditional fields per type!) ─────────────────
const DEV_COMMON_FIELDS: DynamicFieldDef[] = [
  { key: 'repo', label: 'Repository', placeholder: 'e.g. org/api-service', kind: 'text' },
  { key: 'sprint', label: 'Sprint', placeholder: 'e.g. Sprint 14', kind: 'text' },
  { key: 'branch', label: 'Branch / PR', placeholder: 'e.g. feat/auth-refresh', kind: 'text' },
  { key: 'storyPoints', label: 'Story points', placeholder: '1, 2, 3, 5, 8', kind: 'number' },
];

export const DEVELOPER_TASK_TYPES: TaskTypeDefinition[] = [
  {
    id: 'feature',
    label: 'Feature',
    icon: 'sparkles-outline',
    color: '#5B8DEF',
    defaultMinutes: 90,
    fields: [
      ...DEV_COMMON_FIELDS,
      { key: 'acceptanceCriteria', label: 'Acceptance criteria', placeholder: 'What defines done?', kind: 'multiline' },
    ],
  },
  {
    id: 'bug',
    label: 'Bug',
    icon: 'bug-outline',
    color: '#E05F5F',
    defaultMinutes: 50,
    fields: [
      ...DEV_COMMON_FIELDS,
      { key: 'severity', label: 'Severity', placeholder: 'low / medium / high / critical', kind: 'select', options: ['low', 'medium', 'high', 'critical'] },
      { key: 'reproSteps', label: 'Reproduction steps', placeholder: '1. Open... 2. Tap...', kind: 'multiline' },
      { key: 'expected', label: 'Expected behavior', placeholder: 'What should happen?', kind: 'text' },
      { key: 'actual', label: 'Actual behavior', placeholder: 'What happens instead?', kind: 'text' },
    ],
  },
  {
    id: 'refactor',
    label: 'Refactor',
    icon: 'git-compare-outline',
    color: '#8E7CE6',
    defaultMinutes: 60,
    fields: [...DEV_COMMON_FIELDS],
  },
  {
    id: 'code_review',
    label: 'Code Review',
    icon: 'eye-outline',
    color: '#4CAF93',
    defaultMinutes: 25,
    fields: [
      { key: 'prRef', label: 'Pull request ref', placeholder: 'PR #128', kind: 'text' },
      { key: 'repo', label: 'Repository', placeholder: 'org/repo', kind: 'text' },
    ],
  },
  {
    id: 'tech_debt',
    label: 'Tech Debt',
    icon: 'construct-outline',
    color: '#C98A5B',
    defaultMinutes: 60,
    fields: [...DEV_COMMON_FIELDS],
  },
  {
    id: 'research',
    label: 'Research',
    icon: 'search-outline',
    color: '#5E9CA0',
    defaultMinutes: 45,
    fields: [{ key: 'issueRef', label: 'Issue / RFC ref', placeholder: 'RFC-12', kind: 'text' }],
  },
  {
    id: 'documentation',
    label: 'Documentation',
    icon: 'document-text-outline',
    color: '#7A8C99',
    defaultMinutes: 30,
    fields: [{ key: 'docLink', label: 'Doc / page reference', placeholder: 'docs/api.md', kind: 'text' }],
  },
  {
    id: 'testing',
    label: 'Testing',
    icon: 'checkmark-done-outline',
    color: '#52B788',
    defaultMinutes: 45,
    fields: [{ key: 'environment', label: 'Environment', placeholder: 'staging / local / prod', kind: 'text' }],
  },
  {
    id: 'deployment',
    label: 'Deployment',
    icon: 'rocket-outline',
    color: '#E07A5F',
    defaultMinutes: 40,
    fields: [{ key: 'environment', label: 'Target environment', placeholder: 'production', kind: 'text' }],
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    icon: 'build-outline',
    color: '#6C8EAD',
    defaultMinutes: 30,
    fields: [{ key: 'repo', label: 'Service / Repo', placeholder: 'e.g. billing-worker', kind: 'text' }],
  },
];

export const DESIGNER_TASK_TYPES: TaskTypeDefinition[] = [
  {
    id: 'ui_design',
    label: 'UI Design',
    icon: 'color-palette-outline',
    color: '#9C7AE5',
    defaultMinutes: 60,
    fields: [
      { key: 'figmaLink', label: 'Figma / file link', placeholder: 'https://figma.com/...', kind: 'text' },
      { key: 'deliverable', label: 'Deliverable', placeholder: 'e.g. Checkout screens v2', kind: 'text' },
    ],
  },
  {
    id: 'ux_research',
    label: 'UX Research',
    icon: 'people-outline',
    color: '#5E9CA0',
    defaultMinutes: 45,
    fields: [{ key: 'designBrief', label: 'Research brief', placeholder: 'Key questions to answer', kind: 'multiline' }],
  },
  {
    id: 'wireframe',
    label: 'Wireframe',
    icon: 'grid-outline',
    color: '#5B8DEF',
    defaultMinutes: 45,
    fields: [{ key: 'designReference', label: 'Reference', placeholder: 'Flow or inspiration link', kind: 'text' }],
  },
  {
    id: 'prototype',
    label: 'Prototype',
    icon: 'layers-outline',
    color: '#E0A458',
    defaultMinutes: 90,
    fields: [{ key: 'figmaLink', label: 'Prototype link', placeholder: 'https://...', kind: 'text' }],
  },
  {
    id: 'design_review',
    label: 'Design Review',
    icon: 'eye-outline',
    color: '#4CAF93',
    defaultMinutes: 30,
    fields: [{ key: 'feedback', label: 'Feedback notes', placeholder: 'Summary of review notes', kind: 'multiline' }],
  },
  {
    id: 'design_system',
    label: 'Design System',
    icon: 'albums-outline',
    color: '#6C8EAD',
    defaultMinutes: 60,
    fields: [{ key: 'deliverable', label: 'Component / token', placeholder: 'Button / spacing tokens', kind: 'text' }],
  },
  {
    id: 'client_revision',
    label: 'Client Revision',
    icon: 'refresh-outline',
    color: '#E07A5F',
    defaultMinutes: 45,
    fields: [
      { key: 'feedback', label: 'Client feedback', placeholder: 'Requested changes', kind: 'multiline' },
      { key: 'reviewDeadline', label: 'Review deadline', placeholder: 'YYYY-MM-DD', kind: 'text' },
    ],
  },
];

export const FREELANCER_TASK_TYPES: TaskTypeDefinition[] = [
  {
    id: 'client_deliverable',
    label: 'Client Deliverable',
    icon: 'briefcase-outline',
    color: '#4CAF93',
    defaultMinutes: 60,
    fields: [
      { key: 'client', label: 'Client', placeholder: 'Client name', kind: 'text' },
      { key: 'billable', label: 'Billable', placeholder: 'yes / no', kind: 'select', options: ['yes', 'no'] },
      { key: 'hourlyRate', label: 'Hourly rate', placeholder: 'e.g. 75', kind: 'number' },
    ],
  },
  {
    id: 'proposal',
    label: 'Proposal',
    icon: 'document-outline',
    color: '#5B8DEF',
    defaultMinutes: 45,
    fields: [{ key: 'client', label: 'Prospect / Client', placeholder: 'Name', kind: 'text' }],
  },
  {
    id: 'revision',
    label: 'Revision',
    icon: 'refresh-outline',
    color: '#E0A458',
    defaultMinutes: 30,
    fields: [{ key: 'client', label: 'Client', placeholder: 'Client name', kind: 'text' }],
  },
  {
    id: 'consultation',
    label: 'Consultation',
    icon: 'call-outline',
    color: '#9C7AE5',
    defaultMinutes: 30,
    fields: [{ key: 'client', label: 'Client', placeholder: 'Client name', kind: 'text' }],
  },
  {
    id: 'administration',
    label: 'Admin',
    icon: 'receipt-outline',
    color: '#7A8C99',
    defaultMinutes: 25,
    fields: [{ key: 'notes', label: 'Admin category', placeholder: 'Invoicing, contracts...', kind: 'text' }],
  },
];

export const ENTREPRENEUR_TASK_TYPES: TaskTypeDefinition[] = [
  { id: 'product', label: 'Product', icon: 'cube-outline', color: '#5B8DEF', defaultMinutes: 60, fields: [{ key: 'objective', label: 'Business objective', placeholder: 'Target outcome', kind: 'text' }] },
  { id: 'strategy', label: 'Strategy', icon: 'compass-outline', color: '#9C7AE5', defaultMinutes: 60, fields: [{ key: 'impact', label: 'Expected impact', placeholder: 'High / Medium', kind: 'text' }] },
  { id: 'growth', label: 'Growth', icon: 'trending-up-outline', color: '#4CAF93', defaultMinutes: 45, fields: [{ key: 'kpi', label: 'KPI', placeholder: 'e.g. Activation +10%', kind: 'text' }] },
  { id: 'operations', label: 'Operations', icon: 'settings-outline', color: '#7A8C99', defaultMinutes: 45, fields: [{ key: 'milestone', label: 'Milestone', placeholder: 'Q1 launch', kind: 'text' }] },
  { id: 'customer_research', label: 'Customer Research', icon: 'chatbubbles-outline', color: '#E0A458', defaultMinutes: 45, fields: [{ key: 'successCriteria', label: 'Success criteria', placeholder: '5 interviews completed', kind: 'text' }] },
  { id: 'experiment', label: 'Experiment', icon: 'flask-outline', color: '#E07A5F', defaultMinutes: 60, fields: [{ key: 'kpi', label: 'Metric to watch', placeholder: 'Conversion rate', kind: 'text' }] },
];

export const MARKETING_TASK_TYPES: TaskTypeDefinition[] = [
  { id: 'campaign', label: 'Campaign', icon: 'megaphone-outline', color: '#E07A5F', defaultMinutes: 60, fields: [{ key: 'channel', label: 'Channel', placeholder: 'Email / Social / Paid', kind: 'text' }, { key: 'kpi', label: 'KPI', placeholder: 'CTR / Leads', kind: 'text' }] },
  { id: 'content', label: 'Content', icon: 'create-outline', color: '#5B8DEF', defaultMinutes: 45, fields: [{ key: 'audience', label: 'Target audience', placeholder: 'Founders, students...', kind: 'text' }] },
  { id: 'seo', label: 'SEO', icon: 'search-outline', color: '#4CAF93', defaultMinutes: 45, fields: [{ key: 'campaign', label: 'Cluster / keyword', placeholder: 'Focus keyword', kind: 'text' }] },
  { id: 'analytics', label: 'Analytics', icon: 'bar-chart-outline', color: '#9C7AE5', defaultMinutes: 40, fields: [{ key: 'kpi', label: 'Metric', placeholder: 'CAC, ROAS, retention', kind: 'text' }] },
];

export const CREATOR_TASK_TYPES: TaskTypeDefinition[] = [
  { id: 'idea', label: 'Idea', icon: 'bulb-outline', color: '#E0A458', defaultMinutes: 20, fields: [{ key: 'platform', label: 'Platform', placeholder: 'YouTube / X / Newsletter', kind: 'text' }] },
  { id: 'script', label: 'Script', icon: 'document-text-outline', color: '#5B8DEF', defaultMinutes: 60, fields: [{ key: 'format', label: 'Format', placeholder: 'Long-form / Short / Thread', kind: 'text' }] },
  { id: 'recording', label: 'Recording', icon: 'videocam-outline', color: '#E05F5F', defaultMinutes: 60, fields: [{ key: 'platform', label: 'Platform', placeholder: 'YouTube / Podcast', kind: 'text' }] },
  { id: 'editing', label: 'Editing', icon: 'cut-outline', color: '#9C7AE5', defaultMinutes: 90, fields: [{ key: 'assetLinks', label: 'Asset links', placeholder: 'Drive / Dropbox URL', kind: 'text' }] },
  { id: 'thumbnail', label: 'Thumbnail', icon: 'image-outline', color: '#4CAF93', defaultMinutes: 30, fields: [{ key: 'assetLinks', label: 'Design link', placeholder: 'Figma / Canva link', kind: 'text' }] },
  { id: 'publishing', label: 'Publishing', icon: 'send-outline', color: '#52B788', defaultMinutes: 25, fields: [{ key: 'publishDate', label: 'Publish date', placeholder: 'YYYY-MM-DD', kind: 'text' }] },
];

export const GENERAL_TASK_TYPES: TaskTypeDefinition[] = [
  { id: 'task', label: 'Task', icon: 'checkbox-outline', color: '#5B8DEF', defaultMinutes: 45, fields: [] },
  { id: 'deliverable', label: 'Deliverable', icon: 'flag-outline', color: '#4CAF93', defaultMinutes: 60, fields: [{ key: 'milestone', label: 'Milestone', placeholder: 'Target milestone', kind: 'text' }] },
  { id: 'meeting_prep', label: 'Meeting Prep', icon: 'people-outline', color: '#9C7AE5', defaultMinutes: 25, fields: [{ key: 'agenda', label: 'Agenda', placeholder: 'Talking points', kind: 'multiline' }] },
  { id: 'follow_up', label: 'Follow-up', icon: 'mail-outline', color: '#E0A458', defaultMinutes: 20, fields: [] },
  { id: 'research', label: 'Research', icon: 'search-outline', color: '#5E9CA0', defaultMinutes: 45, fields: [] },
];

const SHARED_STATUS_PRESETS = [
  { id: 'deep_work', label: 'Deep working', icon: 'flash-outline' },
  { id: 'available', label: 'Available', icon: 'checkmark-circle-outline' },
  { id: 'in_meeting', label: 'In a meeting', icon: 'people-outline' },
  { id: 'taking_break', label: 'Taking a break', icon: 'cafe-outline' },
  { id: 'learning', label: 'Learning', icon: 'book-outline' },
  { id: 'offline', label: 'Offline', icon: 'moon-outline' },
];

const SHARED_ROOM_CATEGORIES = [
  'Software development',
  'Coding & debugging',
  'Design studio',
  'Freelance work',
  'Startup building',
  'Writing & research',
  'Content creation',
  'General deep work',
  'Silent coworking',
  'Interview preparation',
];

const SHARED_LEADERBOARD_CATEGORIES = [
  'Focus consistency',
  'Personal goal completion',
  'Distraction-free sessions',
  'Deep work consistency',
  'Weekly improvement',
  'Completed challenges',
  'Sustainable focus habits',
];

// ─── Full 15-Role Registry ────────────────────────────────────────────────────
function makeRole(overrides: Partial<RoleConfig> & Pick<RoleConfig, 'id' | 'label' | 'shortLabel' | 'description' | 'icon'>): RoleConfig {
  return {
    recommendedFocusProfile: 'work',
    dashboardHeadline: 'What is the most valuable thing I can accomplish next?',
    primaryCtaLabel: 'Start focus block',
    workspaceModules: ['overview', 'board', 'milestones', 'notes', 'time_logs'],
    quickTools: [
      { id: 'new_task', label: 'New task', icon: 'add-circle-outline', route: '/adaptive/professional?tab=board' },
      { id: 'board', label: 'Task board', icon: 'grid-outline', route: '/adaptive/professional?tab=board' },
      { id: 'projects', label: 'Projects', icon: 'folder-outline', route: '/adaptive/professional?tab=projects' },
      { id: 'time', label: 'Time logs', icon: 'time-outline', route: '/adaptive/professional?tab=time' },
      { id: 'review', label: 'Weekly review', icon: 'bar-chart-outline', route: '/adaptive/professional?tab=review' },
      { id: 'shutdown', label: 'Shutdown', icon: 'moon-outline', route: '/adaptive/shutdown' },
    ],
    taskTypes: GENERAL_TASK_TYPES,
    projectTemplates: [
      {
        id: 'general_project',
        name: 'General Work Project',
        description: 'Structured plan with milestones and deliverables.',
        defaultMilestones: ['Kickoff', 'Execution', 'Review & Wrap-up'],
        defaultTaskTitles: ['Define scope', 'Complete primary deliverable', 'Share summary update'],
      },
    ],
    focusPresets: [
      { id: 'quick_review', label: 'Quick review', minutes: 25, breakMinutes: 5, description: 'Clear inbox items or short reviews.', recommendedProfile: 'work' },
      { id: 'deep_block', label: 'Deep work', minutes: 50, breakMinutes: 10, description: 'Uninterrupted progress on #1 outcome.', recommendedProfile: 'deep_work' },
      { id: 'flow_90', label: 'Flow session', minutes: 90, breakMinutes: 15, description: 'Extended block for complex work.', recommendedProfile: 'deep_work' },
    ],
    feedCategories: ['For You', 'Following', 'My Profession', 'Focus Updates', 'Projects', 'Discussions', 'Achievements'],
    roomCategories: SHARED_ROOM_CATEGORIES,
    leaderboardCategories: SHARED_LEADERBOARD_CATEGORIES,
    statusPresets: SHARED_STATUS_PRESETS,
    tasklingNudge: {
      startWork: 'Ready to lock in your top outcome?',
      milestoneDone: 'Milestone shipped — clean execution.',
      longSessionBreak: 'Long focus block complete. Take a short reset.',
      backlogHint: 'Trim your queue to your Big 3 for clarity.',
    },
    analyticsLabels: ['Deep work time', 'Big 3 completion', 'Focus consistency', 'Project allocation'],
    ...overrides,
  };
}

export const ROLE_REGISTRY: Record<ProfessionalJobRole, RoleConfig> = {
  software_developer: makeRole({
    id: 'software_developer',
    label: 'Software Developer',
    shortLabel: 'Developer',
    description: 'Deep coding blocks, sprints, bug tracking, PR reviews & technical debt.',
    icon: 'code-slash-outline',
    recommendedFocusProfile: 'deep_work',
    primaryCtaLabel: 'Start coding block',
    workspaceModules: ['overview', 'sprint', 'board', 'bugs', 'reviews', 'tech_debt', 'milestones', 'notes', 'time_logs'],
    quickTools: [
      { id: 'new_task', label: 'New task', icon: 'add-circle-outline', route: '/adaptive/professional?tab=board' },
      { id: 'sprint', label: 'Sprint board', icon: 'albums-outline', route: '/adaptive/professional?tab=board' },
      { id: 'bugs', label: 'Bug tracker', icon: 'bug-outline', route: '/adaptive/professional?tab=board' },
      { id: 'reviews', label: 'Code review', icon: 'eye-outline', route: '/adaptive/professional?tab=board' },
      { id: 'projects', label: 'Projects', icon: 'folder-outline', route: '/adaptive/professional?tab=projects' },
      { id: 'time', label: 'Time logs', icon: 'time-outline', route: '/adaptive/professional?tab=time' },
    ],
    taskTypes: DEVELOPER_TASK_TYPES,
    projectTemplates: [
      { id: 'mobile_app', name: 'Mobile Application', description: 'Features, releases, bugs, and QA.', defaultMilestones: ['MVP', 'Beta Testing', 'Store Release'], defaultTaskTitles: ['Set up navigation', 'Build core workflow', 'Write regression tests'] },
      { id: 'web_app', name: 'Web Application', description: 'Frontend, API integration, and deploy.', defaultMilestones: ['Prototype', 'Core Views', 'Production Deploy'], defaultTaskTitles: ['Build layout shell', 'Connect API endpoints', 'Audit accessibility'] },
      { id: 'backend_api', name: 'Backend API', description: 'Endpoints, schema, security, load tests.', defaultMilestones: ['Schema Design', 'Core Routes', 'Hardening'], defaultTaskTitles: ['Design DB migrations', 'Implement auth guards', 'Write endpoint tests'] },
      { id: 'open_source', name: 'Open-Source Project', description: 'Issues, PRs, docs, and releases.', defaultMilestones: ['v0.1 Public', 'Docs & Examples'], defaultTaskTitles: ['Triage open issues', 'Update README'] },
      { id: 'portfolio', name: 'Personal Portfolio', description: 'Showcase projects and case studies.', defaultMilestones: ['Content', 'Launch'], defaultTaskTitles: ['Draft case studies', 'Deploy site'] },
      { id: 'interview_prep', name: 'Interview Preparation', description: 'DSA, system design & mock rounds.', defaultMilestones: ['Foundations', 'Mock Rounds'], defaultTaskTitles: ['Practice core patterns', 'Review system design notes'] },
      { id: 'saas', name: 'SaaS Product', description: 'Ship, onboard, measure, iterate.', defaultMilestones: ['MVP', 'First Users', 'Billing'], defaultTaskTitles: ['Ship core value loop', 'Add onboarding flow'] },
    ],
    focusPresets: [
      { id: 'code_review', label: 'Code review', minutes: 25, breakMinutes: 5, description: 'Focused PR & diff review.', recommendedProfile: 'work' },
      { id: 'debugging', label: 'Debugging', minutes: 50, breakMinutes: 10, description: 'Isolate & fix tricky bugs.', recommendedProfile: 'deep_work' },
      { id: 'feature_dev', label: 'Feature dev', minutes: 90, breakMinutes: 15, description: 'Uninterrupted implementation block.', recommendedProfile: 'deep_work' },
      { id: 'architecture', label: 'Architecture', minutes: 120, breakMinutes: 20, description: 'Deep system design session.', recommendedProfile: 'deep_work' },
    ],
    statusPresets: [
      { id: 'coding', label: 'Coding', icon: 'code-slash-outline' },
      { id: 'debugging', label: 'Debugging', icon: 'bug-outline' },
      ...SHARED_STATUS_PRESETS,
    ],
    tasklingNudge: {
      startWork: 'Ready to tackle your top engineering task?',
      milestoneDone: 'Build milestone complete!',
      longSessionBreak: 'Long coding session — stretch your eyes for 5 min.',
      backlogHint: 'Pick one bug or feature for today’s deep block.',
    },
    analyticsLabels: ['Development time', 'Debugging time', 'Code review time', 'Sprint completion'],
  }),
  ui_ux_designer: makeRole({
    id: 'ui_ux_designer',
    label: 'UI/UX Designer',
    shortLabel: 'UI/UX',
    description: 'Creative briefs, wireframes, prototypes, design reviews & deliverables.',
    icon: 'color-palette-outline',
    recommendedFocusProfile: 'deep_work',
    primaryCtaLabel: 'Start design session',
    workspaceModules: ['overview', 'briefs', 'pipeline', 'feedback', 'deliverables', 'resources'],
    quickTools: [
      { id: 'new_task', label: 'New task', icon: 'add-circle-outline', route: '/adaptive/professional?tab=board' },
      { id: 'briefs', label: 'Briefs', icon: 'document-text-outline', route: '/adaptive/professional?tab=projects' },
      { id: 'board', label: 'Design board', icon: 'color-palette-outline', route: '/adaptive/professional?tab=board' },
      { id: 'feedback', label: 'Feedback', icon: 'chatbox-ellipses-outline', route: '/adaptive/professional?tab=board' },
      { id: 'time', label: 'Time logs', icon: 'time-outline', route: '/adaptive/professional?tab=time' },
      { id: 'review', label: 'Weekly review', icon: 'bar-chart-outline', route: '/adaptive/professional?tab=review' },
    ],
    taskTypes: DESIGNER_TASK_TYPES,
    focusPresets: [
      { id: 'exploration', label: 'Exploration', minutes: 45, breakMinutes: 10, description: 'Moodboards & layout exploration.', recommendedProfile: 'deep_work' },
      { id: 'creative', label: 'Creative session', minutes: 60, breakMinutes: 10, description: 'Focused UI & visual craft.', recommendedProfile: 'deep_work' },
      { id: 'prototype', label: 'Prototype', minutes: 90, breakMinutes: 15, description: 'Interactive flow prototyping.', recommendedProfile: 'deep_work' },
    ],
    statusPresets: [{ id: 'designing', label: 'Designing', icon: 'color-palette-outline' }, ...SHARED_STATUS_PRESETS],
    analyticsLabels: ['Creative focus time', 'Project allocation', 'Deliverables completed', 'Revision time'],
  }),
  graphic_designer: makeRole({
    id: 'graphic_designer',
    label: 'Graphic Designer',
    shortLabel: 'Graphic',
    description: 'Visual identity, brand assets, client revisions & creative deliverables.',
    icon: 'brush-outline',
    recommendedFocusProfile: 'deep_work',
    primaryCtaLabel: 'Start creative block',
    taskTypes: DESIGNER_TASK_TYPES,
    statusPresets: [{ id: 'designing', label: 'Designing', icon: 'brush-outline' }, ...SHARED_STATUS_PRESETS],
  }),
  freelancer: makeRole({
    id: 'freelancer',
    label: 'Freelancer',
    shortLabel: 'Freelancer',
    description: 'Clients, deliverables, billable time tracking, timesheets & CSV export.',
    icon: 'receipt-outline',
    recommendedFocusProfile: 'work',
    primaryCtaLabel: 'Start billable block',
    workspaceModules: ['overview', 'clients', 'projects', 'deliverables', 'time_logs', 'exports'],
    quickTools: [
      { id: 'new_task', label: 'New task', icon: 'add-circle-outline', route: '/adaptive/professional?tab=board' },
      { id: 'clients', label: 'Clients', icon: 'people-outline', route: '/adaptive/professional?tab=projects' },
      { id: 'time', label: 'Billable time', icon: 'time-outline', route: '/adaptive/professional?tab=time' },
      { id: 'export', label: 'Timesheets', icon: 'download-outline', route: '/adaptive/professional?tab=time' },
      { id: 'review', label: 'Weekly review', icon: 'bar-chart-outline', route: '/adaptive/professional?tab=review' },
      { id: 'shutdown', label: 'Shutdown', icon: 'moon-outline', route: '/adaptive/shutdown' },
    ],
    taskTypes: FREELANCER_TASK_TYPES,
    analyticsLabels: ['Billable time', 'Non-billable time', 'Client allocation', 'Estimated earnings'],
  }),
  entrepreneur: makeRole({
    id: 'entrepreneur',
    label: 'Entrepreneur / Founder',
    shortLabel: 'Founder',
    description: 'Business objectives, product roadmap, growth experiments & strategy.',
    icon: 'rocket-outline',
    recommendedFocusProfile: 'deep_work',
    primaryCtaLabel: 'Start strategy block',
    taskTypes: ENTREPRENEUR_TASK_TYPES,
  }),
  product_manager: makeRole({
    id: 'product_manager',
    label: 'Product Manager',
    shortLabel: 'PM',
    description: 'Roadmaps, specs, stakeholder alignment & outcome tracking.',
    icon: 'layers-outline',
    taskTypes: ENTREPRENEUR_TASK_TYPES,
  }),
  project_manager: makeRole({
    id: 'project_manager',
    label: 'Project Manager',
    shortLabel: 'Proj Mgr',
    description: 'Milestones, dependencies, timelines & team deliverables.',
    icon: 'calendar-outline',
    taskTypes: GENERAL_TASK_TYPES,
  }),
  marketing: makeRole({
    id: 'marketing',
    label: 'Marketing Professional',
    shortLabel: 'Marketing',
    description: 'Campaigns, channels, SEO, analytics & publishing schedules.',
    icon: 'megaphone-outline',
    taskTypes: MARKETING_TASK_TYPES,
  }),
  content_creator: makeRole({
    id: 'content_creator',
    label: 'Content Creator',
    shortLabel: 'Creator',
    description: 'Idea → Script → Recording → Editing → Scheduled → Published.',
    icon: 'videocam-outline',
    recommendedFocusProfile: 'deep_work',
    primaryCtaLabel: 'Start creation block',
    taskTypes: CREATOR_TASK_TYPES,
  }),
  sales: makeRole({
    id: 'sales',
    label: 'Sales Professional',
    shortLabel: 'Sales',
    description: 'Pipeline follow-ups, proposals, outreach blocks & targets.',
    icon: 'trending-up-outline',
    taskTypes: FREELANCER_TASK_TYPES,
  }),
  researcher: makeRole({
    id: 'researcher',
    label: 'Researcher',
    shortLabel: 'Research',
    description: 'Literature review, analysis, writing blocks & citations.',
    icon: 'flask-outline',
    recommendedFocusProfile: 'deep_work',
    taskTypes: GENERAL_TASK_TYPES,
  }),
  consultant: makeRole({
    id: 'consultant',
    label: 'Consultant',
    shortLabel: 'Consultant',
    description: 'Client engagements, deliverables, workshops & billable logs.',
    icon: 'briefcase-outline',
    taskTypes: FREELANCER_TASK_TYPES,
  }),
  remote_worker: makeRole({
    id: 'remote_worker',
    label: 'Remote Worker',
    shortLabel: 'Remote',
    description: 'Async deep work, clear work-life boundaries & After Hours Shield.',
    icon: 'home-outline',
    recommendedFocusProfile: 'after_hours',
  }),
  general_professional: makeRole({
    id: 'general_professional',
    label: 'General Professional',
    shortLabel: 'General',
    description: 'Balanced Big 3, projects, task board, time logs & weekly reviews.',
    icon: 'person-outline',
  }),
  custom_profession: makeRole({
    id: 'custom_profession',
    label: 'Custom Profession',
    shortLabel: 'Custom',
    description: 'Define your own job title, workflow modules & custom task fields.',
    icon: 'options-outline',
  }),
};

export const PROFESSIONAL_ROLE_LIST: RoleConfig[] = Object.values(ROLE_REGISTRY);

export function getRoleConfig(role: ProfessionalJobRole): RoleConfig {
  return ROLE_REGISTRY[role] ?? ROLE_REGISTRY.general_professional;
}

// ─── Semantic Vocabulary Registry ─────────────────────────────────────────────
export function getVocabulary(persona: UserPersona, role?: ProfessionalJobRole): SemanticVocabulary {
  if (persona === 'student') {
    return {
      persona: 'student',
      guestDisplayName: 'Guest Scholar',
      entitySingular: 'Subject',
      entityPlural: 'Subjects',
      selectEntity: 'Select subject',
      workspaceSpaceLabel: 'Study Space',
      sessionLabel: 'Study session',
      goalLabel: 'Study goal',
      statusActionLabel: '+ Set study status',
      roomHeading: 'Study Together',
      roomSubtitle: 'Study quietly alongside friends or labeled Bot co-study desks.',
      journeyHeading: 'Study journey',
      coachTitle: 'Study Coach',
      materialsTitle: 'Study materials',
      recapTitle: 'Weekly study recap',
      passportTitle: 'Study passport',
      journalTitle: 'Study journal',
      plannerTitle: 'Study planner',
      habitsTitle: 'Daily study habits',
      consistencyTitle: '30-Day Study Consistency',
      recommendationTitle: 'Study recommendation',
      chooseTaskTitle: 'Choose a study task',
      emptyPlanTitle: 'No Study Plans Yet',
      offlineRoomNote: 'You appear offline. Reconnect to join or sync shared study rooms; your solo timer works offline.',
      shareEmptyTitle: 'Sign In to Share Study Updates',
      shareEmptyDesc: 'Your published thoughts, study reflections, and verified achievements appear here.',
    };
  }

  const roleCfg = getRoleConfig(role ?? 'general_professional');
  return {
    persona: 'professional',
    guestDisplayName: roleCfg.shortLabel === 'General' ? 'Guest Professional' : `${roleCfg.shortLabel} Guest`,
    entitySingular: 'Project',
    entityPlural: 'Projects',
    selectEntity: 'Select project',
    workspaceSpaceLabel: 'Workspace Environment',
    sessionLabel: 'Focus session',
    goalLabel: 'Deep work goal',
    statusActionLabel: '+ Set focus status',
    roomHeading: 'Focus Together',
    roomSubtitle: 'Work quietly in coworking spaces alongside peers or labeled Bot desks.',
    journeyHeading: 'Professional journey',
    coachTitle: 'Work Coach',
    materialsTitle: 'Work resources',
    recapTitle: 'Weekly work recap',
    passportTitle: 'Focus passport',
    journalTitle: 'Work journal',
    plannerTitle: 'Work planner',
    habitsTitle: 'Work routines',
    consistencyTitle: '30-Day Focus Consistency',
    recommendationTitle: 'Focus recommendation',
    chooseTaskTitle: 'Choose a work task',
    emptyPlanTitle: 'No Work Plans Yet',
    offlineRoomNote: 'You appear offline. Reconnect to join shared coworking rooms; your solo timer works offline.',
    shareEmptyTitle: 'Sign In to Share Work Updates',
    shareEmptyDesc: 'Your published milestones, work reflections, and achievements appear here.',
  };
}

// ─── Calculated Project Progress (never invented!) ────────────────────────────
export function computeProjectProgressFromTasks(
  tasks: ProfessionalTaskItem[],
  projectId: string
): { total: number; done: number; percent: number | null } {
  const scoped = tasks.filter((t) => !t.archived && t.projectId === projectId && t.kanbanStatus !== 'cancelled');
  if (scoped.length === 0) return { total: 0, done: 0, percent: null };
  const done = scoped.filter((t) => t.kanbanStatus === 'done').length;
  return { total: scoped.length, done, percent: Math.round((done / scoped.length) * 100) };
}

// ─── Sustainable Leaderboard Fairness Scoring ─────────────────────────────────
export function computeSustainableLeaderboardScore(input: {
  activeDaysThisWeek: number; // max 7
  personalGoalCompletionRatio: number; // 0..1+ (capped at 1.0)
  distractionFreeSessions: number; // capped at 14
  completedChallenges: number; // capped at 5
}): { score: number; formula: string } {
  const daysScore = Math.min(7, Math.max(0, input.activeDaysThisWeek)) * 10; // max 70
  const goalScore = Math.min(1, Math.max(0, input.personalGoalCompletionRatio)) * 30; // max 30
  const sessionScore = Math.min(14, Math.max(0, input.distractionFreeSessions)) * 2; // max 28
  const challengeScore = Math.min(5, Math.max(0, input.completedChallenges)) * 5; // max 25
  return {
    score: Math.round(daysScore + goalScore + sessionScore + challengeScore),
    formula: 'min(activeDays,7)×10 + min(goalRatio,1)×30 + min(distractionFreeSessions,14)×2 + min(challenges,5)×5',
  };
}

// ─── Local Deterministic Natural-Language Work Task Parser ────────────────────
export function parseNaturalLanguageWorkTask(
  input: string,
  role: ProfessionalJobRole,
  nowDate: Date = new Date()
): ParsedWorkTask {
  const raw = input.trim();
  const lower = raw.toLowerCase();
  const roleCfg = getRoleConfig(role);

  // Detect priority
  let priority: PriorityLevel = 'medium';
  if (/\b(critical|urgent|p0|asap)\b/i.test(lower)) priority = 'critical';
  else if (/\b(high priority|high|p1|important)\b/i.test(lower)) priority = 'high';
  else if (/\b(low priority|low|p3|minor)\b/i.test(lower)) priority = 'low';

  // Detect duration (e.g. "45 minutes", "45m", "2 hours", "1.5h")
  let estimatedMinutes: number | null = null;
  const minMatch = lower.match(/\b(\d{1,3})\s*(?:min|mins|minute|minutes|m)\b/);
  const hrMatch = lower.match(/\b(\d(?:\.\d)?)\s*(?:hr|hrs|hour|hours|h)\b/);
  if (minMatch) estimatedMinutes = Math.max(5, Math.min(480, Number(minMatch[1])));
  else if (hrMatch) estimatedMinutes = Math.max(15, Math.min(480, Math.round(Number(hrMatch[1]) * 60)));

  // Detect date
  let dueDate: string | null = null;
  const isoDateMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoDateMatch) {
    dueDate = isoDateMatch[1];
  } else if (/\btomorrow\b/i.test(lower)) {
    const d = new Date(nowDate);
    d.setDate(d.getDate() + 1);
    dueDate = d.toISOString().slice(0, 10);
  } else if (/\btoday\b/i.test(lower)) {
    dueDate = nowDate.toISOString().slice(0, 10);
  }

  // Detect time (e.g. "at 10 AM", "at 14:30", "at 3:15pm")
  let dueTime: string | null = null;
  const timeMatch = lower.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const min = Number(timeMatch[2] ?? '0');
    const ampm = timeMatch[3];
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
      dueTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }

  // Detect recurrence
  let recurrence: ParsedWorkTask['recurrence'] = null;
  if (/\b(every day|daily)\b/i.test(lower)) recurrence = 'daily';
  else if (/\b(every week|weekly)\b/i.test(lower)) recurrence = 'weekly';
  else if (/\b(every month|monthly)\b/i.test(lower)) recurrence = 'monthly';

  // Role-specific task type classification
  let matchedType = roleCfg.taskTypes[0];
  for (const t of roleCfg.taskTypes) {
    if (lower.includes(t.label.toLowerCase()) || lower.includes(t.id.replace('_', ' '))) {
      matchedType = t;
      break;
    }
  }

  // Strip recognized modifier clauses to produce clean title
  const cleanTitle = raw
    .replace(/\b(tomorrow|today|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/gi, '')
    .replace(/\b(high priority|low priority|medium priority|critical priority|urgent|asap|p[0-3])\b/gi, '')
    .replace(/\b(\d{1,3}\s*(?:min|mins|minute|minutes|m)|\d(?:\.\d)?\s*(?:hr|hrs|hour|hours|h))\b/gi, '')
    .replace(/\b(every day|daily|every week|weekly|every month|monthly)\b/gi, '')
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, '')
    .replace(/[,\s]+/g, ' ')
    .replace(/^[,\s-]+|[,\s-]+$/g, '')
    .trim();

  const ambiguous = cleanTitle.length < 3 || (/\bat\s+\d{1,2}\b/i.test(lower) && !/\b(am|pm)\b/i.test(lower) && Number((lower.match(/\bat\s+(\d{1,2})\b/) ?? [])[1]) <= 12);
  const ambiguityNote = ambiguous
    ? cleanTitle.length < 3
      ? 'Please confirm a clearer task title before saving.'
      : 'Please confirm AM or PM for the scheduled time.'
    : null;

  return {
    rawInput: raw,
    title: cleanTitle || raw,
    taskTypeId: matchedType.id,
    taskTypeLabel: matchedType.label,
    priority,
    dueDate,
    dueTime,
    estimatedMinutes,
    recurrence,
    ambiguous,
    ambiguityNote,
  };
}
