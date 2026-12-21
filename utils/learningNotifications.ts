import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  adjustForQuietHours,
  buildReminderSchedule,
  computeExamReminderOccurrences,
  computeTaskReminderOccurrences,
  type ExamReminderIntervalKey,
} from './reminderSchedule';
import {
  cancelLocalReminder,
  listUserReminders,
  reconcileUserReminders,
  scheduleLocalReminder,
} from './reminderEngine';
import { toLocalDateKey } from './dateUtils';
import { isHabitDueOnDate } from './habitUtils';

export type LearningReminderKind = 'task' | 'exam';

interface EntityReminderConfig {
  taskOffsets?: number[];
  examIntervals?: ExamReminderIntervalKey[];
  habitTimes?: string[];
  customAt?: string | null;
}

const CONFIG_PREFIX = '7ask_entity_reminder_cfg:';

async function readEntityConfig( kind: 'task' | 'exam' | 'habit', entityId: string ): Promise<EntityReminderConfig> {
  try {
    const raw = await AsyncStorage.getItem( `${ CONFIG_PREFIX }${ kind }:${ entityId }` );
    return raw ? ( JSON.parse( raw ) as EntityReminderConfig ) : {};
  } catch {
    return {};
  }
}

export async function saveTaskReminderConfig(
  taskId: string,
  offsets: number[],
  customAt?: string | null
): Promise<void> {
  await AsyncStorage.setItem(
    `${ CONFIG_PREFIX }task:${ taskId }`,
    JSON.stringify( { taskOffsets: offsets, customAt: customAt ?? null } satisfies EntityReminderConfig )
  );
}

export async function loadTaskReminderConfig( taskId: string ): Promise<{ offsets: number[]; customAt: string | null }> {
  const cfg = await readEntityConfig( 'task', taskId );
  return {
    offsets: Array.isArray( cfg.taskOffsets ) ? cfg.taskOffsets : [ 15 ],
    customAt: cfg.customAt ?? null,
  };
}

export async function saveExamReminderConfig(
  examId: string,
  intervals: ExamReminderIntervalKey[],
  customAt?: string | null
): Promise<void> {
  await AsyncStorage.setItem(
    `${ CONFIG_PREFIX }exam:${ examId }`,
    JSON.stringify( { examIntervals: intervals, customAt: customAt ?? null } satisfies EntityReminderConfig )
  );
}

export async function loadExamReminderConfig( examId: string ): Promise<{ intervals: ExamReminderIntervalKey[]; customAt: string | null }> {
  const cfg = await readEntityConfig( 'exam', examId );
  return {
    intervals: Array.isArray( cfg.examIntervals ) ? cfg.examIntervals : [ '1d' ],
    customAt: cfg.customAt ?? null,
  };
}

export async function saveHabitReminderTimes( habitId: string, timesHHMM: string[] ): Promise<void> {
  await AsyncStorage.setItem(
    `${ CONFIG_PREFIX }habit:${ habitId }`,
    JSON.stringify( { habitTimes: timesHHMM } satisfies EntityReminderConfig )
  );
}

let pending = Promise.resolve();

function serialize( work: () => Promise<void> ) {
  pending = pending.catch( () => { } ).then( work );
  return pending;
}

const KNOWN_TASK_OFFSETS = [ 0, 5, 10, 15, 30, 60, 1440, 'custom', '1day', 'due' ];
const KNOWN_EXAM_OFFSETS: string[] = [ '30d', '14d', '7d', '3d', '1d', '1h', 'custom', '1day', 'due' ];

export function cancelOtherLearningReminders( owner: string | null ) {
  return serialize( async () => {
    if ( Platform.OS === 'web' ) return;
    // Cleanup legacy learning registry entries belonging to another account
    try {
      const { getDb } = await import( '../database/localDb' );
      const db = await getDb();
      const rows = await db.getAllAsync<{ id: string; user_id: string }>(
        "SELECT id,user_id FROM local_reminders WHERE enabled = 1 AND source_type IN ('task','exam','habit','flashcard','planner')"
      );
      for ( const row of rows ) {
        if ( row.user_id !== owner ) {
          await cancelLocalReminder( row.id );
        }
      }
    } catch { }
  } );
}

export function cancelLearningReminder( kind: LearningReminderKind, entityId: string ) {
  return serialize( async () => {
    const suffixes = kind === 'task' ? KNOWN_TASK_OFFSETS : KNOWN_EXAM_OFFSETS;
    for ( const suffix of suffixes ) {
      await cancelLocalReminder( `learning-${ kind }-${ entityId }-${ suffix }` );
    }
  } );
}

function parseDueDateTime( dueDate: string ): Date | null {
  if ( !dueDate ) return null;
  if ( /^\d{4}-\d{2}-\d{2}$/.test( dueDate ) ) {
    return new Date( `${ dueDate }T09:00:00` );
  }
  const parsed = new Date( dueDate );
  return Number.isNaN( parsed.getTime() ) ? null : parsed;
}

export function scheduleLearningReminder(
  kind: LearningReminderKind,
  entityId: string,
  userId: string,
  title: string,
  dueDate: string | null,
  extra?: { startTime?: string | null; subjectName?: string | null }
) {
  return serialize( async () => {
    if ( Platform.OS === 'web' ) return;
    const { useAuthStore } = await import( '../stores/authStore' );
    const authUserId = useAuthStore.getState().user?.id ?? 'guest_user';
    if ( authUserId !== userId ) return;

    for ( const suffix of ( kind === 'task' ? KNOWN_TASK_OFFSETS : KNOWN_EXAM_OFFSETS ) ) {
      await cancelLocalReminder( `learning-${ kind }-${ entityId }-${ suffix }` );
    }

    if ( !dueDate || !title.trim() ) return;
    const { useSettingsStore } = await import( '../stores/settingsStore' );
    const settings = useSettingsStore.getState();
    if ( !settings.notificationsEnabled ) return;
    const categoryKey = kind === 'exam' ? 'exams' : 'tasks';
    if ( !settings.notificationCategories[ categoryKey ] ) return;

    if ( kind === 'task' ) {
      const cfg = await loadTaskReminderConfig( entityId );
      const dueAt = parseDueDateTime( dueDate );
      if ( dueAt ) {
        const occurrences = computeTaskReminderOccurrences( dueAt, cfg.offsets );
        if ( occurrences.length > 0 ) {
          for ( const occ of occurrences ) {
            const fireDate = adjustForQuietHours(
              occ.fireAt,
              settings.quietHoursEnabled,
              settings.quietHoursStart,
              settings.quietHoursEnd
            );
            await scheduleLocalReminder( {
              id: `learning-task-${ entityId }-${ occ.offsetMinutes }`,
              userId,
              sourceType: 'task',
              sourceId: entityId,
              title: extra?.subjectName ? `${ extra.subjectName } task reminder` : 'Study task reminder',
              body: `Your ${ title } ${ occ.label }.`,
              scheduledAt: fireDate,
              recurrence: 'ONCE',
              snoozeMinutes: settings.defaultSnoozeMinutes,
              sound: settings.defaultAlarmSound,
              vibrate: settings.alarmVibrationEnabled,
              data: { kind: 'task', userId, sourceId: entityId },
            } );
          }
        } else {
          for ( const occurrence of buildReminderSchedule( dueAt ) ) {
            const fireDate = adjustForQuietHours(
              occurrence.date,
              settings.quietHoursEnabled,
              settings.quietHoursStart,
              settings.quietHoursEnd
            );
            const suffix = occurrence.label === 'due date' ? 'due' : '1day';
            await scheduleLocalReminder( {
              id: `learning-task-${ entityId }-${ suffix }`,
              userId,
              sourceType: 'task',
              sourceId: entityId,
              title: 'Study task reminder',
              body: `${ title } · ${ occurrence.label === 'due date' ? 'due today' : 'due tomorrow' }`,
              scheduledAt: fireDate,
              recurrence: 'ONCE',
              snoozeMinutes: settings.defaultSnoozeMinutes,
              sound: settings.defaultAlarmSound,
              vibrate: settings.alarmVibrationEnabled,
              data: { kind: 'task', userId, sourceId: entityId },
            } );
          }
        }
      }
      if ( cfg.customAt ) {
        const customDate = new Date( cfg.customAt );
        if ( !Number.isNaN( customDate.getTime() ) && customDate.getTime() > Date.now() ) {
          await scheduleLocalReminder( {
            id: `learning-task-${ entityId }-custom`,
            userId,
            sourceType: 'task',
            sourceId: entityId,
            title: 'Task reminder',
            body: title,
            scheduledAt: customDate,
            recurrence: 'ONCE',
            snoozeMinutes: settings.defaultSnoozeMinutes,
            sound: settings.defaultAlarmSound,
            vibrate: settings.alarmVibrationEnabled,
            data: { kind: 'task', userId, sourceId: entityId },
          } );
        }
      }
      return;
    }

    // Examination intervals + optional custom exam reminder date/time
    const examCfg = await loadExamReminderConfig( entityId );
    const dateKey = dueDate.slice( 0, 10 );
    const examOccurrences = computeExamReminderOccurrences( dateKey, extra?.startTime, examCfg.intervals );
    for ( const occ of examOccurrences ) {
      const fireDate = adjustForQuietHours(
        occ.fireAt,
        settings.quietHoursEnabled,
        settings.quietHoursStart,
        settings.quietHoursEnd
      );
      await scheduleLocalReminder( {
        id: `learning-exam-${ entityId }-${ occ.intervalKey }`,
        userId,
        sourceType: 'exam',
        sourceId: entityId,
        title: extra?.subjectName ? `Exam prep · ${ extra.subjectName }` : 'Exam countdown',
        body: `${ title } is ${ occ.relativeText }. Review your revision topics.`,
        scheduledAt: fireDate,
        recurrence: 'ONCE',
        snoozeMinutes: settings.defaultSnoozeMinutes,
        sound: settings.defaultAlarmSound,
        vibrate: settings.alarmVibrationEnabled,
        data: { kind: 'exam', userId, sourceId: entityId },
      } );
    }
    if ( examCfg.customAt ) {
      const customExamAt = new Date( examCfg.customAt );
      if ( !Number.isNaN( customExamAt.getTime() ) && customExamAt.getTime() > Date.now() ) {
        await scheduleLocalReminder( {
          id: `learning-exam-${ entityId }-custom`,
          userId,
          sourceType: 'exam',
          sourceId: entityId,
          title: 'Exam reminder',
          body: `${ title } (${ dateKey })`,
          scheduledAt: customExamAt,
          recurrence: 'ONCE',
          snoozeMinutes: settings.defaultSnoozeMinutes,
          sound: settings.defaultAlarmSound,
          vibrate: settings.alarmVibrationEnabled,
          data: { kind: 'exam', userId, sourceId: entityId },
        } );
      }
    }
  } );
}

function nextOccurrenceAtTime( hhmm: string ): Date {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec( hhmm );
  const hour = m ? Number( m[ 1 ] ) : 8;
  const minute = m ? Number( m[ 2 ] ) : 30;
  const now = new Date();
  const target = new Date( now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0 );
  if ( target.getTime() <= now.getTime() ) {
    target.setDate( target.getDate() + 1 );
  }
  return target;
}

export async function refreshLearningReminders( userId: string ) {
  void refreshBlockReminders(userId).catch(()=>{});
  if ( Platform.OS === 'web' ) return;
  const { useSettingsStore } = await import( '../stores/settingsStore' );
  const settings = useSettingsStore.getState();
  if ( !settings.notificationsEnabled ) {
    await cancelOtherLearningReminders( null );
    return;
  }

  const [
    { learningRepository },
    { habitRepository },
    { subjectRepository },
  ] = await Promise.all( [
    import( '../repositories/learningRepository' ),
    import( '../repositories/habitRepository' ),
    import( '../repositories/subjectRepository' ),
  ] );

  const today = new Date();
  const todayKey = toLocalDateKey( today );
  const nowIso = today.toISOString();

  const [ tasks, exams, habits, habitCompletions, flashcards, subjects ] = await Promise.all( [
    learningRepository.getTasks( userId ),
    learningRepository.getExams( userId ),
    habitRepository.getHabits( userId ).catch( () => [] ),
    habitRepository.getCompletions( userId ).catch( () => [] ),
    learningRepository.getFlashcards( userId ).catch( () => [] ),
    subjectRepository.getAll( userId ).catch( () => [] ),
  ] );

  const dueCardsCount = flashcards.filter( ( c ) => !c.due_at || c.due_at <= nowIso ).length;
  const subjectMap = new Map( subjects.map( ( s ) => [ s.id, s.name ] ) );
  const activeTaskIds = new Set( tasks.filter( ( t ) => !t.completed_at && t.due_at ).map( ( t ) => t.id ) );
  const activeExamIds = new Set( exams.map( ( e ) => e.id ) );

  // Cancel obsolete task/exam reminders cleanly
  const existing = await listUserReminders( userId, { enabledOnly: true } );
  for ( const item of existing ) {
    if ( item.source_type === 'task' && item.source_id && !activeTaskIds.has( item.source_id ) ) {
      await cancelLocalReminder( item.id );
    }
    if ( item.source_type === 'exam' && item.source_id && !activeExamIds.has( item.source_id ) ) {
      await cancelLocalReminder( item.id );
    }
  }

  // Schedule open tasks and exams
  for ( const task of tasks ) {
    if ( !task.completed_at && task.due_at ) {
      await scheduleLearningReminder( 'task', task.id, userId, task.title, task.due_at, {
        subjectName: task.subject_id ? subjectMap.get( task.subject_id ) ?? null : null,
      } );
    }
  }
  for ( const exam of exams ) {
    await scheduleLearningReminder( 'exam', exam.id, userId, exam.title, exam.exam_date, {
      startTime: exam.start_time,
      subjectName: exam.subject_id ? subjectMap.get( exam.subject_id ) ?? null : null,
    } );
  }

  // Habits: suppress today if already completed today
  const completedHabitSet = new Set(
    habitCompletions.filter( ( c ) => c.completed_date === todayKey ).map( ( c ) => c.habit_id )
  );
  for ( const habit of habits ) {
    const habitRemId = `habit-${ habit.id }`;
    if ( !settings.notificationCategories.habits || completedHabitSet.has( habit.id ) || !isHabitDueOnDate( habit, today ) ) {
      await cancelLocalReminder( habitRemId );
      continue;
    }
    const cfg = await readEntityConfig( 'habit', habit.id );
    const timeStr = cfg.habitTimes?.[ 0 ] ?? '19:00';
    const nextDate = nextOccurrenceAtTime( timeStr );
    await scheduleLocalReminder( {
      id: habitRemId,
      userId,
      sourceType: 'habit',
      sourceId: habit.id,
      title: 'Habit check-in',
      body: `Keep your streak going: ${ habit.title }`,
      scheduledAt: adjustForQuietHours( nextDate, settings.quietHoursEnabled, settings.quietHoursStart, settings.quietHoursEnd ),
      recurrence: 'DAILY',
      snoozeMinutes: settings.defaultSnoozeMinutes,
      sound: settings.defaultAlarmSound,
      vibrate: settings.alarmVibrationEnabled,
      data: { kind: 'habit', userId, sourceId: habit.id },
    } );
  }

  // Flashcard daily review reminder: only notify when cards are genuinely due
  const flashcardRemId = `daily-flashcards-${ userId }`;
  if ( settings.notificationCategories.flashcards && dueCardsCount > 0 ) {
    const nextCardDate = nextOccurrenceAtTime( settings.dailyReminderTime || '08:30' );
    await scheduleLocalReminder( {
      id: flashcardRemId,
      userId,
      sourceType: 'flashcard',
      sourceId: null,
      title: 'Flashcards ready for revision',
      body: `${ dueCardsCount } flashcard${ dueCardsCount === 1 ? ' is' : 's are' } due for spaced-repetition review.`,
      scheduledAt: adjustForQuietHours( nextCardDate, settings.quietHoursEnabled, settings.quietHoursStart, settings.quietHoursEnd ),
      recurrence: 'ONCE',
      snoozeMinutes: settings.defaultSnoozeMinutes,
      sound: settings.defaultAlarmSound,
      vibrate: settings.alarmVibrationEnabled,
      data: { kind: 'flashcard', routine: 'review', userId },
    } );
  } else {
    await cancelLocalReminder( flashcardRemId );
  }

  // Morning Planner Agenda summary from real data
  const agendaRemId = `daily-agenda-${ userId }`;
  const todayTasks = tasks.filter( ( t ) => !t.completed_at && t.due_at?.slice( 0, 10 ) === todayKey );
  if ( settings.notificationCategories.planner && settings.morningAgendaEnabled && ( todayTasks.length > 0 || dueCardsCount > 0 ) ) {
    const plannedMinutes = todayTasks.reduce( ( sum, t ) => sum + ( t.estimated_minutes || 25 ), 0 );
    const nextAgendaDate = nextOccurrenceAtTime( settings.dailyReminderTime || '08:30' );
    const parts: string[] = [];
    if ( todayTasks.length > 0 ) parts.push( `${ todayTasks.length } task${ todayTasks.length === 1 ? '' : 's' }` );
    if ( plannedMinutes > 0 ) parts.push( `${ Math.round( plannedMinutes / 15 ) * 15 || plannedMinutes } min study` );
    if ( dueCardsCount > 0 ) parts.push( `${ dueCardsCount } flashcards` );
    await scheduleLocalReminder( {
      id: agendaRemId,
      userId,
      sourceType: 'planner',
      sourceId: null,
      title: "Today's study plan",
      body: `Today's plan: ${ parts.join( ', ' ) }.`,
      scheduledAt: adjustForQuietHours( nextAgendaDate, settings.quietHoursEnabled, settings.quietHoursStart, settings.quietHoursEnd ),
      recurrence: 'ONCE',
      snoozeMinutes: settings.defaultSnoozeMinutes,
      sound: settings.defaultAlarmSound,
      vibrate: settings.alarmVibrationEnabled,
      data: { kind: 'task', userId },
    } );
  } else {
    await cancelLocalReminder( agendaRemId );
  }

  await reconcileUserReminders( userId );
}

// Rebuild from persisted state so rapid edits and account switches cannot revive old alerts.
export function refreshBlockReminders(userId:string){
  return serialize(async()=>{
    if(Platform.OS==='web')return;
    const {useAuthStore}=await import('../stores/authStore');
    const current=()=> (useAuthStore.getState().user?.id??'guest_user')===userId;
    if(!current())return;
    const {useSettingsStore}=await import('../stores/settingsStore');
    const settings=useSettingsStore.getState();
    const pending=new Map<string,Parameters<typeof scheduleLocalReminder>[0]>();
    const {clock,decodeSchedule}=await import('./horizon');
    if(settings.notificationsEnabled&&settings.notificationCategories.tasks&&(await (await import('expo-notifications')).getPermissionsAsync()).granted){
      const {getDb}=await import('../database/localDb');
      const {loadAdaptiveData}=await import('../repositories/adaptiveRepository');
      const study=await (await getDb()).getAllAsync<{id:string;title:string;recurrence_rule:string}>("SELECT id,title,recurrence_rule FROM local_study_tasks WHERE user_id=? AND completed_at IS NULL AND recurrence_rule LIKE 'hz1:%'",[userId]);
      const work=(await loadAdaptiveData(userId)).workTasks.filter(t=>t.userId===userId&&!t.archived&&!['done','cancelled'].includes(t.kanbanStatus));
      const tasks=[...study.map(t=>({...t,horizon:decodeSchedule(t.recurrence_rule)})),...work];
      for(const task of tasks){
        const rule=task.horizon;
        if(!rule?.remind||rule.paused)continue;
        for(const b of rule.blocks){
          const when=new Date(b.day+'T'+clock(b.at)+':00');
          if(b.done||when.getTime()<=Date.now()||!Number.isFinite(+when))continue;
          const scheduledAt=adjustForQuietHours(when,settings.quietHoursEnabled,settings.quietHoursStart,settings.quietHoursEnd);
          if(+scheduledAt>=+when+b.minutes*60000||+scheduledAt<=Date.now())continue;
          const id='hz1:'+userId+':'+task.id+':'+b.id;
          pending.set(id,{id,userId,sourceType:'planner',sourceId:task.id,title:'Focus block',body:task.title,scheduledAt,recurrence:'ONCE',sound:settings.defaultAlarmSound,vibrate:settings.alarmVibrationEnabled});
        }
      }
    }
    if(!current())return;
    const queue=new Map([...pending.entries()].sort((a,b)=>+a[1].scheduledAt- +b[1].scheduledAt).slice(0,32));
    for(const row of await listUserReminders(userId,{sourceType:'planner',enabledOnly:true})){
      if(!row.id.startsWith('hz1:'))continue;
      const next=queue.get(row.id);
      if(!next)await cancelLocalReminder(row.id);
      else if(row.body===next.body&&row.scheduled_at===next.scheduledAt.toISOString()&&row.sound===next.sound&&!!row.vibrate===next.vibrate)queue.delete(row.id);
    }
    for(const reminder of queue.values()){
      if(!current())return;
      await scheduleLocalReminder(reminder);
    }
  });
}
