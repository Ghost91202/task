import {AppText as Text} from '../../components/ui/AppText';
import { useLocalSearchParams } from 'expo-router';
import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { EmptyState } from '../../components/ui/EmptyState';
import { SUBJECT_COLORS } from '../../constants/focusModes';
import { formatDuration, formatMinutes } from '../../utils/timeUtils';
import type { Subject } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { LearnHub } from '../../components/learning/LearnHub';

const EMOJI_OPTIONS = [ '📚', '💻', '📐', '🔬', '🎨', '📝', '🌍', '💼', '⚡', '🧠' ];

export default function SubjectsScreen() {
  const {section, opened} = useLocalSearchParams<{section?: string; opened?: string}>();
  const targetSection =
    section === 'cards' || section === 'planner' || section === 'exams' || section === 'journal'
      ? section
      : undefined;
  const { user } = useAuthStore();
  const reducedMotion = useSettingsStore(state => state.reducedMotion);
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects, createSubject, updateSubject, deleteSubject } =
    useSubjectStore();

  const [ modalVisible, setModalVisible ] = useState( false );
  const [ editingSubject, setEditingSubject ] = useState<Subject | null>( null );
  const [ name, setName ] = useState( '' );
  const [ color, setColor ] = useState( SUBJECT_COLORS[ 0 ] );
  const [ icon, setIcon ] = useState( '📚' );
  const [ goalHours, setGoalHours ] = useState( '5' );
  const [manageVisit, setManageVisit] = useState<string | null>(null);
  const visit = opened ?? 'default';
  const showLearnHub = manageVisit !== visit;

  const userId = user?.id || 'guest_user';

  useEffect( () => {
    loadSubjects( userId );
  }, [ loadSubjects, userId ] );

  const openCreateModal = () => {
    setEditingSubject( null );
    setName( '' );
    setColor( SUBJECT_COLORS[ 0 ] );
    setIcon( '📚' );
    setGoalHours( '5' );
    setModalVisible( true );
  };

  const openEditModal = ( sub: Subject ) => {
    setEditingSubject( sub );
    setName( sub.name );
    setColor( sub.color );
    setIcon( sub.icon || '📚' );
    setGoalHours( String( Math.round( sub.goal_minutes_per_week / 60 ) || 5 ) );
    setModalVisible( true );
  };

  const handleSave = async () => {
    if ( !name.trim() ) {
      Alert.alert( 'Required', 'Please enter a subject name.' );
      return;
    }

    const weeklyGoalMins = ( parseInt( goalHours, 10 ) || 5 ) * 60;

    if ( editingSubject ) {
      await updateSubject( userId, editingSubject.id, {
        name: name.trim(),
        color,
        icon,
        goal_minutes_per_week: weeklyGoalMins,
      } );
    } else {
      await createSubject( userId, {
        name: name.trim(),
        color,
        icon,
        goal_minutes_per_week: weeklyGoalMins,
      } );
    }

    setModalVisible( false );
  };

  const handleDelete = ( id: string, subName: string ) => {
    Alert.alert(
      'Delete Subject',
      `Are you sure you want to delete "${ subName }"? Session history will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteSubject( userId, id ),
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      {showLearnHub ? (
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <LearnHub key={opened} initialSection={targetSection}
          userId={userId}
          subjects={subjects}
          onManageSubjects={() => setManageVisit(visit)}
        />
      </ScrollView>
      ) : (
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Button
          title="Back to Learn"
          onPress={() => setManageVisit(null)}
          variant="outline"
          size="sm"
          style={{ alignSelf: 'flex-start', marginBottom: Spacing.md }}
        />
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[ styles.title, { color: colors.text } ]}>Study Subjects</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Organize your curriculum & monitor progress
            </Text>
          </View>

          <TouchableOpacity
            onPress={openCreateModal}
            style={[ styles.addBtn, { backgroundColor: colors.accent } ]}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Subjects List */}
        {subjects.length === 0 ? (
          <EmptyState
            icon="📚"
            title="No Subjects Yet"
            description="Create your first subject such as Mathematics or Computer Science to organize your study hours."
            actionLabel="Create Subject"
            onAction={openCreateModal}
          />
        ) : (
          <View style={styles.list}>
            {subjects.map( ( sub ) => {
              const weeklyGoalSeconds = ( sub.goal_minutes_per_week || 300 ) * 60;
              const progressRatio = Math.min( 1, sub.total_seconds / weeklyGoalSeconds );

              return (
                <Card key={sub.id} variant="outlined" style={styles.subjectCard}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardTopLeft}>
                      <View
                        style={[
                          styles.iconContainer,
                          { backgroundColor: `${ sub.color }20` },
                        ]}
                      >
                        <Text style={styles.iconText}>{sub.icon || '📚'}</Text>
                      </View>
                      <View>
                        <Text style={[ styles.subjectName, { color: colors.text } ]}>
                          {sub.name}
                        </Text>
                        <Text style={[ styles.subjectTotal, { color: colors.textSecondary } ]}>
                          Total: {formatDuration( sub.total_seconds )}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.cardActions}>
                      <TouchableOpacity
                        onPress={() => openEditModal( sub )}
                        style={styles.actionIconBtn}
                        hitSlop={8}
                      >
                        <Ionicons name="pencil" size={18} color={colors.textSecondary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDelete( sub.id, sub.name )}
                        style={styles.actionIconBtn}
                        hitSlop={8}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Weekly Goal Progress */}
                  <View style={styles.progressContainer}>
                    <View style={styles.progressHeader}>
                      <Text style={[ styles.goalLabel, { color: colors.textTertiary } ]}>
                        Weekly Target: {formatMinutes( sub.goal_minutes_per_week || 300 )}
                      </Text>
                      <Text style={[ styles.goalPercent, { color: colors.textSecondary } ]}>
                        {Math.round( progressRatio * 100 )}%
                      </Text>
                    </View>
                    <ProgressBar
                      progress={progressRatio}
                      color={sub.color}
                      backgroundColor={colors.surfaceSecondary}
                      height={6}
                    />
                  </View>
                </Card>
              );
            } )}
          </View>
        )}
      </ScrollView>
      )}

      {/* Create / Edit Subject Modal */}
      <Modal
        visible={modalVisible && !showLearnHub}
        transparent
        animationType={reducedMotion ? "none" : "fade"}
        onRequestClose={() => setModalVisible( false )}
      >
        <SafeAreaView style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalContent, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              {editingSubject ? 'Edit Subject' : 'New Study Subject'}
            </Text>

            {/* Name Input */}
            <Text style={[ styles.inputLabel, { color: colors.textSecondary } ]}>
              SUBJECT NAME
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              placeholder="e.g. Data Structures"
              placeholderTextColor={colors.textTertiary}
              value={name}
              onChangeText={setName}
            />

            {/* Icon Selection */}
            <Text style={[ styles.inputLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>
              ICON
            </Text>
            <View style={styles.emojiRow}>
              {EMOJI_OPTIONS.map( ( e ) => (
                <TouchableOpacity
                  key={e}
                  onPress={() => setIcon( e )}
                  style={[
                    styles.emojiBtn,
                    {
                      backgroundColor: icon === e ? colors.accentLight : 'transparent',
                      borderColor: icon === e ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 20 }}>{e}</Text>
                </TouchableOpacity>
              ) )}
            </View>

            {/* Color Palette */}
            <Text style={[ styles.inputLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>
              THEME COLOR
            </Text>
            <View style={styles.colorPalette}>
              {SUBJECT_COLORS.map( ( c ) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => setColor( c )}
                  style={[
                    styles.colorCircle,
                    {
                      backgroundColor: c,
                      borderColor: color === c ? colors.text : 'transparent',
                      borderWidth: color === c ? 2 : 0,
                    },
                  ]}
                />
              ) )}
            </View>

            {/* Weekly Target Goal in Hours */}
            <Text style={[ styles.inputLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>
              WEEKLY TARGET (HOURS)
            </Text>
            <TextInput
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              keyboardType="number-pad"
              placeholder="5"
              placeholderTextColor={colors.textTertiary}
              value={goalHours}
              onChangeText={setGoalHours}
              maxLength={2}
            />

            {/* Action Buttons */}
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                onPress={() => setModalVisible( false )}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
              />
              <Button
                title="Save Subject"
                onPress={handleSave}
                variant="primary"
                size="md"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing[ '3xl' ],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    marginTop: 2,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: Spacing.md,
  },
  subjectCard: {
    padding: Spacing.base,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  cardTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 22,
  },
  subjectName: {
    fontSize: Typography.fontSize.md,
    fontWeight: '600',
  },
  subjectTotal: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  cardActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionIconBtn: {
    padding: Spacing.xs,
  },
  progressContainer: {
    marginTop: Spacing.xs,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  goalLabel: {
    fontSize: Typography.fontSize.xs,
  },
  goalPercent: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalContent: {
    width: '100%',
    borderRadius: BorderRadius[ '2xl' ],
    padding: Spacing.xl,
  },
  modalTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginBottom: Spacing.lg,
    textAlign: 'center',
  },
  inputLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wider,
    marginBottom: 6,
  },
  modalInput: {
    height: 48,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    fontSize: Typography.fontSize.base,
    borderWidth: 1,
  },
  emojiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  emojiBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorPalette: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  colorCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.xl,
  },
} );
