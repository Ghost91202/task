import React, { useEffect } from 'react';
import { StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';

interface SkeletonProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const Skeleton: React.FC<SkeletonProps> = ( {
  width = '100%',
  height = 16,
  borderRadius = BorderRadius.md,
  style,
} ) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
  const opacity = useSharedValue( 0.6 );
  const disablePulse = reducedMotion || systemReducedMotion || motionProfile === 'minimal';

  useEffect( () => {
    if ( disablePulse ) {
      opacity.value = 0.65;
      return;
    }
    opacity.value = withRepeat(
      withSequence(
        withTiming( 1, { duration: 750 } ),
        withTiming( 0.45, { duration: 750 } )
      ),
      -1,
      true
    );
  }, [ disablePulse, opacity ] );

  const animatedStyle = useAnimatedStyle( () => ( { opacity: opacity.value } ) );

  return (
    <Animated.View
      style={[
        styles.box,
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.surfaceSecondary,
        },
        animatedStyle,
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create( {
  box: {
    overflow: 'hidden',
  },
} );
