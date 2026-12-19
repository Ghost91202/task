import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { AvatarRig } from '../../components/taskling/AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  createDefaultStudioConfig,
  resolveStudioConfig,
} from '../../utils/tasklingEngine';
import type {
  AvatarFamily,
  AvatarHairStyle,
  AvatarOutfit,
  AvatarStudioConfig,
  AvatarVariant,
  TasklingAnimationState,
  TasklingCommunicationStyle,
  TasklingGrowthStage,
  TasklingLearningMode,
} from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type StudioTab = 'family' | 'face' | 'hair' | 'outfit' | 'setup';

const FAMILIES: { id: AvatarFamily; label: string; icon: keyof typeof Ionicons.glyphMap; variants: { id: AvatarVariant; label: string }[] }[] = [
  {
    id: 'human',
    label: 'Human',
    icon: 'person-outline',
    variants: [
      { id: 'classic', label: 'Classic' },
      { id: 'athletic', label: 'Athletic' },
      { id: 'relaxed', label: 'Relaxed' },
    ],
  },
  {
    id: 'robot',
    label: 'Robot',
    icon: 'hardware-chip-outline',
    variants: [
      { id: 'humanoid', label: 'Humanoid' },
      { id: 'cyber', label: 'Cyber' },
      { id: 'synth', label: 'Synth' },
    ],
  },
  {
    id: 'animal',
    label: 'Animal',
    icon: 'paw-outline',
    variants: [
      { id: 'fox', label: 'Fox' },
      { id: 'cat', label: 'Cat' },
      { id: 'panda', label: 'Panda' },
      { id: 'monkey', label: 'Monkey' },
    ],
  },
  {
    id: 'fantasy',
    label: 'Hero & Fantasy',
    icon: 'flash-outline',
    variants: [
      { id: 'hero', label: 'Masked Hero' },
      { id: 'ninja', label: 'Ninja' },
      { id: 'astronaut', label: 'Space' },
      { id: 'adventurer', label: 'Adventurer' },
    ],
  },
];

const SKIN_TONES = ['#F9D5B8', '#E8B892', '#D19A6B', '#A96E47', '#7E4D2F', '#B8D0DC', '#E88A52', '#F3F5F6'];
const HAIR_COLORS = ['#2C221E', '#5A3A28', '#B67B3E', '#D8B465', '#9E3737', '#2B3A67', '#6B4E9B', '#CBD5E1'];
const OUTFIT_COLORS = ['#3AB596', '#4C9BE8', '#8B5CF6', '#EC4899', '#F59E0B', '#EF4444', '#1E293B', '#10B981'];
const HAIR_STYLES: { id: AvatarHairStyle; label: string }[] = [
  { id: 'short_tousled', label: 'Tousled' },
  { id: 'side_part', label: 'Side Part' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'curly_afro', label: 'Curly' },
  { id: 'bob', label: 'Bob' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'long_wavy', label: 'Long Wavy' },
  { id: 'bald', label: 'None' },
];
const OUTFITS: { id: AvatarOutfit; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'tshirt', label: 'Tee' },
  { id: 'formal', label: 'Formal' },
  { id: 'sportswear', label: 'Sport' },
  { id: 'hero_suit', label: 'Hero Suit' },
  { id: 'ninja_garb', label: 'Ninja' },
  { id: 'sleepwear', label: 'Sleepwear' },
];

const POSES: { id: TasklingAnimationState; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { id: 'waving', icon: 'hand-left-outline', label: 'Wave' },
  { id: 'walking', icon: 'walk-outline', label: 'Walk' },
  { id: 'jumping', icon: 'arrow-up-circle-outline', label: 'Jump' },
  { id: 'sitting', icon: 'cafe-outline', label: 'Sit' },
  { id: 'studying', icon: 'book-outline', label: 'Study' },
];

export default function AvatarStudioScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const existing = useTasklingStore((s) => s.snapshot?.identity);
  const adopt = useTasklingStore((s) => s.adopt);
  const updateAppearance = useTasklingStore((s) => s.updateAppearance);

  const [studio, setStudio] = useState<AvatarStudioConfig>(() =>
    existing ? resolveStudioConfig(existing.appearance) : createDefaultStudioConfig('human', 'classic')
  );
  const [undoStack, setUndoStack] = useState<AvatarStudioConfig[]>([]);
  const [redoStack, setRedoStack] = useState<AvatarStudioConfig[]>([]);
  const [accessory, setAccessory] = useState(existing?.appearance.accessory ?? 'none');

  const [activeTab, setActiveTab] = useState<StudioTab>('family');
  const [pose, setPose] = useState<TasklingAnimationState>('waving');
  const [viewAngle, setViewAngle] = useState<-1 | 0 | 1>(0);
  const [zoomed, setZoomed] = useState(false);

  const [name, setName] = useState(existing?.name ?? 'Ari');
  const [commStyle, setCommStyle] = useState<TasklingCommunicationStyle>(
    existing?.communicationStyle ?? 'gentle'
  );
  const [learningMode, setLearningMode] = useState<TasklingLearningMode>(
    existing?.learningMode ?? 'self_learning'
  );
  const [visualAge, setVisualAge] = useState<TasklingGrowthStage>(
    existing?.growthStage && existing.growthStage !== 'egg' ? existing.growthStage : 'toddler'
  );

  const applyStudio = (next: AvatarStudioConfig) => {
    setUndoStack((s) => [...s.slice(-15), studio]);
    setRedoStack([]);
    setStudio(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, studio]);
    setUndoStack((u) => u.slice(0, -1));
    setStudio(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, studio]);
    setRedoStack((r) => r.slice(0, -1));
    setStudio(next);
  };

  const handleRandomize = () => {
    const fam = FAMILIES[Math.floor(Math.random() * FAMILIES.length)];
    const varPick = fam.variants[Math.floor(Math.random() * fam.variants.length)];
    const base = createDefaultStudioConfig(fam.id, varPick.id);
    applyStudio({
      ...base,
      skinTone: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
      hairStyle: HAIR_STYLES[Math.floor(Math.random() * HAIR_STYLES.length)].id,
      hairColor: HAIR_COLORS[Math.floor(Math.random() * HAIR_COLORS.length)],
      outfitColor: OUTFIT_COLORS[Math.floor(Math.random() * OUTFIT_COLORS.length)],
    });
  };

  const previewAppearance = {
    species:
      studio.family === 'robot'
        ? ('nova' as const)
        : studio.family === 'animal'
        ? ('mochi' as const)
        : studio.family === 'fantasy'
        ? ('atlas' as const)
        : ('zen' as const),
    primaryColor: studio.outfitColor,
    secondaryColor: `${studio.outfitColor}44`,
    accentColor: studio.pantsColor,
    accessory,
    sleepwear: studio.outfit === 'sleepwear',
    studio,
  };

  const handleSave = async () => {
    if (existing) {
      await updateAppearance({ ...previewAppearance });
      router.replace('/taskling' as never);
      return;
    }

    await adopt({
      name: name.trim() || 'Ari',
      species: previewAppearance.species,
      startedAs: 'baby',
      initialStage: visualAge,
      studio,
      primaryColor: studio.outfitColor,
      communicationStyle: commStyle,
      learningMode,
      homeTheme: 'cozy_meadow',
    });
    router.replace('/taskling' as never);
  };

  const currentFamily = FAMILIES.find((f) => f.id === studio.family) ?? FAMILIES[0];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <LinearGradient
        colors={[`${studio.outfitColor}30`, colors.surfaceSecondary, colors.background]}
        style={styles.stage}
      >
        <View style={styles.stageTopBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.roundBtn} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.studioTitle, { color: colors.text }]}>
            {existing ? `Style ${existing.name}` : 'Avatar Studio'}
          </Text>
          <View style={styles.topTools}>
            <TouchableOpacity onPress={handleUndo} style={styles.roundBtn} disabled={undoStack.length === 0}>
              <Ionicons name="arrow-undo-outline" size={18} color={undoStack.length ? colors.text : colors.textTertiary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRedo} style={styles.roundBtn} disabled={redoStack.length === 0}>
              <Ionicons name="arrow-redo-outline" size={18} color={redoStack.length ? colors.text : colors.textTertiary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleRandomize} style={styles.roundBtn} accessibilityLabel="Randomize avatar">
              <Ionicons name="shuffle-outline" size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.avatarCenter}>
          <AvatarRig
            appearance={previewAppearance}
            stage={visualAge}
            animation={pose}
            size={zoomed ? 235 : 185}
            viewAngle={viewAngle}
          />
        </View>

        <View style={styles.poseBar}>
          <TouchableOpacity
            onPress={() => setViewAngle((v) => (v === -1 ? 0 : -1))}
            style={[styles.miniTool, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="chevron-back" size={16} color={colors.text} />
          </TouchableOpacity>
          {POSES.map((p) => (
            <TouchableOpacity
              key={p.id}
              onPress={() => setPose(p.id)}
              style={[
                styles.miniTool,
                { backgroundColor: pose === p.id ? colors.accent : colors.surface },
              ]}
              accessibilityLabel={`Preview ${p.label}`}
            >
              <Ionicons name={p.icon} size={16} color={pose === p.id ? '#FFFFFF' : colors.textSecondary} />
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={() => setZoomed((z) => !z)}
            style={[styles.miniTool, { backgroundColor: zoomed ? colors.accent : colors.surface }]}
            accessibilityLabel="Toggle zoom"
          >
            <Ionicons name={zoomed ? 'contract-outline' : 'expand-outline'} size={16} color={zoomed ? '#FFFFFF' : colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setViewAngle((v) => (v === 1 ? 0 : 1))}
            style={[styles.miniTool, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="chevron-forward" size={16} color={colors.text} />
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <View style={[styles.tabRow, { borderBottomColor: colors.borderSubtle }]}>
        {(
          [
            { id: 'family', icon: 'body-outline', label: 'Type' },
            { id: 'face', icon: 'happy-outline', label: 'Face' },
            { id: 'hair', icon: 'cut-outline', label: 'Hair' },
            { id: 'outfit', icon: 'shirt-outline', label: 'Outfit' },
            { id: 'setup', icon: 'sparkles-outline', label: existing ? 'Save' : 'Identity' },
          ] as const
        ).map((t) => {
          const active = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              onPress={() => setActiveTab(t.id)}
              style={[styles.studioTab, active && { borderBottomColor: colors.accent, borderBottomWidth: 2.5 }]}
            >
              <Ionicons name={t.icon} size={18} color={active ? colors.accent : colors.textTertiary} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? colors.accent : colors.textTertiary }}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView style={styles.tray} contentContainerStyle={styles.trayContent}>
        {activeTab === 'family' && (
          <>
            <View style={styles.iconGrid}>
              {FAMILIES.map((f) => {
                const active = studio.family === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => applyStudio(createDefaultStudioConfig(f.id, f.variants[0].id))}
                    style={[
                      styles.familyCard,
                      {
                        backgroundColor: active ? colors.accentLight : colors.surface,
                        borderColor: active ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Ionicons name={f.icon} size={24} color={active ? colors.accent : colors.textSecondary} />
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{f.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>STYLE & PROPORTIONS</Text>
            <View style={styles.swatchRow}>
              {currentFamily.variants.map((v) => {
                const active = studio.variant === v.id;
                return (
                  <TouchableOpacity
                    key={v.id}
                    onPress={() => applyStudio({ ...studio, variant: v.id })}
                    style={[
                      styles.visualPill,
                      {
                        backgroundColor: active ? colors.accent : colors.surface,
                        borderColor: active ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                      {v.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {activeTab === 'face' && (
          <>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>SKIN / SHELL TONE</Text>
            <View style={styles.swatchRow}>
              {SKIN_TONES.map((tone) => (
                <TouchableOpacity
                  key={tone}
                  onPress={() => applyStudio({ ...studio, skinTone: tone })}
                  style={[
                    styles.colorCircle,
                    { backgroundColor: tone, borderColor: studio.skinTone === tone ? colors.accent : colors.border },
                  ]}
                />
              ))}
            </View>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>FACE SHAPE & EXPRESSION</Text>
            <View style={styles.swatchRow}>
              {(['oval', 'round', 'angular'] as const).map((shape) => (
                <TouchableOpacity
                  key={shape}
                  onPress={() => applyStudio({ ...studio, faceShape: shape })}
                  style={[styles.visualPill, { backgroundColor: studio.faceShape === shape ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: studio.faceShape === shape ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' }}>{shape}</Text>
                </TouchableOpacity>
              ))}
              {(['warm_smile', 'grin', 'smirk', 'calm'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => applyStudio({ ...studio, mouthStyle: m })}
                  style={[styles.visualPill, { backgroundColor: studio.mouthStyle === m ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: studio.mouthStyle === m ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>{m.replace('_', ' ')}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {activeTab === 'hair' && (
          <>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>HAIR COLOR</Text>
            <View style={styles.swatchRow}>
              {HAIR_COLORS.map((hc) => (
                <TouchableOpacity
                  key={hc}
                  onPress={() => applyStudio({ ...studio, hairColor: hc })}
                  style={[styles.colorCircle, { backgroundColor: hc, borderColor: studio.hairColor === hc ? colors.accent : colors.border }]}
                />
              ))}
            </View>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>HAIRSTYLES</Text>
            <View style={styles.swatchRow}>
              {HAIR_STYLES.map((hs) => (
                <TouchableOpacity
                  key={hs.id}
                  onPress={() => applyStudio({ ...studio, hairStyle: hs.id })}
                  style={[styles.visualPill, { backgroundColor: studio.hairStyle === hs.id ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: studio.hairStyle === hs.id ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>{hs.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {activeTab === 'outfit' && (
          <>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>OUTFIT COLOR</Text>
            <View style={styles.swatchRow}>
              {OUTFIT_COLORS.map((oc) => (
                <TouchableOpacity
                  key={oc}
                  onPress={() => applyStudio({ ...studio, outfitColor: oc })}
                  style={[styles.colorCircle, { backgroundColor: oc, borderColor: studio.outfitColor === oc ? colors.text : 'transparent' }]}
                />
              ))}
            </View>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>STYLE & GEAR</Text>
            <View style={styles.swatchRow}>
              {OUTFITS.map((o) => (
                <TouchableOpacity
                  key={o.id}
                  onPress={() => applyStudio({ ...studio, outfit: o.id })}
                  style={[styles.visualPill, { backgroundColor: studio.outfit === o.id ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: studio.outfit === o.id ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>{o.label}</Text>
                </TouchableOpacity>
              ))}
              {(['none', 'tiny_glasses', 'headphones', 'cap'] as const).map((acc) => (
                <TouchableOpacity
                  key={acc}
                  onPress={() => setAccessory(acc)}
                  style={[styles.visualPill, { backgroundColor: accessory === acc ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: accessory === acc ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>{acc.replace('tiny_', '')}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {activeTab === 'setup' && (
          <View style={{ gap: Spacing.sm }}>
            {!existing && (
              <>
                <Text style={[styles.subLabel, { color: colors.textSecondary }]}>AVATAR NAME</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  maxLength={24}
                  placeholder="Name your avatar"
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]}
                />
                <Text style={[styles.subLabel, { color: colors.textSecondary }]}>INITIAL APPEARANCE & LEARNING MODE</Text>
                <View style={styles.swatchRow}>
                  {(['toddler', 'kid', 'teen', 'adult'] as const).map((st) => (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setVisualAge(st)}
                      style={[styles.visualPill, { backgroundColor: visualAge === st ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                    >
                      <Text style={{ color: visualAge === st ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' }}>{st}</Text>
                    </TouchableOpacity>
                  ))}
                  {(['gentle', 'playful', 'coach'] as const).map((cs) => (
                    <TouchableOpacity
                      key={cs}
                      onPress={() => setCommStyle(cs)}
                      style={[styles.visualPill, { backgroundColor: commStyle === cs ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                    >
                      <Text style={{ color: commStyle === cs ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' }}>{cs}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.swatchRow}>
                  {(['self_learning', 'parent_training'] as const).map((lm) => (
                    <TouchableOpacity
                      key={lm}
                      onPress={() => setLearningMode(lm)}
                      style={[styles.visualPill, { backgroundColor: learningMode === lm ? colors.accent : colors.surface, borderColor: colors.borderSubtle }]}
                    >
                      <Text style={{ color: learningMode === lm ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                        {lm === 'self_learning' ? 'Self-Learning' : 'Parent Training'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
            <Button
              title={existing ? 'Save Avatar Look' : 'Bring Avatar to Life'}
              onPress={() => void handleSave()}
              style={{ width: '100%', marginTop: 4 }}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  stage: {
    height: '52%',
    minHeight: 300,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.sm,
  },
  stageTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 },
  studioTitle: { fontSize: Typography.fontSize.base, fontWeight: '800' },
  topTools: { flexDirection: 'row', gap: 6 },
  roundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(128,128,128,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  poseBar: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  miniTool: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tabRow: { flexDirection: 'row', borderBottomWidth: 1 },
  studioTab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, gap: 3 },
  tray: { flex: 1 },
  trayContent: { padding: Spacing.base, gap: Spacing.sm, paddingBottom: 32 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  familyCard: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
  },
  subLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginTop: 4 },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  colorCircle: { width: 34, height: 34, borderRadius: 17, borderWidth: 2.5 },
  visualPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: Typography.fontSize.sm },
});
