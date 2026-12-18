import { useSceneMotion } from './useSceneMotion';
import React, { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../../stores/settingsStore';
import { getMotionConfig, LIST_STAGGER_MS } from '../../theme/motion';
import { BorderRadius } from '../../theme/spacing';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface SpringPressProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'tab' | 'checkbox' | 'radio' | 'link';
  accessibilityState?: { selected?: boolean; checked?: boolean; disabled?: boolean };
}

/**
 * Tactile GPU-only spring press wrapper for buttons, cards, and quick-action pills.
 */
export const SpringPress: React.FC<SpringPressProps> = ({
  children,
  onPress,
  disabled = false,
  scaleTo = 0.96,
  haptic = false,
  style,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
}) => {
  const { motionProfile, reducedMotion, systemReducedMotion, hapticsEnabled } = useSettingsStore();
  const skip = reducedMotion || systemReducedMotion;
  const cfg = getMotionConfig(motionProfile, skip);
  const [pressed, setPressed] = React.useState(false);
  const scale = useSharedValue(1);

  useEffect(() => {
    const target = pressed && !skip ? scaleTo : 1;
    if (skip) {
      scale.value = 1;
    } else {
      scale.value = withSpring(target, {
        damping: cfg.springDamping,
        stiffness: cfg.springStiffness,
      });
    }
  }, [pressed, skip, scaleTo, cfg.springDamping, cfg.springStiffness, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ ...accessibilityState, disabled }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        if (disabled) return;
        if (haptic && hapticsEnabled) {
          void Haptics.selectionAsync().catch(() => {});
        }
        onPress?.();
      }}
      style={[animatedStyle, style]}
    >
      {children}
    </AnimatedPressable>
  );
};

interface StaggeredEntranceProps {
  children: React.ReactNode;
  index?: number;
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Subtle 40ms staggered ease-out entrance (transform + opacity only).
 * Automatically skips when Reduce Motion is enabled.
 */
export const StaggeredEntrance: React.FC<StaggeredEntranceProps> = ({
  children,
  index = 0,
  enabled = true,
  style,
}) => {
  const { motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
  const skip = !enabled || reducedMotion || systemReducedMotion;
  const cfg = getMotionConfig(motionProfile, skip);
  const opacity = useSharedValue(skip ? 1 : 0);
  const translateY = useSharedValue(skip ? 0 : 12);

  useEffect(() => {
    if (skip || !cfg.enableEntrance) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    const delay = Math.min(index, 6) * (cfg.staggerMs || LIST_STAGGER_MS);
    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: cfg.durations.standard, easing: Easing.out(Easing.cubic) })
    );
    translateY.value = withDelay(
      delay,
      withTiming(0, { duration: cfg.durations.standard, easing: Easing.out(Easing.cubic) })
    );
  }, [skip, cfg.enableEntrance, cfg.staggerMs, cfg.durations.standard, index, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

/**
 * GPU-friendly shimmer placeholder skeleton (opacity pulse only).
 */
export const ShimmerSkeleton: React.FC<{
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ width = '100%', height, radius = BorderRadius.md, style }) => {
  const colors = useSettingsStore(s => s.colors);
  const skip = !useSceneMotion();
  const opacity = useSharedValue(skip ? 0.65 : 0.45);

  useEffect(() => {
    if (skip) {
      opacity.value = 0.65;
      return;
    }
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 650, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.4, { duration: 650, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    return () => cancelAnimation(opacity);
  }, [skip, opacity]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      accessibilityRole="progressbar"
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: colors.surfaceSecondary,
        },
        animStyle,
        style,
      ]}
    />
  );
};

/**
 * Lightweight GPU-accelerated progress bar (animates scaleX transform only).
 */
export const AnimatedProgressFill: React.FC<{
  progress: number;
  height?: number;
  color?: string;
  trackColor?: string;
}> = ({ progress, height = 6, color, trackColor }) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
  const skip = reducedMotion || systemReducedMotion;
  const cfg = getMotionConfig(motionProfile, skip);
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const scaleX = useSharedValue(clamped);

  useEffect(() => {
    if (skip) {
      scaleX.value = clamped;
    } else {
      scaleX.value = withTiming(clamped, {
        duration: cfg.durations.sheet,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [clamped, skip, cfg.durations.sheet, scaleX]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scaleX.value }],
  }));

  return (
    <View
      style={[
        styles.track,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: trackColor || colors.surfaceSecondary,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            height,
            borderRadius: height / 2,
            backgroundColor: color || colors.accent,
            transformOrigin: 'left',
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
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
  },
});
