import React, { useEffect } from 'react';
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';
import { getMotionConfig } from '../../theme/motion';

interface ProgressBarProps {
  progress: number; // 0 to 1
  color?: string;
  backgroundColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export const ProgressBar: React.FC<ProgressBarProps> = ( {
  progress,
  color,
  backgroundColor,
  height = 8,
  style,
} ) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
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

  const fillStyle = useAnimatedStyle( () => ( {
    width: `${ animatedProgress.value * 100 }%`,
  } ) );

  return (
    <View
      style={[
        styles.track,
        {
          height,
          backgroundColor: backgroundColor || colors.surfaceSecondary,
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            backgroundColor: color || colors.accent,
            height,
          },
          fillStyle,
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    width: '100%',
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  fill: {
    borderRadius: BorderRadius.full,
  },
});
