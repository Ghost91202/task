import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  Extrapolation,
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { CommunityStats } from '../../components/community/CommunityStats';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function FocusWorldScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const reduceMotion = useReducedMotion();
  const [filterOpen, setFilterOpen] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const headerBorderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 36], [0, 1], Extrapolation.CLAMP),
  }));

  const heroAnimStyle = useAnimatedStyle(() => {
    if (reduceMotion) return {};
    return {
      opacity: interpolate(scrollY.value, [0, 110], [1, 0.35], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(scrollY.value, [0, 120], [0, -14], Extrapolation.CLAMP) },
        { scale: interpolate(scrollY.value, [-60, 0, 120], [1.03, 1, 0.96], Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/community'))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
          Focus World
        </Text>
        <TouchableOpacity
          onPress={() => setFilterOpen(true)}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Choose region"
        >
          <Ionicons name="options-outline" size={20} color={colors.text} />
        </TouchableOpacity>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.headerDivider,
            { backgroundColor: colors.borderSubtle },
            headerBorderStyle,
          ]}
        />
      </View>

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.heroBanner,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
            heroAnimStyle,
          ]}
        >
          <View style={[styles.heroIcon, { backgroundColor: colors.accentLight }]}>
            <Ionicons name="globe-outline" size={20} color={colors.accent} />
          </View>
          <View style={styles.heroText}>
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              Study around the world
            </Text>
            <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
              Tap a region to explore live public rooms and clearly labeled Bot co-study desks.
            </Text>
          </View>
        </Animated.View>

        <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md }}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push('/rooms/create' as never)}
            style={{
              flex: 1,
              backgroundColor: colors.accent,
              borderRadius: BorderRadius.xl,
              padding: Spacing.md,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Ionicons name="add-circle" size={20} color={colors.onAccent} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.onAccent, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                Create Room
              </Text>
              <Text style={{ color: colors.onAccent, opacity: 0.85, fontSize: 11 }} numberOfLines={1}>
                Start coworking
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => router.push('/(tabs)/timer' as never)}
            style={{
              flex: 1,
              backgroundColor: colors.surface,
              borderRadius: BorderRadius.xl,
              padding: Spacing.md,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <Ionicons name="headset-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                Solo Space
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11 }} numberOfLines={1}>
                Quiet focus timer
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md }}>
          {[
            { label: 'Study Groups', icon: 'people-outline' as const, route: '/groups' },
            { label: 'Challenges', icon: 'trophy-outline' as const, route: '/community/engagement' },
            { label: 'Leaderboard', icon: 'podium-outline' as const, route: '/community/leaderboard' },
          ].map((item) => (
            <TouchableOpacity
              key={item.label}
              accessibilityRole="button"
              onPress={() => router.push(item.route as never)}
              style={{
                flex: 1,
                backgroundColor: colors.surface,
                borderRadius: BorderRadius.xl,
                paddingVertical: 11,
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Ionicons name={item.icon} size={18} color={colors.accent} />
              <Text style={{ color: colors.text, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(260)}>
          <CommunityStats
            mode="world"
            externalFilterOpen={filterOpen}
            onCloseExternalFilter={() => setFilterOpen(false)}
          />
        </Animated.View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    zIndex: 2,
  },
  headerDivider: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginLeft: Spacing.xs,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing['4xl'],
    gap: Spacing.md,
  },
  heroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, gap: 2 },
  heroTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  heroSub: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
});
