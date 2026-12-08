import React, { useCallback, useEffect, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { TextInputField } from '../ui/TextInput';
import { Chip } from '../ui/Chip';
import { ProgressBar } from '../ui/ProgressBar';
import { useSettingsStore } from '../../stores/settingsStore';
import { habitRepository, computeHabitStreak, isHabitDueOnDate } from '../../repositories/habitRepository';
import { goalRepository } from '../../repositories/goalRepository';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { Alert } from '../../utils/appAlert';
import type { GoalType, Habit, HabitAutoMetric, HabitCompletion, HabitFrequency, StudyGoal, Subject } from '../../types';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface HabitsGoalsSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
  subjects: Subject[];
  todayMinutes: number;
  weeklyMinutes: number;
  onUpdated?: () => void;
}

const HABIT_ICONS = [ '🌱', '📚', '🧠', '💧', '📵', '🏃', '✍️' ];

export const HabitsGoalsSheet: React.FC<HabitsGoalsSheetProps> = ( {
  visible,
  onClose,
  userId,
  subjects,
  todayMinutes,
  weeklyMinutes,
  onUpdated,
} ) => {
  const { colors, hapticsEnabled } = useSettingsStore();
  const [ tab, setTab ] = useState<'habits' | 'goals'>( 'habits' );
  const [ habits, setHabits ] = useState<Habit[]>( [] );
  const [ completions, setCompletions ] = useState<HabitCompletion[]>( [] );
  const [ goals, setGoals ] = useState<StudyGoal[]>( [] );

  const [ habitTitle, setHabitTitle ] = useState( '' );
  const [ habitIcon, setHabitIcon ] = useState( '🌱' );
  const [ habitFrequency, setHabitFrequency ] = useState<HabitFrequency>( 'daily' );
  const [ habitMetric, setHabitMetric ] = useState<HabitAutoMetric>( 'manual' );
  const [ habitTarget, setHabitTarget ] = useState( '1' );

  const [ goalType, setGoalType ] = useState<GoalType>( 'weekly' );
  const [ goalMinutes, setGoalMinutes ] = useState( '600' );
  const [ goalSubjectId, setGoalSubjectId ] = useState<string | null>( null );

  const todayKey = getCurrentLocalDate();

  const loadAll = useCallback( async () => {
    const [ loadedHabits, loadedCompletions, loadedGoals ] = await Promise.all( [
      habitRepository.getHabits( userId ),
      habitRepository.getCompletions( userId ),
      goalRepository.getAll( userId ),
    ] );
    setHabits( loadedHabits );
    setCompletions( loadedCompletions );
    setGoals( loadedGoals );
  }, [ userId ] );

  useEffect( () => {
    if ( !visible ) return;
    const id = setTimeout( () => {
      void loadAll();
    }, 0 );
    return () => clearTimeout( id );
  }, [ visible, loadAll ] );

  const handleAddHabit = async () => {
    if ( !habitTitle.trim() ) {
      Alert.alert( 'Habit name required', 'Enter a short title for your habit.' );
      return;
    }
    const targetVal = parseInt( habitTarget, 10 ) || 1;
    await habitRepository.createHabit( userId, {
      title: habitTitle.trim(),
      icon: habitIcon,
      frequency: habitFrequency,
      auto_metric: habitMetric,
      target_value: targetVal,
    } );
    setHabitTitle( '' );
    setHabitTarget( '1' );
    await loadAll();
    onUpdated?.();
  };

  const handleToggleHabit = async ( habitId: string ) => {
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    await habitRepository.toggleCompletion( userId, habitId, todayKey );
    await loadAll();
    onUpdated?.();
  };

  const handleDeleteHabit = ( habitId: string, title: string ) => {
    Alert.alert( 'Delete habit?', `Remove "${ title }" and its history?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await habitRepository.deleteHabit( userId, habitId );
          await loadAll();
          onUpdated?.();
        },
      },
    ] );
  };

  const handleAddGoal = async () => {
    const mins = parseInt( goalMinutes, 10 );
    if ( Number.isNaN( mins ) || mins < 10 || mins > 10000 ) {
      Alert.alert( 'Invalid target', 'Enter target minutes between 10 and 10,000.' );
      return;
    }
    if ( goalType === 'subject' && !goalSubjectId ) {
      Alert.alert( 'Select a subject', 'Choose a subject for this subject-specific goal.' );
      return;
    }
    await goalRepository.create( userId, {
      goal_type: goalType,
      target_minutes: mins,
      subject_id: goalType === 'subject' ? goalSubjectId : null,
      period_start: todayKey,
      period_end: null,
    } );
    await loadAll();
    onUpdated?.();
  };

  const handleDeleteGoal = async ( goalId: string ) => {
    await goalRepository.delete( userId, goalId );
    await loadAll();
    onUpdated?.();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Habits & Study Goals"
      subtitle="Build steady routines and track custom targets"
    >
      <View style={styles.tabRow}>
        <Chip label={`Habits (${ habits.length })`} selected={tab === 'habits'} onPress={() => setTab( 'habits' )} style={styles.tabChip} />
        <Chip label={`Study Goals (${ goals.length })`} selected={tab === 'goals'} onPress={() => setTab( 'goals' )} style={styles.tabChip} />
      </View>

      {tab === 'habits' ? (
        <View style={styles.section}>
          {habits.map( ( habit ) => {
            const habitDates = completions
              .filter( ( c ) => c.habit_id === habit.id )
              .map( ( c ) => c.completed_date );
            const doneToday = habitDates.includes( todayKey );
            const streak = computeHabitStreak( habitDates, todayKey );
            const dueToday = isHabitDueOnDate( habit );

            return (
              <View
                key={habit.id}
                style={[
                  styles.itemRow,
                  { backgroundColor: colors.surfaceSecondary, borderColor: doneToday ? colors.accent : colors.borderSubtle },
                ]}
              >
                <TouchableOpacity
                  onPress={() => void handleToggleHabit( habit.id )}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: doneToday }}
                  style={styles.itemMain}
                >
                  <Ionicons
                    name={doneToday ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={doneToday ? colors.accent : colors.textSecondary}
                  />
                  <View style={styles.itemCopy}>
                    <Text style={[ styles.itemTitle, { color: colors.text } ]}>
                      {habit.icon} {habit.title}
                    </Text>
                    <Text style={[ styles.itemMeta, { color: colors.textSecondary } ]}>
                      {habit.frequency} · {streak}d streak
                      {!dueToday ? ' · Rest day' : ''}
                      {habit.auto_metric !== 'manual' ? ` · Auto (${ habit.target_value } ${ habit.auto_metric.replace( '_', ' ' ) })` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDeleteHabit( habit.id, habit.title )}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${ habit.title }`}
                  style={styles.deleteBtn}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
            );
          } )}

          <View style={[ styles.formBox, { borderColor: colors.borderSubtle, backgroundColor: colors.background } ]}>
            <Text style={[ styles.formHeading, { color: colors.text } ]}>Add a Habit</Text>
            <TextInputField
              label="Habit title"
              value={habitTitle}
              onChangeText={setHabitTitle}
              placeholder="e.g. Review flashcards or Study 60m"
            />
            <View style={styles.iconRow}>
              {HABIT_ICONS.map( ( ic ) => (
                <TouchableOpacity
                  key={ic}
                  onPress={() => setHabitIcon( ic )}
                  style={[
                    styles.iconBtn,
                    {
                      backgroundColor: habitIcon === ic ? colors.accentLight : colors.surfaceSecondary,
                      borderColor: habitIcon === ic ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 18 }}>{ic}</Text>
                </TouchableOpacity>
              ) )}
            </View>
            <View style={styles.chipRow}>
              {( [ 'daily', 'weekly', 'custom' ] as HabitFrequency[] ).map( ( freq ) => (
                <Chip
                  key={freq}
                  label={freq.charAt( 0 ).toUpperCase() + freq.slice( 1 )}
                  selected={habitFrequency === freq}
                  onPress={() => setHabitFrequency( freq )}
                />
              ) )}
            </View>
            <View style={styles.chipRow}>
              {( [
                { id: 'manual', label: 'Manual' },
                { id: 'focus_minutes', label: 'Focus mins' },
                { id: 'tasks', label: 'Tasks' },
                { id: 'flashcards', label: 'Flashcards' },
              ] as const ).map( ( m ) => (
                <Chip
                  key={m.id}
                  label={m.label}
                  selected={habitMetric === m.id}
                  onPress={() => setHabitMetric( m.id )}
                />
              ) )}
            </View>
            {habitMetric !== 'manual' ? (
              <TextInputField
                label="Daily auto-complete target"
                value={habitTarget}
                onChangeText={setHabitTarget}
                keyboardType="number-pad"
              />
            ) : null}
            <Button title="Create Habit" onPress={() => void handleAddHabit()} variant="primary" size="md" />
          </View>
        </View>
      ) : (
        <View style={styles.section}>
          {goals.map( ( goal ) => {
            const sub = goal.subject_id ? subjects.find( ( s ) => s.id === goal.subject_id ) : null;
            const currentMins = goal.goal_type === 'daily'
              ? todayMinutes
              : goal.goal_type === 'subject' && sub
                ? Math.round( sub.total_seconds / 60 )
                : weeklyMinutes;
            const progress = Math.min( 1, currentMins / Math.max( 1, goal.target_minutes ) );
            return (
              <View key={goal.id} style={[ styles.goalCard, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
                <View style={styles.goalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[ styles.itemTitle, { color: colors.text } ]}>
                      {goal.goal_type.toUpperCase()} GOAL {sub ? `· ${ sub.name }` : ''}
                    </Text>
                    <Text style={[ styles.itemMeta, { color: colors.textSecondary } ]}>
                      {currentMins} / {goal.target_minutes} min ({Math.round( progress * 100 )}%)
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => void handleDeleteGoal( goal.id )} style={styles.deleteBtn}>
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </TouchableOpacity>
                </View>
                <ProgressBar progress={progress} height={7} />
              </View>
            );
          } )}

          <View style={[ styles.formBox, { borderColor: colors.borderSubtle, backgroundColor: colors.background } ]}>
            <Text style={[ styles.formHeading, { color: colors.text } ]}>Add Study Goal</Text>
            <View style={styles.chipRow}>
              {( [ 'daily', 'weekly', 'monthly', 'subject' ] as GoalType[] ).map( ( gType ) => (
                <Chip
                  key={gType}
                  label={gType.charAt( 0 ).toUpperCase() + gType.slice( 1 )}
                  selected={goalType === gType}
                  onPress={() => setGoalType( gType )}
                />
              ) )}
            </View>
            {goalType === 'subject' && subjects.length > 0 ? (
              <View style={styles.chipRow}>
                {subjects.map( ( s ) => (
                  <Chip
                    key={s.id}
                    label={s.name}
                    selected={goalSubjectId === s.id}
                    onPress={() => setGoalSubjectId( s.id )}
                  />
                ) )}
              </View>
            ) : null}
            <TextInputField
              label="Target minutes"
              value={goalMinutes}
              onChangeText={setGoalMinutes}
              keyboardType="number-pad"
            />
            <Button title="Save Study Goal" onPress={() => void handleAddGoal()} variant="primary" size="md" />
          </View>
        </View>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  tabRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  tabChip: {
    flex: 1,
  },
  section: {
    gap: Spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  itemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 44,
  },
  itemCopy: {
    flex: 1,
  },
  itemTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  itemMeta: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  deleteBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBox: {
    marginTop: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  formHeading: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  iconRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  goalCard: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
} );
