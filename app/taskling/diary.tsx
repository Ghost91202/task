import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function TasklingDiaryScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const snapshot = useTasklingStore((s) => s.snapshot);
  const intel = useTasklingStore((s) => s.intelligence);
  const [query, setQuery] = useState('');

  const entries = useMemo(() => {
    const items: { id: string; date: string; badge: string; title: string; body: string }[] = [];
    for (const m of snapshot?.memories ?? []) {
      items.push({
        id: m.id,
        date: m.date,
        badge: m.kind.replace(/_/g, ' '),
        title: m.title,
        body: m.userNote ? `${m.description} — Note: ${m.userNote}` : m.description,
      });
    }
    for (const t of snapshot?.trainingSessions ?? []) {
      items.push({
        id: t.id,
        date: t.createdAt,
        badge: 'training',
        title: `Learned ${t.topic}`,
        body: t.instruction,
      });
    }
    for (const [word, meaning] of Object.entries(intel.vocabulary)) {
      items.push({
        id: `diary_word_${word}`,
        date: intel.lastCheckpointAt,
        badge: 'vocabulary',
        title: `Learned word "${word}"`,
        body: meaning,
      });
    }
    items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.body.toLowerCase().includes(q) ||
        i.badge.toLowerCase().includes(q)
    );
  }, [intel.lastCheckpointAt, intel.vocabulary, query, snapshot?.memories, snapshot?.trainingSessions]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Companion Diary</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search diary entries..."
          placeholderTextColor={colors.textTertiary}
          style={[styles.search, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
        />
        {entries.length === 0 ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              No diary entries match yet. Real memories, training, and words appear here automatically.
            </Text>
          </View>
        ) : (
          entries.map((entry) => (
            <View
              key={entry.id}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
            >
              <View style={styles.row}>
                <Text style={[styles.badge, { color: colors.accent }]}>{entry.badge.toUpperCase()}</Text>
                <Text style={{ fontSize: 11, color: colors.textTertiary }}>
                  {new Date(entry.date).toLocaleDateString()}
                </Text>
              </View>
              <Text style={[styles.title, { color: colors.text }]}>{entry.title}</Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 19 }}>{entry.body}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  scroll: { padding: Spacing.base, gap: Spacing.sm, paddingBottom: 48 },
  search: { borderWidth: 1, borderRadius: BorderRadius.full, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: Typography.fontSize.sm, marginBottom: 4 },
  card: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  title: { fontSize: Typography.fontSize.base, fontWeight: '700' },
});
