import React, { useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '../../utils/appAlert';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { ProgressBar } from '../ui/ProgressBar';
import { plannerRepository } from '../../repositories/plannerRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { computeGoalRollup, getPeriodKeysForDate } from '../../utils/plannerHierarchy';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { FocusSession, LongTermGoal, LongTermGoalLevel, StudyTask, Subject } from '../../types';

const MONTHS_SHORT = [ 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec' ];
const LEVELS: { id: LongTermGoalLevel; label: string }[] = [
  { id: 'annual', label: 'Annual' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'weekly', label: 'Weekly' },
];

interface YearlyGoalsPanelProps {
  userId: string;
  year: number;
  onChangeYear: ( year: number ) => void;
  goals: LongTermGoal[];
  tasks: StudyTask[];
  sessions: FocusSession[];
  subjects: Subject[];
  onRefresh: () => Promise<void>;
  onOpenMonth: ( year: number, monthIndex: number ) => void;
  onQuickCreateTaskForGoal: ( goal: LongTermGoal ) => void;
}

export const YearlyGoalsPanel: React.FC<YearlyGoalsPanelProps> = ( {
  userId,
  year,
  onChangeYear,
  goals,
  tasks,
  sessions,
  subjects,
  onRefresh,
  onOpenMonth,
  onQuickCreateTaskForGoal,
} ) => {
  const { colors } = useSettingsStore();

  const [ showForm, setShowForm ] = useState( false );
  const [ level, setLevel ] = useState<LongTermGoalLevel>( 'annual' );
  const [ title, setTitle ] = useState( '' );
  const [ targetHours, setTargetHours ] = useState( '20' );
  const [ parentId, setParentId ] = useState<string | null>( null );
  const [ selectedSubjectId, setSelectedSubjectId ] = useState<string | null>( null );
  const [ busy, setBusy ] = useState( false );

  const currentPeriod = getPeriodKeysForDate( new Date( year, new Date().getMonth(), new Date().getDate() ) );

  const getDefaultPeriodKey = ( lvl: LongTermGoalLevel ): string => {
    if ( lvl === 'annual' ) return String( year );
    if ( lvl === 'quarterly' ) return `${ year }-Q${ Math.ceil( ( new Date().getMonth() + 1 ) / 3 ) }`;
    if ( lvl === 'monthly' ) return `${ year }-${ String( new Date().getMonth() + 1 ).padStart( 2, '0' ) }`;
    return currentPeriod.week;
  };

  const handleCreateGoal = async () => {
    if ( !title.trim() ) return;
    setBusy( true );
    try {
      const hours = Math.max( 0, parseInt( targetHours, 10 ) || 0 );
      await plannerRepository.createGoal( userId, {
        level,
        title: title.trim(),
        parentGoalId: parentId,
        subjectId: selectedSubjectId,
        periodKey: getDefaultPeriodKey( level ),
        targetMinutes: hours * 60,
      } );
      setTitle( '' );
      setParentId( null );
      setShowForm( false );
      await onRefresh();
    } finally {
      setBusy( false );
    }
  };

  const yearGoals = goals.filter( ( g ) => g.period_key.startsWith( String( year ) ) );
  const parentCandidates = yearGoals.filter( ( g ) =>
    level === 'quarterly'
      ? g.level === 'annual'
      : level === 'monthly'
        ? g.level === 'annual' || g.level === 'quarterly'
        : level === 'weekly'
          ? g.level === 'monthly' || g.level === 'quarterly'
          : false
  );

  return (
    <View style={styles.wrap}>
      {/* Year Navigation */}
      <View style={styles.yearNav}>
        <TouchableOpacity onPress={() => onChangeYear( year - 1 )} style={styles.navBtn} accessibilityLabel="Previous year">
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.yearTitle, { color: colors.text } ]}>{year} Overview</Text>
        <TouchableOpacity onPress={() => onChangeYear( year + 1 )} style={styles.navBtn} accessibilityLabel="Next year">
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* 12-Month Grid (tap any month -> opens Monthly Planner) */}
      <View style={styles.monthGrid}>
        {MONTHS_SHORT.map( ( label, monthIdx ) => {
          const prefix = `${ year }-${ String( monthIdx + 1 ).padStart( 2, '0' ) }`;
          const monthTasks = tasks.filter( ( t ) => t.due_at && t.due_at.startsWith( prefix ) );
          const done = monthTasks.filter( ( t ) => Boolean( t.completed_at ) ).length;
          const monthGoals = yearGoals.filter( ( g ) => g.level === 'monthly' && g.period_key === prefix );
          const isCurrent = new Date().getFullYear() === year && new Date().getMonth() === monthIdx;

          return (
            <TouchableOpacity
              key={label}
              onPress={() => onOpenMonth( year, monthIdx )}
              accessibilityRole="button"
              style={[
                styles.monthCard,
                {
                  backgroundColor: isCurrent ? colors.accentLight : colors.surface,
                  borderColor: isCurrent ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={[ styles.monthName, { color: isCurrent ? colors.accent : colors.text } ]}>{label}</Text>
              <Text style={[ styles.monthMeta, { color: colors.textSecondary } ]}>
                {monthTasks.length > 0 ? `${ done }/${ monthTasks.length } tasks` : monthGoals.length > 0 ? `${ monthGoals.length } goals` : 'No tasks'}
              </Text>
            </TouchableOpacity>
          );
        } )}
      </View>

      {/* Connected Goal Hierarchy */}
      <View style={styles.goalsHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Goal Hierarchy</Text>
          <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
            Annual → Quarterly → Monthly → Weekly targets roll up from tasks
          </Text>
        </View>
        <Button
          title={showForm ? 'Close' : '+ Goal'}
          size="sm"
          variant="outline"
          onPress={() => setShowForm( ( v ) => !v )}
        />
      </View>

      {showForm && (
        <Card variant="outlined" style={styles.formCard}>
          <View style={styles.chipWrap}>
            {LEVELS.map( ( lvl ) => (
              <Chip
                key={lvl.id}
                label={lvl.label}
                selected={level === lvl.id}
                onPress={() => {
                  setLevel( lvl.id );
                  setParentId( null );
                }}
              />
            ) )}
          </View>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={`e.g. Complete ${ year } syllabus milestone`}
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
          />
          <TextInput
            value={targetHours}
            onChangeText={setTargetHours}
            keyboardType="number-pad"
            placeholder="Target study hours (optional)"
            placeholderTextColor={colors.textTertiary}
            style={[ styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceSecondary } ]}
          />
          {parentCandidates.length > 0 && (
            <View style={styles.chipWrap}>
              <Chip label="Top-level" selected={!parentId} onPress={() => setParentId( null )} />
              {parentCandidates.map( ( p ) => (
                <Chip
                  key={p.id}
                  label={`Under: ${ p.title.slice( 0, 22 ) }`}
                  selected={parentId === p.id}
                  onPress={() => setParentId( p.id )}
                />
              ) )}
            </View>
          )}
          {subjects.length > 0 && (
            <View style={styles.chipWrap}>
              <Chip label="Any subject" selected={!selectedSubjectId} onPress={() => setSelectedSubjectId( null )} />
              {subjects.slice( 0, 5 ).map( ( s ) => (
                <Chip
                  key={s.id}
                  label={s.name}
                  selected={selectedSubjectId === s.id}
                  onPress={() => setSelectedSubjectId( s.id )}
                />
              ) )}
            </View>
          )}
          <Button title="Save Goal" loading={busy} onPress={() => void handleCreateGoal()} />
        </Card>
      )}

      {yearGoals.length === 0 ? (
        <Card variant="flat" style={styles.emptyCard}>
          <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
            No annual, quarterly, monthly, or weekly goals added for {year} yet. Tap &ldquo;+ Goal&rdquo; to connect long-term goals to your daily study tasks.
          </Text>
        </Card>
      ) : (
        yearGoals.map( ( goal ) => {
          const rollup = computeGoalRollup( goal, goals, tasks, sessions );
          const pct = Math.round( rollup.progressRatio * 100 );
          const parentGoal = goal.parent_goal_id ? goals.find( ( g ) => g.id === goal.parent_goal_id ) : null;
          const done = goal.status === 'completed';

          return (
            <Card key={goal.id} variant="outlined" style={styles.goalCard}>
              <View style={styles.goalTop}>
                <TouchableOpacity
                  onPress={async () => {
                    await plannerRepository.toggleGoalStatus( userId, goal.id, !done );
                    await onRefresh();
                  }}
                  style={{ flex: 1 }}
                >
                  <Text style={[ styles.goalBadge, { color: colors.accent } ]}>
                    {goal.level.toUpperCase()} · {goal.period_key}
                    {parentGoal ? ` · under ${ parentGoal.title }` : ''}
                  </Text>
                  <Text style={[ styles.goalTitle, { color: done ? colors.textTertiary : colors.text } ]}>
                    {done ? '✓ ' : '○ '}{goal.title}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onQuickCreateTaskForGoal( goal )}
                  accessibilityLabel="Add task for this goal"
                  style={styles.iconBtn}
                >
                  <Ionicons name="add-circle-outline" size={20} color={colors.accent} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    Alert.alert( 'Delete goal?', `Remove "${ goal.title }" from ${ year }? Linked tasks remain intact.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => {
                          void plannerRepository.deleteGoal( userId, goal.id ).then( onRefresh );
                        },
                      },
                    ] );
                  }}
                  accessibilityLabel="Delete goal"
                  style={styles.iconBtn}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </TouchableOpacity>
              </View>
              <ProgressBar progress={rollup.progressRatio} height={6} />
              <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
                {pct}% · {rollup.completedTasks}/{rollup.totalTasks} tasks · {rollup.focusedMinutes}m
                {rollup.targetMinutes > 0 ? ` / ${ Math.round( rollup.targetMinutes / 60 ) }h target` : ''}
              </Text>
            </Card>
          );
        } )
      )}
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: { gap: Spacing.md },
  yearNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  yearTitle: { fontSize: Typography.fontSize.lg, fontWeight: '800' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  monthCard: {
    flexBasis: '31%',
    flexGrow: 1,
    maxWidth: '33%',
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.sm,
    minHeight: 62,
    justifyContent: 'center',
    gap: 2,
  },
  monthName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  monthMeta: { fontSize: 11 },
  goalsHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs },
  sectionTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  caption: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
  formCard: { padding: Spacing.md, gap: Spacing.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  input: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
  },
  emptyCard: { padding: Spacing.md },
  goalCard: { padding: Spacing.md, gap: Spacing.xs },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  goalBadge: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  goalTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700', marginTop: 2 },
  iconBtn: { minWidth: 38, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
} );
