import { useSceneMotion } from '../motion/useSceneMotion';
import { AppText as Text } from '../ui/AppText';
import React, { useEffect } from 'react';
import { Platform, View, StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSettingsStore, type TimerAppearance } from '../../stores/settingsStore';
import { formatSeconds } from '../../utils/timeUtils';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface CircularTimerProps {
  remainingSeconds: number;
  totalDurationSeconds: number;
  elapsedSeconds?: number;
  isStopwatch?: boolean;
  status: 'idle' | 'running' | 'paused' | 'break' | 'completed';
  isBreak?: boolean;
  subjectName?: string;
  subjectColor?: string;
  appearance?: TimerAppearance;
  onAdjustDurationMinutes?: ( minutes: number ) => void;
}

const STROKE_WIDTH = 7;

export const CircularTimer: React.FC<CircularTimerProps> = ( {
  remainingSeconds,
  totalDurationSeconds,
  elapsedSeconds = 0,
  isStopwatch = false,
  status,
  isBreak = false,
  subjectName,
  subjectColor,
  appearance,
  onAdjustDurationMinutes,
} ) => {
  const { width, height } = useWindowDimensions();
  const { colors, timerAppearance, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
  const effectiveAppearance = appearance ?? timerAppearance;

  const maxForHeight = Math.min(264, Math.max(186, height - 608));
  const timerSize = Math.min( Math.max( 186, width - 96 ), maxForHeight );
  const radius = ( timerSize - STROKE_WIDTH ) / 2;
  const circumference = 2 * Math.PI * radius;

  const displaySeconds = isStopwatch ? elapsedSeconds : remainingSeconds;
  const progress = isStopwatch
    ? ( ( elapsedSeconds % 3600 ) / 3600 )
    : totalDurationSeconds > 0
      ? ( totalDurationSeconds - remainingSeconds ) / totalDurationSeconds
      : 0;
  const clamped = Math.min( 1, Math.max( 0, progress ) );
  const strokeDashoffset = circumference - clamped * circumference;

  const ringColor = isBreak ? colors.breakRing : ( subjectColor || colors.timerRing );
  const ringBgColor = isBreak ? colors.breakRingBg : colors.timerRingBg;

  const breatheScale = useSharedValue( 1 );
  const shouldBreathe = useSceneMotion() &&
    status === 'running' &&
    !isBreak &&
    !reducedMotion &&
    !systemReducedMotion &&
    motionProfile !== 'minimal';

  useEffect( () => {
    if ( shouldBreathe ) {
      breatheScale.value = withRepeat(
        withSequence(
          withTiming( 1.02, { duration: 2400 } ),
          withTiming( 1.0, { duration: 2400 } )
        ),
        -1,
        true
      );
    } else {
      breatheScale.value = withTiming( 1, { duration: 200 } );
    }
  }, [ breatheScale, shouldBreathe ] );

  const animatedContainerStyle = useAnimatedStyle( () => ( {
    transform: [ { scale: breatheScale.value } ],
  } ) );

  const canDial =
    status === 'idle' &&
    !isStopwatch &&
    !isBreak &&
    Boolean( onAdjustDurationMinutes ) &&
    Platform.OS !== 'web';

  const currentMins = Math.max( 5, Math.min( 120, Math.round( totalDurationSeconds / 60 ) ) );
  const dialRatio = ( currentMins - 5 ) / 115;
  const dialAngleRad = ( dialRatio * 360 - 90 ) * ( Math.PI / 180 );
  const knobCx = timerSize / 2 + radius * Math.cos( dialAngleRad );
  const knobCy = timerSize / 2 + radius * Math.sin( dialAngleRad );

  const updateFromTouch = ( x: number, y: number ) => {
    if ( !onAdjustDurationMinutes ) return;
    const center = timerSize / 2;
    const dx = x - center;
    const dy = y - center;
    let angle = Math.atan2( dy, dx ) * ( 180 / Math.PI ) + 90;
    if ( angle < 0 ) angle += 360;
    const rawMins = 5 + ( angle / 360 ) * 115;
    const snapped = Math.max( 5, Math.min( 120, Math.round( rawMins / 5 ) * 5 ) );
    if ( snapped !== currentMins ) {
      onAdjustDurationMinutes( snapped );
    }
  };

  const dialGesture = Gesture.Pan()
    .enabled( canDial )
    .minDistance( 4 )
    .onBegin( ( event ) => {
      runOnJS( updateFromTouch )( event.x, event.y );
    } )
    .onUpdate( ( event ) => {
      runOnJS( updateFromTouch )( event.x, event.y );
    } );

  const getStatusText = (): string => {
    if ( isBreak ) return 'REST & RECHARGE';
    switch ( status ) {
      case 'running':
        return isStopwatch ? 'STOPWATCH ACTIVE' : 'DEEP FOCUS';
      case 'paused':
        return 'SESSION PAUSED';
      case 'completed':
        return 'SESSION COMPLETE';
      default:
        return isStopwatch ? 'READY TO COUNT UP' : 'READY TO FOCUS';
    }
  };

  const subjectChip = subjectName ? (
    <View
      style={[
        styles.subjectPill,
        { backgroundColor: colors.accentLight },
      ]}
    >
      <View
        style={[
          styles.subjectDot,
          { backgroundColor: subjectColor || colors.accent },
        ]}
      />
      <Text
        style={[
          styles.subjectText,
          { color: colors.accent },
        ]}
        numberOfLines={1}
      >
        {subjectName}
      </Text>
    </View>
  ) : null;

  if ( effectiveAppearance === 'minimal' ) {
    return (
      <View style={styles.minimalContainer}>
        {subjectChip}
        <Text style={[ styles.minimalDigits, { color: colors.text } ]}>
          {formatSeconds( displaySeconds )}
        </Text>
        <Text style={[ styles.statusText, { color: colors.textSecondary } ]}>
          {getStatusText()}
        </Text>
      </View>
    );
  }

  if ( effectiveAppearance === 'progress_bar' ) {
    return (
      <View style={[ styles.barCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
        {subjectChip}
        <Text style={[ styles.minimalDigits, { color: colors.text } ]}>
          {formatSeconds( displaySeconds )}
        </Text>
        <View style={[ styles.linearTrack, { backgroundColor: ringBgColor } ]}>
          <View style={[ styles.linearFill, { width: `${ clamped * 100 }%`, backgroundColor: ringColor } ]} />
        </View>
        <Text style={[ styles.statusText, { color: colors.textSecondary, marginTop: Spacing.md } ]}>
          {getStatusText()}
        </Text>
      </View>
    );
  }

  const ringContent = (
    <Animated.View style={[ styles.container, height < 850 && {marginVertical:8}, animatedContainerStyle ]}>
      <Svg width={timerSize} height={timerSize}>
        <Circle
          cx={timerSize / 2}
          cy={timerSize / 2}
          r={radius + 8}
          stroke={colors.border}
          strokeWidth={1}
          fill="none"
        />
        <Circle
          cx={timerSize / 2}
          cy={timerSize / 2}
          r={radius}
          stroke={ringBgColor}
          strokeWidth={STROKE_WIDTH}
          fill="none"
        />
        <Circle
          cx={timerSize / 2}
          cy={timerSize / 2}
          r={radius}
          stroke={ringColor}
          strokeWidth={STROKE_WIDTH}
          strokeDasharray={`${ circumference } ${ circumference }`}
          strokeDashoffset={canDial ? circumference - Math.max( 0.04, dialRatio ) * circumference : strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${ timerSize / 2 } ${ timerSize / 2 })`}
        />
        {canDial && (
          <Circle
            cx={knobCx}
            cy={knobCy}
            r={9}
            fill={ringColor}
            stroke={colors.background}
            strokeWidth={3}
          />
        )}
      </Svg>

      <View pointerEvents="none" style={styles.centerContainer}>
        {subjectChip}
        <Text style={[ styles.timerDigits, { color: colors.text, fontSize: displaySeconds >= 3600 ? timerSize * 0.15 : Math.min(52, timerSize * 0.24) } ]}>
          {formatSeconds( displaySeconds )}
        </Text>
        <Text style={[ styles.statusText, { color: colors.textSecondary } ]}>
          {canDial ? 'DRAG RING TO SET' : getStatusText()}
        </Text>
      </View>
    </Animated.View>
  );

  return canDial ? (
    <GestureDetector gesture={dialGesture}>
      {ringContent}
    </GestureDetector>
  ) : ringContent;
};

const styles = StyleSheet.create( {
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.lg,
  },
  centerContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  minimalContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing[ '2xl' ],
  },
  minimalDigits: {
    fontSize: 64,
    fontWeight: '300',
    fontVariant: [ 'tabular-nums' ],
    letterSpacing: 2,
    marginVertical: Spacing.xs,
  },
  barCard: {
    width: '100%',
    alignItems: 'center',
    padding: Spacing.xl,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    marginVertical: Spacing.lg,
  },
  linearTrack: {
    width: '100%',
    height: 10,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
    marginTop: Spacing.md,
  },
  linearFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  timerDigits: {
    fontSize: 52,
    fontWeight: '300',
    fontVariant: [ 'tabular-nums' ],
    letterSpacing: 2,
    marginVertical: Spacing.xs,
  },
  statusText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.widest,
    textTransform: 'uppercase',
  },
  subjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: 20,
    marginBottom: Spacing.xs,
    maxWidth: 180,
  },
  subjectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  subjectText: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
} );
