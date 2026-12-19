import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { AvatarRig } from './AvatarRig';
import { useSceneMotion } from '../motion/useSceneMotion';
import { useSettingsStore } from '../../stores/settingsStore';
import type {
  TasklingAnimationState,
  TasklingAppearance,
  TasklingGrowthStage,
} from '../../types/taskling';
import { TASKLING_STAGE_META } from '../../types/taskling';

interface TasklingCharacterProps {
  appearance: TasklingAppearance;
  stage: TasklingGrowthStage;
  animation: TasklingAnimationState;
  size?: number;
  facing?: 'left' | 'right';
  viewAngle?: -1 | 0 | 1;
  lowBattery?: boolean;
  nightMode?: boolean;
  interactive?: boolean;
  onTap?: () => void;
  onDoubleTap?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

export const TasklingCharacter: React.FC<TasklingCharacterProps> = (props) => {
  if (props.stage !== 'egg') {
    return (
      <AvatarRig
        appearance={props.appearance}
        stage={props.stage}
        animation={props.animation}
        size={props.size}
        facing={props.facing}
        viewAngle={props.viewAngle}
        lowBattery={props.lowBattery}
        nightMode={props.nightMode}
        interactive={props.interactive}
        onTap={props.onTap}
        onDoubleTap={props.onDoubleTap}
        onLongPress={props.onLongPress}
        accessibilityLabel={props.accessibilityLabel}
      />
    );
  }
  return <EggCharacter {...props} />;
};

const EggCharacter: React.FC<TasklingCharacterProps> = ({
  appearance,
  stage,
  animation,
  size = 112,
  lowBattery = false,
  nightMode = false,
  interactive = false,
  onTap,
  onDoubleTap,
  onLongPress,
  accessibilityLabel = 'Your Taskling companion',
}) => {
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const sceneMotion = useSceneMotion();
  const animate = sceneMotion && !lowBattery;
  const [blinking, setBlinking] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);
  const lastTapRef = useRef(0);

  const scale = useSharedValue(1);
  const translateY = useSharedValue(0);
  const translateX = useSharedValue(0);
  const rotate = useSharedValue(0);

  // Periodic natural blinking when awake and animations enabled
  useEffect(() => {
    if (!animate || animation === 'sleeping' || stage === 'egg') return;
    const interval = setInterval(() => {
      setBlinking(true);
      const t = setTimeout(() => setBlinking(false), 160);
      return () => clearTimeout(t);
    }, 3600);
    return () => clearInterval(interval);
  }, [animate, animation, stage]);

  // Animation state machine driver
  useEffect(() => {
    if (!animate) {
      scale.value = 1;
      translateY.value = 0;
      translateX.value = 0;
      rotate.value = 0;
      return;
    }

    cancelAnimation(scale);
    cancelAnimation(translateY);
    cancelAnimation(translateX);
    cancelAnimation(rotate);

    switch (animation) {
      case 'celebrating':
      case 'jumping':
      case 'dancing':
        translateY.value = withRepeat(
          withSequence(
            withTiming(-10, { duration: 190, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 220, easing: Easing.in(Easing.quad) })
          ),
          animation === 'dancing' ? 4 : 2,
          false
        );
        rotate.value = withSequence(
          withTiming(-6, { duration: 120 }),
          withTiming(6, { duration: 160 }),
          withTiming(0, { duration: 140 })
        );
        scale.value = withSequence(withSpring(1.08, { damping: 9 }), withSpring(1, { damping: 12 }));
        break;
      case 'walking':
      case 'crawling':
      case 'running':
      case 'exploring':
        translateX.value = withRepeat(
          withSequence(
            withTiming(animation === 'running' ? 8 : 5, { duration: animation === 'running' ? 420 : 900, easing: Easing.inOut(Easing.sin) }),
            withTiming(animation === 'running' ? -8 : -5, { duration: animation === 'running' ? 420 : 900, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        );
        translateY.value = withRepeat(
          withSequence(withTiming(-3, { duration: 300 }), withTiming(0, { duration: 300 })),
          -1,
          true
        );
        break;
      case 'sleeping':
      case 'meditating':
        translateX.value = withTiming(0, { duration: 200 });
        rotate.value = withTiming(animation === 'sleeping' ? -4 : 0, { duration: 300 });
        scale.value = withRepeat(
          withSequence(
            withTiming(1.03, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
            withTiming(0.98, { duration: 2600, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        );
        break;
      case 'waving':
      case 'curious':
      case 'thinking':
      case 'listening':
        rotate.value = withRepeat(
          withSequence(
            withTiming(animation === 'curious' ? 7 : -4, { duration: 600, easing: Easing.inOut(Easing.sin) }),
            withTiming(animation === 'curious' ? -2 : 4, { duration: 600, easing: Easing.inOut(Easing.sin) })
          ),
          3,
          true
        );
        scale.value = withTiming(1, { duration: 200 });
        break;
      case 'stretching':
      case 'yawning':
      case 'waking_up':
        scale.value = withSequence(
          withTiming(1.06, { duration: 500, easing: Easing.out(Easing.quad) }),
          withTiming(0.99, { duration: 500, easing: Easing.inOut(Easing.quad) })
        );
        translateY.value = withSequence(withTiming(-4, { duration: 400 }), withTiming(0, { duration: 400 }));
        break;
      default:
        // Soft natural breathing
        rotate.value = withTiming(0, { duration: 200 });
        translateX.value = withTiming(0, { duration: 200 });
        scale.value = withRepeat(
          withSequence(
            withTiming(1.025, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
            withTiming(0.985, { duration: 2200, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        );
        translateY.value = withRepeat(
          withSequence(
            withTiming(-2, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
            withTiming(1.5, { duration: 2200, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        );
        break;
    }

    return () => {
      cancelAnimation(scale);
      cancelAnimation(translateY);
      cancelAnimation(translateX);
      cancelAnimation(rotate);
    };
  }, [animate, animation, rotate, scale, translateX, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotate: `${rotate.value}deg` },
      { scale: scale.value },
    ],
  }));

  const stageScale = TASKLING_STAGE_META[stage].scale;
  const sleeping = animation === 'sleeping' || nightMode;
  const celebrating = animation === 'celebrating' || animation === 'dancing' || animation === 'playing';
  const studying = animation === 'studying' || animation === 'reading' || animation === 'writing';
  const eyesClosed = sleeping || blinking || animation === 'meditating' || animation === 'yawning';
  const primary = appearance.primaryColor || '#65D6B0';
  const secondary = appearance.secondaryColor || '#A7EAD3';
  const accent = appearance.accentColor || '#176B58';

  useEffect(() => {
    if (!animate || tapPulse === 0) return;
    scale.set(withSequence(withSpring(1.12, { damping: 9 }), withSpring(1, { damping: 12 })));
  }, [animate, scale, tapPulse]);

  const handlePress = () => {
    const now = Date.now();
    if (hapticsEnabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setTapPulse((n) => n + 1);
    if (onDoubleTap && now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      onDoubleTap();
      return;
    }
    lastTapRef.current = now;
    onTap?.();
  };

  const renderArtwork = () => (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      {/* Ground shadow */}
      <Ellipse cx="60" cy="104" rx={stage === 'egg' ? 22 : 28} ry="6" fill="#000000" opacity={0.14} />

      {/* Soft aura */}
      <Circle
        cx="60"
        cy="60"
        r={celebrating ? 52 : 46}
        fill={secondary}
        opacity={celebrating ? 0.34 : sleeping ? 0.1 : 0.18}
      />

      {stage === 'egg' ? (
        <>
          <Path
            d="M60 20 C84 20, 92 54, 88 76 C84 94, 72 100, 60 100 C48 100, 36 94, 32 76 C28 54, 36 20, 60 20 Z"
            fill={primary}
          />
          <Ellipse cx="49" cy="52" rx="7" ry="11" fill={secondary} opacity={0.65} />
          <Circle cx="72" cy="64" r="6" fill={accent} opacity={0.28} />
          <Circle cx="52" cy="78" r="5" fill={accent} opacity={0.24} />
          <Path d="M48 42 Q60 36 72 42" stroke="#FFFFFF" strokeWidth="2.5" fill="none" opacity={0.5} strokeLinecap="round" />
        </>
      ) : null}

      {stage !== 'egg' && (
        <>
          {/* Body silhouette based on species */}
          {appearance.species === 'mochi' && (
            <>
              <Circle cx="36" cy={42 - (stageScale - 0.85) * 20} r={stage === 'baby' ? 10 : 12} fill={primary} />
              <Circle cx="84" cy={42 - (stageScale - 0.85) * 20} r={stage === 'baby' ? 10 : 12} fill={primary} />
              <Rect
                x={60 - 32 * stageScale}
                y={60 - 24 * stageScale}
                width={64 * stageScale}
                height={52 * stageScale}
                rx={26 * stageScale}
                fill={primary}
              />
            </>
          )}
          {appearance.species === 'nova' && (
            <>
              <Ellipse cx="60" cy="64" rx={42 * stageScale} ry={13} stroke={accent} strokeWidth="3" fill="none" opacity={0.55} />
              <Path
                d={`M60 ${60 - 38 * stageScale} L${60 + 34 * stageScale} 60 L60 ${60 + 36 * stageScale} L${60 - 34 * stageScale} 60 Z`}
                fill={primary}
              />
            </>
          )}
          {appearance.species === 'pixel' && (
            <>
              <Rect
                x={60 - 30 * stageScale}
                y={60 - 28 * stageScale}
                width={60 * stageScale}
                height={58 * stageScale}
                rx="14"
                fill={accent}
              />
              <Rect
                x={60 - 24 * stageScale}
                y={60 - 22 * stageScale}
                width={48 * stageScale}
                height={46 * stageScale}
                rx="10"
                fill={primary}
              />
            </>
          )}
          {(appearance.species === 'zen' || appearance.species === 'bloom' || appearance.species === 'atlas') && (
            <>
              <Ellipse
                cx="60"
                cy={64}
                rx={31 * stageScale}
                ry={stage === 'baby' ? 27 * stageScale : 30 * stageScale}
                fill={primary}
              />
              {appearance.species === 'zen' && (
                <Path d="M60 22 C70 24, 74 34, 60 39 C46 34, 50 24, 60 22 Z" fill={accent} />
              )}
              {appearance.species === 'bloom' && (
                <>
                  <Circle cx="46" cy="30" r="8" fill={accent} opacity={0.78} />
                  <Circle cx="60" cy="24" r="9" fill={secondary} opacity={0.92} />
                  <Circle cx="74" cy="30" r="8" fill={accent} opacity={0.78} />
                </>
              )}
              {appearance.species === 'atlas' && (
                <Path d="M36 42 L60 26 L84 42" stroke={accent} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              )}
            </>
          )}

          {/* Tiny feet for toddler+ */}
          {stage !== 'baby' && (
            <>
              <Ellipse cx="46" cy="96" rx="8" ry="5" fill={accent} opacity={0.72} />
              <Ellipse cx="74" cy="96" rx="8" ry="5" fill={accent} opacity={0.72} />
            </>
          )}

          {/* Blush cheeks */}
          <Circle cx="40" cy="68" r="5" fill={accent} opacity={celebrating ? 0.38 : 0.2} />
          <Circle cx="80" cy="68" r="5" fill={accent} opacity={celebrating ? 0.38 : 0.2} />

          {/* Eyes */}
          {eyesClosed ? (
            <Path
              d="M42 58 Q47 63 52 58 M68 58 Q73 63 78 58"
              stroke="#122126"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
          ) : (
            <>
              <Circle cx={animation === 'looking_around' ? 49 : 47} cy="58" r={stage === 'baby' ? 5 : 4.2} fill="#122126" />
              <Circle cx={animation === 'looking_around' ? 75 : 73} cy="58" r={stage === 'baby' ? 5 : 4.2} fill="#122126" />
              {/* Sparkle highlight */}
              <Circle cx={animation === 'looking_around' ? 50.5 : 48.5} cy="56.2" r="1.6" fill="#FFFFFF" />
              <Circle cx={animation === 'looking_around' ? 76.5 : 74.5} cy="56.2" r="1.6" fill="#FFFFFF" />
            </>
          )}

          {/* Mouth */}
          <Path
            d={
              celebrating
                ? 'M50 69 Q60 80 70 69'
                : animation === 'yawning'
                ? 'M56 71 A4 5 0 1 0 64 71 A4 5 0 1 0 56 71'
                : studying
                ? 'M54 71 L66 71'
                : 'M52 69 Q60 76 68 69'
            }
            stroke="#122126"
            strokeWidth="2.8"
            fill={animation === 'yawning' ? '#122126' : 'none'}
            strokeLinecap="round"
          />

          {/* Stage Accessories & Sleepwear */}
          {(sleeping || appearance.sleepwear) && (
            <Path d="M40 34 Q60 12 82 34 L72 38 Z" fill="#4A4E8C" />
          )}
          {!sleeping && appearance.accessory === 'tiny_glasses' && (
            <>
              <Circle cx="47" cy="58" r="9" stroke="#22303A" strokeWidth="2.2" fill="none" />
              <Circle cx="73" cy="58" r="9" stroke="#22303A" strokeWidth="2.2" fill="none" />
              <Path d="M56 58 L64 58" stroke="#22303A" strokeWidth="2.2" />
            </>
          )}
          {!sleeping && appearance.accessory === 'leaf_sprout' && (
            <Path d="M60 28 C68 18, 76 22, 66 32 Z" fill="#65B891" />
          )}
          {!sleeping && appearance.accessory === 'star_pin' && (
            <Circle cx="78" cy="40" r="5" fill="#F6DC70" />
          )}
          {!sleeping && appearance.accessory === 'crown' && (
            <Path d="M46 31 L50 18 L60 26 L70 18 L74 31 Z" fill="#E9B96E" />
          )}

          {/* Contextual mini props */}
          {studying && (
            <>
              <Rect x="42" y="80" width="36" height="14" rx="3" fill="#FFF7E6" stroke={accent} strokeWidth="2" />
              <Path d="M60 80 V94" stroke={accent} strokeWidth="1.5" />
            </>
          )}
          {animation === 'drinking_water' && (
            <Rect x="86" y="64" width="12" height="18" rx="3" fill="#77C6F7" stroke="#2A6EA6" strokeWidth="1.6" />
          )}
          {animation === 'watering_plants' && (
            <Ellipse cx="92" cy="78" rx="8" ry="6" fill="#65B891" />
          )}
          {celebrating && (
            <>
              <Circle cx="26" cy="34" r="4" fill="#F6DC70" />
              <Circle cx="94" cy="32" r="3.5" fill="#F09BB8" />
              <Circle cx="88" cy="48" r="2.5" fill="#4C9BE8" />
            </>
          )}
          {animation === 'carrying_objects' && (
            <Rect x="80" y="62" width="16" height="22" rx="3" fill="#FFFFFF" stroke={accent} strokeWidth="1.8" />
          )}
        </>
      )}
    </Svg>
  );

  if (!interactive) {
    return (
      <Animated.View style={[styles.wrap, animStyle]} accessible accessibilityLabel={accessibilityLabel}>
        {renderArtwork()}
      </Animated.View>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={() => {
        if (hapticsEnabled) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }
        onLongPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Tap, double tap, or hold to interact"
    >
      <Animated.View style={[styles.wrap, animStyle]}>{renderArtwork()}</Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
