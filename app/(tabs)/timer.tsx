import { AppText as Text } from '../../components/ui/AppText';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Alert } from '../../utils/appAlert';
import React, { useCallback, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Switch,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useTimerStore } from '../../stores/timerStore';
import { CircularTimer } from '../../components/timer/CircularTimer';
import { ReflectionModal } from '../../components/timer/ReflectionModal';
import { FocusRoomPanel } from '../../components/engagement/FocusRoomPanel';
import { WellbeingCenterPanel } from '../../components/wellbeing/WellbeingCenterPanel';
import { learningRepository } from '../../repositories/learningRepository';
import { Button } from '../../components/ui/Button';
import { FOCUS_MODES, BREAK_DURATION_OPTIONS } from '../../constants/focusModes';
import type { FocusMode, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { isDigitalWellbeingModuleAvailable } from '../../modules/digital-wellbeing';

type FocusTabView = 'timer' | 'wellbeing' | 'rooms';

export default function FocusTimerScreen() {
  const { view } = useLocalSearchParams<{ view?: string }>();
  const router = useRouter();
  const activeView: FocusTabView = view === 'rooms' ? 'rooms' : view === 'wellbeing' ? 'wellbeing' : 'timer';
  const { user } = useAuthStore();
  const {
    colors,
    resolvedTheme,
    reducedMotion,
    systemReducedMotion,
    timerAppearance,
    focusBackground,
    longBreakInterval,
    defaultLongBreakMinutes,
    defaultShortBreakMinutes,
    isPlayingSound,
    selectedSound,
    toggleAudioPlayback,
  } = useSettingsStore();
  const { subjects } = useSubjectStore();
  const {
    status,
    mode,
    remainingSeconds,
    durationSeconds,
    elapsedSeconds,
    completedCycles,
    recommendedBreakMinutes,
    selectedSubjectId,
    selectedTaskId,
    notes,
    strictFocusEnabled,
    isBreak,
    reflectionModalVisible,
    completedSessionData,
    selectMode,
    selectSubject,
    selectTask,
    setNotes,
    setStrictFocusEnabled,
    startTimer,
    pauseTimer,
    resumeTimer,
    extendSession,
    resetTimer,
    endSessionEarly,
    startBreak,
    skipBreak,
    dismissReflectionModal,
    submitReflection,
  } = useTimerStore();

  const [ subjectPickerVisible, setSubjectPickerVisible ] = useState( false );
  const [ taskPickerVisible, setTaskPickerVisible ] = useState( false );
  const [ studyTasks, setStudyTasks ] = useState<StudyTask[]>( [] );
  const [ taskLoadError, setTaskLoadError ] = useState<string | null>( null );
  const [ customDurationModalVisible, setCustomDurationModalVisible ] = useState( false );
  const [ customInput, setCustomInput ] = useState( '45' );

  const userId = user?.id || 'guest_user';
  const selectedSubject = subjects.find( ( s ) => s.id === selectedSubjectId );
  const availableTasks = studyTasks.filter( ( task ) => !task.completed_at );
  const selectedTask = studyTasks.find( ( task ) => task.id === selectedTaskId );
  const isFullscreenImmersive = timerAppearance === 'fullscreen' && ( status === 'running' || status === 'break' );
  const isStopwatch = mode === 'stopwatch' && !isBreak;

  const bgOverride = (() => {
    if ( focusBackground === 'sage_mist' ) return resolvedTheme === 'dark' ? '#11221D' : '#ECF4F0';
    if ( focusBackground === 'deep_calm' ) return resolvedTheme === 'dark' ? '#0C1724' : '#EBF1F8';
    if ( focusBackground === 'warm_paper' ) return resolvedTheme === 'dark' ? '#1E1813' : '#F6F1EA';
    return colors.background;
  })();

  useFocusEffect( useCallback( () => {
    let active = true;
    learningRepository.getTasks( userId ).then( ( loadedTasks ) => {
      if ( active ) {
        setStudyTasks( loadedTasks );
        setTaskLoadError( null );
      }
    } ).catch( ( error: unknown ) => {
      console.error( '[Timer] Could not load planner tasks:', error );
      if ( active ) setTaskLoadError( 'Study tasks could not be loaded. Try again from the Learn tab.' );
    } );
    return () => {
      active = false;
    };
  }, [ userId ] ) );

  const handleModeChange = ( newMode: FocusMode ) => {
    if ( newMode === 'custom' || newMode === 'countdown' ) {
      setCustomInput( newMode === 'countdown' ? '30' : '45' );
      if ( newMode === 'custom' ) {
        setCustomDurationModalVisible( true );
        return;
      }
    }
    selectMode( newMode );
  };

  const handleApplyCustomDuration = () => {
    const mins = parseInt( customInput, 10 );
    if ( Number.isNaN( mins ) || mins < 1 || mins > 360 ) {
      Alert.alert( 'Invalid Duration', 'Please enter a duration between 1 and 360 minutes.' );
      return;
    }
    selectMode( 'custom', mins );
    setCustomDurationModalVisible( false );
  };

  const handleStartOrPause = () => {
    if ( status === 'idle' ) {
      void startTimer( userId );
    } else if ( status === 'running' ) {
      void pauseTimer();
    } else if ( status === 'paused' ) {
      void resumeTimer();
    }
  };

  const handleEndEarlyPrompt = () => {
    if ( isStopwatch ) {
      void endSessionEarly( userId );
      return;
    }
    Alert.alert(
      'End Focus Session?',
      'Are you sure you want to end this session early? Any elapsed time will be preserved.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End Session',
          style: 'destructive',
          onPress: () => void endSessionEarly( userId ),
        },
      ]
    );
  };

  const cycleNumber = ( completedCycles % longBreakInterval ) + 1;
  const breakOptions = Array.from( new Set( [ defaultShortBreakMinutes, ...BREAK_DURATION_OPTIONS, defaultLongBreakMinutes ] ) ).sort( ( a, b ) => a - b );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: bgOverride } ]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        {!isFullscreenImmersive && (
          <View style={styles.topSegmentedWrap}>
            <SegmentedControl
              options={[
                { id: 'timer', label: 'Timer' },
                { id: 'wellbeing', label: 'Wellbeing' },
                { id: 'rooms', label: 'Rooms' },
              ]}
              selectedId={activeView}
              onSelect={( next ) => router.setParams( { view: next } )}
            />
          </View>
        )}

        {activeView === 'timer' && (
          <>
            {!isBreak && !isFullscreenImmersive && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.modesRow}
              >
                {FOCUS_MODES.map( ( m ) => {
                  const isSelected = mode === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      disabled={status === 'running'}
                      onPress={() => handleModeChange( m.id )}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected, disabled: status === 'running' }}
                      style={[
                        styles.modeChip,
                        {
                          backgroundColor: isSelected ? colors.accent : colors.surfaceSecondary,
                          borderColor: isSelected ? colors.accent : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={styles.modeEmoji}>{m.icon}</Text>
                      <Text
                        style={[
                          styles.modeText,
                          { color: isSelected ? colors.onAccent : colors.text },
                        ]}
                      >
                        {m.name}
                      </Text>
                      <Text
                        style={[
                          styles.modeMinutes,
                          { color: isSelected ? colors.onAccent : colors.textSecondary },
                        ]}
                      >
                        {m.id === 'stopwatch'
                          ? '∞'
                          : m.id === 'custom' && mode === 'custom'
                            ? `${ Math.round( durationSeconds / 60 ) }m`
                            : `${ m.durationMinutes }m`}
                      </Text>
                    </TouchableOpacity>
                  );
                } )}
              </ScrollView>
            )}

            {!isFullscreenImmersive && (
              <>
                <TouchableOpacity
                  onPress={() => setSubjectPickerVisible( true )}
                  disabled={status === 'running'}
                  accessibilityRole="button"
                  accessibilityLabel={selectedSubject ? `Study subject: ${ selectedSubject.name }` : 'Select study subject'}
                  style={[
                    styles.subjectSelector,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.subjectSelectorLeft}>
                    <View
                      style={[
                        styles.subjectDot,
                        { backgroundColor: selectedSubject?.color || colors.accent },
                      ]}
                    />
                    <Text style={[ styles.subjectSelectorText, { color: colors.text } ]}>
                      {selectedSubject ? `${ selectedSubject.icon || '📚' } ${ selectedSubject.name }` : 'Select Study Subject'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setTaskPickerVisible( true )}
                  disabled={status === 'running' || status === 'paused'}
                  accessibilityRole="button"
                  accessibilityLabel={selectedTask ? `Linked task: ${ selectedTask.title }` : 'Link a planner task'}
                  style={[
                    styles.taskSelector,
                    { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.taskSelectorTextWrap}>
                    <Ionicons name="checkbox-outline" size={18} color={colors.accent} />
                    <Text style={[ styles.taskSelectorText, { color: colors.text } ]} numberOfLines={1}>
                      {selectedTask?.title ?? 'Link a planner task (optional)'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                {taskLoadError ? (
                  <Text style={[ styles.taskError, { color: colors.danger } ]}>{taskLoadError}</Text>
                ) : null}
              </>
            )}

            {/* Status / Cycle & Audio Pill */}
            <View style={styles.metaBar}>
              <View style={[ styles.metaPill, { backgroundColor: colors.surfaceSecondary } ]}>
                <Text style={[ styles.metaPillText, { color: colors.textSecondary } ]}>
                  Cycle {cycleNumber}/{longBreakInterval}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => void toggleAudioPlayback()}
                style={[ styles.metaPill, { backgroundColor: isPlayingSound ? colors.accentLight : colors.surfaceSecondary } ]}
                accessibilityRole="button"
                accessibilityLabel="Toggle ambient focus audio"
              >
                <Ionicons
                  name={isPlayingSound ? 'volume-high' : 'volume-mute-outline'}
                  size={14}
                  color={isPlayingSound ? colors.accent : colors.textSecondary}
                />
                <Text style={[ styles.metaPillText, { color: isPlayingSound ? colors.accent : colors.textSecondary } ]}>
                  {isPlayingSound ? `Playing ${ selectedSound.replace( '_', ' ' ) }` : 'Ambient sound'}
                </Text>
              </TouchableOpacity>
              {strictFocusEnabled && (
                <View style={[ styles.metaPill, { backgroundColor: colors.accentLight } ]}>
                  <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
                  <Text style={[ styles.metaPillText, { color: colors.accent } ]}>Strict</Text>
                </View>
              )}
            </View>

            <CircularTimer
              remainingSeconds={remainingSeconds}
              totalDurationSeconds={durationSeconds}
              elapsedSeconds={elapsedSeconds}
              isStopwatch={isStopwatch}
              status={status}
              isBreak={isBreak}
              subjectName={selectedSubject?.name}
              subjectColor={selectedSubject?.color}
            />

            {/* Primary Controls */}
            <View style={styles.controlsRow}>
              {status !== 'idle' && (
                <TouchableOpacity
                  onPress={() => void resetTimer()}
                  accessibilityRole="button"
                  accessibilityLabel="Reset timer"
                  style={[ styles.secondaryControlBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="refresh" size={22} color={colors.text} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleStartOrPause}
                accessibilityRole="button"
                accessibilityLabel={status === 'running' ? 'Pause focus timer' : status === 'paused' ? 'Resume focus timer' : 'Start focus timer'}
                style={[
                  styles.primaryStartBtn,
                  {
                    backgroundColor: isBreak ? colors.breakRing : colors.accent,
                    shadowColor: isBreak ? colors.breakRing : colors.accent,
                  },
                ]}
              >
                <Ionicons
                  name={status === 'running' ? 'pause' : 'play'}
                  size={32}
                  color={colors.onAccent}
                />
              </TouchableOpacity>

              {status !== 'idle' && !isBreak && (
                <TouchableOpacity
                  onPress={handleEndEarlyPrompt}
                  accessibilityRole="button"
                  accessibilityLabel={isStopwatch ? 'Complete and save session' : 'End focus session'}
                  style={[ styles.secondaryControlBtn, { backgroundColor: colors.dangerLight } ]}
                >
                  <Ionicons name={isStopwatch ? 'checkmark' : 'stop'} size={22} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>

            {/* Extend Session while active */}
            {( status === 'running' || status === 'paused' ) && !isBreak && !isStopwatch && (
              <View style={styles.extendRow}>
                <Button
                  title="+5 min"
                  onPress={() => void extendSession( 5 )}
                  variant="outline"
                  size="sm"
                />
                <Button
                  title="+10 min"
                  onPress={() => void extendSession( 10 )}
                  variant="outline"
                  size="sm"
                />
              </View>
            )}

            {Platform.OS === 'android' && !isFullscreenImmersive && (
              <View style={[ styles.strictFocusRow, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
                <View style={styles.strictFocusCopy}>
                  <Text style={[ styles.strictFocusTitle, { color: colors.text } ]}>Strict focus</Text>
                  <Text style={[ styles.strictFocusDescription, { color: colors.textSecondary } ]}>
                    {isDigitalWellbeingModuleAvailable
                      ? 'Blocks distracting apps automatically while focus is active.'
                      : 'Requires an Android development build and Accessibility permission.'}
                  </Text>
                </View>
                <Switch
                  value={strictFocusEnabled}
                  onValueChange={( enabled ) => { void setStrictFocusEnabled( enabled ); }}
                  disabled={status !== 'idle' || !isDigitalWellbeingModuleAvailable}
                  trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  accessibilityLabel="Strict focus app restrictions"
                />
              </View>
            )}

            {!isBreak && status === 'idle' && (
              <View style={styles.breakSuggestionContainer}>
                <Text style={[ styles.breakSectionTitle, { color: colors.textSecondary } ]}>
                  {completedCycles > 0 && completedCycles % longBreakInterval === 0
                    ? `Recommended: ${ defaultLongBreakMinutes }m Long Break`
                    : 'Take a Rest Break'}
                </Text>
                <View style={styles.breakRow}>
                  {breakOptions.map( ( mins ) => {
                    const isRecommended = mins === recommendedBreakMinutes && completedCycles > 0;
                    return (
                      <TouchableOpacity
                        key={mins}
                        onPress={() => void startBreak( mins )}
                        style={[
                          styles.breakChip,
                          {
                            backgroundColor: isRecommended ? colors.accentLight : colors.surfaceSecondary,
                            borderColor: isRecommended ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text style={[ styles.breakChipText, { color: isRecommended ? colors.accent : colors.text } ]}>
                          {mins}m Break
                        </Text>
                      </TouchableOpacity>
                    );
                  } )}
                </View>
              </View>
            )}

            {isBreak && (
              <View style={styles.breakActionContainer}>
                <Button
                  title="Skip Break & Focus"
                  onPress={() => void skipBreak()}
                  variant="outline"
                  size="md"
                />
              </View>
            )}

            {!isBreak && !isFullscreenImmersive && (
              <View style={styles.notesContainer}>
                <Text style={[ styles.notesLabel, { color: colors.textSecondary } ]}>
                  SESSION INTENTION (OPTIONAL)
                </Text>
                <TextInput
                  style={[
                    styles.notesInput,
                    {
                      backgroundColor: colors.surface,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="What one task will you complete in this session?"
                  placeholderTextColor={colors.textTertiary}
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  textAlignVertical="top"
                />
              </View>
            )}
          </>
        )}

        {activeView === 'wellbeing' && <WellbeingCenterPanel userId={userId} />}

        {activeView === 'rooms' && (
          <FocusRoomPanel userId={userId} timerStatus={status} isBreak={isBreak} />
        )}
      </ScrollView>

      {/* Subject Picker Modal */}
      <Modal
        visible={subjectPickerVisible}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setSubjectPickerVisible( false )}
      >
        <TouchableOpacity
          style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}
          activeOpacity={1}
          onPress={() => setSubjectPickerVisible( false )}
        >
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Select Subject
            </Text>
            <ScrollView style={{ maxHeight: 280 }}>
              <TouchableOpacity
                onPress={() => {
                  selectSubject( null );
                  setSubjectPickerVisible( false );
                }}
                style={[
                  styles.subjectPickerItem,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>None / General Study</Text>
                {!selectedSubjectId && (
                  <Ionicons name="checkmark" size={20} color={colors.accent} />
                )}
              </TouchableOpacity>

              {subjects.map( ( sub ) => {
                const isSelected = selectedSubjectId === sub.id;
                return (
                  <TouchableOpacity
                    key={sub.id}
                    onPress={() => {
                      selectSubject( sub.id );
                      setSubjectPickerVisible( false );
                    }}
                    style={[
                      styles.subjectPickerItem,
                      { borderBottomColor: colors.border },
                    ]}
                  >
                    <View style={styles.subjectItemLeft}>
                      <View
                        style={[ styles.colorDot, { backgroundColor: sub.color } ]}
                      />
                      <Text style={[ styles.subjectItemName, { color: colors.text } ]}>
                        {sub.icon ? `${ sub.icon } ` : ''}
                        {sub.name}
                      </Text>
                    </View>
                    {isSelected && (
                      <Ionicons name="checkmark" size={20} color={colors.accent} />
                    )}
                  </TouchableOpacity>
                );
              } )}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={taskPickerVisible}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setTaskPickerVisible( false )}
      >
        <TouchableOpacity
          style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}
          activeOpacity={1}
          onPress={() => setTaskPickerVisible( false )}
        >
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Choose a study task</Text>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                onPress={() => {
                  selectTask( null );
                  setTaskPickerVisible( false );
                }}
                style={[ styles.subjectPickerItem, { borderBottomColor: colors.border } ]}
              >
                <Text style={{ color: colors.textSecondary }}>No linked task</Text>
                {!selectedTaskId ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
              </TouchableOpacity>
              {availableTasks.map( ( task ) => {
                const subject = subjects.find( ( item ) => item.id === task.subject_id );
                const isSelected = selectedTaskId === task.id;
                return (
                  <TouchableOpacity
                    key={task.id}
                    onPress={() => {
                      selectTask( task.id );
                      selectSubject( task.subject_id );
                      setTaskPickerVisible( false );
                    }}
                    style={[ styles.taskPickerItem, { borderBottomColor: colors.border } ]}
                  >
                    <View style={styles.taskPickerCopy}>
                      <Text style={[ styles.taskItemTitle, { color: colors.text } ]} numberOfLines={2}>
                        {task.title}
                      </Text>
                      <Text style={[ styles.taskItemMeta, { color: colors.textSecondary } ]}>
                        {subject?.name ?? 'No subject'} · {task.estimated_minutes} min
                      </Text>
                    </View>
                    {isSelected ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                  </TouchableOpacity>
                );
              } )}
              {availableTasks.length === 0 ? (
                <Text style={[ styles.emptyTaskList, { color: colors.textSecondary } ]}>
                  No open planner tasks yet. Create one in Learn to link it to a focus session.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={customDurationModalVisible}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setCustomDurationModalVisible( false )}
      >
        <View style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>
              Custom Duration (Minutes)
            </Text>
            <TextInput
              style={[
                styles.customDurationInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
              keyboardType="number-pad"
              value={customInput}
              onChangeText={setCustomInput}
              maxLength={3}
            />
            <View style={styles.modalBtnRow}>
              <Button
                title="Cancel"
                onPress={() => setCustomDurationModalVisible( false )}
                variant="outline"
                size="md"
                style={{ flex: 1 }}
              />
              <Button
                title="Apply"
                onPress={handleApplyCustomDuration}
                variant="primary"
                size="md"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      <ReflectionModal
        visible={reflectionModalVisible}
        onDismiss={dismissReflectionModal}
        onSubmit={submitReflection}
        sessionDurationSeconds={completedSessionData?.duration_seconds || durationSeconds}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing[ '4xl' ],
    alignItems: 'center',
  },
  topSegmentedWrap: {
    width: '100%',
    marginBottom: Spacing.sm,
  },
  modesRow: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: 2,
    marginBottom: Spacing.sm,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    gap: 6,
    minHeight: 44,
  },
  modeEmoji: { fontSize: 14 },
  modeText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  modeMinutes: { fontSize: Typography.fontSize.xs },
  subjectSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    minHeight: 48,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.xs,
  },
  subjectSelectorLeft: { flexDirection: 'row', alignItems: 'center' },
  subjectDot: { width: 8, height: 8, borderRadius: 4, marginRight: Spacing.sm },
  subjectSelectorText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  taskSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    minHeight: 48,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  taskSelectorTextWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
    marginRight: Spacing.sm,
  },
  taskSelectorText: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '500' },
  taskError: { alignSelf: 'flex-start', marginBottom: Spacing.sm, fontSize: Typography.fontSize.xs },
  metaBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
    minHeight: 30,
  },
  metaPillText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  strictFocusRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    marginTop: Spacing.md,
  },
  strictFocusCopy: { flex: 1 },
  strictFocusTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  strictFocusDescription: { fontSize: Typography.fontSize.xs, marginTop: 2 },
  taskPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  taskPickerCopy: { flex: 1, marginRight: Spacing.md },
  taskItemTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  taskItemMeta: { fontSize: Typography.fontSize.xs, marginTop: 3 },
  emptyTaskList: { paddingVertical: Spacing.lg, textAlign: 'center', fontSize: Typography.fontSize.sm },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xl,
    marginTop: Spacing.xs,
  },
  primaryStartBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  secondaryControlBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extendRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  breakSuggestionContainer: {
    marginTop: Spacing.xl,
    alignItems: 'center',
    width: '100%',
  },
  breakSectionTitle: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wide,
    marginBottom: Spacing.sm,
  },
  breakRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  breakChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  breakChipText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  breakActionContainer: { marginTop: Spacing.xl, width: '100%' },
  notesContainer: { width: '100%', marginTop: Spacing.xl },
  notesLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wider,
    marginBottom: 6,
  },
  notesInput: {
    minHeight: 88,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    fontSize: Typography.fontSize.sm,
    borderWidth: 1,
  },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  modalCard: { width: '100%', borderRadius: BorderRadius[ '2xl' ], padding: Spacing.xl },
  modalTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginBottom: Spacing.base,
    textAlign: 'center',
  },
  subjectPickerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.base,
    borderBottomWidth: 1,
  },
  subjectItemLeft: { flexDirection: 'row', alignItems: 'center' },
  colorDot: { width: 10, height: 10, borderRadius: 5, marginRight: Spacing.md },
  subjectItemName: { fontSize: Typography.fontSize.base, fontWeight: '500' },
  customDurationInput: {
    height: 54,
    borderRadius: BorderRadius.lg,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  modalBtnRow: { flexDirection: 'row', gap: Spacing.md },
} );
