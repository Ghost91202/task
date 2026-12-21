import { loadAdaptiveData, updateAdaptiveData, type AdaptiveWorkspaceData } from '../../repositories/adaptiveRepository';
import { getCurrentLocalDate } from '../../utils/dateUtils';
import { workOptions } from '../../utils/workLedger';
import { StudySpaces } from '../../components/StudySpaces';
import { useLocalRefresh } from '../../components/useLocalRefresh';
import { AppText as Text } from '../../components/ui/AppText';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Alert } from '../../utils/appAlert';
import React, { useCallback, useEffect, useState } from 'react';
import { connectivityService } from '../../services/sync/connectivityService';
import {
  Image,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Switch,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { getVocabulary } from '../../utils/roleIntelligence';
import { useSubjectStore } from '../../stores/subjectStore';
import { useTimerStore } from '../../stores/timerStore';
import { CircularTimer } from '../../components/timer/CircularTimer';
import { AuraFocusHalo } from '../../components/illustrations/AuraIllustrations';
import { CompanionAvatar } from '../../components/avatar/CompanionAvatar';
import { useAvatarStore } from '../../stores/avatarStore';
import { ReflectionModal } from '../../components/timer/ReflectionModal';
import { FocusScene, scenes } from '../../components/timer/FocusScene';
import { ZenModeOverlay, type ZenThemeId } from '../../components/timer/ZenModeOverlay';
import { FocusRoomPanel } from '../../components/engagement/FocusRoomPanel';
import { WellbeingCenterPanel } from '../../components/wellbeing/WellbeingCenterPanel';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { SubjectSelectorSheet } from '../../components/ui/SubjectSelectorSheet';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { ListRow } from '../../components/ui/ListRow';
import { learningRepository } from '../../repositories/learningRepository';
import { sessionRepository } from '../../repositories/sessionRepository';
import { useStudyStore } from '../../stores/studyStore';
import { buildFocusRecommendation } from '../../utils/focusRecommendations';
import { Button } from '../../components/ui/Button';
import { FOCUS_MODES, BREAK_DURATION_OPTIONS, SOUND_TRACKS } from '../../constants/focusModes';
import type { FocusMode, StudyTask } from '../../types';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import {
  isDigitalWellbeingModuleAvailable,
} from '../../modules/digital-wellbeing';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { isUuid } from '../../utils/idUtils';
import { isStudyStorageTabConflictError } from '../../utils/persistentDatabase';

type FocusTabView = 'timer' | 'wellbeing' | 'rooms';

export default function FocusTimerScreen() {
  const { view, workTask, workProject } = useLocalSearchParams<{ view?: string; workTask?:string; workProject?:string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const {height} = useWindowDimensions();
  const compact = height < 850;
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
    soundVolume,
    setSelectedSound,
    setSoundVolume,
    previewSound,
    toggleAudioPlayback,
    avatarId,
    avatarEnabled,
    experienceMode,
    userPersona,
    jobRole,
  } = useSettingsStore();
  const vocab = getVocabulary( userPersona, jobRole );
  const avatarState = useAvatarStore( ( s ) => s.state );
  const avatarMessage = useAvatarStore( ( s ) => s.message );
  const professional = userPersona === 'professional';
  const studentSubjects = useSubjectStore(s=>s.subjects);
  const [workspace,setWorkspace] = useState<AdaptiveWorkspaceData>();
  const [selection,choose] = useState<{owner:string;project:string|null;task:string|null}>();
  const options = React.useMemo(()=> workOptions(workspace,user?.id || 'guest_user'),[workspace,user?.id]);
  const subjects = professional ? options.projects : studentSubjects;
  const {
    status,
    mode,
    remainingSeconds,
    durationSeconds,
    elapsedSeconds,
    completedCycles,
    recommendedBreakMinutes,
    studyEnvironment,
    selectedSubjectId: studentSubject,
    selectedTaskId: studentTask,
    workLink,
    notes,
    strictFocusEnabled,
    isBreak,
    reflectionModalVisible,
    completedSessionData,
    setStudyEnvironment,
    selectMode,
    selectSubject: pickStudentSubject,
    selectTask: pickStudentTask,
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
  } = useTimerStore(useShallow(state => focused ? state : {
    ...state, remainingSeconds: 0, elapsedSeconds: 0,
  }));

  const [ modeSheetVisible, setModeSheetVisible ] = useState( false );
  const [ settingsSheetVisible, setSettingsSheetVisible ] = useState( false );
  const [ soundSheetVisible, setSoundSheetVisible ] = useState( false );
  const [ breakSheetVisible, setBreakSheetVisible ] = useState( false );
  const [ subjectPickerVisible, setSubjectPickerVisible ] = useState( false );
  const [ taskPickerVisible, setTaskPickerVisible ] = useState( false );
  const [ studyTasks, setStudyTasks ] = useState<StudyTask[]>( [] );
  const [ taskLoadError, setTaskLoadError ] = useState<string | null>( null );
  const [ customDurationModalVisible, setCustomDurationModalVisible ] = useState( false );
  const [ customInput, setCustomInput ] = useState( '45' );
  const [ zenVisible, setZenVisible ] = useState( false );
  const [ zenTheme, setZenTheme ] = useState<ZenThemeId>( experienceMode === 'minimal' || experienceMode === 'professional' ? 'minimal' : 'cafe' );
  const [still, setStill] = useState(false);
  useEffect(() => useTimerStore.subscribe((current, previous) => {
    if (current.status === 'idle' && previous.status !== 'idle') setZenVisible(false);
  }), []);
  const [ completedTaskMarked, setCompletedTaskMarked ] = useState( false );
  const [ recommendationText, setRecommendationText ] = useState<string | null>( null );
  const [ recommendationSpec, setRecommendationSpec ] = useState<{ mode: FocusMode; subjectId: string | null } | null>( null );
  const [ isConnected, setIsConnected ] = useState( true );
  const userId = user?.id || 'guest_user';
  const current = selection?.owner === userId ? selection : undefined;
  const linked = status !== 'idle' && workLink?.owner===userId ? workLink : undefined;
  const tasks = professional ? options.tasks : studyTasks;
  const selectedTaskId = professional ? (linked ? linked.taskId : current?.task ?? null) : studentTask;
  const selectedSubjectId = professional ? (linked ? linked.projectId : current?.project ?? null) : studentSubject;
  function selectSubject(id:string|null){
    if(!professional) return pickStudentSubject(id);
    choose({owner:userId,project:id,task:null});
  }
  function selectTask(id:string|null){
    if(!professional) return pickStudentTask(id);
    choose({owner:userId,task:id,project:id ? options.tasks.find(t=>t.id===id)?.subject_id??null : selectedSubjectId});
  }
  useEffect(()=>{
    if(!professional || !focused) return;
    let active=true;
    void loadAdaptiveData(userId).then(data=>{
      if(!active)return;
      setWorkspace(data);
      setTaskLoadError(null);
      if(workTask || workProject){
        const list=workOptions(data,userId);
        const task=list.tasks.find(t=>t.id===workTask);
        const project=list.projects.find(p=>p.id===workProject);
        choose({owner:userId,task:task?.id??null,project:task ? task.subject_id : project?.id??null});
        router.setParams({workTask:'',workProject:''});
      }
    }).catch(()=>{if(active)setTaskLoadError('Could not load projects.')});
    return ()=>{active=false};
  },[professional,focused,userId,workTask,workProject,router]);
  async function createProject(name:string,color:string){
    const stamp=new Date().toISOString();
    const data=await updateAdaptiveData(userId,d=>{
      if(d.projects.some(p=>p.userId===userId&&!p.archived&&p.name.trim().toLowerCase()===name.toLowerCase())) throw Error('Project already exists.');
      return {...d,projects:[{id:'proj_'+Date.now(),userId,name,color,clientId:null,description:'',deadline:null,estimatedHours:0,billableDefault:false,hourlyRate:null,milestones:[],archived:false,createdAt:stamp,updatedAt:stamp},...d.projects]};
    });
    setWorkspace(data);
    return data.projects[0].id;
  }
  const selectedSubject = subjects.find( ( s ) => s.id === selectedSubjectId );
  const availableTasks = tasks.filter( ( task ) => !task.completed_at );
  const selectedTask = tasks.find( ( task ) => task.id === selectedTaskId );
  const beginFocus = () => startTimer(userId,professional ? {
    owner:userId,taskId:selectedTask?.id??null,projectId:selectedTask?.subject_id??selectedSubject?.id??null,
    objective:selectedTask?.title??selectedSubject?.name??'Deep work',day:getCurrentLocalDate(),breakMinutes:defaultShortBreakMinutes
  }:undefined);
  const isFullscreenImmersive = timerAppearance === 'fullscreen' && ( status === 'running' || status === 'break' );

  const isStopwatch = mode === 'stopwatch' && !isBreak;

  useEffect( () => {
    connectivityService.init();
    return connectivityService.subscribe( ( isOnline ) => {
      setIsConnected( isOnline );
    } );
  }, [] );

  // Opt-in Focus World presence heartbeat strictly during active Online Study
  useEffect( () => {
    if (
      ( activeView !== 'rooms' && studyEnvironment !== 'online' ) ||
      status !== 'running' ||
      !isConnected ||
      !isSupabaseConfigured ||
      !isUuid( userId )
    ) {
      return;
    }
    const ping = () => {
      void supabase.rpc( 'upsert_study_presence', {
        p_mode: activeView === 'rooms' ? 'room' : 'solo',
        p_subject: selectedSubject?.name ?? null,
      } );
    };
    ping();
    const id = setInterval( ping, 60 * 1000 );
    return () => {
      clearInterval( id );
      void supabase.rpc( 'clear_study_presence' );
    };
  }, [ activeView, isConnected, selectedSubject?.name, status, studyEnvironment, userId ] );

  const bgOverride = ( () => {
    if ( focusBackground === 'sage_mist' ) return resolvedTheme === 'dark' ? '#11221D' : '#ECF4F0';
    if ( focusBackground === 'deep_calm' ) return resolvedTheme === 'dark' ? '#0C1724' : '#EBF1F8';
    if ( focusBackground === 'warm_paper' ) return resolvedTheme === 'dark' ? '#1E1813' : '#F6F1EA';
    return colors.background;
  } )();

  useLocalRefresh( userId, useCallback( async ( isCurrent: () => boolean ) => {
    if(professional){setRecommendationText(null);setRecommendationSpec(null);return;}
    await Promise.all( [
      learningRepository.getTasks( userId ),
      sessionRepository.getAll( userId ),
      learningRepository.getExams( userId ),
    ] ).then( ( [ loadedTasks, loadedSessions, loadedExams ] ) => {
      if ( !isCurrent() ) return;
      setStudyTasks( loadedTasks );
      setTaskLoadError( null );
      const rec = buildFocusRecommendation( {
        sessions: loadedSessions,
        subjects: studentSubjects,
        exams: loadedExams,
      } );
      setRecommendationText( rec.reason );
      setRecommendationSpec( {
        mode: rec.recommendedMode,
        subjectId: rec.suggestedSubject?.id ?? null,
      } );
    } ).catch( ( error: unknown ) => {
      if ( isStudyStorageTabConflictError( error ) ) return;
      console.error( '[Timer] Could not load planner tasks:', error );
      if ( isCurrent() ) setTaskLoadError( 'Could not load study tasks.' );
    } );
  }, [ studentSubjects, userId, professional ] ) );

  const handleModeChange = ( newMode: FocusMode ) => {
    setModeSheetVisible( false );
    if ( newMode === 'custom' ) {
      setCustomInput( '45' );
      setCustomDurationModalVisible( true );
      return;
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
      void beginFocus();
    } else if ( status === 'running' ) {
      void pauseTimer();
    } else if ( status === 'paused' ) {
      void resumeTimer();
    }
  };

  const handleEndEarlyPrompt = () => {
    if ( isStopwatch ) {
      setZenVisible(false);
      void endSessionEarly( userId );
      return;
    }
    Alert.alert(
      'End Focus Session?',
      'Are you sure you want to end this session early? Completed time will still be saved.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End Session',
          style: 'destructive',
          onPress: () => { setZenVisible(false); void endSessionEarly( userId ); },
        },
      ]
    );
  };

  const cycleNumber = ( completedCycles % longBreakInterval ) + 1;
  const breakOptions = Array.from( new Set( [ defaultShortBreakMinutes, ...BREAK_DURATION_OPTIONS, defaultLongBreakMinutes ] ) ).sort( ( a, b ) => a - b );
  const activeModeLabel = FOCUS_MODES.find( ( m ) => m.id === mode )?.name ?? 'Focus';

  const preparing = status === 'idle' && !isBreak;
  const minutes = Math.round(durationSeconds / 60);
  const adjust = (delta:number) => selectMode('custom', Math.max(1, Math.min(360, minutes + delta)));
  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: bgOverride } ]} edges={[]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      >
        {!isFullscreenImmersive && (
          <>
            <View style={styles.topSegmentedWrap}>
              <SegmentedControl
                options={[
                  { id: 'timer', label: 'Solo' },
                  { id: 'rooms', label: 'Together' },
                  { id: 'wellbeing', label: 'Wellbeing' },
                ]}
                selectedId={activeView}
                onSelect={( next ) => {
                  setStudyEnvironment( next === 'rooms' ? 'online' : 'offline' );
                  router.setParams( { view: next } );
                }}
              />
              {activeView !== 'timer' && <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, textAlign: 'center', marginTop: 6 }}>
                {activeView === 'rooms'
                    ? vocab.roomSubtitle
                    : 'Choose distraction limits, schedules and breaks.'}
              </Text>}
            </View>
          </>
        )}

        {activeView === 'timer' && (
          <View style={styles.soloWrap}>

            {!preparing && !isFullscreenImmersive && (
              <View style={styles.modeStatusRow}>
                <View style={[ styles.statusPill, { backgroundColor: colors.accentLight } ]}>
                  <Text style={[ styles.statusPillText, { color: colors.accent } ]}>
                    {strictFocusEnabled ? 'Profile selected' : 'Offline ready'}
                  </Text>
                </View>
                <TouchableOpacity
                  disabled={status === 'running'}
                  onPress={() => setModeSheetVisible( true )}
                  accessibilityRole="button"
                  style={styles.changeModeBtn}
                >
                  <Text style={[ styles.changeModeText, { color: status === 'running' ? colors.textTertiary : colors.accent } ]}>
                    {status === 'running' ? `${ activeModeLabel } · Cycle ${ cycleNumber }/${ longBreakInterval }` : 'Change mode'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Choose focus environment"
              onPress={() => setZenVisible(true)}
              style={{
                width: '100%',
                marginBottom: 12,
                borderRadius: BorderRadius.xl,
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                position: 'relative',
              }}
            >
              {zenTheme === 'cafe' ? (
                <View style={{ width: '100%', height: compact ? 88 : 112 }}>
                  <Image
                    source={require('../../assets/elysium/focus_environment.png')}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      backgroundColor: 'rgba(16, 23, 20, 0.42)',
                    }}
                  />
                </View>
              ) : (
                <FocusScene
                  scene={zenTheme}
                  height={compact ? 88 : 112}
                  still={still || zenVisible || status === 'paused'}
                  progress={isStopwatch ? elapsedSeconds / (elapsedSeconds + 1500) : durationSeconds > 0 ? 1 - remainingSeconds / durationSeconds : 0}
                />
              )}
              <View
                style={{
                  position: 'absolute',
                  left: 14,
                  right: 14,
                  bottom: 12,
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                }}
              >
                <View>
                  <Text style={{ color: 'rgba(243, 240, 231, 0.78)', fontSize: 10, fontWeight: '600', letterSpacing: 0.4 }}>
                    Ambient environment
                  </Text>
                  <Text style={{ color: '#F3F0E7', fontWeight: '700', fontSize: 15, marginTop: 1 }}>
                    {zenTheme==='cafe'?'Rainy study room':scenes[zenTheme][0]}
                  </Text>
                </View>
                <View
                  style={{
                    borderRadius: BorderRadius.full,
                    backgroundColor: 'rgba(28, 41, 35, 0.88)',
                    borderWidth: 1,
                    borderColor: 'rgba(184, 213, 188, 0.35)',
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                  }}
                >
                  <Text style={{ color: '#F3F0E7', fontSize: 12, fontWeight: '600' }}>Switch</Text>
                </View>
              </View>
            </TouchableOpacity>
            {preparing ? (
              <View style={{width:'100%',gap:12,paddingVertical:8}}>
                <View style={{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:16}}>
                  {([-5,0,5] as const).map(delta=>delta===0?
                    <TouchableOpacity key={delta} accessibilityRole="button" accessibilityLabel="Change focus mode or duration" onPress={()=>setModeSheetVisible(true)} style={{alignItems:'center'}}>
                      <Text tabularNums style={{fontSize:34,fontWeight:'700',color:colors.text}}>{isStopwatch?'00:00':String(minutes).padStart(2,'0')+':00'}</Text>
                      <Text style={{fontSize:12,color:colors.textSecondary}}>{activeModeLabel} · Change</Text>
                    </TouchableOpacity>:
                    <TouchableOpacity key={delta} accessibilityRole="button" accessibilityLabel={delta<0?'Subtract five minutes':'Add five minutes'}
                      disabled={isStopwatch} onPress={()=>adjust(delta)} style={{opacity:isStopwatch?0.35:1,width:48,height:48,borderRadius:24,alignItems:'center',justifyContent:'center',backgroundColor:colors.surface}}>
                      <Ionicons name={delta<0?'remove':'add'} size={20} color={colors.text}/>
                    </TouchableOpacity>)}
                </View>
                <View style={{flexDirection:'row',justifyContent:'center',gap:8}}>
                  {[25,45,60].map(n=><TouchableOpacity key={n} onPress={()=>selectMode('custom',n)} accessibilityRole="button" accessibilityState={{selected:n===minutes}}
                    style={{borderRadius:24,minHeight:42,paddingHorizontal:20,justifyContent:'center',backgroundColor:n===minutes?colors.accentLight:colors.surface}}>
                    <Text style={{color:n===minutes?colors.accent:colors.textSecondary,fontWeight:'600'}}>{n}m</Text>
                  </TouchableOpacity>)}
                </View>
                <Card variant="flat" style={{backgroundColor:colors.surface,paddingVertical:0}}>
                  <ListRow title={selectedSubject?.name ?? vocab.selectEntity} icon={userPersona === 'professional' ? 'briefcase-outline' : 'book-outline'} onPress={()=>setSubjectPickerVisible(true)}/>
                  <ListRow title={selectedTask?.title ?? 'Link a task'} icon="checkbox-outline" onPress={()=>setTaskPickerVisible(true)}/>
                  <ListRow title={strictFocusEnabled?'Protection profile selected':'Distraction protection'} icon="shield-outline" showDivider={false} onPress={()=>router.setParams({view:'wellbeing'})}/>
                </Card>
                <Button size="lg" title={isStopwatch?'Start stopwatch':'Start '+minutes+'m focus'} icon={<Ionicons name="play" size={16} color={colors.onAccent}/>} onPress={handleStartOrPause}/>
                <View style={{flexDirection:'row',justifyContent:'center',flexWrap:'wrap'}}>
                  <Button size="sm" variant="ghost" title="Session settings" onPress={()=>setSettingsSheetVisible(true)}/>
                  <Button size="sm" variant="ghost" title="Ambient audio" onPress={()=>setSoundSheetVisible(true)}/>
                </View>
              </View>
            ) : <>
            <View style={{ alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              <AuraFocusHalo
                size={compact ? 256 : 292}
                accent={colors.accent}
                secondary={colors.secondary}
                highlight={colors.highlight}
                active={status === 'running'}
              />
              <CircularTimer
                remainingSeconds={remainingSeconds}
                totalDurationSeconds={durationSeconds}
                elapsedSeconds={elapsedSeconds}
                isStopwatch={isStopwatch}
                status={status}
                isBreak={isBreak}
                subjectName={selectedSubject?.name}
                subjectColor={selectedSubject?.color}
                onAdjustDurationMinutes={( mins ) => selectMode( 'custom', mins )}
              />
            </View>

            {/* Primary Centered Play/Pause + Secondary Running Controls */}
            {!isBreak && <View style={styles.controlsRow}>
              {status !== 'idle' && (
                <TouchableOpacity
                  onPress={() => void resetTimer()}
                  accessibilityRole="button"
                  accessibilityLabel="Reset timer"
                  style={[ styles.secondaryControlBtn, { backgroundColor: colors.surfaceSecondary } ]}
                >
                  <Ionicons name="refresh" size={20} color={colors.text} />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleStartOrPause}
                accessibilityRole="button"
                accessibilityLabel={status === 'running' ? 'Pause focus timer' : status === 'paused' ? 'Resume focus timer' : 'Start focus timer'}
                style={[
                  styles.primaryStartBtn,
                  { backgroundColor: isBreak ? colors.breakRing : colors.accent },
                ]}
              >
                <Ionicons
                  name={status === 'running' ? 'pause' : 'play'}
                  size={28}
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
                  <Ionicons name={isStopwatch ? 'checkmark' : 'stop'} size={20} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>}
            <Text style={[ styles.playHint, { color: colors.textSecondary } ]}>
              {status === 'running'
                ? 'Pause or tap stop to end session'
                : status === 'paused'
                  ? 'Resume or tap stop to end session'
                  : isBreak
                    ? 'On break'
                    : 'Begin session'}
            </Text>

            {( status === 'running' || status === 'paused' ) && !isBreak && !isStopwatch && (
              <View style={styles.extendRow}>
                <Button title="+5 min" onPress={() => void extendSession( 5 )} variant="outline" size="sm" />
                <Button title="+10 min" onPress={() => void extendSession( 10 )} variant="outline" size="sm" />
              </View>
            )}

            {isBreak && (
              <View style={{ marginTop: Spacing.md, width: '100%' }}>
                <Button title="End break" onPress={() => void skipBreak()} variant="outline" size="md" />
              </View>
            )}

            </>}
            {status === 'idle' && <StudySpaces key={userId} owner={userId} mode="timer" />}
            {avatarEnabled && experienceMode !== 'minimal' && !isFullscreenImmersive && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: Spacing.sm,
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.xs + 2,
                  borderRadius: BorderRadius.full,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.borderSubtle,
                  marginTop: Spacing.xs,
                  marginBottom: Spacing.sm,
                }}
              >
                <CompanionAvatar
                  personaId={avatarId}
                  state={isBreak ? 'break_time' : status === 'running' ? 'studying' : avatarState}
                  size={28}
                />
                <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
                  {isBreak ? 'Take a calm break' : status === 'running' ? 'Quietly focusing with you' : avatarMessage}
                </Text>
              </View>
            )}

            {status === 'idle' && recommendationText && recommendationSpec && (
              <TouchableOpacity
                onPress={() => {
                  selectMode( recommendationSpec.mode );
                  if ( recommendationSpec.subjectId ) selectSubject( recommendationSpec.subjectId );
                }}
                accessibilityRole="button"
                style={[ styles.recommendPill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
              >
                <Ionicons name="sparkles-outline" size={14} color={colors.accent} />
                <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, flex: 1 }} numberOfLines={2}>
                  {recommendationText}
                </Text>
                <Text style={{ color: colors.accent, fontSize: Typography.fontSize.xs, fontWeight: '700' }}>Apply</Text>
              </TouchableOpacity>
            )}

            {/* Quiet Quick Tool Trio */}
            {!preparing && !isFullscreenImmersive && (
              <View style={styles.toolIconRow}>
                <TouchableOpacity
                  onPress={() => setSoundSheetVisible( true )}
                  accessibilityRole="button"
                  accessibilityLabel="Ambient focus sound"
                  style={[ styles.toolIconBtn, isPlayingSound && { backgroundColor: colors.accentLight } ]}
                >
                  <Ionicons
                    name={isPlayingSound ? 'headset' : 'headset-outline'}
                    size={21}
                    color={isPlayingSound ? colors.accent : colors.textSecondary}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setStudyEnvironment( 'offline' );
                    router.setParams( { view: 'wellbeing' } );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Distraction protection"
                  style={[ styles.toolIconBtn, strictFocusEnabled && { backgroundColor: colors.accentLight } ]}
                >
                  <Ionicons
                    name={strictFocusEnabled ? 'shield-checkmark' : 'shield-checkmark-outline'}
                    size={21}
                    color={strictFocusEnabled ? colors.accent : colors.textSecondary}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setBreakSheetVisible( true )}
                  accessibilityRole="button"
                  accessibilityLabel="Take a break"
                  style={styles.toolIconBtn}
                >
                  <Ionicons name="cafe-outline" size={21} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )}

            {/* Flat Grouped Selector Rows */}
            {!preparing && !isFullscreenImmersive && (
              <Card variant="flat" style={[ styles.selectorGroupCard, { backgroundColor: colors.surface } ]}>
                <ListRow
                  title={selectedSubject?.name ?? ( userPersona === 'professional' ? 'General Work' : 'General Study' )}
                  subtitle={vocab.entitySingular}
                  icon="book-outline"
                  disabled={status === 'running'}
                  onPress={() => setSubjectPickerVisible( true )}
                />
                <ListRow
                  title={selectedTask?.title ?? 'Link a task'}
                  subtitle={taskLoadError ?? 'Optional'}
                  icon="checkmark-outline"
                  disabled={status === 'running' || status === 'paused'}
                  onPress={() => setTaskPickerVisible( true )}
                />
                <ListRow
                  title="Session settings"
                  subtitle={notes.trim() ? notes.trim() : 'Intention, breaks, protection'}
                  icon="options-outline"
                  showDivider={false}
                  onPress={() => setSettingsSheetVisible( true )}
                />
              </Card>
            )}
          </View>
        )}

        {activeView === 'wellbeing' && <WellbeingCenterPanel userId={userId} />}

        {activeView === 'rooms' && (
          <View style={{ width: '100%' }}>
            {!isConnected && (
              <Card variant="outlined" style={[ styles.offlineBanner, { borderColor: colors.warning, backgroundColor: colors.warningLight } ]}>
                <Text style={[ styles.envBannerText, { color: colors.text } ]}>
                  {vocab.offlineRoomNote}
                </Text>
              </Card>
            )}
            <FocusRoomPanel userId={userId} timerStatus={status} isBreak={isBreak} />
          </View>
        )}
      </ScrollView>

      {/* Focus Mode Selector Sheet */}
      <BottomSheet
        visible={modeSheetVisible}
        onClose={() => setModeSheetVisible( false )}
        title="Focus duration"
      >
        <View>
          {FOCUS_MODES.map( ( m, idx ) => (
            <ListRow
              key={m.id}
              title={m.id === 'stopwatch' ? 'Stopwatch' : `${ m.name } · ${ m.durationMinutes }m`}
              subtitle={m.description}
              icon="time-outline"
              showDivider={idx < FOCUS_MODES.length - 1}
              onPress={() => handleModeChange( m.id )}
            />
          ) )}
        </View>
      </BottomSheet>

      {/* Ambient Sound Sheet */}
      <BottomSheet
        visible={soundSheetVisible}
        onClose={() => setSoundSheetVisible( false )}
        title="Ambient sound"
        footer={
          <View style={{ gap: Spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap' }}>
              {[ 0.25, 0.5, 0.75, 1 ].map( ( vol ) => (
                <Chip
                  key={vol}
                  label={`${ Math.round( vol * 100 ) }%`}
                  selected={Math.abs( soundVolume - vol ) < 0.08}
                  onPress={() => void setSoundVolume( vol, userId )}
                />
              ) )}
            </View>
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <Button
                title="Preview 3s"
                variant="outline"
                onPress={() => void previewSound( selectedSound )}
                style={{ flex: 1 }}
              />
              <Button
                title={isPlayingSound ? 'Pause' : 'Play'}
                variant={isPlayingSound ? 'secondary' : 'primary'}
                onPress={() => void toggleAudioPlayback()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        }
      >
        <View>
          {SOUND_TRACKS.map( ( track, idx ) => {
            const active = selectedSound === track.id;
            return (
              <ListRow
                key={track.id}
                title={track.name}
                subtitle={track.description}
                icon="musical-notes-outline"
                showDivider={idx < SOUND_TRACKS.length - 1}
                right={active ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : undefined}
                onPress={() => {
                  void setSelectedSound( track.id, userId );
                }}
              />
            );
          } )}
        </View>
      </BottomSheet>

      {/* Break Duration Sheet */}
      <BottomSheet
        visible={breakSheetVisible}
        onClose={() => setBreakSheetVisible( false )}
        title="Take a break"
        subtitle={
          completedCycles > 0 && completedCycles % longBreakInterval === 0
            ? `Recommended: ${ defaultLongBreakMinutes } min long break`
            : `Cycle ${ cycleNumber } of ${ longBreakInterval }`
        }
      >
        <View>
          {breakOptions.map( ( mins, idx ) => (
            <ListRow
              key={mins}
              title={`${ mins } minutes`}
              subtitle={mins >= defaultLongBreakMinutes ? 'Long break' : 'Short break'}
              icon="cafe-outline"
              showDivider={idx < breakOptions.length - 1}
              onPress={() => {
                setBreakSheetVisible( false );
                void startBreak( mins );
              }}
            />
          ) )}
        </View>
      </BottomSheet>

      {/* Session Settings Sheet */}
      <BottomSheet
        visible={settingsSheetVisible}
        onClose={() => setSettingsSheetVisible( false )}
        title="Session settings"
        footer={<Button title="Done" onPress={() => setSettingsSheetVisible( false )} style={{ width: '100%' }} />}
      >
        <View style={styles.sheetStack}>
          <Text style={[ styles.notesLabel, { color: colors.textSecondary } ]}>SESSION INTENTION</Text>
          <TextInput
            style={[
              styles.notesInput,
              {
                backgroundColor: colors.surfaceSecondary,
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

          {Platform.OS === 'android' && (
            <View style={[ styles.strictFocusRow, { borderColor: colors.border } ]}>
              <View style={{ flex: 1 }}>
                <Text style={[ styles.strictFocusTitle, { color: colors.text } ]}>Use focus profile</Text>
                <Text style={[ styles.strictFocusDescription, { color: colors.textSecondary } ]}>
                  {isDigitalWellbeingModuleAvailable
                    ? 'Use your current Shield profile during focus. Blocking requires active advanced protection.'
                    : 'Available in Android builds with distraction shield enabled.'}
                </Text>
              </View>
              <Switch
                value={strictFocusEnabled}
                onValueChange={( enabled ) => { void setStrictFocusEnabled( enabled, userId ); }}
                disabled={status !== 'idle' || !isDigitalWellbeingModuleAvailable}
                trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                accessibilityLabel="Use focus profile"
              />
            </View>
          )}

          <ListRow
            title="Focus duration"
            subtitle={`${ activeModeLabel } (${ Math.round( durationSeconds / 60 ) }m)`}
            icon="time-outline"
            showDivider={false}
            onPress={() => {
              setSettingsSheetVisible( false );
              setModeSheetVisible( true );
            }}
          />
        </View>
      </BottomSheet>

      {/* Subject Picker Modal — uses shared SubjectSelectorSheet with inline + Create subject */}
      <SubjectSelectorSheet
        visible={subjectPickerVisible}
        onClose={() => setSubjectPickerVisible( false )}
        subjects={subjects}
        createProject={professional ? createProject : undefined}
        selectedSubjectId={selectedSubjectId}
        onSelect={( nextId ) => selectSubject( nextId )}
        userId={userId}
      />

      {/* Task Picker Modal */}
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
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>{vocab.chooseTaskTitle}</Text>
            <TouchableOpacity
              onPress={() => {
                setTaskPickerVisible( false );
                router.push( professional ? '/adaptive/professional?tab=board&compose=1' : '/planner/task-editor' );
              }}
              accessibilityRole="button"
              accessibilityLabel="Create new task"
              style={[
                styles.subjectPickerItem,
                {
                  borderBottomColor: colors.border,
                  backgroundColor: colors.accentLight,
                  borderRadius: 10,
                  paddingHorizontal: Spacing.sm,
                  marginBottom: Spacing.xs,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                <Ionicons name="add-circle-outline" size={20} color={colors.accent} />
                <Text style={{ color: colors.accent, fontWeight: '700' }}>+ Create task</Text>
              </View>
            </TouchableOpacity>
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
                      if(!professional) selectSubject( task.subject_id );
                      setTaskPickerVisible( false );
                    }}
                    style={[ styles.taskPickerItem, { borderBottomColor: colors.border } ]}
                  >
                    <View style={styles.taskPickerCopy}>
                      <Text style={[ styles.taskItemTitle, { color: colors.text } ]} numberOfLines={2}>
                        {task.title}
                      </Text>
                      <Text style={[ styles.taskItemMeta, { color: colors.textSecondary } ]}>
                        {subject?.name ?? 'General'} · {task.estimated_minutes} min
                      </Text>
                    </View>
                    {isSelected ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                  </TouchableOpacity>
                );
              } )}
              {availableTasks.length === 0 ? (
                <Text style={[ styles.emptyTaskList, { color: colors.textSecondary } ]}>
                  No open planner tasks yet. Create one in Planner to link it here.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Custom Duration Modal */}
      <Modal
        visible={customDurationModalVisible}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setCustomDurationModalVisible( false )}
      >
        <View style={[ styles.modalOverlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.modalCard, { backgroundColor: colors.surface } ]}>
            <Text style={[ styles.modalTitle, { color: colors.text } ]}>Custom Duration (Minutes)</Text>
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

      <ZenModeOverlay
        visible={zenVisible}
        still={still}
        toggleStill={() => setStill(value => !value)}
        onExit={() => setZenVisible( false )}
        zenTheme={zenTheme}
        onChangeTheme={setZenTheme}
        status={status}
        isStopwatch={isStopwatch}
        isBreak={isBreak}
        remainingSeconds={remainingSeconds}
        elapsedSeconds={elapsedSeconds}
        totalDurationSeconds={durationSeconds}
        taskTitle={selectedTask?.title ?? null}
        subjectName={selectedSubject?.name ?? null}
        strictFocusEnabled={strictFocusEnabled}
        onTogglePause={handleStartOrPause}
        onEmergencyEnd={handleEndEarlyPrompt}
      />

      <ReflectionModal
        visible={reflectionModalVisible}
        onDismiss={() => {
          setCompletedTaskMarked( false );
          dismissReflectionModal();
        }}
        onSubmit={( r, a, d ) => {
          setCompletedTaskMarked( false );
          void submitReflection( r, a, d );
        }}
        sessionDurationSeconds={completedSessionData?.duration_seconds || durationSeconds}
        subjectName={
          subjects.find( ( s ) => s.id === ( completedSessionData?.subject_id ?? selectedSubjectId ) )?.name ?? null
        }
        taskTitle={
          tasks.find( ( t ) => t.id === ( completedSessionData?.task_id ?? selectedTaskId ) )?.title ?? null
        }
        hasLinkedTask={Boolean( completedSessionData?.task_id )}
        taskCompleted={completedTaskMarked}
        onCompleteLinkedTask={() => {
          const tid = completedSessionData?.task_id;
          if ( !tid ) return;
          setCompletedTaskMarked( true );
          void learningRepository.toggleTask( userId, tid, true );
          void useStudyStore.getState().onTaskToggled( tid, true, userId );
        }}
        recommendedBreakMinutes={recommendedBreakMinutes}
        onTakeBreak={() => {
          setCompletedTaskMarked( false );
          dismissReflectionModal();
          void startBreak( recommendedBreakMinutes );
        }}
        onStartAnother={() => {
          setCompletedTaskMarked( false );
          dismissReflectionModal();
          void beginFocus();
        }}
        onOpenPlanner={() => {
          setCompletedTaskMarked( false );
          dismissReflectionModal();
          router.push( '/planner' as never );
        }}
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
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: Spacing.md,
  },
  headerTitle: {
    fontSize: 27,
    fontWeight: '600',
    letterSpacing: -1.1,
  },
  headerIconBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSegmentedWrap: {
    width: '100%',
    marginBottom: Spacing.md,
  },
  recommendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    width: '100%',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  soloWrap: {
    width: '100%',
    alignItems: 'center',
  },
  modeStatusRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  changeModeBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  changeModeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
    marginTop: Spacing.xs,
  },
  primaryStartBtn: {
    width: 65,
    height: 65,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryControlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playHint: {
    fontSize: Typography.fontSize.xs,
    marginTop: Spacing.sm,
  },
  extendRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
  },
  toolIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    marginVertical: Spacing.lg,
  },
  toolIconBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorGroupCard: {
    width: '100%',
    borderRadius: 20,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.xs,
  },
  offlineBanner: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
  },
  envBannerText: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
  sheetStack: {
    gap: Spacing.md,
  },
  notesLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  notesInput: {
    minHeight: 96,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    fontSize: Typography.fontSize.sm,
    borderWidth: 1,
  },
  strictFocusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
  },
  strictFocusTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  strictFocusDescription: { fontSize: Typography.fontSize.xs, marginTop: 2 },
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
