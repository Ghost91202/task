import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type LearningReminderKind = 'task' | 'exam';
import { adjustForQuietHours, buildReminderSchedule, type LearningReminderLabel } from './reminderSchedule';

interface StoredReminder {
	userId?: string;
	kind: LearningReminderKind;
	entityId: string;
	label: LearningReminderLabel;
	scheduledId: string;
	scheduledFor: string;
}

const STORAGE_KEY = 'learning_notifications_registry';

function registryKey( kind: LearningReminderKind, entityId: string, label: LearningReminderLabel ): string {
	return `${ kind }:${ entityId }:${ label }`;
}

async function readRegistry(): Promise<Record<string, StoredReminder>> {
	try {
		const raw = await AsyncStorage.getItem( STORAGE_KEY );
		if ( !raw ) return {};
		const parsed = JSON.parse( raw ) as Record<string, StoredReminder>;
		return typeof parsed === 'object' && parsed ? parsed : {};
	} catch {
		return {};
	}
}

async function writeRegistry( registry: Record<string, StoredReminder> ): Promise<void> {
	await AsyncStorage.setItem( STORAGE_KEY, JSON.stringify( registry ) );
}

let pending = Promise.resolve();

function serialize(work: () => Promise<void>) {
  pending = pending.catch(() => {}).then(work);
  return pending;
}

async function cancelMatching(match: (item: StoredReminder) => boolean) {
  if (Platform.OS === 'web') return;
  const registry = await readRegistry();
  const notifications = await import('expo-notifications');
  for (const [key, entry] of Object.entries(registry)) {
    if (!match(entry)) continue;
    try {
      await notifications.cancelScheduledNotificationAsync(entry.scheduledId);
    } catch { /* ignore stale/already-cancelled notification */ }
    delete registry[key];
  }
  await writeRegistry(registry);
}

export function cancelOtherLearningReminders(owner: string | null) {
  return serialize(() => cancelMatching(item => item.userId !== owner));
}

export function cancelLearningReminder(kind: LearningReminderKind, entityId: string) {
  return serialize(() => cancelMatching(item => item.entityId === entityId && item.kind === kind));
}

export function scheduleLearningReminder(
  kind: LearningReminderKind, entityId: string, userId: string, title: string, dueDate: string | null,
) {
  return serialize(async () => {
    if (Platform.OS === 'web') return;
    const {useAuthStore} = await import('../stores/authStore');
    if (useAuthStore.getState().user?.id !== userId) return;
    await cancelMatching(item => item.entityId === entityId && item.kind === kind);
    if (!dueDate || !title.trim()) return;
    const {useSettingsStore} = await import('../stores/settingsStore');
    const settings = useSettingsStore.getState();
    if (!settings.notificationsEnabled) return;
    const categoryKey = kind === 'exam' ? 'exams' : 'tasks';
    if (!settings.notificationCategories[categoryKey]) return;
    const notifications = await import('expo-notifications');
    if (!(await notifications.getPermissionsAsync()).granted) return;
    const localDateKey = dueDate.slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
      ? new Date(`${dueDate}T09:00:00`)
      : /^\d{4}-\d{2}-\d{2}T/.test(dueDate)
        ? new Date(`${localDateKey}T09:00:00`)
        : new Date(dueDate);
    const registry = await readRegistry();
    for (const occurrence of buildReminderSchedule(date)) {
      const fireDate = adjustForQuietHours(
        occurrence.date,
        settings.quietHoursEnabled,
        settings.quietHoursStart,
        settings.quietHoursEnd
      );
      if (fireDate.getTime() <= Date.now()) continue;
      const key = registryKey(kind, entityId, occurrence.label);
      const scheduledId = await notifications.scheduleNotificationAsync({
        identifier: key,
        content: {
          title: kind === 'exam' ? 'Exam reminder' : 'Study task reminder',
          body: `${title} · ${occurrence.label === 'due date' ? 'due today' : 'due tomorrow'}`,
          sound: true, data: {kind, userId},
        },
        trigger: {type: notifications.SchedulableTriggerInputTypes.DATE, date: fireDate, channelId: 'default'},
      });
      registry[key] = {kind, userId, entityId, label: occurrence.label, scheduledId, scheduledFor: fireDate.toISOString()};
    }
    await writeRegistry(registry);
  });
}

export async function refreshLearningReminders(userId: string) {
  const {learningRepository} = await import('../repositories/learningRepository');
  const [tasks, exams] = await Promise.all([learningRepository.getTasks(userId), learningRepository.getExams(userId)]);
  const activeIds = new Set([...tasks.filter(t => !t.completed_at && t.due_at).map(t => t.id), ...exams.map(e => e.id)]);
  await serialize(() => cancelMatching(item => item.userId === userId && !activeIds.has(item.entityId)));
  for (const task of tasks) if (!task.completed_at && task.due_at) await scheduleLearningReminder('task', task.id, userId, task.title, task.due_at);
  for (const exam of exams) await scheduleLearningReminder('exam', exam.id, userId, exam.title, exam.exam_date);
}
