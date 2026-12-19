import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppText as Text } from '../ui/AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface CommunityPulseBarProps {
  onPress: () => void;
}

/**
 * Refined, calm Community entry point designed for the Today dashboard.
 * Uses GPU-only transform/opacity micro-motion and respects Reduced Motion.
 * Never displays fabricated live user counts or fake activity.
 */
export function CommunityPulseBar({ onPress }: CommunityPulseBarProps) {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const totalUnreadMessages = useMessagingStore((s) => s.totalUnreadMessages);
  const skipMotion = reducedMotion || systemReducedMotion;

  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.65);
  const pressScale = useSharedValue(1);
  const arrowX = useSharedValue(0);

  useEffect(() => {
    if (skipMotion) {
      pulseScale.set(1);
      pulseOpacity.set(0.8);
      return;
    }
    pulseScale.set(
      withRepeat(
        withSequence(
          withTiming(1.45, { duration: 1300, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: 1300, easing: Easing.in(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
    pulseOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0.18, { duration: 1300, easing: Easing.out(Easing.quad) }),
          withTiming(0.7, { duration: 1300, easing: Easing.in(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
  }, [pulseOpacity, pulseScale, skipMotion]);

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const cardScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: arrowX.value }],
  }));

  const handlePressIn = () => {
    if (!skipMotion) {
      pressScale.set(withSpring(0.985, { damping: 18, stiffness: 300 }));
      arrowX.set(withSpring(4, { damping: 16, stiffness: 260 }));
    }
  };

  const handlePressOut = () => {
    if (!skipMotion) {
      pressScale.set(withSpring(1, { damping: 18, stiffness: 260 }));
      arrowX.set(withSpring(0, { damping: 16, stiffness: 260 }));
    }
  };

  return (
    <Animated.View style={cardScaleStyle}>
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={
        totalUnreadMessages > 0
          ? `Open Community, ${totalUnreadMessages} unread messages`
          : 'Open Community and study spaces'
      }
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      {/* Overlapping calm emblem cluster */}
      <View style={styles.emblemStack}>
        <View
          style={[
            styles.dotCircle,
            { backgroundColor: colors.secondary, borderColor: colors.surface, left: 0 },
          ]}
        >
          <Ionicons name="planet-outline" size={12} color={colors.accent} />
        </View>
        <View
          style={[
            styles.dotCircle,
            { backgroundColor: colors.highlight, borderColor: colors.surface, left: 16 },
          ]}
        >
          <Ionicons name="headset-outline" size={12} color={colors.accent} />
        </View>
        <View
          style={[
            styles.dotCircle,
            { backgroundColor: colors.accentLight, borderColor: colors.surface, left: 32 },
          ]}
        >
          <Ionicons name="people-outline" size={12} color={colors.accent} />
        </View>
      </View>

      {/* Editorial copy */}
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            Community
          </Text>
          <View style={styles.pulseWrap}>
            <Animated.View
              style={[
                styles.pulseHalo,
                { backgroundColor: colors.success },
                haloStyle,
              ]}
            />
            <View style={[styles.pulseCore, { backgroundColor: colors.success }]} />
          </View>
        </View>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {totalUnreadMessages > 0
            ? `${totalUnreadMessages} new ${totalUnreadMessages === 1 ? 'message' : 'messages'} · Study together`
            : 'Focus rooms, peers & shared progress'}
        </Text>
      </View>

      {/* Unread count or animated nudge chevron */}
      <View style={styles.rightWrap}>
        {totalUnreadMessages > 0 && (
          <View style={[styles.unreadBadge, { backgroundColor: colors.danger }]}>
            <Text style={styles.unreadText}>
              {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
            </Text>
          </View>
        )}
        <Animated.View style={[styles.chevronPill, { backgroundColor: colors.surfaceSecondary }, arrowStyle]}>
          <Ionicons name="arrow-forward" size={15} color={colors.accent} />
        </Animated.View>
      </View>
    </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    minHeight: 60,
  },
  emblemStack: {
    width: 60,
    height: 28,
    position: 'relative',
  },
  dotCircle: {
    position: 'absolute',
    top: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  subtitle: {
    fontSize: 12,
  },
  pulseWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseHalo: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pulseCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  chevronPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
