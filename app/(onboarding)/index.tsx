import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Rect } from 'react-native-svg';

import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { TasklingCharacter } from '../../components/taskling/TasklingCharacter';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { storage } from '../../utils/storage';
import { AVATAR_LIST, type AvatarId } from '../../utils/avatarEngine';
import {
  FOCUS_PROFILES,
  PERSONA_CONFIGS,
  getDefaultSubtype,
  getPersonaConfig,
  getSubtypeConfig,
} from '../../utils/personaEngine';
import type { UserPersona } from '../../types/adaptive';
import {
  ONBOARDING_SCENE_IDS,
  createOnboardingState,
  normalizeOnboardingState,
  type OnboardingSceneId,
  type OnboardingState,
} from '../../utils/onboardingState';
import { EXPERIENCE_MODE_LIST, type ExperienceMode } from '../../theme/experienceModes';
import { openUsageAccessSettings } from '../../modules/digital-wellbeing';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import {
  speakCaption,
  stopVoiceNarration,
  type VoiceNarrationResult,
} from '../../utils/voiceNarration';

const CHALLENGES = [
  [ 'scrolling', 'Too much scrolling' ],
  [ 'concentration', 'Difficulty concentrating' ],
  [ 'procrastination', 'Procrastination' ],
  [ 'habits', 'Inconsistent study habits' ],
  [ 'time', 'Poor time management' ],
  [ 'overwhelmed', 'Feeling overwhelmed' ],
] as const;

const GOALS = [
  [ 'study', 'Study consistently', 'book-outline' ],
  [ 'exam', 'Prepare for exams', 'school-outline' ],
  [ 'screen', 'Reduce screen time', 'phone-portrait-outline' ],
  [ 'habits', 'Build better habits', 'leaf-outline' ],
  [ 'productive', 'Become more productive', 'flash-outline' ],
  [ 'balance', 'Improve work-life balance', 'sunny-outline' ],
] as const;

const SCREEN_MINUTES = [ 60, 120, 180, 240, 300 ];
const FOCUS_OPTIONS = [ 15, 25, 45, 60 ];

function TasklingScene( {
  state,
  colors,
  animation = 'breathing',
  size = 164,
}: {
  state: OnboardingState;
  colors: ReturnType<typeof useSettingsStore.getState>[ 'colors' ];
  animation?: 'breathing' | 'waving' | 'walking' | 'studying' | 'curious' | 'celebrating';
  size?: number;
} ) {
  return (
    <View style={[ styles.characterWrap, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary } ]}>
      <TasklingCharacter
        appearance={{
          species: state.companionId as AvatarId,
          primaryColor: state.companionColor,
          secondaryColor: colors.accent,
          accentColor: colors.highlight,
          accessory: 'leaf_sprout',
          sleepwear: false,
        }}
        stage="kid"
        animation={animation}
        size={size}
        interactive
        accessibilityLabel={`${ state.companionName }, your productivity companion`}
      />
    </View>
  );
}

function ClockIllustration( { minutes, colors }: { minutes: number; colors: ReturnType<typeof useSettingsStore.getState>[ 'colors' ] } ) {
  const angle = ( minutes / 600 ) * 360;
  const weekly = minutes * 7;
  const annual = minutes * 365;

  return (
    <View style={styles.clockBlock}>
      <Svg width="180" height="180" viewBox="0 0 180 180">
        <Circle cx="90" cy="90" r="72" fill={colors.surfaceSecondary} stroke={colors.borderSubtle} strokeWidth="3" />
        <Circle cx="90" cy="90" r="56" fill={colors.surface} stroke={colors.accentLight} strokeWidth="10" />
        <Rect x="84" y="26" width="12" height="64" rx="6" fill={colors.accent} transform={`rotate(${ angle } 90 90)`} />
        <Circle cx="90" cy="90" r="8" fill={colors.highlight} />
      </Svg>
      <View style={styles.clockStats}>
        <Text style={[ styles.metric, { color: colors.text } ]}>{Math.round( weekly / 60 )}h / week</Text>
        <Text style={[ styles.metricSmall, { color: colors.textSecondary } ]}>{Math.round( annual / 60 )}h estimated / year</Text>
        <Text style={[ styles.estimateLabel, { color: colors.textTertiary } ]}>Estimate only</Text>
      </View>
    </View>
  );
}

function PhoneDemonstration( { colors, active }: { colors: ReturnType<typeof useSettingsStore.getState>[ 'colors' ]; active: boolean } ) {
  return (
    <View style={[ styles.phone, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
      <View style={[ styles.phoneHeader, { backgroundColor: active ? colors.accentLight : colors.surfaceSecondary } ]}>
        <Text style={[ styles.phoneTime, { color: colors.text } ]}>{active ? 'Focus is protecting this screen' : 'Phone, with distractions'}</Text>
      </View>
      <View style={styles.phoneApps}>
        {[ 'chatbubbles', 'musical-notes', 'videocam', 'book' ].map( ( icon, index ) => (
          <View
            key={icon}
            style={[
              styles.phoneApp,
              { backgroundColor: active ? colors.surfaceSecondary : index === 1 ? colors.highlight : colors.accentLight },
            ]}
          >
            <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.textSecondary} />
          </View>
        ) )}
      </View>
      {active && (
        <View style={[ styles.phoneQuiet, { backgroundColor: colors.accent } ]}>
          <Text style={{ color: colors.onAccent, fontWeight: '700', fontSize: 12 }}>Quiet for focus</Text>
        </View>
      )}
    </View>
  );
}

export default function PremiumOnboardingScreen() {
  const router = useRouter();
  const { revisit } = useLocalSearchParams<{ revisit?: string }>();
  const isRevisit = revisit === '1';
  const { width } = useWindowDimensions();
  const auth = useAuthStore();
  const {
    colors,
    setExperienceMode,
    setAvatarPreferences,
    setThemePalette,
    updateTimerDefaults,
    saveOnboardingProfile,
  } = useSettingsStore();

  const [ state, setState ] = useState<OnboardingState>( createOnboardingState( { revisiting: isRevisit } ) );
  const [ speaking, setSpeaking ] = useState( false );
  const [ hydrated, setHydrated ] = useState( false );
  const [ demoActive, setDemoActive ] = useState( false );

  useEffect( () => {
    let mounted = true;
    void storage.getOnboardingState().then( ( raw ) => {
      if ( !mounted ) return;
      const restored = normalizeOnboardingState( raw );
      setState( { ...restored, revisiting: isRevisit, completed: false } );
      setHydrated( true );
    } );
    return () => {
      mounted = false;
      stopVoiceNarration();
    };
  }, [ isRevisit ] );

  useEffect( () => {
    if ( !hydrated ) return;
    void storage.saveOnboardingState( state );
  }, [ hydrated, state ] );

  const visibleScenes = useMemo( () => {
    if ( state.quickPath ) return [ 'awakening', 'goals', 'routine', 'plan', 'welcome' ] as OnboardingSceneId[];
    return [ ...ONBOARDING_SCENE_IDS ];
  }, [ state.quickPath ] );

  const sceneIndex = visibleScenes.indexOf( getSceneIdLocal( state ) );
  const safeSceneIndex = sceneIndex >= 0 ? sceneIndex : 0;

  function getSceneIdLocal( current: OnboardingState ): OnboardingSceneId {
    return visibleScenes[ current.sceneIndex ] ?? 'awakening';
  }

  const update = ( patch: Partial<OnboardingState> ) => {
    setState( ( current ) => ( { ...current, ...patch } ) );
  };

  const haptic = () => {
    if ( Platform.OS !== 'web' ) void Haptics.selectionAsync().catch( () => { } );
  };

  const toggleSelection = ( key: 'challenges' | 'goals', value: string ) => {
    haptic();
    setState( ( current ) => {
      const selected = current[ key ].includes( value )
        ? current[ key ].filter( ( item ) => item !== value )
        : [ ...current[ key ], value ];
      return { ...current, [ key ]: selected };
    } );
  };

  const setSceneByIndex = ( nextIndex: number ) => {
    haptic();
    stopVoiceNarration();
    setSpeaking( false );
    setDemoActive( false );
    setState( ( current ) => ( { ...current, sceneIndex: nextIndex } ) );
  };

  const goBack = () => {
    if ( safeSceneIndex <= 0 ) return;
    setSceneByIndex( safeSceneIndex - 1 );
  };

  const goNext = () => {
    if ( safeSceneIndex >= visibleScenes.length - 1 ) return;
    setSceneByIndex( safeSceneIndex + 1 );
  };

  const applyAndFinish = async () => {
    const ownerId = auth.user?.id || 'guest_user';
    if ( !auth.user ) await auth.setGuestMode( true );
    await updateTimerDefaults( {
      defaultFocusMinutes: state.focusMinutes,
      defaultShortBreakMinutes: state.breakMinutes,
      defaultLongBreakMinutes: Math.max( 15, state.breakMinutes * 3 ),
    }, ownerId );
    await auth.updateDailyGoal( state.dailyFocusMinutes );

    const experienceMode: ExperienceMode = state.experienceMode === 'calm'
      ? 'comfort'
      : state.experienceMode === 'playful'
        ? 'student'
        : state.experienceMode;
    await setExperienceMode( experienceMode, ownerId, true );
    await setAvatarPreferences( {
      avatarId: state.companionId as AvatarId,
      avatarName: state.companionName,
      avatarEnabled: true,
    }, ownerId );
    await setThemePalette( state.experienceMode === 'professional' ? 'midnightSage' : 'auraForest', ownerId );
    await saveOnboardingProfile(
      {
        persona: state.userPersona,
        subtype: state.personaSubtype,
        updatedAt: new Date().toISOString(),
        targetExamOrSemester: state.targetExamOrSemester || undefined,
        targetExamDate: state.targetExamDate || undefined,
        subjects: state.subjects.length ? state.subjects : undefined,
        dailyStudyHours: state.userPersona === 'student' ? state.dailyStudyHours : undefined,
        preferredStudySchedule: state.preferredStudyTime,
        preparationLevel: state.preparationLevel,
        accountabilityOptIn: state.accountabilityOptIn,
        workingDays: state.userPersona === 'professional' ? state.workingDays : undefined,
        workStartTime: state.userPersona === 'professional' ? state.workStartTime : undefined,
        workEndTime: state.userPersona === 'professional' ? state.workEndTime : undefined,
        projectNames: state.projectNames.length ? state.projectNames : undefined,
        deepWorkMinutes: state.userPersona === 'professional' ? state.focusMinutes : undefined,
        meetingLoad: state.userPersona === 'professional' ? state.meetingLoad : undefined,
        primaryDistractions: state.challenges.length ? state.challenges : undefined,
        recommendedFocusProfile: state.recommendedFocusProfile,
      },
      ownerId
    );
    await auth.setOnboardingCompleted();
    await storage.clearOnboardingState();
    stopVoiceNarration();
    router.replace( '/(tabs)' );
  };

  const toggleNarration = async () => {
    if ( speaking ) {
      stopVoiceNarration();
      setSpeaking( false );
      return;
    }
    const text = 'Hey, welcome to 7ask. Let us make your time feel like yours again.';
    setSpeaking( true );
    const result: VoiceNarrationResult = await speakCaption( text, {
      onEnd: () => setSpeaking( false ),
    } );
    if ( !result.spoke ) setSpeaking( false );
  };

  const renderScene = () => {
    switch ( visibleScenes[ safeSceneIndex ] ) {
      case 'awakening':
        return (
          <>
            <TasklingScene state={state} colors={colors} animation="waving" size={120} />
            <Text style={[ styles.eyebrow, { color: colors.accent } ]}>WELCOME TO 7ASK</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>What are you focusing on?</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              One adaptive app. Pick your starting workspace — you can switch anytime without losing data.
            </Text>
            <View style={{ width: '100%', gap: Spacing.sm, marginBottom: Spacing.md }}>
              {( [ 'student', 'professional' ] as UserPersona[] ).map( ( personaId ) => {
                const cfg = PERSONA_CONFIGS[ personaId ];
                const selected = state.userPersona === personaId;
                return (
                  <TouchableOpacity
                    key={personaId}
                    onPress={() => {
                      haptic();
                      const nextSubtype = getDefaultSubtype( personaId );
                      const subCfg = getSubtypeConfig( nextSubtype );
                      update( {
                        userPersona: personaId,
                        personaSubtype: nextSubtype,
                        recommendedFocusProfile: subCfg.recommendedFocusProfile,
                        focusMinutes: subCfg.recommendedFocusMinutes,
                        dailyFocusMinutes: subCfg.defaultDailyGoalMinutes,
                      } );
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={{
                      width: '100%',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: Spacing.md,
                      padding: Spacing.base,
                      borderRadius: BorderRadius.xl,
                      borderWidth: 2,
                      borderColor: selected ? colors.accent : colors.borderSubtle,
                      backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                      minHeight: 84,
                    }}
                  >
                    <View
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 24,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: selected ? colors.accent : colors.surface,
                      }}
                    >
                      <Ionicons
                        name={personaId === 'student' ? 'school-outline' : 'briefcase-outline'}
                        size={24}
                        color={selected ? colors.onAccent : colors.accent}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                        {cfg.onboardingTitle}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 2 }}>
                        {cfg.onboardingDescription}
                      </Text>
                    </View>
                    {selected && <Ionicons name="checkmark-circle" size={22} color={colors.accent} />}
                  </TouchableOpacity>
                );
              } )}
            </View>
            <TouchableOpacity onPress={() => void toggleNarration()} style={[ styles.narration, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
              <Ionicons name={speaking ? 'volume-high' : 'volume-medium-outline'} size={18} color={colors.accent} />
              <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>{speaking ? 'Playing · tap to mute' : 'Hear welcome'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { haptic(); update( { quickPath: true, sceneIndex: 0 } ); }} style={styles.quickStart}>
              <Text style={{ color: colors.textTertiary, fontSize: 12, fontWeight: '700' }}>Quick start · about 90 seconds</Text>
            </TouchableOpacity>
          </>
        );
      case 'distractions':
        return (
          <>
            <View style={styles.distractionScene}>
              {[ 'chatbubbles', 'notifications', 'musical-notes' ].map( ( icon, index ) => (
                <View key={icon} style={[ styles.floatingIcon, { backgroundColor: index === 1 ? colors.highlight : colors.accentLight, left: [ 8, 40, 72 ][ index ] } ]}>
                  <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.text} />
                </View>
              ) )}
              <TasklingScene state={state} colors={colors} animation="curious" size={150} />
              <View style={[ styles.clockBadge, { backgroundColor: colors.surface } ]}><Text style={{ color: colors.text, fontWeight: '700' }}>10:32</Text></View>
            </View>
            <Text style={[ styles.title, { color: colors.text } ]}>Where does your time go?</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>Choose everything that gets in the way.</Text>
            <View style={styles.optionGrid}>
              {CHALLENGES.map( ( [ id, label ] ) => {
                const selected = state.challenges.includes( id );
                return (
                  <TouchableOpacity key={id} onPress={() => toggleSelection( 'challenges', id )} style={[ styles.choice, { borderColor: selected ? colors.accent : colors.borderSubtle, backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary } ]}>
                    <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={19} color={selected ? colors.accent : colors.textTertiary} />
                    <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{label}</Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
          </>
        );
      case 'goals': {
        const personaCfg = getPersonaConfig( state.userPersona );
        const recommendedShield = FOCUS_PROFILES[ state.recommendedFocusProfile ];
        return (
          <>
            <TasklingScene state={state} colors={colors} animation={state.goals.length ? 'curious' : 'breathing'} size={118} />
            <Text style={[ styles.eyebrow, { color: colors.accent } ]}>
              {personaCfg.label.toUpperCase()} SETUP · OPTIONAL
            </Text>
            <Text style={[ styles.title, { color: colors.text } ]}>
              {state.userPersona === 'student' ? 'Tell us how you study.' : 'Tell us how you work.'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: Spacing.md }}>
              {personaCfg.subtypes.map( ( sub ) => {
                const active = state.personaSubtype === sub.id;
                return (
                  <TouchableOpacity
                    key={sub.id}
                    onPress={() => {
                      haptic();
                      update( {
                        personaSubtype: sub.id,
                        recommendedFocusProfile: sub.recommendedFocusProfile,
                        focusMinutes: sub.recommendedFocusMinutes,
                        dailyFocusMinutes: sub.defaultDailyGoalMinutes,
                      } );
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: BorderRadius.full,
                      borderWidth: 1.5,
                      borderColor: active ? colors.accent : colors.borderSubtle,
                      backgroundColor: active ? colors.accent : colors.surfaceSecondary,
                      minHeight: 38,
                    }}
                  >
                    <Ionicons
                      name={sub.icon as keyof typeof Ionicons.glyphMap}
                      size={14}
                      color={active ? colors.onAccent : colors.textSecondary}
                    />
                    <Text style={{ color: active ? colors.onAccent : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {sub.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
            <View style={styles.optionGrid}>
              {GOALS.map( ( [ id, label, icon ] ) => {
                const selected = state.goals.includes( id );
                return (
                  <TouchableOpacity key={id} onPress={() => toggleSelection( 'goals', id )} style={[ styles.goalChoice, { borderColor: selected ? colors.accent : colors.borderSubtle, backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary } ]}>
                    <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={24} color={selected ? colors.accent : colors.textSecondary} />
                    <Text style={{ color: colors.text, fontWeight: '700', textAlign: 'center', marginTop: 8 }}>{label}</Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
            <Text style={{ color: colors.textTertiary, fontSize: 11, marginTop: Spacing.md, textAlign: 'center' }}>
              Recommended Shield profile: {recommendedShield.name} (never activated automatically)
            </Text>
          </>
        );
      }
      case 'screenTime':
        return (
          <>
            <Text style={[ styles.eyebrow, { color: colors.accent } ]}>DAILY SCREEN-TIME ESTIMATE</Text>
            <ClockIllustration minutes={state.estimatedScreenMinutes} colors={colors} />
            <Text style={[ styles.title, { color: colors.text } ]}>Imagine what you could do with that time.</Text>
            <View style={styles.minuteRow}>
              {SCREEN_MINUTES.map( ( minutes ) => (
                <TouchableOpacity key={minutes} onPress={() => { haptic(); update( { estimatedScreenMinutes: minutes } ); }} style={[ styles.minuteChip, { borderColor: state.estimatedScreenMinutes === minutes ? colors.accent : colors.borderSubtle, backgroundColor: state.estimatedScreenMinutes === minutes ? colors.accent : colors.surfaceSecondary } ]}>
                  <Text style={{ color: state.estimatedScreenMinutes === minutes ? colors.onAccent : colors.text, fontWeight: '700' }}>{minutes / 60}h</Text>
                </TouchableOpacity>
              ) )}
            </View>
            <Text style={[ styles.possibility, { color: colors.textSecondary } ]}>Study, read, exercise, or share a quiet moment with family.</Text>
          </>
        );
      case 'companion':
        return (
          <>
            <TasklingScene state={state} colors={colors} animation="walking" size={166} />
            <Text style={[ styles.title, { color: colors.text } ]}>Meet your little productivity partner.</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>Name them and give them a look.</Text>
            <View style={styles.companionControls}>
              {AVATAR_LIST.map( ( persona ) => (
                <TouchableOpacity key={persona.id} onPress={() => { haptic(); update( { companionId: persona.id, companionName: persona.defaultName, companionColor: persona.primaryColor } ); }} style={[ styles.avatarChoice, { borderColor: state.companionId === persona.id ? colors.accent : colors.borderSubtle, backgroundColor: state.companionId === persona.id ? colors.accentLight : colors.surfaceSecondary } ]}>
                  <Text style={{ fontSize: 20 }}>{persona.badgeGlyph}</Text>
                  <Text style={{ color: colors.text, fontWeight: '700', marginTop: 4 }}>{persona.defaultName}</Text>
                </TouchableOpacity>
              ) )}
            </View>
          </>
        );
      case 'experience':
        return (
          <>
            <Text style={[ styles.title, { color: colors.text } ]}>Choose how 7ask feels.</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>The preview updates as you choose.</Text>
            <View style={[ styles.previewPanel, { backgroundColor: state.experienceMode === 'minimal' ? colors.surface : colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
              <View style={styles.previewHeader}><View style={[ styles.previewDot, { backgroundColor: colors.accent } ]} /><Text style={{ color: colors.text, fontWeight: '700' }}>Today</Text></View>
              <View style={styles.previewRow}><View style={[ styles.previewBlock, { backgroundColor: colors.accentLight } ]} /><View style={{ flex: 1 }}><View style={[ styles.previewLine, { backgroundColor: colors.textTertiary } ]} /><View style={[ styles.previewLineShort, { backgroundColor: colors.borderSubtle } ]} /></View></View>
              {state.experienceMode !== 'minimal' && <TasklingScene state={state} colors={colors} animation="breathing" size={110} />}
            </View>
            <View style={styles.optionGrid}>
              {EXPERIENCE_MODE_LIST.map( ( mode ) => {
                const id = mode.id === 'comfort' ? 'calm' : mode.id as 'playful' | 'professional' | 'minimal';
                const selected = state.experienceMode === id;
                return (
                  <TouchableOpacity key={mode.id} onPress={() => { haptic(); update( { experienceMode: id } ); }} style={[ styles.modeChoice, { borderColor: selected ? colors.accent : colors.borderSubtle, backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary } ]}>
                    <Text style={{ color: colors.text, fontWeight: '800' }}>{mode.name}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>{mode.tagline}</Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
          </>
        );
      case 'routine':
        return (
          <>
            <TasklingScene state={state} colors={colors} animation="studying" size={150} />
            <Text style={[ styles.title, { color: colors.text } ]}>Build a focus rhythm.</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>Start with a round that feels achievable.</Text>
            <View style={styles.timerPreview}>
              <Text style={[ styles.timerText, { color: colors.text } ]}>{state.focusMinutes}:00</Text>
              <View style={[ styles.timerTrack, { backgroundColor: colors.surfaceSecondary } ]}><View style={[ styles.timerFill, { width: `${ Math.min( 100, ( state.focusMinutes / 60 ) * 100 ) }%`, backgroundColor: colors.accent } ]} /></View>
            </View>
            <View style={styles.focusRow}>
              {FOCUS_OPTIONS.map( ( minutes ) => (
                <TouchableOpacity key={minutes} onPress={() => { haptic(); update( { focusMinutes: minutes } ); }} style={[ styles.focusChoice, { borderColor: state.focusMinutes === minutes ? colors.accent : colors.borderSubtle, backgroundColor: state.focusMinutes === minutes ? colors.accent : colors.surfaceSecondary } ]}>
                  <Text style={{ color: state.focusMinutes === minutes ? colors.onAccent : colors.text, fontWeight: '800' }}>{minutes}m</Text>
                </TouchableOpacity>
              ) )}
            </View>
            <View style={styles.breakRow}>
              {[ 3, 5, 10 ].map( ( minutes ) => (
                <TouchableOpacity key={minutes} onPress={() => { haptic(); update( { breakMinutes: minutes } ); }} style={[ styles.breakChoice, { borderColor: state.breakMinutes === minutes ? colors.accent : colors.borderSubtle } ]}>
                  <Text style={{ color: colors.textSecondary }}>{minutes}m break</Text>
                </TouchableOpacity>
              ) )}
            </View>
          </>
        );
      case 'wellbeing':
        return (
          <>
            <Text style={[ styles.eyebrow, { color: colors.accent } ]}>DEMONSTRATION · NO REAL APPS WILL CHANGE</Text>
            <PhoneDemonstration colors={colors} active={demoActive} />
            <TasklingScene state={state} colors={colors} animation={demoActive ? 'studying' : 'curious'} size={120} />
            <Text style={[ styles.title, { color: colors.text } ]}>Protect your attention.</Text>
            <Button title={demoActive ? 'Quiet mode is active' : 'Activate demo focus'} onPress={() => { haptic(); setDemoActive( true ); }} variant={demoActive ? 'outline' : 'primary'} size="md" style={styles.demoButton} />
            <View style={styles.wellbeingChoices}>
              {( [ [ 'now', 'Configure now' ], [ 'later', 'Configure later' ], [ 'skip', 'Skip for now' ] ] as const ).map( ( [ id, label ] ) => (
                <TouchableOpacity key={id} onPress={() => { haptic(); update( { wellbeingChoice: id } ); if ( id === 'now' && Platform.OS === 'android' ) void openUsageAccessSettings(); }} style={[ styles.breakChoice, { borderColor: state.wellbeingChoice === id ? colors.accent : colors.borderSubtle, backgroundColor: state.wellbeingChoice === id ? colors.accentLight : colors.surfaceSecondary } ]}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
                </TouchableOpacity>
              ) )}
            </View>
          </>
        );
      case 'plan':
        return (
          <>
            <View style={[ styles.planTimeline, { borderColor: colors.borderSubtle } ]}>
              <View style={[ styles.timelineLine, { backgroundColor: colors.accent } ]} />
              {[ state.goals[ 0 ] || 'study', `${ state.focusMinutes }m focus`, 'Take a break', 'Review progress' ].map( ( label, index ) => (
                <View key={label} style={styles.timelineItem}><View style={[ styles.timelineDot, { backgroundColor: index === 0 ? colors.accent : colors.surface } ]} /><Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text></View>
              ) )}
            </View>
            <Text style={[ styles.title, { color: colors.text } ]}>Your starting plan is ready.</Text>
            <View style={styles.summaryGrid}>
              <View style={[ styles.summaryItem, { backgroundColor: colors.surfaceSecondary } ]}><Text style={{ color: colors.textTertiary }}>Daily focus</Text><Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{state.dailyFocusMinutes} min</Text></View>
              <View style={[ styles.summaryItem, { backgroundColor: colors.surfaceSecondary } ]}><Text style={{ color: colors.textTertiary }}>Experience</Text><Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{state.experienceMode}</Text></View>
              <View style={[ styles.summaryItem, { backgroundColor: colors.surfaceSecondary } ]}><Text style={{ color: colors.textTertiary }}>Companion</Text><Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{state.companionName}</Text></View>
              <View style={[ styles.summaryItem, { backgroundColor: colors.surfaceSecondary } ]}><Text style={{ color: colors.textTertiary }}>First activity</Text><Text style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>{state.goals.length ? 'Your first study round' : 'Choose a task'}</Text></View>
            </View>
          </>
        );
      case 'welcome':
        return (
          <>
            <TasklingScene state={state} colors={colors} animation="celebrating" size={180} />
            <Text style={[ styles.title, { color: colors.text } ]}>Your time. Your pace. Your progress.</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>We do not have to do everything today. Just one meaningful thing.</Text>
            {isRevisit && <Button title="Save and return" onPress={() => void applyAndFinish()} variant="primary" size="lg" style={styles.finishButton} />}
          </>
        );
    }
  };

  if ( !hydrated ) return <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} />;

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={goBack} disabled={safeSceneIndex === 0} style={styles.iconButton} accessibilityLabel="Previous scene">
          <Ionicons name="chevron-back" size={22} color={safeSceneIndex === 0 ? colors.borderSubtle : colors.textSecondary} />
        </TouchableOpacity>
        <View style={styles.progressTrack}>
          {visibleScenes.map( ( scene, index ) => (
            <View key={scene} style={[ styles.progressPart, { backgroundColor: index <= safeSceneIndex ? colors.accent : colors.surfaceSecondary } ]} />
          ) )}
        </View>
        {isRevisit ? (
          <TouchableOpacity onPress={() => router.replace( '/(tabs)' )} style={styles.iconButton} accessibilityLabel="Close guide"><Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Done</Text></TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => void applyAndFinish()} style={styles.iconButton} accessibilityLabel="Skip onboarding"><Text style={{ color: colors.textSecondary, fontWeight: '700' }}>Skip</Text></TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={[ styles.scrollContent, { paddingHorizontal: width < 380 ? Spacing.base : Spacing.xl } ]} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeIn.duration( 260 )} exiting={FadeOut.duration( 160 )} key={visibleScenes[ safeSceneIndex ]} style={styles.scene}>
          {renderScene()}
        </Animated.View>
      </ScrollView>

      <View style={[ styles.bottomBar, { borderTopColor: colors.borderSubtle } ]}>
        {safeSceneIndex === visibleScenes.length - 1 ? (
          !isRevisit ? (
            <View style={styles.finishActions}>
              <Button title="Continue as guest" onPress={() => void applyAndFinish()} variant="primary" size="lg" style={styles.primaryFinish} />
              <Button title="I already have an account" onPress={async () => { await storage.saveOnboardingState( state ); await storage.setPendingOnboardingDailyGoal( state.dailyFocusMinutes ); router.push( '/(auth)/login' ); }} variant="outline" size="md" style={styles.primaryFinish} />
            </View>
          ) : null
        ) : (
          <Button title={state.quickPath && safeSceneIndex === visibleScenes.length - 2 ? 'Enter 7ask' : 'Continue'} onPress={goNext} variant="primary" size="lg" style={styles.primaryFinish} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: { height: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, gap: Spacing.md },
  iconButton: { minWidth: 48, height: 44, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { flex: 1, flexDirection: 'row', gap: 4 },
  progressPart: { flex: 1, height: 5, borderRadius: 3 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: Spacing.lg },
  scene: { width: '100%', alignItems: 'center' },
  bottomBar: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.sm, paddingBottom: Spacing.base, borderTopWidth: StyleSheet.hairlineWidth },
  primaryFinish: { width: '100%' },
  finishActions: { width: '100%', gap: Spacing.sm },
  finishButton: { width: '100%', marginTop: Spacing.lg },
  quickStart: { minHeight: 44, justifyContent: 'center', marginTop: 4 },
  brandMark: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md },
  characterWrap: { width: 210, height: 188, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.lg, overflow: 'hidden' },
  title: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '800', textAlign: 'center', marginTop: Spacing.sm, marginBottom: Spacing.sm, maxWidth: 380 },
  subtitle: { fontSize: Typography.fontSize.sm, lineHeight: 21, textAlign: 'center', maxWidth: 340, marginBottom: Spacing.lg },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: Spacing.sm },
  narration: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16 },
  distractionScene: { width: 280, height: 210, alignItems: 'center', justifyContent: 'center' },
  floatingIcon: { position: 'absolute', top: 18, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  clockBadge: { position: 'absolute', right: 18, bottom: 18, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  optionGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm },
  choice: { width: '48%', minHeight: 58, borderRadius: BorderRadius.lg, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10 },
  goalChoice: { width: '31%', minHeight: 92, borderRadius: BorderRadius.lg, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', padding: 8 },
  clockBlock: { height: 250, width: '100%', alignItems: 'center', justifyContent: 'center' },
  clockStats: { position: 'absolute', alignItems: 'center' },
  metric: { fontSize: 20, fontWeight: '800' },
  metricSmall: { fontSize: 12, marginTop: 2 },
  estimateLabel: { fontSize: 10, marginTop: 4 },
  minuteRow: { flexDirection: 'row', gap: 6, marginVertical: Spacing.md },
  minuteChip: { minWidth: 54, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  possibility: { textAlign: 'center', maxWidth: 320, marginBottom: Spacing.md },
  companionControls: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm },
  avatarChoice: { width: '30%', minHeight: 74, borderRadius: BorderRadius.lg, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  previewPanel: { width: '100%', maxWidth: 390, height: 210, borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, alignItems: 'center', marginBottom: Spacing.md },
  previewHeader: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewDot: { width: 10, height: 10, borderRadius: 5 },
  previewRow: { width: '100%', height: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  previewBlock: { width: 44, height: 44, borderRadius: 8 },
  previewLine: { width: 110, height: 8, borderRadius: 4, marginBottom: 8 },
  previewLineShort: { width: 72, height: 6, borderRadius: 3 },
  modeChoice: { width: '48%', minHeight: 76, borderRadius: BorderRadius.lg, borderWidth: 1.5, padding: 10 },
  timerPreview: { width: '100%', maxWidth: 320, alignItems: 'center', marginVertical: Spacing.md },
  timerText: { fontSize: 38, fontWeight: '800' },
  timerTrack: { width: '100%', height: 8, borderRadius: 4, marginTop: 8, overflow: 'hidden' },
  timerFill: { height: 8, borderRadius: 4 },
  focusRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.md },
  focusChoice: { width: 64, height: 48, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  breakRow: { flexDirection: 'row', gap: 8 },
  breakChoice: { minHeight: 44, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  phone: { width: 220, height: 250, borderRadius: 28, borderWidth: 2, overflow: 'hidden', marginBottom: Spacing.sm },
  phoneHeader: { height: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  phoneTime: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  phoneApps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, paddingTop: 26 },
  phoneApp: { width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  phoneQuiet: { position: 'absolute', left: 28, right: 28, bottom: 24, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  demoButton: { width: '100%', maxWidth: 320 },
  wellbeingChoices: { width: '100%', flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: Spacing.md },
  planTimeline: { width: '100%', maxWidth: 360, minHeight: 190, borderWidth: 1, borderRadius: BorderRadius.xl, padding: Spacing.lg, marginBottom: Spacing.lg },
  timelineLine: { position: 'absolute', left: 31, top: 38, bottom: 38, width: 3, borderRadius: 2 },
  timelineItem: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 36 },
  timelineDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  summaryGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  summaryItem: { width: '48%', minHeight: 72, borderRadius: BorderRadius.lg, padding: 10, justifyContent: 'center' },
} );
