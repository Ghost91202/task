import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type ShelfFilter = 'all' | 'milestones' | 'learned' | 'custom';

export default function TasklingMemoriesScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const snapshot = useTasklingStore((s) => s.snapshot);
  const addMemory = useTasklingStore((s) => s.addMemory);
  const updateMemoryNote = useTasklingStore((s) => s.updateMemoryNote);
  const deleteMemory = useTasklingStore((s) => s.deleteMemory);

  const [shelf, setShelf] = useState<ShelfFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');

  const memories = (snapshot?.memories ?? []).filter((m) => {
    if (shelf === 'all') return true;
    if (shelf === 'custom') return m.kind === 'custom';
    if (shelf === 'learned') return m.kind === 'skill_taught';
    return m.kind !== 'custom' && m.kind !== 'skill_taught';
  });

  const handleAdd = async () => {
    if (!title.trim()) return;
    await addMemory({
      kind: 'custom',
      title: title.trim(),
      description: note.trim() || 'Saved privately on your device.',
      glyph: '★',
      accentColor: snapshot?.identity?.appearance.primaryColor || '#3AB596',
      isPrivate: true,
    });
    setTitle('');
    setNote('');
    setModalOpen(false);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Memory Library</Text>
        <TouchableOpacity onPress={() => setModalOpen(true)} accessibilityLabel="Add memory">
          <Ionicons name="add-circle" size={26} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {/* Visual Shelves */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.shelfRow}>
        {(
          [
            { id: 'all', label: 'All Shelves', icon: 'albums-outline' },
            { id: 'milestones', label: 'Milestones', icon: 'trophy-outline' },
            { id: 'learned', label: 'Learned', icon: 'school-outline' },
            { id: 'custom', label: 'Personal', icon: 'heart-outline' },
          ] as const
        ).map((s) => {
          const active = shelf === s.id;
          return (
            <TouchableOpacity
              key={s.id}
              onPress={() => setShelf(s.id)}
              style={[
                styles.shelfChip,
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.borderSubtle,
                },
              ]}
            >
              <Ionicons name={s.icon} size={15} color={active ? '#FFFFFF' : colors.textSecondary} />
              <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                {s.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {memories.map((m) => (
          <View
            key={m.id}
            style={[styles.memCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
          >
            <View style={[styles.ribbon, { backgroundColor: m.accentColor }]} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.topRow}>
                <Text style={[styles.memTitle, { color: colors.text }]}>{m.title}</Text>
                <Text style={{ fontSize: 11, color: colors.textTertiary }}>
                  {new Date(m.date).toLocaleDateString()}
                </Text>
              </View>
              <Text style={[styles.memDesc, { color: colors.textSecondary }]}>{m.description}</Text>

              {editingId === m.id ? (
                <View style={{ gap: 6, marginTop: 4 }}>
                  <TextInput
                    value={editingNote}
                    onChangeText={setEditingNote}
                    placeholder="Personal reflection..."
                    placeholderTextColor={colors.textTertiary}
                    style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      size="sm"
                      title="Save"
                      onPress={() => {
                        void updateMemoryNote(m.id, editingNote.trim());
                        setEditingId(null);
                      }}
                    />
                    <Button size="sm" variant="ghost" title="Cancel" onPress={() => setEditingId(null)} />
                  </View>
                </View>
              ) : m.userNote ? (
                <Text style={{ color: colors.accent, fontSize: 12, fontStyle: 'italic' }}>Note: {m.userNote}</Text>
              ) : null}

              <View style={styles.actions}>
                <TouchableOpacity onPress={() => { setEditingId(m.id); setEditingNote(m.userNote ?? ''); }}>
                  <Ionicons name="create-outline" size={17} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => void Share.share({ message: `${m.title}\n${m.description}` }).catch(() => {})}>
                  <Ionicons name="share-outline" size={17} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => void deleteMemory(m.id)}>
                  <Ionicons name="trash-outline" size={17} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Add Private Memory</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Milestone title"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Story or note..."
              placeholderTextColor={colors.textTertiary}
              multiline
              style={[styles.input, { minHeight: 72, color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
            />
            <Button title="Save to Shelf" onPress={() => void handleAdd()} style={{ width: '100%' }} />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerTitle: { fontSize: Typography.fontSize.lg, fontWeight: '800' },
  shelfRow: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.sm, gap: 8, alignItems: 'center' },
  shelfChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: BorderRadius.full, borderWidth: 1, alignSelf: 'flex-start' },
  scroll: { padding: Spacing.base, gap: Spacing.sm, paddingBottom: 48 },
  memCard: { flexDirection: 'row', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.xl, borderWidth: 1, overflow: 'hidden' },
  ribbon: { width: 5, borderRadius: 3 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  memTitle: { fontSize: Typography.fontSize.sm, fontWeight: '800', flex: 1 },
  memDesc: { fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 16, marginTop: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.lg },
  sheet: { borderRadius: BorderRadius.xl, borderWidth: 1, padding: Spacing.base, gap: Spacing.sm },
  input: { borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: Typography.fontSize.sm },
});
