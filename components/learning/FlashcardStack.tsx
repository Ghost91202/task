import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { Button } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { useSettingsStore } from '../../stores/settingsStore';
import { getMotionConfig } from '../../theme/motion';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { SM2Rating } from '../../utils/spacedRepetition';
import type { Flashcard } from '../../types';

interface FlashcardStackProps {
  cards: Flashcard[];
  onRate: (card: Flashcard, rating: SM2Rating) => Promise<void> | void;
  onClose: () => void;
}

export const FlashcardStack: React.FC<FlashcardStackProps> = ({
  cards,
  onRate,
  onClose,
}) => {
  const { colors, motionProfile, reducedMotion, systemReducedMotion, hapticsEnabled } =
    useSettingsStore();
  const skip = reducedMotion || systemReducedMotion;
  const cfg = getMotionConfig(motionProfile, skip);

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knewCount, setKnewCount] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);

  const flipProgress = useSharedValue(0);
  const translateX = useSharedValue(0);

  const current = cards[index];
  const next = cards[index + 1];

  useEffect(() => {
    if (skip) {
      flipProgress.value = flipped ? 1 : 0;
    } else {
      flipProgress.value = withTiming(flipped ? 1 : 0, {
        duration: cfg.durations.standard,
      });
    }
  }, [flipped, skip, cfg.durations.standard, flipProgress]);

  const handleCommit = (rating: SM2Rating) => {
    if (!current) return;
    const isKnown = rating === 'good' || rating === 'easy';
    if (hapticsEnabled) {
      void Haptics.notificationAsync(
        isKnown ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning
      ).catch(() => {});
    }
    setReviewedCount((c) => c + 1);
    if (isKnown) setKnewCount((k) => k + 1);
    void onRate(current, rating);
    translateX.value = 0;
    setFlipped(false);
    setIndex((i) => i + 1);
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .onUpdate((e) => {
      translateX.value = e.translationX;
    })
    .onEnd((e) => {
      if (e.translationX > 90) {
        translateX.value = withTiming(340, { duration: cfg.durations.micro }, () => {
          runOnJS(handleCommit)('good');
        });
      } else if (e.translationX < -90) {
        translateX.value = withTiming(-340, { duration: cfg.durations.micro }, () => {
          runOnJS(handleCommit)('again');
        });
      } else {
        translateX.value = withSpring(0, {
          damping: cfg.springDamping,
          stiffness: cfg.springStiffness,
        });
      }
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { rotateZ: `${interpolate(translateX.value, [-160, 0, 160], [-6, 0, 6])}deg` },
    ],
  }));

  const frontStyle = useAnimatedStyle(() => ({
    opacity: flipProgress.value < 0.5 ? 1 : 0,
    transform: [
      { perspective: 1000 },
      { rotateY: `${interpolate(flipProgress.value, [0, 1], [0, 180])}deg` },
    ],
  }));

  const backStyle = useAnimatedStyle(() => ({
    opacity: flipProgress.value >= 0.5 ? 1 : 0,
    transform: [
      { perspective: 1000 },
      { rotateY: `${interpolate(flipProgress.value, [0, 1], [180, 360])}deg` },
    ],
  }));

  if (!current) {
    const accuracy = reviewedCount > 0 ? Math.round((knewCount / reviewedCount) * 100) : 100;
    return (
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
        ]}
      >
        <Text style={[styles.summaryTitle, { color: colors.text }]}>Session complete</Text>
        <Text style={[styles.summarySub, { color: colors.textSecondary }]}>
          {reviewedCount} card{reviewedCount === 1 ? '' : 's'} reviewed · {accuracy}% accuracy
        </Text>
        <Button title="Back to decks" onPress={onClose} />
      </View>
    );
  }

  const progress = cards.length > 0 ? index / cards.length : 0;

  return (
    <View style={styles.container}>
      <View style={styles.progressHeader}>
        <Text style={[styles.progressLabel, { color: colors.textSecondary }]}>
          Card {index + 1} of {cards.length}
        </Text>
        <Button size="sm" variant="ghost" title="Exit" onPress={onClose} />
      </View>
      <ProgressBar progress={progress} />

      <View style={styles.stackArea}>
        {next && (
          <View
            pointerEvents="none"
            style={[
              styles.cardBase,
              styles.peekCard,
              { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
            ]}
          >
            <Text numberOfLines={2} style={[styles.peekText, { color: colors.textTertiary }]}>
              {next.question}
            </Text>
          </View>
        )}

        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.activeWrap, cardStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={flipped ? `Answer: ${current.answer}. Tap to flip.` : `Question: ${current.question}. Tap to reveal answer.`}
              onPress={() => setFlipped((f) => !f)}
              style={styles.pressFill}
            >
              <Animated.View
                style={[
                  styles.cardBase,
                  styles.face,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  frontStyle,
                ]}
              >
                <Text style={[styles.eyebrow, { color: colors.accent }]}>PROMPT · TAP TO FLIP</Text>
                <Text style={[styles.cardText, { color: colors.text }]}>{current.question}</Text>
              </Animated.View>

              <Animated.View
                style={[
                  styles.cardBase,
                  styles.face,
                  { backgroundColor: colors.surface, borderColor: colors.accent },
                  backStyle,
                ]}
              >
                <Text style={[styles.eyebrow, { color: colors.success }]}>ANSWER · SWIPE OR RATE</Text>
                <Text style={[styles.cardText, { color: colors.text }]}>{current.answer}</Text>
              </Animated.View>
            </Pressable>
          </Animated.View>
        </GestureDetector>
      </View>

      <View style={styles.ratingRow}>
        <Button
          size="sm"
          variant="outline"
          title="Review again"
          onPress={() => handleCommit('again')}
          style={{ flex: 1 }}
        />
        <Button
          size="sm"
          variant="secondary"
          title="Hard"
          onPress={() => handleCommit('hard')}
          style={{ flex: 1 }}
        />
        <Button
          size="sm"
          variant="primary"
          title="Knew it"
          onPress={() => handleCommit('good')}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: Spacing.md, paddingVertical: Spacing.sm },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  stackArea: { height: 240, position: 'relative', justifyContent: 'center' },
  activeWrap: { flex: 1 },
  pressFill: { flex: 1 },
  cardBase: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  peekCard: {
    ...StyleSheet.absoluteFill,
    transform: [{ scale: 0.94 }, { translateY: 12 }],
  },
  peekText: { fontSize: Typography.fontSize.sm, textAlign: 'center' },
  face: {
    ...StyleSheet.absoluteFill,
    backfaceVisibility: 'hidden',
  },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  cardText: { fontSize: Typography.fontSize.md, fontWeight: '600', textAlign: 'center' },
  ratingRow: { flexDirection: 'row', gap: Spacing.xs },
  summaryCard: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
    alignItems: 'center',
  },
  summaryTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  summarySub: { fontSize: Typography.fontSize.sm },
});
