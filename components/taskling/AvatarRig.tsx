import React, { useEffect, useId, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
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
import { useSceneMotion } from '../motion/useSceneMotion';
import { useSettingsStore } from '../../stores/settingsStore';
import { resolveStudioConfig } from '../../utils/tasklingEngine';
import type {
  TasklingAnimationState,
  TasklingAppearance,
  TasklingGrowthStage,
} from '../../types/taskling';

interface AvatarRigProps {
  appearance: TasklingAppearance;
  stage?: TasklingGrowthStage;
  animation: TasklingAnimationState;
  size?: number;
  facing?: 'left' | 'right';
  viewAngle?: -1 | 0 | 1; // 3/4 left, front, 3/4 right for Studio preview
  lowBattery?: boolean;
  nightMode?: boolean;
  interactive?: boolean;
  onTap?: () => void;
  onDoubleTap?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

function darkenHex(hex: string, amount = 0.22): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#1E293B';
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function lightenHex(hex: string, amount = 0.18): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FFFFFF';
  const r = Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) + (255 - parseInt(clean.slice(0, 2), 16)) * amount));
  const g = Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) + (255 - parseInt(clean.slice(2, 4), 16)) * amount));
  const b = Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) + (255 - parseInt(clean.slice(4, 6), 16)) * amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Full-body articulated skeletal avatar rig using Reanimated 4 joint kinematics
 * and layered gradient-shaded vector anatomy across Human, Robot, Animal, and Fantasy families.
 */
export const AvatarRig: React.FC<AvatarRigProps> = ({
  appearance,
  stage = 'toddler',
  animation,
  size = 140,
  facing = 'right',
  viewAngle = 0,
  lowBattery = false,
  nightMode = false,
  interactive = false,
  onTap,
  onDoubleTap,
  onLongPress,
  accessibilityLabel = 'Living Taskling avatar',
}) => {
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const sceneMotion = useSceneMotion();
  const animate = sceneMotion && !lowBattery;
  const studio = resolveStudioConfig(appearance);
  const rawUid = useId().replace(/[^a-zA-Z0-9_]/g, '');
  const shadowGradId = `sh_${rawUid}`;
  const torsoGradId = `tr_${rawUid}`;
  const faceGradId = `fc_${rawUid}`;
  const hairGradId = `hr_${rawUid}`;
  const [blinking, setBlinking] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);
  const lastTapRef = useRef(0);
  const headScale = stage === 'baby' ? 1.12 : studio.bodyBuild === 'youth' ? 1.06 : 1;

  // Skeletal joint shared values (all animated off JS thread)
  const bodyY = useSharedValue(0);
  const bodyRot = useSharedValue(0);
  const headRot = useSharedValue(0);
  const leftArmRot = useSharedValue(0);
  const rightArmRot = useSharedValue(0);
  const leftLegRot = useSharedValue(0);
  const rightLegRot = useSharedValue(0);
  const tapScale = useSharedValue(1);

  useEffect(() => {
    if (!animate || animation === 'sleeping' || stage === 'egg') return;
    const id = setInterval(() => {
      setBlinking(true);
      setTimeout(() => setBlinking(false), 150);
    }, 3400);
    return () => clearInterval(id);
  }, [animate, animation, stage]);

  useEffect(() => {
    if (!animate || tapPulse === 0) return;
    tapScale.set(withSequence(withSpring(1.1, { damping: 9 }), withSpring(1, { damping: 12 })));
  }, [animate, tapPulse, tapScale]);

  useEffect(() => {
    cancelAnimation(bodyY);
    cancelAnimation(bodyRot);
    cancelAnimation(headRot);
    cancelAnimation(leftArmRot);
    cancelAnimation(rightArmRot);
    cancelAnimation(leftLegRot);
    cancelAnimation(rightLegRot);

    if (!animate) {
      bodyY.value = 0;
      bodyRot.value = 0;
      headRot.value = 0;
      leftArmRot.value = 0;
      rightArmRot.value = 0;
      leftLegRot.value = 0;
      rightLegRot.value = 0;
      return;
    }

    switch (animation) {
      case 'walking':
      case 'exploring':
        bodyY.value = withRepeat(withSequence(withTiming(-3, { duration: 220 }), withTiming(0, { duration: 220 })), -1, true);
        leftLegRot.value = withRepeat(withSequence(withTiming(24, { duration: 280 }), withTiming(-24, { duration: 280 })), -1, true);
        rightLegRot.value = withRepeat(withSequence(withTiming(-24, { duration: 280 }), withTiming(24, { duration: 280 })), -1, true);
        leftArmRot.value = withRepeat(withSequence(withTiming(-20, { duration: 280 }), withTiming(20, { duration: 280 })), -1, true);
        rightArmRot.value = withRepeat(withSequence(withTiming(20, { duration: 280 }), withTiming(-20, { duration: 280 })), -1, true);
        bodyRot.value = withTiming(2, { duration: 200 });
        headRot.value = withRepeat(withSequence(withTiming(-2, { duration: 440 }), withTiming(2, { duration: 440 })), -1, true);
        break;
      case 'running':
      case 'parkour':
        bodyY.value = withRepeat(withSequence(withTiming(-6, { duration: 150 }), withTiming(1, { duration: 150 })), -1, true);
        leftLegRot.value = withRepeat(withSequence(withTiming(40, { duration: 170 }), withTiming(-36, { duration: 170 })), -1, true);
        rightLegRot.value = withRepeat(withSequence(withTiming(-36, { duration: 170 }), withTiming(40, { duration: 170 })), -1, true);
        leftArmRot.value = withRepeat(withSequence(withTiming(-38, { duration: 170 }), withTiming(34, { duration: 170 })), -1, true);
        rightArmRot.value = withRepeat(withSequence(withTiming(34, { duration: 170 }), withTiming(-38, { duration: 170 })), -1, true);
        bodyRot.value = withTiming(9, { duration: 180 });
        headRot.value = withTiming(-5, { duration: 180 });
        break;
      case 'jumping':
      case 'pouncing':
      case 'celebrating':
        bodyY.value = withRepeat(withSequence(withTiming(-12, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) })), 3, false);
        leftArmRot.value = withRepeat(withSequence(withTiming(-115, { duration: 260 }), withTiming(-20, { duration: 260 })), 3, false);
        rightArmRot.value = withRepeat(withSequence(withTiming(115, { duration: 260 }), withTiming(20, { duration: 260 })), 3, false);
        leftLegRot.value = withSequence(withTiming(-24, { duration: 240 }), withTiming(0, { duration: 260 }));
        rightLegRot.value = withSequence(withTiming(24, { duration: 240 }), withTiming(0, { duration: 260 }));
        break;
      case 'climbing':
        bodyY.value = withRepeat(withSequence(withTiming(-5, { duration: 300 }), withTiming(2, { duration: 300 })), -1, true);
        leftArmRot.value = withRepeat(withSequence(withTiming(-125, { duration: 300 }), withTiming(-65, { duration: 300 })), -1, true);
        rightArmRot.value = withRepeat(withSequence(withTiming(65, { duration: 300 }), withTiming(125, { duration: 300 })), -1, true);
        leftLegRot.value = withRepeat(withSequence(withTiming(-28, { duration: 300 }), withTiming(12, { duration: 300 })), -1, true);
        rightLegRot.value = withRepeat(withSequence(withTiming(12, { duration: 300 }), withTiming(-28, { duration: 300 })), -1, true);
        break;
      case 'hanging':
      case 'swinging':
        bodyRot.value = withRepeat(withSequence(withTiming(-12, { duration: 650, easing: Easing.inOut(Easing.sin) }), withTiming(12, { duration: 650, easing: Easing.inOut(Easing.sin) })), -1, true);
        leftArmRot.value = withTiming(-145, { duration: 240 });
        rightArmRot.value = withTiming(145, { duration: 240 });
        leftLegRot.value = withRepeat(withSequence(withTiming(-18, { duration: 650 }), withTiming(18, { duration: 650 })), -1, true);
        rightLegRot.value = withRepeat(withSequence(withTiming(18, { duration: 650 }), withTiming(-18, { duration: 650 })), -1, true);
        break;
      case 'waving':
      case 'high_five':
        rightArmRot.value = withRepeat(withSequence(withTiming(-135, { duration: 220 }), withTiming(-95, { duration: 220 })), 4, true);
        leftArmRot.value = withTiming(10, { duration: 200 });
        headRot.value = withSequence(withTiming(8, { duration: 220 }), withTiming(0, { duration: 300 }));
        break;
      case 'sitting':
      case 'studying':
      case 'reading':
      case 'writing':
        bodyY.value = withTiming(10, { duration: 240 });
        leftLegRot.value = withTiming(-68, { duration: 240 });
        rightLegRot.value = withTiming(-64, { duration: 240 });
        leftArmRot.value = withTiming(-32, { duration: 240 });
        rightArmRot.value = withTiming(34, { duration: 240 });
        headRot.value = withRepeat(withSequence(withTiming(6, { duration: 1800 }), withTiming(2, { duration: 1800 })), -1, true);
        break;
      case 'sleeping':
      case 'meditating':
        bodyY.value = withRepeat(withSequence(withTiming(6, { duration: 2200 }), withTiming(9, { duration: 2200 })), -1, true);
        bodyRot.value = withTiming(animation === 'sleeping' ? -10 : 0, { duration: 300 });
        headRot.value = withTiming(8, { duration: 400 });
        leftArmRot.value = withTiming(18, { duration: 300 });
        rightArmRot.value = withTiming(-18, { duration: 300 });
        break;
      case 'dancing':
      case 'playing':
        bodyY.value = withRepeat(withSequence(withTiming(-5, { duration: 210 }), withTiming(1, { duration: 210 })), -1, true);
        bodyRot.value = withRepeat(withSequence(withTiming(-7, { duration: 280 }), withTiming(7, { duration: 280 })), -1, true);
        leftArmRot.value = withRepeat(withSequence(withTiming(-90, { duration: 280 }), withTiming(-15, { duration: 280 })), -1, true);
        rightArmRot.value = withRepeat(withSequence(withTiming(15, { duration: 280 }), withTiming(90, { duration: 280 })), -1, true);
        break;
      case 'stretching':
        bodyY.value = withSequence(withTiming(-5, { duration: 500 }), withTiming(0, { duration: 500 }));
        leftArmRot.value = withSequence(withTiming(-140, { duration: 500 }), withTiming(0, { duration: 500 }));
        rightArmRot.value = withSequence(withTiming(140, { duration: 500 }), withTiming(0, { duration: 500 }));
        break;
      case 'hovering':
        bodyY.value = withRepeat(withSequence(withTiming(-10, { duration: 1100, easing: Easing.inOut(Easing.sin) }), withTiming(-2, { duration: 1100, easing: Easing.inOut(Easing.sin) })), -1, true);
        leftLegRot.value = withTiming(8, { duration: 300 });
        rightLegRot.value = withTiming(-8, { duration: 300 });
        break;
      default:
        // Subtle natural breathing + gentle curiosity tilt
        bodyY.value = withRepeat(withSequence(withTiming(-2, { duration: 2100, easing: Easing.inOut(Easing.sin) }), withTiming(1, { duration: 2100, easing: Easing.inOut(Easing.sin) })), -1, true);
        headRot.value = withRepeat(withSequence(withTiming(-2.5, { duration: 2800 }), withTiming(2.5, { duration: 2800 })), -1, true);
        leftArmRot.value = withRepeat(withSequence(withTiming(4, { duration: 2100 }), withTiming(-2, { duration: 2100 })), -1, true);
        rightArmRot.value = withRepeat(withSequence(withTiming(-4, { duration: 2100 }), withTiming(2, { duration: 2100 })), -1, true);
        leftLegRot.value = withTiming(0, { duration: 220 });
        rightLegRot.value = withTiming(0, { duration: 220 });
        bodyRot.value = withTiming(0, { duration: 220 });
        break;
    }

    return () => {
      cancelAnimation(bodyY);
      cancelAnimation(bodyRot);
      cancelAnimation(headRot);
      cancelAnimation(leftArmRot);
      cancelAnimation(rightArmRot);
      cancelAnimation(leftLegRot);
      cancelAnimation(rightLegRot);
    };
  }, [animate, animation, bodyRot, bodyY, headRot, leftArmRot, leftLegRot, rightArmRot, rightLegRot]);

  const flipX = facing === 'left' ? -1 : 1;
  const rootStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: bodyY.value },
      { rotate: `${bodyRot.value}deg` },
      { scaleX: flipX * tapScale.value },
      { scaleY: tapScale.value },
    ],
  }));

  const headStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${headRot.value}deg` },
      { translateX: viewAngle * 3 },
      { scale: headScale },
    ],
  }));
  const leftArmStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${leftArmRot.value}deg` }],
  }));
  const rightArmStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rightArmRot.value}deg` }],
  }));
  const leftLegStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${leftLegRot.value}deg` }],
  }));
  const rightLegStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rightLegRot.value}deg` }],
  }));

  const skin = studio.skinTone;
  const skinDark = darkenHex(skin, 0.16);
  const skinLight = lightenHex(skin, 0.22);
  const outfitMain = studio.outfitColor;
  const outfitDark = darkenHex(outfitMain, 0.24);
  const outfitLight = lightenHex(outfitMain, 0.2);
  const pantsMain = studio.pantsColor;
  const hairMain = studio.hairColor;
  const hairDark = darkenHex(hairMain, 0.25);

  const sleeping = animation === 'sleeping' || nightMode;
  const eyesClosed = sleeping || blinking || animation === 'meditating';
  const studying = animation === 'studying' || animation === 'reading' || animation === 'writing';
  const celebrating = animation === 'celebrating' || animation === 'jumping' || animation === 'high_five';

  const torsoW =
    studio.bodyBuild === 'broad'
      ? 44
      : studio.bodyBuild === 'slim'
      ? 34
      : studio.bodyBuild === 'youth'
      ? 36
      : 40;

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

  const scaleFactor = size / 140;

  const rigBody = (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 140, height: 140, transform: [{ scale: scaleFactor }] }}>
        {/* Ground Shadow & Ambient Effect */}
        <Svg width={140} height={140} viewBox="0 0 140 140" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#000000" stopOpacity="0.28" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx="70" cy="131" rx={animation === 'jumping' ? 20 : 30} ry="7" fill={`url(#${shadowGradId})`} />
          {animation === 'swinging' && (
            <Path d="M70 0 Q82 32 95 48" stroke="#E2E8F0" strokeWidth="2.5" strokeDasharray="4 2" fill="none" />
          )}
          {studio.family === 'robot' && (animation === 'hovering' || animation === 'jumping') && (
            <Ellipse cx="70" cy="126" rx="18" ry="5" fill="#38BDF8" opacity={0.45} />
          )}
        </Svg>

        <Animated.View style={[StyleSheet.absoluteFill, rootStyle]}>
          {/* Back Layer: Cape / Tail / Long Hair */}
          <Svg width={140} height={140} viewBox="0 0 140 140" style={StyleSheet.absoluteFill}>
            {studio.family === 'fantasy' && studio.variant === 'hero' && (
              <Path d="M52 68 L36 116 L70 108 L104 116 L88 68 Z" fill={darkenHex(outfitMain, 0.35)} opacity={0.92} />
            )}
            {studio.family === 'animal' && (studio.variant === 'fox' || studio.variant === 'cat' || studio.variant === 'monkey') && (
              <Path
                d={
                  studio.variant === 'monkey'
                    ? 'M46 98 C24 94, 18 74, 30 66 C36 62, 42 70, 36 74'
                    : 'M46 98 C20 96, 16 74, 32 68 C40 66, 46 80, 48 92 Z'
                }
                stroke={studio.variant === 'monkey' ? skinDark : 'none'}
                strokeWidth={studio.variant === 'monkey' ? 5 : 0}
                strokeLinecap="round"
                fill={studio.variant === 'monkey' ? 'none' : skinDark}
              />
            )}
            {studio.hairStyle === 'long_wavy' && (
              <Path d="M40 34 C32 52, 34 76, 44 82 L96 82 C106 76, 108 52, 100 34 Z" fill={hairDark} />
            )}
            {studio.hairStyle === 'ponytail' && (
              <Path d="M94 34 C112 36, 114 60, 100 70 C94 60, 92 48, 92 38 Z" fill={hairDark} />
            )}
          </Svg>

          {/* Left Leg */}
          <Animated.View style={[styles.jointLayer, { transformOrigin: '60px 94px' }, leftLegStyle]}>
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Rect x="54" y="94" width="12" height="26" rx="6" fill={darkenHex(pantsMain, 0.14)} />
              <Path d="M51 118 H68 C70 125, 65 127, 52 127 C49 127, 48 122, 51 118 Z" fill={studio.footwear === 'boots' ? '#5C3D2E' : '#F8FAFC'} />
              <Path d="M51 124 H67" stroke={outfitMain} strokeWidth="2.5" strokeLinecap="round" />
            </Svg>
          </Animated.View>

          {/* Right Leg */}
          <Animated.View style={[styles.jointLayer, { transformOrigin: '80px 94px' }, rightLegStyle]}>
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Rect x="74" y="94" width="12" height="26" rx="6" fill={pantsMain} />
              <Path d="M72 118 H90 C93 125, 88 127, 74 127 C71 127, 70 122, 72 118 Z" fill={studio.footwear === 'boots' ? '#6D4837' : '#FFFFFF'} />
              <Path d="M72 124 H89" stroke={outfitMain} strokeWidth="2.5" strokeLinecap="round" />
            </Svg>
          </Animated.View>

          {/* Left Arm */}
          <Animated.View style={[styles.jointLayer, { transformOrigin: '48px 68px' }, leftArmStyle]}>
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Rect x="39" y="65" width="11" height="26" rx="5.5" fill={outfitDark} />
              <Circle cx="44.5" cy="92" r="5" fill={studio.outfit === 'hero_suit' ? outfitMain : skinDark} />
            </Svg>
          </Animated.View>

          {/* Torso & Stylized Outfit */}
          <Svg width={140} height={140} viewBox="0 0 140 140" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id={torsoGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor={outfitLight} />
                <Stop offset="55%" stopColor={outfitMain} />
                <Stop offset="100%" stopColor={outfitDark} />
              </LinearGradient>
            </Defs>
            {/* Neck */}
            <Rect x="64" y="57" width="12" height="11" rx="4" fill={skinDark} />
            {/* Main Shirt / Suit / Armor */}
            <Path
              d={`M${70 - torsoW / 2} 66 Q70 62 ${70 + torsoW / 2} 66 L${70 + torsoW / 2 - 2} 97 Q70 100 ${70 - torsoW / 2 + 2} 97 Z`}
              fill={`url(#${torsoGradId})`}
            />
            {/* Outfit Details */}
            {studio.outfit === 'hoodie' && (
              <>
                <Path d="M65 69 V80 M75 69 V80" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity={0.85} />
                <Path d="M58 84 H82 L84 94 H56 Z" fill={outfitDark} opacity={0.5} />
              </>
            )}
            {studio.outfit === 'jacket' && (
              <>
                <Rect x="62" y="66" width="16" height="31" fill="#F8FAFC" opacity={0.9} />
                <Path d="M61 66 L66 84 M79 66 L74 84" stroke={outfitDark} strokeWidth="2.2" />
              </>
            )}
            {studio.outfit === 'formal' && (
              <>
                <Path d="M64 66 L70 76 L76 66 Z" fill="#FFFFFF" />
                <Path d="M70 74 L73 90 L70 94 L67 90 Z" fill="#DC2626" />
              </>
            )}
            {studio.family === 'robot' && (
              <>
                <Circle cx="70" cy="80" r="6" fill="#0F172A" />
                <Circle cx="70" cy="80" r="3.5" fill="#38BDF8" />
              </>
            )}
            {studio.outfit === 'hero_suit' && (
              <Path d="M70 71 L75 79 L70 87 L65 79 Z" fill="#FACC15" />
            )}
            {studio.outfit === 'ninja_garb' && (
              <Path d="M53 72 L87 90" stroke="#EF4444" strokeWidth="3.5" strokeLinecap="round" />
            )}
            {/* Belt */}
            <Rect x={70 - torsoW / 2 + 2} y="93" width={torsoW - 4} height="4" rx="2" fill="#0F172A" opacity={0.45} />
          </Svg>

          {/* Right Arm + Contextual Props */}
          <Animated.View style={[styles.jointLayer, { transformOrigin: '92px 68px' }, rightArmStyle]}>
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Rect x="90" y="65" width="11" height="26" rx="5.5" fill={outfitMain} />
              <Circle cx="95.5" cy="92" r="5" fill={studio.outfit === 'hero_suit' ? outfitMain : skin} />
              {studying && (
                <GPropBook accent={outfitDark} />
              )}
              {animation === 'writing' && (
                <Rect x="96" y="84" width="4" height="16" rx="2" fill="#F59E0B" transform="rotate(24 96 84)" />
              )}
            </Svg>
          </Animated.View>

          {/* Head Rig: Shaded Face, Hair, Ears, Expressive Eyes, Accessories */}
          <Animated.View
            style={[
              styles.jointLayer,
              { transformOrigin: '70px 58px' },
              headStyle,
            ]}
          >
            <Svg width={140} height={140} viewBox="0 0 140 140">
              <Defs>
                <LinearGradient id={faceGradId} x1="20%" y1="10%" x2="85%" y2="95%">
                  <Stop offset="0%" stopColor={skinLight} />
                  <Stop offset="60%" stopColor={skin} />
                  <Stop offset="100%" stopColor={skinDark} />
                </LinearGradient>
                <LinearGradient id={hairGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={lightenHex(hairMain, 0.16)} />
                  <Stop offset="100%" stopColor={hairDark} />
                </LinearGradient>
              </Defs>

              {/* Ears / Species Ears / Robot Antennas */}
              {studio.family === 'animal' && (studio.variant === 'cat' || studio.variant === 'fox') && (
                <>
                  <Path d="M44 30 L48 12 L60 24 Z" fill={skin} />
                  <Path d="M96 30 L92 12 L80 24 Z" fill={skin} />
                  <Path d="M47 27 L49 16 L57 24 Z" fill="#F4A5B8" />
                  <Path d="M93 27 L91 16 L83 24 Z" fill="#F4A5B8" />
                </>
              )}
              {studio.family === 'animal' && (studio.variant === 'monkey' || studio.variant === 'panda') && (
                <>
                  <Circle cx="41" cy="40" r="8" fill={studio.variant === 'panda' ? '#1E293B' : skin} />
                  <Circle cx="99" cy="40" r="8" fill={studio.variant === 'panda' ? '#1E293B' : skin} />
                  {studio.variant === 'monkey' && (
                    <>
                      <Circle cx="41" cy="40" r="4.5" fill="#F2C2A2" />
                      <Circle cx="99" cy="40" r="4.5" fill="#F2C2A2" />
                    </>
                  )}
                </>
              )}
              {studio.family === 'robot' && (
                <>
                  <Path d="M70 16 V8" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
                  <Circle cx="70" cy="7" r="4" fill="#38BDF8" />
                  <Rect x="40" y="34" width="6" height="14" rx="3" fill="#475569" />
                  <Rect x="94" y="34" width="6" height="14" rx="3" fill="#475569" />
                </>
              )}
              {(studio.family === 'human' || studio.family === 'fantasy') && (
                <>
                  <Ellipse cx="44" cy="42" rx="4.5" ry="6" fill={skinDark} />
                  <Ellipse cx="96" cy="42" rx="4.5" ry="6" fill={skinDark} />
                </>
              )}

              {/* Head / Face Shape */}
              {studio.family === 'robot' ? (
                <Rect x="44" y="16" width="52" height="44" rx="16" fill={`url(#${faceGradId})`} stroke="#64748B" strokeWidth="1.5" />
              ) : studio.faceShape === 'angular' ? (
                <Path d="M46 28 Q46 14 70 14 Q94 14 94 28 L92 48 Q84 61 70 61 Q56 61 48 48 Z" fill={`url(#${faceGradId})`} />
              ) : studio.faceShape === 'round' ? (
                <Circle cx="70" cy="38" r="24" fill={`url(#${faceGradId})`} />
              ) : (
                <Path d="M46 34 C46 17, 94 17, 94 34 C94 52, 82 61, 70 61 C58 61, 46 52, 46 34 Z" fill={`url(#${faceGradId})`} />
              )}

              {/* Panda Eye Patches */}
              {studio.family === 'animal' && studio.variant === 'panda' && (
                <>
                  <Ellipse cx="59" cy="38" rx="7" ry="6" fill="#1E293B" transform="rotate(-15 59 38)" />
                  <Ellipse cx="81" cy="38" rx="7" ry="6" fill="#1E293B" transform="rotate(15 81 38)" />
                </>
              )}

              {/* Robot Cyber Visor */}
              {studio.family === 'robot' && (
                <Rect x="50" y="29" width="40" height="16" rx="7" fill="#0F172A" />
              )}

              {/* Fantasy Hero / Ninja Mask */}
              {studio.hatOrHeadwear === 'mask' && studio.family !== 'robot' && (
                <Path d="M48 31 Q70 28 92 31 L90 43 Q78 46 70 40 Q62 46 50 43 Z" fill={outfitDark} />
              )}

              {/* Expressive Eyes with Iris + Catchlight */}
              {eyesClosed ? (
                <Path d="M54 38 Q59 42 64 38 M76 38 Q81 42 86 38" stroke={studio.family === 'robot' ? '#38BDF8' : '#1E293B'} strokeWidth="2.6" fill="none" strokeLinecap="round" />
              ) : (
                <>
                  <Ellipse cx={59 + viewAngle * 2} cy="37" rx="4.6" ry={studio.eyeStyle === 'sharp' ? 3.6 : 4.8} fill={studio.family === 'robot' ? studio.eyeColor : '#FFFFFF'} />
                  <Ellipse cx={81 + viewAngle * 2} cy="37" rx="4.6" ry={studio.eyeStyle === 'sharp' ? 3.6 : 4.8} fill={studio.family === 'robot' ? studio.eyeColor : '#FFFFFF'} />
                  {studio.family !== 'robot' && (
                    <>
                      <Circle cx={59.5 + viewAngle * 2.5} cy="37.2" r="2.8" fill={studio.eyeColor} />
                      <Circle cx={81.5 + viewAngle * 2.5} cy="37.2" r="2.8" fill={studio.eyeColor} />
                      <Circle cx={59.5 + viewAngle * 2.5} cy="37.2" r="1.4" fill="#0F172A" />
                      <Circle cx={81.5 + viewAngle * 2.5} cy="37.2" r="1.4" fill="#0F172A" />
                    </>
                  )}
                  <Circle cx={61 + viewAngle * 2} cy="35.5" r="1.2" fill="#FFFFFF" />
                  <Circle cx={83 + viewAngle * 2} cy="35.5" r="1.2" fill="#FFFFFF" />
                </>
              )}

              {/* Eyebrows */}
              {studio.family !== 'robot' && (
                <>
                  <Path
                    d={studio.eyebrowStyle === 'arched' ? 'M54 30 Q59 27 64 30' : 'M54 30 Q59 29 64 30'}
                    stroke={hairDark}
                    strokeWidth={studio.eyebrowStyle === 'bold' ? 2.6 : 1.8}
                    fill="none"
                    strokeLinecap="round"
                  />
                  <Path
                    d={studio.eyebrowStyle === 'arched' ? 'M76 30 Q81 27 86 30' : 'M76 30 Q81 29 86 30'}
                    stroke={hairDark}
                    strokeWidth={studio.eyebrowStyle === 'bold' ? 2.6 : 1.8}
                    fill="none"
                    strokeLinecap="round"
                  />
                </>
              )}

              {/* Nose / Muzzle */}
              {studio.family === 'animal' ? (
                <Path d="M67 44 L73 44 L70 47 Z" fill="#1E293B" />
              ) : studio.family !== 'robot' ? (
                <Path d="M70 40 L71.5 45 L69 45.5" stroke={skinDark} strokeWidth="1.5" fill="none" strokeLinecap="round" />
              ) : null}

              {/* Mouth */}
              <Path
                d={
                  celebrating
                    ? 'M62 49 Q70 57 78 49 Z'
                    : studio.mouthStyle === 'grin'
                    ? 'M62 49 Q70 56 78 49'
                    : studio.mouthStyle === 'smirk'
                    ? 'M64 51 Q71 52 77 48'
                    : studio.mouthStyle === 'calm'
                    ? 'M65 51 L75 51'
                    : 'M63 50 Q70 55 77 50'
                }
                stroke={studio.family === 'robot' ? '#38BDF8' : '#7C2D12'}
                strokeWidth="2.1"
                fill={celebrating ? '#FFFFFF' : 'none'}
                strokeLinecap="round"
              />

              {/* Facial Hair */}
              {studio.family === 'human' && studio.facialHair === 'beard' && (
                <Path d="M49 44 C49 58, 60 63, 70 63 C80 63, 91 58, 91 44 L86 48 Q70 56 54 48 Z" fill={hairDark} opacity={0.88} />
              )}
              {studio.family === 'human' && studio.facialHair === 'goatee' && (
                <Path d="M63 53 Q70 61 77 53 L74 60 Q70 62 66 60 Z" fill={hairDark} />
              )}

              {/* Front Hairstyles */}
              {studio.hairStyle !== 'bald' && studio.family !== 'robot' && (
                <>
                  {studio.hairStyle === 'short_tousled' && (
                    <Path d="M45 31 C45 14, 95 14, 95 31 C90 22, 80 24, 73 20 C66 25, 54 22, 45 31 Z" fill={`url(#${hairGradId})`} />
                  )}
                  {studio.hairStyle === 'side_part' && (
                    <Path d="M45 32 C45 13, 95 14, 95 31 C86 21, 65 21, 45 32 Z" fill={`url(#${hairGradId})`} />
                  )}
                  {studio.hairStyle === 'spiky' && (
                    <Path d="M45 30 L50 13 L61 21 L70 9 L80 21 L90 13 L95 30 C84 23, 56 23, 45 30 Z" fill={`url(#${hairGradId})`} />
                  )}
                  {studio.hairStyle === 'curly_afro' && (
                    <>
                      <Circle cx="54" cy="20" r="11" fill={hairMain} />
                      <Circle cx="70" cy="16" r="12" fill={hairMain} />
                      <Circle cx="86" cy="20" r="11" fill={hairMain} />
                    </>
                  )}
                  {(studio.hairStyle === 'long_wavy' || studio.hairStyle === 'bob' || studio.hairStyle === 'ponytail') && (
                    <Path d="M44 33 C44 13, 96 13, 96 33 C84 21, 56 21, 44 33 Z" fill={`url(#${hairGradId})`} />
                  )}
                </>
              )}

              {/* Accessories */}
              {appearance.accessory === 'tiny_glasses' && (
                <>
                  <Circle cx="59" cy="37" r="7.5" stroke="#1E293B" strokeWidth="2" fill="none" />
                  <Circle cx="81" cy="37" r="7.5" stroke="#1E293B" strokeWidth="2" fill="none" />
                  <Path d="M66.5 37 H73.5" stroke="#1E293B" strokeWidth="2" />
                </>
              )}
              {(appearance.accessory === 'headphones' || studio.hatOrHeadwear === 'headphones') && (
                <>
                  <Path d="M43 37 C43 12, 97 12, 97 37" stroke="#334155" strokeWidth="3.5" fill="none" />
                  <Rect x="38" y="32" width="7" height="14" rx="3.5" fill={outfitMain} />
                  <Rect x="95" y="32" width="7" height="14" rx="3.5" fill={outfitMain} />
                </>
              )}
              {(appearance.accessory === 'cap' || studio.hatOrHeadwear === 'cap') && (
                <>
                  <Path d="M45 27 C46 13, 94 13, 95 27 Z" fill={outfitMain} />
                  <Path d="M45 27 H102 C98 30, 74 30, 45 27 Z" fill={outfitDark} />
                </>
              )}
              {celebrating && (
                <>
                  <Circle cx="24" cy="24" r="3.5" fill="#FACC15" />
                  <Circle cx="116" cy="22" r="3" fill="#F472B6" />
                  <Circle cx="112" cy="44" r="2.5" fill="#38BDF8" />
                </>
              )}
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );

  if (!interactive) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}>
        {rigBody}
      </View>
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
      {rigBody}
    </Pressable>
  );
};

function GPropBook({ accent }: { accent: string }) {
  return (
    <>
      <Rect x="92" y="82" width="18" height="14" rx="2.5" fill="#FFFBEB" stroke={accent} strokeWidth="1.8" />
      <Path d="M101 82 V96" stroke={accent} strokeWidth="1.4" />
    </>
  );
}

const styles = StyleSheet.create({
  jointLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 140,
    height: 140,
  },
});
