import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettingsStore } from '../../stores/settingsStore';
import { getMotionConfig } from '../../theme/motion';

const AnimatedCircle = Animated.createAnimatedComponent( Circle );

interface ProgressRingProps {
  size: number;
  strokeWidth: number;
  progress: number; // 0 to 1
  color?: string;
  backgroundColor?: string;
  children?: React.ReactNode;
}

export const ProgressRing: React.FC<ProgressRingProps> = ( {
  size,
  strokeWidth,
  progress,
  color,
  backgroundColor,
  children,
} ) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();

  const radius = ( size - strokeWidth ) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min( 1, Math.max( 0, Number.isFinite( progress ) ? progress : 0 ) );
  const animatedProgress = useSharedValue( clamped );
  const motion = getMotionConfig( motionProfile, reducedMotion || systemReducedMotion );

  useEffect( () => {
    if ( motion.durations.standard === 0 ) {
      animatedProgress.value = clamped;
    } else {
      animatedProgress.value = withTiming( clamped, { duration: motion.durations.standard } );
    }
  }, [ animatedProgress, clamped, motion.durations.standard ] );

  const animatedProps = useAnimatedProps( () => ( {
    strokeDashoffset: circumference - animatedProgress.value * circumference,
  } ) );

  const activeColor = color || colors.accent;
  const bgColor = backgroundColor || colors.timerRingBg || colors.border;

  return (
    <View style={[ { width: size, height: size }, styles.container ]}>
      <Svg width={size} height={size} style={styles.svg}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={bgColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={activeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={`${ circumference } ${ circumference }`}
          animatedProps={animatedProps}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${ size / 2 } ${ size / 2 })`}
        />
      </Svg>
      {children && <View style={styles.inner}>{children}</View>}
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  svg: {
    position: 'absolute',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
