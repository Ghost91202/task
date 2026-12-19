import React, { useEffect, useState } from 'react';
import {
  Image,
  ImageSourcePropType,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppText as Text } from '../../components/ui/AppText';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { getEffectiveVisualStage, getHomeAutonomousActivity } from '../../utils/tasklingEngine';
import type { TasklingAnimationState, TasklingHomeEnvironment } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';

const WORLD_BACKDROPS: Record<TasklingHomeEnvironment['theme'], ImageSourcePropType> = {
  cozy_meadow: require('../../assets/taskling/world_cozy_studio.jpg'),
  warm_library: require('../../assets/taskling/world_cozy_studio.jpg'),
  zen_loft: require('../../assets/taskling/world_garden_rooftop.jpg'),
  starlit_attic: require('../../assets/taskling/world_study_loft.jpg'),
};

const HOTSPOTS: {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  xRatio: number;
  animation: TasklingAnimationState;
}[] = [
  { id: 'bed', label: 'Rest', icon: 'bed-outline', xRatio: 0.16, animation: 'sleeping' },
  { id: 'desk', label: 'Study', icon: 'desktop-outline', xRatio: 0.48, animation: 'studying' },
  { id: 'books', label: 'Read', icon: 'book-outline', xRatio: 0.72, animation: 'reading' },
  { id: 'plant', label: 'Garden', icon: 'leaf-outline', xRatio: 0.86, animation: 'watering_plants' },
];

export default function TasklingWorldScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors } = useSettingsStore();
  const identity = useTasklingStore((s) => s.snapshot?.identity);
  const updateEnvironment = useTasklingStore((s) => s.updateEnvironment);

  const hour = new Date().getHours();
  const auto = getHomeAutonomousActivity(hour);
  const [activeAnim, setActiveAnim] = useState<TasklingAnimationState>(auto.animation);
  const [statusLabel, setStatusLabel] = useState(auto.label);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const [avatarXRatio, setAvatarXRatio] = useState(0.45);
  const posX = useSharedValue(Math.max(12, width * 0.45 - 75));

  useEffect(() => {
    posX.set(
      withTiming(Math.max(12, Math.min(width - 162, width * avatarXRatio - 75)), {
        duration: 650,
      })
    );
  }, [avatarXRatio, posX, width]);

  const avatarStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: posX.value }],
  }));

  if (!identity) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const env = identity.environment;
  const visualStage = getEffectiveVisualStage(identity);

  const walkToHotspot = (spot: (typeof HOTSPOTS)[number]) => {
    setFacing(spot.xRatio >= avatarXRatio ? 'right' : 'left');
    setAvatarXRatio(spot.xRatio);
    setActiveAnim('walking');
    setStatusLabel(`Walking to ${spot.label.toLowerCase()}...`);
    setTimeout(() => {
      setActiveAnim(spot.animation);
      setStatusLabel(`${identity.name}: ${spot.label}`);
    }, 650);
  };

  return (
    <View style={[styles.container, { backgroundColor: '#0F172A' }]}>
      <Image
        source={WORLD_BACKDROPS[env.theme] || WORLD_BACKDROPS.cozy_meadow}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      />
      {auto.period === 'night' && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12, 16, 40, 0.36)' }]} />
      )}

      <SafeAreaView style={styles.overlay}>
        <View style={styles.topRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.glassBtn} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{statusLabel}</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/taskling/adopt' as never)}
            style={styles.glassBtn}
            accessibilityLabel="Wardrobe and Style"
          >
            <Ionicons name="shirt-outline" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.floorArea}>
          <Animated.View style={[styles.avatarFloorSlot, avatarStyle]}>
            <AvatarRig
              appearance={identity.appearance}
              stage={visualStage}
              animation={activeAnim}
              size={150}
              facing={facing}
              lowBattery={identity.controls.lowBatteryMode}
              nightMode={activeAnim === 'sleeping'}
              interactive
              onTap={() => {
                setActiveAnim('waving');
                setStatusLabel(`${identity.name} waves warmly!`);
              }}
            />
          </Animated.View>
        </View>

        <View style={styles.bottomDock}>
          <View style={styles.hotspotRow}>
            {HOTSPOTS.map((spot) => (
              <TouchableOpacity
                key={spot.id}
                onPress={() => walkToHotspot(spot)}
                style={styles.spotBtn}
                accessibilityRole="button"
                accessibilityLabel={spot.label}
              >
                <Ionicons name={spot.icon} size={18} color="#FFFFFF" />
                <Text style={styles.spotLabel}>{spot.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.themeRow}>
            {(
              [
                { id: 'cozy_meadow', label: 'Cozy Studio' },
                { id: 'starlit_attic', label: 'Cyber Loft' },
                { id: 'zen_loft', label: 'Garden Terrace' },
              ] as const
            ).map((room) => {
              const active = env.theme === room.id;
              return (
                <TouchableOpacity
                  key={room.id}
                  onPress={() => void updateEnvironment({ theme: room.id })}
                  style={[styles.roomChip, active && { backgroundColor: '#FFFFFF' }]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#0F172A' : '#E2E8F0' }}>
                    {room.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'space-between', padding: Spacing.base },
  backBtn: { padding: Spacing.base },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  glassBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
  },
  statusText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  floorArea: { flex: 1, justifyContent: 'flex-end', paddingBottom: 16 },
  avatarFloorSlot: { width: 150, height: 150 },
  bottomDock: {
    gap: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderRadius: BorderRadius.xl,
    padding: Spacing.sm + 2,
  },
  hotspotRow: { flexDirection: 'row', justifyContent: 'space-around' },
  spotBtn: { alignItems: 'center', gap: 3, paddingVertical: 6, paddingHorizontal: 12 },
  spotLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  themeRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  roomChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
});
