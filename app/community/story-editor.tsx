import React, { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { useToastStore } from '../../components/ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { StudyStoryCategory } from '../../types/messaging';

const CATEGORIES: { id: StudyStoryCategory; label: string }[] = [
  { id: 'progress', label: '📈 Study progress' },
  { id: 'goal', label: '🎯 Goal completed' },
  { id: 'achievement', label: '🏅 Achievement' },
  { id: 'desk', label: '📚 Desk check-in' },
  { id: 'exam', label: '📝 Exam milestone' },
  { id: 'reflection', label: '💭 Reflection' },
];

export default function StoryEditorScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();

  const [category, setCategory] = useState<StudyStoryCategory>('progress');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<'friends' | 'followers' | 'public'>('friends');
  const [saving, setSaving] = useState(false);

  const handlePublish = async () => {
    if (!user?.id || !title.trim() || saving) {
      useToastStore.getState().show('Add a short study update title first.', 'info');
      return;
    }
    setSaving(true);
    try {
      await socialExtensionRepository.createStudyStory(user.id, {
        category,
        title: title.trim(),
        caption: caption.trim() || null,
        visibility,
      });
      useToastStore.getState().show('24h study update shared.', 'success');
      router.back();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to publish update.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Share 24h study update</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>CATEGORY</Text>
        <View style={styles.chipRow}>
          {CATEGORIES.map((c) => (
            <Chip key={c.id} label={c.label} selected={category === c.id} onPress={() => setCategory(c.id)} />
          ))}
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>HEADLINE</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g., Finished 3 Calculus mock papers"
          placeholderTextColor={colors.textTertiary}
          maxLength={100}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>SHORT REFLECTION (OPTIONAL)</Text>
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder="Share what worked or what you learned today…"
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={280}
          style={[styles.textarea, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>VISIBILITY (AUTO-EXPIRES IN 24 HOURS)</Text>
        <View style={styles.chipRow}>
          {(
            [
              { id: 'friends', label: 'Friends only' },
              { id: 'followers', label: 'Followers' },
              { id: 'public', label: 'Community' },
            ] as const
          ).map((v) => (
            <Chip key={v.id} label={v.label} selected={visibility === v.id} onPress={() => setVisibility(v.id)} />
          ))}
        </View>

        <Button title="Share Study Update" loading={saving} onPress={() => void handlePublish()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xs,
    minHeight: 56,
    borderBottomWidth: 1,
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.md },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontSize: Typography.fontSize.base,
  },
  textarea: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    minHeight: 96,
    textAlignVertical: 'top',
    fontSize: Typography.fontSize.base,
  },
});
