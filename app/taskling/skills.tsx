import React, { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { TASKLING_STAGE_META, type SkillCategory } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const CATEGORIES: { id: SkillCategory; label: string }[] = [
  { id: 'focus', label: 'Focus' },
  { id: 'organization', label: 'Organization' },
  { id: 'learning', label: 'Learning' },
  { id: 'wellbeing', label: 'Wellbeing' },
  { id: 'creativity', label: 'Creativity' },
  { id: 'social', label: 'Social' },
];

export default function TasklingSkillsScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const skills = useTasklingStore((s) => s.snapshot?.skills ?? []);
  const practiceSkill = useTasklingStore((s) => s.practiceSkill);
  const [selectedCat, setSelectedCat] = useState<SkillCategory>('focus');

  const filtered = skills.filter((s) => s.category === selectedCat);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Skill Tree</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.catRow}
      >
        {CATEGORIES.map((cat) => {
          const active = selectedCat === cat.id;
          return (
            <TouchableOpacity
              key={cat.id}
              onPress={() => setSelectedCat(cat.id)}
              style={[
                styles.catChip,
                {
                  backgroundColor: active ? colors.accentLight : colors.surface,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: active ? colors.accent : colors.textSecondary, fontWeight: '700', fontSize: 13 }}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {filtered.map((skill) => (
          <View
            key={skill.id}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: skill.unlocked ? colors.accent : colors.borderSubtle,
                opacity: skill.unlocked ? 1 : 0.78,
              },
            ]}
          >
            <View style={styles.topRow}>
              <Text style={[styles.name, { color: colors.text }]}>{skill.name}</Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: skill.unlocked ? colors.accent : colors.textTertiary }}>
                {skill.unlocked ? `${skill.mastery}% mastery` : `Unlocks at ${TASKLING_STAGE_META[skill.unlockStage].label}`}
              </Text>
            </View>
            <Text style={[styles.desc, { color: colors.textSecondary }]}>{skill.description}</Text>
            <Text style={[styles.benefit, { color: colors.textTertiary }]}>Benefit: {skill.benefit}</Text>
            <View style={[styles.track, { backgroundColor: colors.surfaceSecondary }]}>
              <View style={[styles.fill, { width: `${skill.mastery}%`, backgroundColor: colors.accent }]} />
            </View>
            {skill.unlocked && (
              <TouchableOpacity
                onPress={() => void practiceSkill(skill.id)}
                style={[styles.practiceBtn, { backgroundColor: colors.accentLight }]}
                accessibilityRole="button"
                accessibilityLabel={`Practice ${skill.name}`}
              >
                <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>
                  Practice skill (+12% mastery · {skill.practiceCount}x)
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  catRow: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.sm, gap: 8, alignItems: 'center' },
  catChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1.5, alignSelf: 'flex-start' },
  scroll: { padding: Spacing.base, gap: Spacing.md, paddingBottom: 48 },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: 6 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  desc: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
  benefit: { fontSize: 11, fontWeight: '600' },
  track: { height: 7, borderRadius: 4, overflow: 'hidden', marginTop: 2 },
  fill: { height: '100%', borderRadius: 4 },
  practiceBtn: { marginTop: 4, paddingVertical: 8, borderRadius: BorderRadius.md, alignItems: 'center' },
});
