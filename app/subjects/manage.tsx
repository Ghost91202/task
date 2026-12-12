import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SearchInput } from '../../components/ui/SearchInput';
import { useToastStore } from '../../components/ui/Toast';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { subjectRepository } from '../../repositories/subjectRepository';
import { formatDuration, formatMinutes } from '../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Subject, SubjectAssociations, SubjectDeleteStrategy } from '../../types';

export default function ManageSubjectsScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const { allSubjects, loadSubjects, archiveSubject, deleteSubject } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const [ search, setSearch ] = useState( '' );
  const [ statusFilter, setStatusFilter ] = useState<'active' | 'archived'>( 'active' );
  const [ refreshing, setRefreshing ] = useState( false );

  // Delete confirmation sheet/dialog with association protection
  const [ deleteTarget, setDeleteTarget ] = useState<Subject | null>( null );
  const [ associations, setAssociations ] = useState<SubjectAssociations | null>( null );
  const [ reassignTargetId, setReassignTargetId ] = useState<string | null>( null );
  const [ deleteBusy, setDeleteBusy ] = useState( false );

  useFocusEffect(
    useCallback( () => {
      void loadSubjects( userId );
    }, [ loadSubjects, userId ] )
  );

  const onRefresh = async () => {
    setRefreshing( true );
    try {
      await loadSubjects( userId );
    } finally {
      setRefreshing( false );
    }
  };

  const filteredSubjects = useMemo( () => {
    const q = search.trim().toLowerCase();
    return allSubjects.filter( ( sub ) => {
      const matchesStatus = statusFilter === 'archived' ? Boolean( sub.is_archived ) : !sub.is_archived;
      if ( !matchesStatus ) return false;
      if ( !q ) return true;
      return (
        sub.name.toLowerCase().includes( q ) ||
        ( sub.description ?? '' ).toLowerCase().includes( q )
      );
    } );
  }, [ allSubjects, search, statusFilter ] );

  const activeCount = useMemo( () => allSubjects.filter( ( s ) => !s.is_archived ).length, [ allSubjects ] );
  const archivedCount = useMemo( () => allSubjects.filter( ( s ) => Boolean( s.is_archived ) ).length, [ allSubjects ] );
  const otherActiveSubjects = useMemo(
    () => allSubjects.filter( ( s ) => !s.is_archived && s.id !== deleteTarget?.id ),
    [ allSubjects, deleteTarget?.id ]
  );

  const deleteRequest = useRef(0);
  const openDeleteFlow = async ( subject: Subject ) => {
    const request = ++deleteRequest.current;
    setDeleteTarget( subject );
    setAssociations( null );
    setReassignTargetId( null );
    try {
      const counts = await subjectRepository.getAssociations( userId, subject.id );
      if (request === deleteRequest.current) setAssociations( counts );
    } catch {
      if (request !== deleteRequest.current) return;
      setDeleteTarget(null);
      useToastStore.getState().show('Could not check linked records. Try again.', 'error');
    }
  };

  const executeArchive = async ( subject: Subject, archived: boolean ) => {
    try {
      await archiveSubject( userId, subject.id, archived );
      setDeleteTarget( null );
      useToastStore.getState().show(
        archived ? `"${ subject.name }" archived. History preserved.` : `"${ subject.name }" restored.`,
        'success'
      );
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to update subject status.',
        'error'
      );
    }
  };

  const executeDelete = async ( strategy: SubjectDeleteStrategy ) => {
    if ( !deleteTarget || !associations || deleteBusy ) return;
    if ( strategy === 'reassign' && !reassignTargetId ) {
      useToastStore.getState().show( 'Choose a destination subject first.', 'warning' );
      return;
    }
    setDeleteBusy( true );
    try {
      const targetName = deleteTarget.name;
      await deleteSubject( userId, deleteTarget.id, strategy, reassignTargetId );
      setDeleteTarget( null );
      useToastStore.getState().show( `Deleted "${ targetName }".`, 'info' );
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to delete subject.',
        'error'
      );
    } finally {
      setDeleteBusy( false );
    }
  };

  const hasAssociatedData = associations
    ? associations.sessionsCount +
        associations.tasksCount +
        associations.examsCount +
        associations.flashcardsCount +
        associations.notesCount +
        associations.decksCount + associations.goalsCount >
      0
    : false;

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.topTitleWrap}>
          <Text style={[ styles.title, { color: colors.text } ]}>Manage Subjects</Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            Organize courses, targets, and archives
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push( '/subjects/editor' as never )}
          accessibilityRole="button"
          accessibilityLabel="Create new subject"
          style={[ styles.addBtn, { backgroundColor: colors.accent } ]}
        >
          <Ionicons name="add" size={22} color={colors.onAccent} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        <SearchInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search subjects or descriptions…"
          accessibilityLabel="Search subjects"
        />

        <View style={styles.filterRow}>
          <Chip
            label={`Active (${ activeCount })`}
            selected={statusFilter === 'active'}
            onPress={() => setStatusFilter( 'active' )}
          />
          <Chip
            label={`Archived (${ archivedCount })`}
            selected={statusFilter === 'archived'}
            onPress={() => setStatusFilter( 'archived' )}
          />
        </View>

        {filteredSubjects.length === 0 ? (
          <EmptyState
            icon={statusFilter === 'archived' ? '🗂️' : '📚'}
            title={
              search.trim()
                ? 'No Matching Subjects'
                : statusFilter === 'archived'
                  ? 'No Archived Subjects'
                  : 'No Subjects Yet'
            }
            description={
              statusFilter === 'archived'
                ? 'Archived subjects preserve focus history and can be restored anytime.'
                : 'Create subjects such as Mathematics, Systems, or Biology to structure your focus time.'
            }
            actionLabel={statusFilter === 'active' && !search.trim() ? 'Create Subject' : undefined}
            onAction={
              statusFilter === 'active' && !search.trim()
                ? () => router.push( '/subjects/editor' as never )
                : undefined
            }
          />
        ) : (
          <View style={styles.list}>
            {filteredSubjects.map( ( sub ) => {
              const weeklyGoalSeconds = Math.max( 60, ( sub.goal_minutes_per_week || 300 ) * 60 );
              const ratio = Math.min( 1, sub.total_seconds / weeklyGoalSeconds );
              return (
                <Card key={sub.id} variant="outlined" style={styles.subjectCard}>
                  <View style={styles.cardTop}>
                    <View style={[ styles.iconBadge, { backgroundColor: `${ sub.color }22` } ]}>
                      <Text style={styles.iconEmoji}>{sub.icon || '📚'}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[ styles.subjectName, { color: colors.text } ]}>{sub.name}</Text>
                      {sub.description ? (
                        <Text style={[ styles.subjectDesc, { color: colors.textSecondary } ]} numberOfLines={2}>
                          {sub.description}
                        </Text>
                      ) : null}
                      <Text style={[ styles.subjectTotal, { color: colors.textTertiary } ]}>
                        Recorded: {formatDuration( sub.total_seconds )}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.progressSection}>
                    <View style={styles.progressHeader}>
                      <Text style={[ styles.goalLabel, { color: colors.textSecondary } ]}>
                        Weekly Goal: {formatMinutes( sub.goal_minutes_per_week || 300 )}
                      </Text>
                      <Text style={[ styles.goalPercent, { color: sub.color } ]}>
                        {Math.round( ratio * 100 )}%
                      </Text>
                    </View>
                    <ProgressBar
                      progress={ratio}
                      color={sub.color}
                      backgroundColor={colors.surfaceSecondary}
                      height={6}
                    />
                  </View>

                  <View style={[ styles.actionsRow, { borderTopColor: colors.borderSubtle } ]}>
                    <TouchableOpacity
                      onPress={() => router.push( `/subjects/editor?id=${ sub.id }` as never )}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${ sub.name }`}
                      style={styles.actionPill}
                    >
                      <Ionicons name="create-outline" size={16} color={colors.accent} />
                      <Text style={[ styles.actionLabel, { color: colors.accent } ]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void executeArchive( sub, !sub.is_archived )}
                      accessibilityRole="button"
                      accessibilityLabel={sub.is_archived ? `Restore ${ sub.name }` : `Archive ${ sub.name }`}
                      style={styles.actionPill}
                    >
                      <Ionicons
                        name={sub.is_archived ? 'arrow-undo-outline' : 'archive-outline'}
                        size={16}
                        color={colors.textSecondary}
                      />
                      <Text style={[ styles.actionLabel, { color: colors.textSecondary } ]}>
                        {sub.is_archived ? 'Restore' : 'Archive'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void openDeleteFlow( sub )}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${ sub.name }`}
                      style={styles.actionPill}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      <Text style={[ styles.actionLabel, { color: colors.danger } ]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </Card>
              );
            } )}
          </View>
        )}
      </ScrollView>

      {/* Safe Delete / Archive Confirmation Modal */}
      <Modal
        visible={Boolean( deleteTarget )}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setDeleteTarget( null )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Remove &ldquo;{deleteTarget?.name}&rdquo;?
            </Text>
            {associations && hasAssociatedData ? (
              <Text style={[ styles.modalCopy, { color: colors.textSecondary } ]}>
                Associated data: {associations.sessionsCount} focus session(s), {associations.tasksCount} task(s),{' '}
                {associations.examsCount} exam(s), {associations.flashcardsCount} flashcard(s),{' '}
                {associations.notesCount} journal note(s), {associations.goalsCount} goal(s), {associations.decksCount} deck(s).
                {'\n\n'}
                Historical focus sessions and exam records are always preserved unless you move them to another subject.
              </Text>
            ) : (
              <Text style={[ styles.modalCopy, { color: colors.textSecondary } ]}>
                {associations ? 'This subject has no linked records on this device.' : 'Checking linked records…'}
              </Text>
            )}

            {deleteTarget && !deleteTarget.is_archived && hasAssociatedData && (
              <Button
                title="Archive Subject Instead (Recommended)"
                variant="primary"
                onPress={() => void executeArchive( deleteTarget, true )}
                style={{ width: '100%' }}
              />
            )}

            {hasAssociatedData && otherActiveSubjects.length > 0 && (
              <View style={styles.reassignBox}>
                <Text style={[ styles.reassignTitle, { color: colors.textSecondary } ]}>
                  OR MOVE LINKED ITEMS TO:
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reassignChips}>
                  {otherActiveSubjects.map( ( other ) => (
                    <Chip
                      key={other.id}
                      label={`${ other.icon || '📚' } ${ other.name }`}
                      selected={reassignTargetId === other.id}
                      onPress={() => setReassignTargetId( other.id )}
                    />
                  ) )}
                </ScrollView>
                {reassignTargetId && (
                  <Button
                    title="Move Items & Delete Subject"
                    variant="outline"
                    loading={deleteBusy}
                    onPress={() => void executeDelete( 'reassign' )}
                    style={{ width: '100%' }}
                  />
                )}
              </View>
            )}

            <View style={styles.deleteActionsCol}>
              <Button
                title={hasAssociatedData ? 'Unlink History & Delete Subject' : 'Delete Subject'}
                variant="danger"
                disabled={!associations}
                loading={deleteBusy}
                onPress={() => void executeDelete( 'unlink' )}
                style={{ width: '100%' }}
              />
              {associations && associations.tasksCount > 0 && (
                <Button
                  title="Delete Pending Tasks & Unlink History"
                  variant="outline"
                  loading={deleteBusy}
                  onPress={() => void executeDelete( 'delete_tasks' )}
                  style={{ width: '100%' }}
                />
              )}
              <Button
                title="Cancel"
                variant="ghost"
                onPress={() => setDeleteTarget( null )}
                style={{ width: '100%' }}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 62,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitleWrap: { flex: 1 },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  addBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
  },
  filterRow: { flexDirection: 'row', gap: Spacing.xs },
  list: { gap: Spacing.md },
  subjectCard: { padding: Spacing.base, gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: { fontSize: 22 },
  subjectName: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  subjectDesc: { fontSize: Typography.fontSize.xs, marginTop: 2, lineHeight: 17 },
  subjectTotal: { fontSize: Typography.fontSize.xs, marginTop: 4 },
  progressSection: { gap: 6 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  goalLabel: { fontSize: Typography.fontSize.xs },
  goalPercent: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.md,
  },
  actionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: BorderRadius[ '2xl' ],
    borderWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  modalTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  modalCopy: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  reassignBox: { gap: Spacing.xs },
  reassignTitle: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  reassignChips: { gap: Spacing.xs, paddingVertical: 2 },
  deleteActionsCol: { gap: Spacing.xs },
} );
