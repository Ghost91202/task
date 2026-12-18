import { useSceneMotion } from '../motion/useSceneMotion';
import React, { useEffect } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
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
import { AppText as Text } from '../ui/AppText';
import {
  AVATAR_PERSONAS,
  AVATAR_STATE_LABELS,
  type AvatarId,
  type AvatarState,
} from '../../utils/avatarEngine';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface CompanionAvatarProps {
  personaId: AvatarId;
  state: AvatarState;
  size?: number;
  interactive?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

function AvatarArtwork({
  personaId,
  state,
  size,
}: {
  personaId: AvatarId;
  state: AvatarState;
  size: number;
}) {
  const persona = AVATAR_PERSONAS[personaId] || AVATAR_PERSONAS.zen;
  const sleeping = state === 'sleeping';
  const celebrating = state === 'celebrating';
  const focusing = state === 'focusing' || state === 'studying';
  const error = state === 'error_recovery';
  const offline = state === 'offline';

  const coreColor = error ? '#FF818B' : offline ? '#829A95' : persona.primaryColor;
  const eyeY = sleeping ? 49 : 46;

  return (
    <Svg width={size} height={size} viewBox="0 0 96 96">
      {/* Subtle aura halo */}
      <Circle
        cx="48"
        cy="48"
        r={celebrating ? 43 : 39}
        fill={persona.glowColor}
        opacity={focusing ? 0.16 : celebrating ? 0.28 : 0.12}
      />

      {personaId === 'zen' && (
        <>
          <Circle cx="48" cy="50" r="28" fill={coreColor} />
          <Path
            d="M48 16 C56 18, 60 26, 48 31 C36 26, 40 18, 48 16 Z"
            fill={persona.accentColor}
          />
          <Circle cx="38" cy="48" r="2.6" fill="#102820" opacity={sleeping ? 0.2 : 1} />
          <Circle cx="58" cy="48" r="2.6" fill="#102820" opacity={sleeping ? 0.2 : 1} />
          {sleeping ? (
            <Path d="M35 48 Q38 51 41 48 M55 48 Q58 51 61 48" stroke="#102820" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          ) : null}
          <Path
            d={celebrating ? 'M40 58 Q48 67 56 58' : focusing ? 'M43 59 L53 59' : 'M42 58 Q48 63 54 58'}
            stroke="#102820"
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
        </>
      )}

      {personaId === 'nova' && (
        <>
          <Ellipse cx="48" cy="50" rx="35" ry="12" stroke={persona.accentColor} strokeWidth="2.5" fill="none" opacity={0.65} />
          <Path d="M48 18 L74 48 L48 78 L22 48 Z" fill={coreColor} />
          <Circle cx="40" cy={eyeY} r="3" fill="#091A2E" />
          <Circle cx="56" cy={eyeY} r="3" fill="#091A2E" />
          <Rect x="42" y="55" width="12" height="3" rx="1.5" fill="#091A2E" />
        </>
      )}

      {personaId === 'mochi' && (
        <>
          <Circle cx="30" cy="30" r="10" fill={coreColor} />
          <Circle cx="66" cy="30" r="10" fill={coreColor} />
          <Rect x="20" y="28" width="56" height="46" rx="22" fill={coreColor} />
          <Circle cx="33" cy="54" r="4.5" fill={persona.accentColor} opacity={0.28} />
          <Circle cx="63" cy="54" r="4.5" fill={persona.accentColor} opacity={0.28} />
          {sleeping ? (
            <Path d="M34 47 Q38 50 42 47 M54 47 Q58 50 62 47" stroke="#29233F" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          ) : (
            <>
              <Circle cx="38" cy="46" r="3.2" fill="#29233F" />
              <Circle cx="58" cy="46" r="3.2" fill="#29233F" />
            </>
          )}
          <Path
            d={celebrating ? 'M41 56 Q48 64 55 56' : 'M43 56 Q48 60 53 56'}
            stroke="#29233F"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
          />
        </>
      )}

      {personaId === 'atlas' && (
        <>
          <Path d="M48 18 L72 28 L68 60 L48 78 L28 60 L24 28 Z" fill={coreColor} />
          <Rect x="34" y="42" width="28" height="10" rx="5" fill="#23170F" />
          <Circle cx="42" cy="47" r="2.5" fill={persona.glowColor} />
          <Circle cx="54" cy="47" r="2.5" fill={persona.glowColor} />
          <Path d="M42 62 L54 62" stroke="#23170F" strokeWidth="2.8" strokeLinecap="round" />
        </>
      )}

      {personaId === 'bloom' && (
        <>
          <Circle cx="48" cy="28" r="14" fill={persona.accentColor} opacity={0.75} />
          <Circle cx="31" cy="42" r="14" fill={persona.accentColor} opacity={0.75} />
          <Circle cx="65" cy="42" r="14" fill={persona.accentColor} opacity={0.75} />
          <Circle cx="36" cy="61" r="14" fill={persona.accentColor} opacity={0.75} />
          <Circle cx="60" cy="61" r="14" fill={persona.accentColor} opacity={0.75} />
          <Circle cx="48" cy="48" r="21" fill={coreColor} />
          <Circle cx="41" cy={eyeY} r="2.6" fill="#0B2118" />
          <Circle cx="55" cy={eyeY} r="2.6" fill="#0B2118" />
          <Path
            d={celebrating ? 'M41 55 Q48 63 55 55' : 'M43 56 Q48 60 53 56'}
            stroke="#0B2118"
            strokeWidth="2.3"
            fill="none"
            strokeLinecap="round"
          />
        </>
      )}

      {personaId === 'pixel' && (
        <>
          <Rect x="24" y="24" width="48" height="48" rx="10" fill={persona.accentColor} />
          <Rect x="30" y="30" width="36" height="36" rx="6" fill={coreColor} />
          <Rect x="36" y="42" width="7" height="7" rx="1" fill="#0E181E" />
          <Rect x="53" y="42" width="7" height="7" rx="1" fill="#0E181E" />
          <Rect x="41" y={celebrating ? 54 : 56} width="14" height={celebrating ? 5 : 3} rx="1" fill="#0E181E" />
        </>
      )}
    </Svg>
  );
}

export const CompanionAvatar: React.FC<CompanionAvatarProps> = ({
  personaId,
  state,
  size = 56,
  interactive = false,
  onPress,
  accessibilityLabel,
}) => {
  const hapticsEnabled = useSettingsStore(s => s.hapticsEnabled);
  const skipMotion = !useSceneMotion();
  const scale = useSharedValue(1);
  const translateY = useSharedValue(0);

  useEffect(() => {
    if (skipMotion) {
      scale.value = 1;
      translateY.value = 0;
      return;
    }

    if (state === 'celebrating') {
      scale.value = withSequence(
        withSpring(1.12, { damping: 9 }),
        withSpring(1, { damping: 12 })
      );
      translateY.value = withSequence(
        withTiming(-6, { duration: 160, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 220, easing: Easing.inOut(Easing.quad) })
      );
    } else if (state === 'focusing' || state === 'studying') {
      translateY.value = withTiming(0, { duration: 200 });
      scale.value = withRepeat(
        withSequence(
          withTiming(1.03, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.98, { duration: 2200, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
    } else if (state === 'sleeping') {
      scale.value = withRepeat(
        withSequence(
          withTiming(1.02, { duration: 2800 }),
          withTiming(0.99, { duration: 2800 })
        ),
        -1,
        true
      );
      translateY.value = 0;
    } else {
      scale.value = withTiming(1, { duration: 180 });
      translateY.value = withRepeat(
        withSequence(
          withTiming(-2, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
          withTiming(2, { duration: 2400, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      );
    }
    return () => { cancelAnimation(scale); cancelAnimation(translateY); };
  }, [skipMotion, state, scale, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const persona = AVATAR_PERSONAS[personaId] || AVATAR_PERSONAS.zen;
  const label = accessibilityLabel ?? `${persona.defaultName}, ${AVATAR_STATE_LABELS[state]}`;

  if (!interactive) {
    return (
      <Animated.View style={animStyle} accessible accessibilityLabel={label}>
        <AvatarArtwork personaId={personaId} state={state} size={size} />
      </Animated.View>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Tap to interact with your companion"
      onPress={() => {
        if (hapticsEnabled) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        onPress?.();
      }}
    >
      <Animated.View style={animStyle}>
        <AvatarArtwork personaId={personaId} state={state} size={size} />
      </Animated.View>
    </TouchableOpacity>
  );
};

export const CompanionBanner: React.FC<{
  personaId: AvatarId;
  customName: string;
  state: AvatarState;
  message: string;
  onTapAvatar: () => void;
  onCustomize: () => void;
}> = ({ personaId, customName, state, message, onTapAvatar, onCustomize }) => {
  const { colors } = useSettingsStore();
  const persona = AVATAR_PERSONAS[personaId] || AVATAR_PERSONAS.zen;
  const displayName = customName.trim() || persona.defaultName;

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
      ]}
    >
      <CompanionAvatar
        personaId={personaId}
        state={state}
        size={52}
        interactive
        onPress={onTapAvatar}
        accessibilityLabel={`${displayName}, ${AVATAR_STATE_LABELS[state]}`}
      />
      <TouchableOpacity
        style={styles.bannerText}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${displayName} says ${message}. Double tap to customize companion.`}
        onPress={onCustomize}
      >
        <View style={styles.bannerTop}>
          <Text style={[styles.bannerName, { color: colors.text }]}>{displayName}</Text>
          <Text style={[styles.bannerState, { color: colors.accent }]}>
            {AVATAR_STATE_LABELS[state]}
          </Text>
        </View>
        <Text numberOfLines={2} style={[styles.bannerMessage, { color: colors.textSecondary }]}>
          {message}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  bannerText: { flex: 1, gap: 2 },
  bannerTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bannerName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  bannerState: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  bannerMessage: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
});
