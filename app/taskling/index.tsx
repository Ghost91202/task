import React, { useEffect, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { TasklingHatching } from '../../components/taskling/TasklingHatching';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { getEffectiveVisualStage } from '../../utils/tasklingEngine';
import { detectKnowledgeGaps } from '../../features/taskling/intelligence/autonomy/curiosityEngine';
import { TASKLING_STAGE_META, type AvatarPresenceMode } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const PRESENCE_MODES: { id: AvatarPresenceMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'free_roam', label: 'Free Roam', icon: 'walk-outline' },
  { id: 'playful', label: 'Playful', icon: 'sparkles-outline' },
  { id: 'balanced', label: 'Balanced', icon: 'compass-outline' },
  { id: 'calm', label: 'Calm', icon: 'leaf-outline' },
  { id: 'study_together', label: 'Study', icon: 'book-outline' },
  { id: 'rest', label: 'Rest', icon: 'moon-outline' },
  { id: 'hidden', label: 'Hide', icon: 'eye-off-outline' },
];

export default function TasklingHubScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const user = useAuthStore((s) => s.user);
  const isGuest = useAuthStore((s) => s.isGuest);
  const userId = user?.id ?? (isGuest ? 'guest_user' : 'guest_user');

  const hydrate = useTasklingStore((s) => s.hydrate);
  const snapshot = useTasklingStore((s) => s.snapshot);
  const intelligence = useTasklingStore((s) => s.intelligence);
  const suggestions = useTasklingStore((s) => s.suggestions);
  const lastGreeting = useTasklingStore((s) => s.lastGreeting);
  const currentAnimation = useTasklingStore((s) => s.currentAnimation);
  const setAnimation = useTasklingStore((s) => s.setAnimation);
  const emitEvent = useTasklingStore((s) => s.emitEvent);
  const updateControls = useTasklingStore((s) => s.updateControls);
  const submitFeedback = useTasklingStore((s) => s.submitFeedback);
  const presentSuggestionDecision = useTasklingStore((s) => s.presentSuggestionDecision);
  const dismissCuriosity = useTasklingStore((s) => s.dismissCuriosity);
  const hatch = useTasklingStore((s) => s.hatch);

  const [showHatch, setShowHatch] = useState(false);
  const [speech, setSpeech] = useState('');

  useEffect(() => {
    void hydrate(userId);
  }, [hydrate, userId]);

  useEffect(() => {
    for (const sug of suggestions.slice(0, 3)) {
      void presentSuggestionDecision(sug.key);
    }
  }, [presentSuggestionDecision, suggestions]);

  const identity = snapshot?.identity;

  if (!identity) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.emptyHero}>
          <AvatarRig
            appearance={{
              species: 'zen',
              primaryColor: '#3AB596',
              secondaryColor: '#A7EAD3',
              accentColor: '#1E293B',
              accessory: 'none',
              sleepwear: false,
            }}
            animation="waving"
            size={190}
          />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Create Your Living Avatar</Text>
          <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
            Design a human, robot, animal, or fantasy character that walks across your study space,
            learns your rhythms locally, and grows alongside you.
          </Text>
          <Button
            title="Open Avatar Studio"
            onPress={() => router.push('/taskling/adopt' as never)}
            style={{ width: '100%' }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const visualStage = getEffectiveVisualStage(identity);
  const curiosity = snapshot ? detectKnowledgeGaps(snapshot, intelligence) : [];
  const activeMode = identity.controls.presenceMode ?? 'free_roam';
  const hour = new Date().getHours();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.stageContainer}>
        <Image
          source={require('../../assets/taskling/world_cozy_studio.jpg')}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(10,16,28,0.28)' }]} />

        <SafeAreaView style={styles.stageInner}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.glassBtn} accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={styles.nameBadge}>
              <Text style={styles.nameText}>{identity.name}</Text>
              <Text style={styles.stageText}>{TASKLING_STAGE_META[identity.growthStage].label}</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/taskling/adopt' as never)}
              style={styles.glassBtn}
              accessibilityLabel="Customize avatar"
            >
              <Ionicons name="shirt-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.speechBubble}>
            <Text style={styles.speechText}>
              {speech || lastGreeting || `Ready to study together!`}
            </Text>
          </View>

          <View style={styles.avatarStageSpot}>
            <AvatarRig
              appearance={identity.appearance}
              stage={visualStage}
              animation={currentAnimation}
              size={180}
              lowBattery={identity.controls.lowBatteryMode}
              nightMode={hour >= 23 || hour < 5}
              interactive
              onTap={() => {
                setAnimation('waving');
                setSpeech(`${identity.name} waves happily!`);
                void emitEvent({ type: 'COMPANION_INTERACTED', metadata: { style: 'calm' } });
              }}
              onDoubleTap={() => {
                setAnimation('parkour');
                setSpeech(`${identity.name} pulls off an energetic jump!`);
                void emitEvent({ type: 'COMPANION_INTERACTED', metadata: { style: 'playful' } });
              }}
              onLongPress={() => router.push('/taskling/world' as never)}
            />
          </View>
        </SafeAreaView>
      </View>

      <ScrollView contentContainerStyle={styles.dockScroll} showsVerticalScrollIndicator={false}>
        {!identity.hasHatched && (
          <Button title="Awaken Avatar" onPress={() => setShowHatch(true)} style={{ width: '100%' }} />
        )}

        <View style={styles.iconDock}>
          {[
            { label: 'Talk', icon: 'chatbubble-ellipses-outline' as const, route: '/taskling/chat' },
            { label: 'My World', icon: 'home-outline' as const, route: '/taskling/world' },
            { label: 'Autopilot', icon: 'calendar-outline' as const, route: '/taskling/planner' },
            { label: 'Studio', icon: 'color-palette-outline' as const, route: '/taskling/adopt' },
            { label: 'Train', icon: 'school-outline' as const, route: '/taskling/train' },
            { label: 'Diary', icon: 'journal-outline' as const, route: '/taskling/diary' },
            { label: 'Memories', icon: 'book-outline' as const, route: '/taskling/memories' },
            { label: 'Inside', icon: 'analytics-outline' as const, route: '/taskling/inside' },
          ].map((item) => (
            <TouchableOpacity
              key={item.route}
              onPress={() => router.push(item.route as never)}
              style={[styles.dockItem, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <Ionicons name={item.icon} size={22} color={colors.accent} />
              <Text style={[styles.dockLabel, { color: colors.text }]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeStrip}>
          {PRESENCE_MODES.map((m) => {
            const active = activeMode === m.id;
            return (
              <TouchableOpacity
                key={m.id}
                onPress={() =>
                  void updateControls({
                    presenceMode: m.id,
                    overlayVisible: m.id !== 'hidden',
                    intensity: m.id === 'playful' ? 'playful' : m.id === 'calm' ? 'calm' : 'balanced',
                  })
                }
                style={[
                  styles.modeChip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons name={m.icon} size={14} color={active ? '#FFFFFF' : colors.textSecondary} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : colors.text }}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {curiosity.length > 0 && (
          <View style={[styles.bubbleCard, { backgroundColor: colors.surface, borderColor: colors.accent }]}>
            <Text style={{ fontSize: 10, fontWeight: '800', color: colors.accent }}>CURIOSITY</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{curiosity[0].question}</Text>
            <View style={styles.rowActions}>
              <TouchableOpacity
                onPress={() => router.push(curiosity[0].targetRoute as never)}
                style={[styles.pillBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Answer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void dismissCuriosity(curiosity[0].id)}
                style={[styles.pillBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>Ask later</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {suggestions.slice(0, 2).map((sug) => (
          <View key={sug.key} style={[styles.bubbleCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{sug.title}</Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary }}>{sug.body}</Text>
            <View style={styles.rowActions}>
              {[
                { action: 'helpful' as const, label: 'Helpful' },
                { action: 'not_helpful' as const, label: 'Not helpful' },
                { action: 'dont_suggest' as const, label: 'Mute' },
              ].map((fb) => (
                <TouchableOpacity
                  key={fb.action}
                  onPress={() => void submitFeedback(sug.key, fb.action)}
                  style={[styles.pillBtn, { backgroundColor: colors.surfaceSecondary }]}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }}>{fb.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      <TasklingHatching
        visible={showHatch}
        name={identity.name}
        appearance={identity.appearance}
        onHatched={() => void hatch()}
        onClose={() => setShowHatch(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyHero: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  emptyTitle: { fontSize: Typography.fontSize.xl, fontWeight: '800', textAlign: 'center' },
  emptyBody: { fontSize: Typography.fontSize.sm, textAlign: 'center', lineHeight: 20 },
  stageContainer: { height: 320, overflow: 'hidden' },
  stageInner: { flex: 1, justifyContent: 'space-between', padding: Spacing.base },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  glassBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
  },
  nameText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  stageText: { color: '#65D6B0', fontWeight: '700', fontSize: 12 },
  speechBubble: {
    alignSelf: 'center',
    maxWidth: '88%',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.lg,
  },
  speechText: { color: '#0F172A', fontSize: 13, fontWeight: '600', textAlign: 'center' },
  avatarStageSpot: { alignItems: 'center', justifyContent: 'flex-end' },
  dockScroll: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 42 },
  iconDock: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dockItem: {
    width: '23.3%',
    aspectRatio: 1,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  dockLabel: { fontSize: 11, fontWeight: '700' },
  modeStrip: { gap: 8, alignItems: 'center' },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  bubbleCard: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.md, gap: 6 },
  rowActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  pillBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full },
});
