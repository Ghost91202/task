import {activity} from '../utils/companionEvents';
import {saveTask} from '../utils/workLedger';
// Project Adaptive — Offline-First Local Repository
// Stores all persona-specific domain entities locally scoped by userId.
// Preserves all data across persona switches and works completely offline.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  BigThreeItem,
  ClientRecord,
  EnergyCheckIn,
  MistakeRecord,
  MockExamRecord,
  ProjectRecord,
  QuestionPracticeLog,
  ReportSharingSettings,
  SemesterItem,
  ShutdownRitualRecord,
  SyllabusNode,
  TimeEntryRecord,
} from '../types/adaptive';
import type { KanbanStatus, ProfessionalTaskItem } from '../types/roleIntelligence';
import { defaultReportSharingSettings } from '../utils/adaptiveStudentEngine';

export interface AdaptiveWorkspaceData {
  // Student
  syllabusNodes: SyllabusNode[];
  activeExamId: string | null;
  activeExamDate: string | null;
  activeExamName: string | null;
  mockExams: MockExamRecord[];
  mistakes: MistakeRecord[];
  questionLogs: QuestionPracticeLog[];
  semesterItems: SemesterItem[];
  reportSharing: ReportSharingSettings;
  // Professional
  billingEnabled?: boolean;
  bigThree: BigThreeItem[];
  clients: ClientRecord[];
  projects: ProjectRecord[];
  timeEntries: TimeEntryRecord[];
  workTasks: ProfessionalTaskItem[];
  // Shared
  energyCheckIns: EnergyCheckIn[];
  shutdownRituals: ShutdownRitualRecord[];
}

function defaultData(): AdaptiveWorkspaceData {
  return {
    syllabusNodes: [],
    activeExamId: null,
    activeExamDate: null,
    activeExamName: null,
    mockExams: [],
    mistakes: [],
    questionLogs: [],
    semesterItems: [],
    reportSharing: defaultReportSharingSettings(),
    bigThree: [],
    clients: [],
    projects: [],
    timeEntries: [],
    workTasks: [],
    energyCheckIns: [],
    shutdownRituals: [],
  };
}

const pending = new Map<string, Promise<void>>();
const keyFor = (userId: string) => `adaptive_workspace:v1:${userId || 'guest_user'}`;

export async function loadAdaptiveData(userId: string): Promise<AdaptiveWorkspaceData> {
  {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return defaultData();
    const parsed = JSON.parse(raw) as Partial<AdaptiveWorkspaceData>;
    return {
      ...defaultData(),
      ...parsed,
      reportSharing: {
        ...defaultReportSharingSettings(),
        ...(parsed.reportSharing ?? {}),
      },
    };
  }
}

export async function saveAdaptiveData(
  userId: string,
  data: AdaptiveWorkspaceData
): Promise<void> {
  await AsyncStorage.setItem(keyFor(userId), JSON.stringify(data));
}

export async function updateAdaptiveData(
  userId: string,
  updater: (current: AdaptiveWorkspaceData) => AdaptiveWorkspaceData
): Promise<AdaptiveWorkspaceData> {
  const key = keyFor(userId);
  const previous = pending.get(key) ?? Promise.resolve();
  const write = previous.then(async () => {
    const current = await loadAdaptiveData(userId);
    const next = updater(current);
    if(next !== current) {
      await saveAdaptiveData(userId, next);
      if(next.workTasks!==current.workTasks){
        if(next.workTasks.some(t=>t.horizon?.remind)||current.workTasks.some(t=>t.horizon?.remind))
          void import('../utils/learningNotifications').then(m=>m.refreshBlockReminders(userId)).catch(()=>{});
        const previousTasks=new Map(current.workTasks.map(t=>[t.id,t.kanbanStatus]));
        for(const task of next.workTasks){
          if(!previousTasks.has(task.id))activity(userId,'TASK_CREATED',task.id);
          else if(task.kanbanStatus==='done'&&previousTasks.get(task.id)!=='done')activity(userId,'TASK_COMPLETED',task.id);
        }
      }
    }
    return next;
  });
  const tail = write.then(()=>{},()=>{});
  pending.set(key,tail);
  void tail.then(()=>{ if(pending.get(key)===tail) pending.delete(key); });
  return write;
}

export async function upsertSyllabusNodes(
  userId: string,
  examId: string,
  examName: string,
  examDate: string | null,
  nodes: SyllabusNode[]
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    activeExamId: examId,
    activeExamName: examName,
    activeExamDate: examDate,
    syllabusNodes: [
      ...cur.syllabusNodes.filter((n) => n.examId !== examId),
      ...nodes,
    ],
  }));
}

export async function updateSyllabusNodeState(
  userId: string,
  nodeId: string,
  patch: Partial<Pick<SyllabusNode, 'state' | 'confidence' | 'questionsSolved' | 'notes' | 'actualMinutes' | 'nextRevisionDueAt'>>
): Promise<AdaptiveWorkspaceData> {
  const nowIso = new Date().toISOString();
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    syllabusNodes: cur.syllabusNodes.map((n) =>
      n.id === nodeId ? { ...n, ...patch, updatedAt: nowIso } : n
    ),
  }));
}

export async function addMockExam(
  userId: string,
  record: MockExamRecord
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    mockExams: [record, ...cur.mockExams.filter((m) => m.id !== record.id)],
  }));
}

export async function addMistakeRecord(
  userId: string,
  record: MistakeRecord
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    mistakes: [record, ...cur.mistakes.filter((m) => m.id !== record.id)],
  }));
}

export async function toggleMistakeResolved(
  userId: string,
  mistakeId: string
): Promise<AdaptiveWorkspaceData> {
  const nowIso = new Date().toISOString();
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    mistakes: cur.mistakes.map((m) =>
      m.id === mistakeId ? { ...m, resolved: !m.resolved, updatedAt: nowIso } : m
    ),
  }));
}

export async function addQuestionPracticeLog(
  userId: string,
  log: QuestionPracticeLog
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    questionLogs: [log, ...cur.questionLogs.filter((q) => q.id !== log.id)],
  }));
}

export async function addSemesterItem(
  userId: string,
  item: SemesterItem
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    semesterItems: [item, ...cur.semesterItems.filter((s) => s.id !== item.id)],
  }));
}

export async function saveBigThreeForDate(
  userId: string,
  date: string,
  items: BigThreeItem[]
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    bigThree: [...cur.bigThree.filter((b) => b.date !== date), ...items.slice(0, 3)],
  }));
}

export async function toggleBigThreeItem(
  userId: string,
  itemId: string
): Promise<AdaptiveWorkspaceData> {
  const nowIso = new Date().toISOString();
  return updateAdaptiveData(userId, cur=>{
    const item=cur.bigThree.find(b=>b.id===itemId&&b.userId===userId);
    if(!item)throw Error('Priority unavailable.');
    if(item.linkedTaskId){
      const task=cur.workTasks.find(t=>t.id===item.linkedTaskId&&!t.archived);
      if(!task)throw Error('Linked task unavailable.');
      return saveTask(cur,userId,{...task,kanbanStatus:item.completed?'todo':'done',updatedAt:nowIso});
    }
    return {...cur,bigThree:cur.bigThree.map(b=>b===item?{...b,completed:!b.completed,updatedAt:nowIso}:b)};
  });
}

export async function upsertProject(
  userId: string,
  project: ProjectRecord
): Promise<AdaptiveWorkspaceData> {
  if(project.userId!==userId || !project.name.trim())throw Error('Check the project name and owner.');
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    projects: [project, ...cur.projects.filter((p) => p.id !== project.id)],
  }));
}

export async function upsertClient(
  userId: string,
  client: ClientRecord
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    clients: [client, ...cur.clients.filter((c) => c.id !== client.id)],
  }));
}

export async function addTimeEntry(
  userId: string,
  entry: TimeEntryRecord
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => {
    if(entry.userId!==userId || (entry.projectId&&!cur.projects.some(p=>p.userId===userId&&p.id===entry.projectId)))
      throw Error('Time entry does not belong to this workspace.');
    // Idempotent: prevent duplicate entries from the same focus session
    if (entry.sourceSessionId && cur.timeEntries.some((e) => e.sourceSessionId === entry.sourceSessionId)) {
      return cur;
    }
    return {
      ...cur,
      timeEntries: [entry, ...cur.timeEntries.filter((e) => e.id !== entry.id)],
    };
  });
}

export async function recordShutdownRitual(
  userId: string,
  record: ShutdownRitualRecord
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    shutdownRituals: [record, ...cur.shutdownRituals.filter((r) => r.date !== record.date)],
  }));
}

export async function addEnergyCheckIn(
  userId: string,
  checkIn: EnergyCheckIn
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, (cur) => ({
    ...cur,
    energyCheckIns: [checkIn, ...cur.energyCheckIns.filter((c) => c.id !== checkIn.id)].slice(0, 200),
  }));
}

export async function clearAdaptiveData(userId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(userId));
}

export async function upsertWorkTask(
  userId: string,
  task: ProfessionalTaskItem
): Promise<AdaptiveWorkspaceData> {
  return updateAdaptiveData(userId, cur => saveTask(cur,userId,task));
}

export async function moveWorkTaskStatus(
  userId: string,
  taskId: string,
  kanbanStatus: KanbanStatus
): Promise<AdaptiveWorkspaceData> {
  const nowIso = new Date().toISOString();
  return updateAdaptiveData(userId, cur => {
    const task=cur.workTasks.find(t=>t.id===taskId);
    if(!task) throw Error('Task unavailable.');
    return saveTask(cur,userId,{...task,kanbanStatus,updatedAt:nowIso});
  });
}

export async function archiveWorkTask(
  userId: string,
  taskId: string,
  archived = true
): Promise<AdaptiveWorkspaceData> {
  const nowIso = new Date().toISOString();
  return updateAdaptiveData(userId, cur => {
    const task=cur.workTasks.find(t=>t.id===taskId);
    if(!task) throw Error('Task unavailable.');
    return saveTask(cur,userId,{...task,archived,updatedAt:nowIso});
  });
}
