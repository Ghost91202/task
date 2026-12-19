import { Alert } from '../../utils/appAlert';
import { AnimatedProgressFill } from '../../components/motion/MotionPrimitives';
import { CompanionAvatar } from '../../components/avatar/CompanionAvatar';
import { useAvatarStore } from '../../stores/avatarStore';
import React, { useCallback, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AuraEmptySprig } from '../../components/illustrations/AuraIllustrations';
import { useToastStore } from '../../components/ui/Toast';
import { useLocalRefresh } from '../../components/useLocalRefresh';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useStudyStore } from '../../stores/studyStore';
import { useTimerStore } from '../../stores/timerStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { getCurrentLocalDate, toLocalDateKey } from '../../utils/dateUtils';
import { formatDueStatus } from '../../utils/timeUtils';
import { getMotionConfig } from '../../theme/motion';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyTask, Subject } from '../../types';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface TaskSwipeRowProps {
  task: StudyTask;
  subtasks: StudyTask[];
  subject?: Subject;
  onToggleComplete: (task: StudyTask) => void;
  onDelete: (task: StudyTask) => void;
  onOpenEditor: (task: StudyTask) => void;
  onStart: (task: StudyTask) => void;
}

const TaskSwipeRow: React.FC<TaskSwipeRowProps> = ({
  task,
  subtasks,
  subject,
  onToggleComplete,
  onDelete,
  onOpenEditor,
  onStart,
}) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion, hapticsEnabled } =
    useSettingsStore();
  const skip = reducedMotion || systemReducedMotion;
  const cfg = getMotionConfig(motionProfile, skip);
  const [expanded, setExpanded] = useState(false);
  const translateX = useSharedValue(0);
  const isDone = Boolean(task.completed_at);

  const pan = Gesture.Pan()
    .enabled(true)
    .failOffsetY([-12, 12])
    .activeOffsetX([-18, 18])
    .onUpdate((e) => {
      translateX.value = Math.max(-110, Math.min(110, e.translationX));
    })
    .onEnd((e) => {
      if (e.translationX > 72) {
        translateX.value = withTiming(0, { duration: cfg.durations.micro });
        runOnJS(onToggleComplete)(task);
      } else if (e.translationX < -72) {
        translateX.value = withTiming(0, { duration: cfg.durations.micro });
        runOnJS(onDelete)(task);
      } else {
        translateX.value = skip ? 0 : withSpring(0, {
          damping: cfg.springDamping,
          stiffness: cfg.springStiffness,
        });
      }
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View style={styles.swipeWrap}>
      <View style={styles.swipeBg}>
        <View style={[styles.swipeHintLeft, { backgroundColor: colors.successLight }]}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={[styles.swipeHintText, { color: colors.success }]}>
            {isDone ? 'Reopen' : 'Done'}
          </Text>
        </View>
        <View style={[styles.swipeHintRight, { backgroundColor: colors.dangerLight }]}>
          <Text style={[styles.swipeHintText, { color: colors.danger }]}>Delete</Text>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
        </View>
      </View>

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            styles.taskRow,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderSubtle,
            },
            rowStyle,
          ]}
        >
          <TouchableOpacity
            onPress={() => {
              if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
              onToggleComplete(task);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isDone }}
            accessibilityLabel={`${isDone ? 'Mark incomplete' : 'Complete'} ${task.title}`}
            style={styles.checkBtn}
          >
            <Ionicons
              name={isDone ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={isDone ? colors.success : colors.accent}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.taskBody}
            onPress={() =>
              subtasks.length > 0 ? setExpanded((p) => !p) : onOpenEditor(task)
            }
            onLongPress={() => onOpenEditor(task)}
            accessibilityRole="button"
            accessibilityLabel={`${task.title}${task.due_at ? `, ${formatDueStatus(task.due_at)}` : ''}`}
          >
            <Text
              numberOfLines={2}
              style={[
                styles.taskTitle,
                { color: isDone ? colors.textTertiary : colors.text },
                isDone && styles.strike,
              ]}
            >
              {task.title}
            </Text>
            <View style={styles.metaRow}>
              {subject && (
                <Text style={[styles.metaText, { color: colors.accentMuted || colors.accent }]}>
                  {subject.name}
                </Text>
              )}
              {task.due_at && (
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  {formatDueStatus(task.due_at)}
                </Text>
              )}
              {subtasks.length > 0 && (
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  {subtasks.filter((s) => Boolean(s.completed_at)).length}/{subtasks.length} steps
                </Text>
              )}
            </View>
            {expanded && subtasks.length > 0 && (
              <View style={styles.subtaskList}>
                {subtasks.map((sub) => (
                  <View key={sub.id} style={styles.subtaskItem}>
                    <Ionicons
                      name={sub.completed_at ? 'checkmark' : 'remove-outline'}
                      size={14}
                      color={sub.completed_at ? colors.success : colors.textTertiary}
                    />
                    <Text
                      style={[
                        styles.subtaskText,
                        { color: sub.completed_at ? colors.textTertiary : colors.textSecondary },
                      ]}
                    >
                      {sub.title}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </TouchableOpacity>

          {!isDone && (
            <TouchableOpacity
              onPress={() => onStart(task)}
              accessibilityRole="button"
              accessibilityLabel={`Start focus for ${task.title}`}
              style={[styles.startBtn, { backgroundColor: colors.accentLight }]}
            >
              <Ionicons name="play" size={14} color={colors.accent} />
              <Text style={[styles.startBtnText, { color: colors.accent }]}>Start</Text>
            </TouchableOpacity>
          )}
          <View style={styles.rowActions}>
              <TouchableOpacity
                onPress={() => Alert.alert(task.title, 'Choose a task action.', [
                  { text: 'Edit', onPress: () => onOpenEditor(task) },
                  { text: 'Delete', style: 'destructive', onPress: () => onDelete(task) },
                  { text: 'Cancel', style: 'cancel' },
                ])}
                accessibilityRole="button"
                accessibilityLabel={`Actions for ${task.title}`}
                style={styles.iconBtn}
              >
                <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

export default function TasksScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, hapticsEnabled, reducedMotion, systemReducedMotion } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const onTaskToggled = useStudyStore((s) => s.onTaskToggled);
  const selectTask = useTimerStore((s) => s.selectTask);
  const selectSubject = useTimerStore((s) => s.selectSubject);

  const userId = user?.id || 'guest_user';
  const [lastDone, setLastDone] = useState<string | null>(null);
  React.useEffect(() => {
    if (!lastDone) return;
    const id = setTimeout(() => setLastDone(null), 5000);
    return () => clearTimeout(id);
  }, [lastDone]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<'today' | 'upcoming' | 'done', boolean>>({
    today: false,
    upcoming: false,
    done: true,
  });

  const loadTasks = useCallback(async () => {
    try {
      const rows = await learningRepository.getTasks(userId);
      if ((useAuthStore.getState().user?.id || 'guest_user') === userId) setTasks(rows);
    } catch { }
  }, [userId]);

  useLocalRefresh(
    userId,
    useCallback(async () => {
      await Promise.all([loadSubjects(userId), loadTasks()]);
    }, [loadSubjects, loadTasks, userId])
  );

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const undoTask = lastDone ? tasks.find(t => t.id === lastDone && t.completed_at) : undefined;
  const todayKey = getCurrentLocalDate();
  const avatarId = useSettingsStore(s=>s.avatarId);
  const showAvatar = useSettingsStore(s=>s.avatarEnabled && s.experienceMode !== 'minimal');
  const avatarState = useAvatarStore(s=>s.state);
  const completedToday = tasks.filter(t=>!t.parent_task_id && t.completed_at && toLocalDateKey(new Date(t.completed_at)) === todayKey).length;
  const dueToday = tasks.filter(t=>!t.parent_task_id && !t.completed_at && (!t.due_at || toLocalDateKey(new Date(t.due_at)) <= todayKey)).length;
  const { todayList, upcomingList, doneList, subtasksByParent } = useMemo(() => {
    const today: StudyTask[] = [];
    const upcoming: StudyTask[] = [];
    const done: StudyTask[] = [];
    const childMap = new Map<string, StudyTask[]>();
    const query = searchQuery.trim().toLowerCase();
    for (const t of tasks) {
      if (t.parent_task_id) {
        const list = childMap.get(t.parent_task_id) ?? [];
        list.push(t);
        childMap.set(t.parent_task_id, list);
        continue;
      }
      if (query && !t.title.toLowerCase().includes(query)) continue;
      if (t.completed_at) {
        done.push(t);
        continue;
      }
      if (!t.due_at || toLocalDateKey(new Date(t.due_at)) <= todayKey) {
        today.push(t);
      } else {
        upcoming.push(t);
      }
    }
    return { todayList: today, upcomingList: upcoming, doneList: done, subtasksByParent: childMap };
  }, [tasks, todayKey, searchQuery]);

  const handleToggle = useCallback(
    async (task: StudyTask) => {
      const nextDone = !task.completed_at;
      const toast = useToastStore.getState();
      if (toast.message === 'Study task added.' || toast.message === 'Study task updated.') toast.hide();
      if (hapticsEnabled) {
        void Haptics.notificationAsync(
          nextDone ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
        ).catch(() => {});
      }
      if (!reducedMotion && !systemReducedMotion) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setTasks((prev) =>
        prev.map((row) =>
          row.id === task.id
            ? { ...row, completed_at: nextDone ? new Date().toISOString() : null }
            : row
        )
      );
      try {
        await learningRepository.toggleTask(userId, task.id, nextDone);
        void onTaskToggled(task.id, nextDone, userId);
        if (nextDone) {
          useAvatarStore.getState().dispatch({ type: 'task_completed', label: task.title }, useTimerStore.getState().status === 'running');
          setLastDone(task.id);
        } else {
          setLastDone(null);
          useAvatarStore.getState().dispatch({ type: 'reset_idle' });
        }
      } catch {
        await loadTasks();
      }
    },
    [hapticsEnabled, loadTasks, onTaskToggled, reducedMotion, systemReducedMotion, userId]
  );

  const handleDelete = useCallback(
    async (task: StudyTask) => {
      if (hapticsEnabled) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }
      if (!reducedMotion && !systemReducedMotion) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setTasks((prev) => prev.filter((row) => row.id !== task.id));
      const timer = setTimeout(() => {
        void learningRepository.deleteTask(userId, task.id);
      }, 5000);
      useToastStore.getState().show(`Deleted "${task.title}"`, 'info', 5000, {
        label: 'Undo',
        onPress: () => {
          clearTimeout(timer);
          void loadTasks();
        },
      });
    },
    [hapticsEnabled, loadTasks, reducedMotion, systemReducedMotion, userId]
  );

  const handleStart = useCallback(
    (task: StudyTask) => {
      const timer = useTimerStore.getState();
      if (timer.status === 'idle') {
        selectTask(task.id);
        selectSubject(task.subject_id);
        void timer.startTimer(userId);
      } else if (timer.selectedTaskId !== task.id) {
        useToastStore.getState().show('End your current session before switching tasks.', 'info');
      }
      router.push({ pathname: '/(tabs)/timer', params: { view: 'timer' } });
    },
    [router, selectSubject, selectTask, userId]
  );

  const renderSection = (
    key: 'today' | 'upcoming' | 'done',
    title: string,
    items: StudyTask[]
  ) => {
    const isCollapsed = collapsed[key];
    return (
      <View key={key} style={styles.section}>
        <TouchableOpacity
          onPress={() => setCollapsed((p) => ({ ...p, [key]: !p[key] }))}
          accessibilityRole="button"
          accessibilityState={{ expanded: !isCollapsed }}
          style={styles.sectionHeader}
        >
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {title} ({items.length})
          </Text>
          <Ionicons
            name={isCollapsed ? 'chevron-down' : 'chevron-up'}
            size={18}
            color={colors.textSecondary}
          />
        </TouchableOpacity>
        {!isCollapsed &&
          items.map((task) => (
            <TaskSwipeRow
              key={task.id}
              task={task}
              subtasks={subtasksByParent.get(task.id) ?? []}
              subject={task.subject_id ? subjectMap.get(task.subject_id) : undefined}
              onToggleComplete={(t) => void handleToggle(t)}
              onDelete={(t) => void handleDelete(t)}
              onOpenEditor={(t) => router.push(`/planner/task-editor?id=${t.id}` as never)}
              onStart={handleStart}
            />
          ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Plan</Text>
        </View>
        <TouchableOpacity
          onPress={() => setSearchOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? 'Close task search' : 'Search tasks'}
          style={[styles.headerIcon, { borderColor: colors.borderSubtle }]}
        >
          <Ionicons name={searchOpen ? 'close' : 'search'} size={20} color={colors.text} />
        </TouchableOpacity>
        <Button
          size="sm"
          title="+ Add"
          onPress={() => router.push('/planner/task-editor' as never)}
        />
      </View>

      {searchOpen && (
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color={colors.textTertiary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search tasks"
            placeholderTextColor={colors.textTertiary}
            style={[styles.searchInput, { color: colors.text }]}
            autoFocus
            accessibilityLabel="Search tasks"
            returnKeyType="search"
          />
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadTasks().finally(() => setRefreshing(false));
            }}
            tintColor={colors.accent}
          />
        }
      >
        {tasks.length > 0 && (
          <View style={[styles.progressCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            {showAvatar && <CompanionAvatar personaId={avatarId} state={avatarState} size={50}/>}
            <View style={styles.progressCopy}>
              <Text style={[styles.progressEyebrow, { color: colors.textSecondary }]}>Today</Text>
              <Text style={[styles.progressTitle, { color: colors.text }]}>
                {completedToday} completed
              </Text>
              <AnimatedProgressFill progress={completedToday / Math.max(1, completedToday + dueToday)} />
            </View>
            <View style={[styles.progressPill, { backgroundColor: colors.accentLight }]}>
              <Text style={[styles.progressCount, { color: colors.accent }]}>
                {dueToday} left
              </Text>
            </View>
          </View>
        )}
        {undoTask && <View style={{flexDirection:'row', alignItems:'center', gap:8, paddingHorizontal:8}}>
          <Text numberOfLines={1} style={{flex:1, color:colors.text}} accessibilityLiveRegion="polite">Completed {undoTask.title}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => void handleToggle(undoTask)} style={{padding:14}}>
            <Text style={{color:colors.accent, fontWeight:'700'}}>Undo</Text>
          </TouchableOpacity>
        </View>}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
        >
          {Array.from({ length: 7 }, (_, i) => {
            const d = new Date();
            d.setDate(d.getDate() + i);
            const isToday = i === 0;
            const dayName = d.toLocaleDateString([], { weekday: 'short' }).slice(0, 3);
            const dayNum = d.getDate();
            return (
              <TouchableOpacity
                key={i}
                accessibilityRole="button"
                accessibilityLabel={isToday ? `Today, ${dayName} ${dayNum}` : `${dayName} ${dayNum}`}
                onPress={() => router.push('/planner' as never)}
                style={{
                  width: 50,
                  paddingVertical: 10,
                  borderRadius: 16,
                  alignItems: 'center',
                  backgroundColor: isToday ? colors.accent : colors.surface,
                  borderWidth: 1,
                  borderColor: isToday ? colors.accent : colors.borderSubtle,
                }}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: '600',
                    color: isToday ? colors.onAccent : colors.textTertiary,
                    textTransform: 'uppercase',
                  }}
                >
                  {dayName}
                </Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: '700',
                    color: isToday ? colors.onAccent : colors.text,
                    marginTop: 2,
                  }}
                >
                  {dayNum}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {tasks.length === 0 ? (
          <View
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: 44,
              paddingHorizontal: 24,
              borderRadius: 24,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              gap: 12,
            }}
          >
            <AuraEmptySprig
              size={84}
              accent={colors.accent}
              secondary={colors.secondary}
              highlight={colors.highlight}
            />
            <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text }}>Clear slate</Text>
            <Text
              style={{
                fontSize: 14,
                lineHeight: 20,
                color: colors.textSecondary,
                textAlign: 'center',
                maxWidth: 260,
              }}
            >
              Add your first study block for today. Swipe any task to complete or reschedule.
            </Text>
            <Button
              title="Add first task"
              variant="primary"
              onPress={() => router.push('/planner/task-editor' as never)}
              style={{ marginTop: 4 }}
            />
          </View>
        ) : (
          <>
            {renderSection('today', 'Today', todayList)}
            {renderSection('upcoming', 'Upcoming', upcomingList)}
            {renderSection('done', 'Done', doneList)}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
  },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '700' },
  headerIcon: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  searchWrap: {
    marginHorizontal: Spacing.base,
    marginBottom: Spacing.sm,
    minHeight: TouchTarget.minimum,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: TouchTarget.minimum,
    fontSize: Typography.fontSize.base,
  },
  progressCard: {
    minHeight: 72,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressCopy: { gap: 2 },
  progressEyebrow: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  progressTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  progressPill: {
    minHeight: 36,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCount: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing['4xl'],
    gap: Spacing.md,
  },
  section: { gap: Spacing.xs + 2 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TouchTarget.minimum,
    paddingVertical: Spacing.xs,
  },
  sectionTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  swipeWrap: { position: 'relative', overflow: 'hidden', borderRadius: BorderRadius.lg },
  swipeBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swipeHintLeft: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: Spacing.md,
  },
  swipeHintRight: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    paddingRight: Spacing.md,
  },
  swipeHintText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: TouchTarget.minimum + 8,
  },
  checkBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskBody: { flex: 1, gap: 3 },
  taskTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  strike: { textDecorationLine: 'line-through' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  metaText: { fontSize: Typography.fontSize.xs },
  startBtn: {
    minWidth: 68,
    minHeight: 44,
    borderRadius: BorderRadius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  startBtnText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  subtaskList: { marginTop: Spacing.xs, gap: 4 },
  subtaskItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subtaskText: { fontSize: Typography.fontSize.xs },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  reorderActions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: {
    width: 38,
    height: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
