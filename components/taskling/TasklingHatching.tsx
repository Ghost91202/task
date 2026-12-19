import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { TasklingCharacter } from './TasklingCharacter';
import { useSettingsStore } from '../../stores/settingsStore';
import type { TasklingAppearance } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface TasklingHatchingProps {
  visible: boolean;
  name: string;
  appearance: TasklingAppearance;
  onHatched: () => void;
  onClose: () => void;
}

export const TasklingHatching: React.FC<TasklingHatchingProps> = ({
  visible,
  name,
  appearance,
  onHatched,
  onClose,
}) => {
  const { colors, hapticsEnabled } = useSettingsStore();
  const [taps, setTaps] = useState(0);
  const [hatched, setHatched] = useState(false);
  const wobble = useSharedValue(0);
  const burst = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${wobble.value}deg` }, { scale: burst.value }],
  }));

  useEffect(() => {
    if (taps === 0) return;
    wobble.set(
      withSequence(
        withTiming(-12, { duration: 75 }),
        withTiming(12, { duration: 90 }),
        withTiming(-6, { duration: 75 }),
        withTiming(0, { duration: 80 })
      )
    );
    if (taps >= 3) {
      burst.set(withSequence(withSpring(1.22, { damping: 8 }), withSpring(1, { damping: 12 })));
    }
  }, [burst, taps, wobble]);

  const handleEggTap = () => {
    if (hatched) return;
    if (hapticsEnabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    const nextTaps = taps + 1;
    setTaps(nextTaps);
    if (nextTaps >= 3) {
      if (hapticsEnabled) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setHatched(true);
      onHatched();
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.kicker, { color: colors.accent }]}>
            {hatched ? 'HELLO WORLD' : 'TAP TO HATCH'}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            {hatched ? `${name} opened its eyes!` : `${name}'s egg is warming up`}
          </Text>
          <TouchableOpacity onPress={handleEggTap} activeOpacity={0.9}>
            <Animated.View style={[styles.stageBox, animatedStyle]}>
              <TasklingCharacter
                appearance={appearance}
                stage={hatched ? 'baby' : 'egg'}
                animation={hatched ? 'waving' : 'breathing'}
                size={156}
              />
            </Animated.View>
          </TouchableOpacity>
          {!hatched ? (
            <>
              <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSecondary }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: appearance.primaryColor, width: `${Math.min(100, (taps / 3) * 100)}%` },
                  ]}
                />
              </View>
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                Gentle tap {taps} of 3
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.greeting, { color: colors.textSecondary }]}>
                &ldquo;Hi! I&rsquo;m {name}. Let&rsquo;s grow calmly together.&rdquo;
              </Text>
              <Button title="Meet my Taskling" onPress={onClose} style={{ width: '100%' }} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 14, 18, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '700', textAlign: 'center' },
  stageBox: { paddingVertical: Spacing.sm },
  progressTrack: { width: '70%', height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  hint: { fontSize: Typography.fontSize.xs },
  greeting: { fontSize: Typography.fontSize.sm, textAlign: 'center', lineHeight: 20 },
});
