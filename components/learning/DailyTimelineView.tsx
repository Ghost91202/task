import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { useToastStore } from '../ui/Toast';
import { useSettingsStore } from '../../stores/settingsStore';
import { buildSmartScheduleProposal } from '../../utils/smartSchedule';
import { learningRepository } from '../../repositories/learningRepository';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { FocusSession, StudyExam, StudyTask, Subject } from '../../types';

interface DailyTimelineViewProps {
  userId: string;
  dateKey: string;
  tasks: StudyTask[];
  sessions: FocusSession[];
  exams: StudyExam[];
  subjects: Subject[];
  onRefresh: () => void | Promise<void>;
}

function parseHHMM( isoOrTime?: string | null ): number | null {
  if ( !isoOrTime ) return null;
  const match = isoOrTime.match( /(\d{2}):(\d{2})/ );
  if ( !match ) return null;
  return parseInt( match[ 1 ], 10 ) * 60 + parseInt( match[ 2 ], 10 );
}

function fmtMins( mins: number ): string {
  const h = Math.floor( mins / 60 );
  const m = mins % 60;
  return `${ String( h ).padStart( 2, '0' ) }:${ String( m ).padStart( 2, '0' ) }`;
}

export const DailyTimelineView: React.FC<DailyTimelineViewProps> = ( {
  userId,
  dateKey,
  tasks,
  sessions,
  exams,
  subjects,
  onRefresh,
} ) => {
  const { colors } = useSettingsStore();
  const [ smartSheetOpen, setSmartSheetOpen ] = useState( false );
  const [ availableHours, setAvailableHours ] = useState( 3 );
  const [ applying, setApplying ] = useState( false );

  const dayBlockedTasks = useMemo( () => {
    return tasks
      .filter( ( t ) => t.scheduled_start && t.scheduled_start.startsWith( dateKey ) )
      .map( ( t ) => {
        const startMin = parseHHMM( t.scheduled_start?.slice( 11, 16 ) ) ?? 9 * 60;
        const endMin = parseHHMM( t.scheduled_end?.slice( 11, 16 ) ) ?? startMin + ( t.estimated_minutes || 30 );
        return { task: t, startMin, endMin };
      } )
      .sort( ( a, b ) => a.startMin - b.startMin );
  }, [ dateKey, tasks ] );

  const overlaps = useMemo( () => {
    const ids = new Set<string>();
    for ( let i = 0; i < dayBlockedTasks.length; i++ ) {
      for ( let j = i + 1; j < dayBlockedTasks.length; j++ ) {
        if ( dayBlockedTasks[ i ].endMin > dayBlockedTasks[ j ].startMin ) {
          ids.add( dayBlockedTasks[ i ].task.id );
          ids.add( dayBlockedTasks[ j ].task.id );
        }
      }
    }
    return ids;
  }, [ dayBlockedTasks ] );

  const unscheduledTasks = useMemo(
    () => tasks.filter( ( t ) => !t.completed_at && !t.scheduled_start ).slice( 0, 6 ),
    [ tasks ]
  );

  const dayExams = useMemo(
    () => exams.filter( ( e ) => e.exam_date.slice( 0, 10 ) === dateKey ),
    [ dateKey, exams ]
  );

  const daySessions = useMemo(
    () => sessions.filter( ( s ) => s.status === 'completed' && s.start_time.slice( 0, 10 ) === dateKey ),
    [ dateKey, sessions ]
  );

  const proposal = useMemo(
    () =>
      buildSmartScheduleProposal( {
        dateKey,
        tasks,
        exams,
        availableHours,
      } ),
    [ availableHours, dateKey, exams, tasks ]
  );

  const shiftBlock = async ( task: StudyTask, deltaMins: number ) => {
    const curStart = parseHHMM( task.scheduled_start?.slice( 11, 16 ) ) ?? 9 * 60;
    const curEnd = parseHHMM( task.scheduled_end?.slice( 11, 16 ) ) ?? curStart + ( task.estimated_minutes || 30 );
    const dur = Math.max( 15, curEnd - curStart );
    const nextStart = Math.max( 6 * 60, Math.min( 22 * 60, curStart + deltaMins ) );
    const nextEnd = Math.min( 23 * 60 + 45, nextStart + dur );
    await learningRepository.updateTask( userId, task.id, {
      scheduled_start: `${ dateKey }T${ fmtMins( nextStart ) }:00`,
      scheduled_end: `${ dateKey }T${ fmtMins( nextEnd ) }:00`,
    } );
    await onRefresh();
  };

  const quickScheduleTask = async ( task: StudyTask ) => {
    const nextSlotStart = dayBlockedTasks.length > 0
      ? Math.min( 21 * 60, dayBlockedTasks[ dayBlockedTasks.length - 1 ].endMin + 10 )
      : 9 * 60;
    const dur = Math.max( 15, Math.min( 180, task.estimated_minutes || 30 ) );
    await learningRepository.updateTask( userId, task.id, {
      scheduled_start: `${ dateKey }T${ fmtMins( nextSlotStart ) }:00`,
      scheduled_end: `${ dateKey }T${ fmtMins( Math.min( 23 * 60 + 45, nextSlotStart + dur ) ) }:00`,
    } );
    useToastStore.getState().show( `Scheduled "${ task.title }" at ${ fmtMins( nextSlotStart ) }.`, 'success' );
    await onRefresh();
  };

  const applySmartProposal = async () => {
    if ( proposal.blocks.length === 0 ) return;
    setApplying( true );
    try {
      for ( const block of proposal.blocks ) {
        await learningRepository.updateTask( userId, block.taskId, {
          scheduled_start: block.scheduledStartIso,
          scheduled_end: block.scheduledEndIso,
        } );
      }
      setSmartSheetOpen( false );
      useToastStore.getState().show( `Scheduled ${ proposal.blocks.length } time blocks.`, 'success' );
      await onRefresh();
    } finally {
      setApplying( false );
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <Text style={[ styles.heading, { color: colors.text } ]}>Daily timeline</Text>
        <TouchableOpacity
          onPress={() => setSmartSheetOpen( true )}
          accessibilityRole="button"
          accessibilityLabel="Auto-suggest study schedule"
          style={[ styles.smartBtn, { backgroundColor: colors.accentLight } ]}
        >
          <Ionicons name="sparkles-outline" size={14} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '700' }}>
            Smart plan
          </Text>
        </TouchableOpacity>
      </View>

      {overlaps.size > 0 && (
        <View style={[ styles.warnBanner, { backgroundColor: colors.warningLight, borderColor: colors.warning } ]}>
          <Ionicons name="warning-outline" size={16} color={colors.warning} />
          <Text style={{ color: colors.text, fontSize: Typography.fontSize.xs, flex: 1 }}>
            {overlaps.size} time blocks overlap on this day. Tap +30m or -30m to adjust.
          </Text>
        </View>
      )}

      {dayExams.map( ( exam ) => (
        <View key={exam.id} style={[ styles.blockRow, { borderColor: colors.danger, backgroundColor: colors.dangerLight } ]}>
          <Text style={[ styles.timeCol, { color: colors.danger } ]} tabularNums>
            {exam.start_time ?? '09:00'}
          </Text>
          <View style={styles.blockBody}>
            <Text style={[ styles.blockTitle, { color: colors.text } ]}>Exam: {exam.title}</Text>
          </View>
        </View>
      ) )}

      {dayBlockedTasks.length === 0 && daySessions.length === 0 ? (
        <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
          No time blocks placed yet. Tap Smart plan or schedule an unplaced task below.
        </Text>
      ) : (
        dayBlockedTasks.map( ( { task, startMin, endMin } ) => {
          const subject = subjects.find( ( s ) => s.id === task.subject_id );
          const hasOverlap = overlaps.has( task.id );
          return (
            <View
              key={task.id}
              style={[
                styles.blockRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: hasOverlap ? colors.warning : colors.borderSubtle,
                },
              ]}
            >
              <View style={styles.timeColWrap}>
                <Text style={[ styles.timeCol, { color: colors.accent } ]} tabularNums>
                  {fmtMins( startMin )}
                </Text>
                <Text style={{ color: colors.textTertiary, fontSize: 10 }} tabularNums>
                  {fmtMins( endMin )}
                </Text>
              </View>
              <View style={styles.blockBody}>
                <Text style={[ styles.blockTitle, { color: colors.text } ]} numberOfLines={1}>
                  {task.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                  {subject?.name ?? 'General'} · {endMin - startMin}m
                </Text>
              </View>
              <View style={styles.slotActions}>
                <TouchableOpacity
                  onPress={() => void shiftBlock( task, -30 )}
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${ task.title } 30 minutes earlier`}
                  style={styles.slotBtn}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>-30m</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void shiftBlock( task, 30 )}
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${ task.title } 30 minutes later`}
                  style={styles.slotBtn}
                >
                  <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>+30m</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        } )
      )}

      {unscheduledTasks.length > 0 && (
        <View style={styles.inboxWrap}>
          <Text style={[ styles.inboxLabel, { color: colors.textSecondary } ]}>
            UNSCHEDULED INBOX (TAP TO PLACE)
          </Text>
          <View style={styles.chipWrap}>
            {unscheduledTasks.map( ( task ) => (
              <Chip
                key={task.id}
                label={`+ ${ task.title.slice( 0, 22 ) } (${ task.estimated_minutes }m)`}
                onPress={() => void quickScheduleTask( task )}
              />
            ) )}
          </View>
        </View>
      )}

      <BottomSheet
        visible={smartSheetOpen}
        onClose={() => setSmartSheetOpen( false )}
        title="Smart study schedule"
      >
        <View style={styles.sheetBody}>
          <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
            Choose available study hours for {dateKey}. Existing time blocks stay untouched.
          </Text>
          <View style={styles.chipWrap}>
            {[ 1, 2, 3, 4, 6 ].map( ( hrs ) => (
              <Chip
                key={hrs}
                label={`${ hrs }h free`}
                selected={availableHours === hrs}
                onPress={() => setAvailableHours( hrs )}
              />
            ) )}
          </View>

          {proposal.blocks.length === 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
              No unscheduled tasks fit into this window.
            </Text>
          ) : (
            proposal.blocks.map( ( block ) => (
              <View
                key={block.taskId}
                style={[ styles.proposalRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
              >
                <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '700' }} tabularNums>
                  {block.scheduledStartIso.slice( 11, 16 )}–{block.scheduledEndIso.slice( 11, 16 )}
                </Text>
                <Text style={{ color: colors.text, fontSize: Typography.fontSize.xs, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                  {block.title}
                </Text>
                <Text style={{ color: colors.textTertiary, fontSize: 11 }}>{block.reason}</Text>
              </View>
            ) )
          )}

          {proposal.unplacedTasks.length > 0 && (
            <Text style={{ color: colors.warning, fontSize: Typography.fontSize.xs }}>
              {proposal.unplacedTasks.length} task(s) could not fit in {availableHours}h without overloading your day.
            </Text>
          )}

          <Button
            title={`Apply ${ proposal.blocks.length } proposed block${ proposal.blocks.length === 1 ? '' : 's' }`}
            disabled={proposal.blocks.length === 0}
            loading={applying}
            onPress={() => void applySmartProposal()}
          />
        </View>
      </BottomSheet>
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: {
    marginTop: Spacing.md,
    gap: Spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  smartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    minHeight: 36,
    borderRadius: BorderRadius.full,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: TouchTarget.minimum,
  },
  timeColWrap: {
    width: 48,
  },
  timeCol: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  blockBody: {
    flex: 1,
    minWidth: 0,
  },
  blockTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  slotActions: {
    flexDirection: 'row',
    gap: 4,
  },
  slotBtn: {
    minWidth: 40,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxWrap: {
    marginTop: Spacing.xs,
    gap: Spacing.xs,
  },
  inboxLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  sheetBody: {
    gap: Spacing.md,
  },
  proposalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
} );
