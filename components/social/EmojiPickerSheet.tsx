import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Chip } from '../ui/Chip';
import { SearchInput } from '../ui/SearchInput';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { EMOJI_CATALOG, type EmojiEntry } from '../../utils/emojiData';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface EmojiPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (emoji: string) => void;
  title?: string;
}

type EmojiTab = 'recent' | 'all' | EmojiEntry['category'];

const TABS: { id: EmojiTab; label: string }[] = [
  { id: 'recent', label: 'Recent' },
  { id: 'all', label: 'All' },
  { id: 'reactions', label: 'Reactions' },
  { id: 'smileys', label: 'Smileys' },
  { id: 'gestures', label: 'Gestures' },
  { id: 'study', label: 'Study' },
  { id: 'celebrate', label: 'Celebrate' },
  { id: 'nature', label: 'Nature' },
  { id: 'food', label: 'Fuel' },
  { id: 'objects', label: 'Places' },
];

const DEFAULT_RECENT = ['❤️', '👍', '🔥', '👏', '🎉', '💪', '🧠', '🤝', '🌿', '📚', '⏱️', '✨'];

export function EmojiPickerSheet({
  visible,
  onClose,
  onSelect,
  title = 'Emoji Studio',
}: EmojiPickerSheetProps) {
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const owner = user?.id || 'guest_user';
  const storageKey = `7ask_recent_emojis:${owner}`;

  const [activeTab, setActiveTab] = useState<EmojiTab>('smileys');
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(DEFAULT_RECENT);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void AsyncStorage.getItem(storageKey).then((raw) => {
      if (!active || !raw) return;
      try {
        const parsed = JSON.parse(raw) as { recent?: string[]; counts?: Record<string, number> };
        if (Array.isArray(parsed.recent) && parsed.recent.length > 0) {
          setRecent(parsed.recent);
        }
        if (parsed.counts && typeof parsed.counts === 'object') {
          setCounts(parsed.counts);
        }
      } catch {
        // ignore invalid storage cache
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey, visible]);

  const handlePick = (emoji: string) => {
    const nextRecent = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 24);
    const nextCounts = { ...counts, [emoji]: (counts[emoji] ?? 0) + 1 };
    setRecent(nextRecent);
    setCounts(nextCounts);
    void AsyncStorage.setItem(storageKey, JSON.stringify({ recent: nextRecent, counts: nextCounts }));
    onSelect(emoji);
    onClose();
  };

  const frequent = useMemo(() => {
    const entries = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([e]) => e);
    return entries.length > 0 ? entries.slice(0, 8) : recent.slice(0, 8);
  }, [counts, recent]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return EMOJI_CATALOG.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.includes(q)) ||
          item.emoji === q
      );
    }
    if (activeTab === 'recent') {
      return recent.map((emoji) => ({
        emoji,
        label: emoji,
        keywords: [],
        category: 'reactions' as const,
      }));
    }
    if (activeTab === 'all') {
      return EMOJI_CATALOG;
    }
    return EMOJI_CATALOG.filter((item) => item.category === activeTab);
  }, [activeTab, query, recent]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title={`${title} (${EMOJI_CATALOG.length})`}>
      <View style={styles.container}>
        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search all emojis (smile, study, fire, coffee…)"
        />

        {!query.trim() && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            {TABS.map((tab) => (
              <Chip
                key={tab.id}
                label={tab.label}
                selected={activeTab === tab.id}
                onPress={() => setActiveTab(tab.id)}
              />
            ))}
          </ScrollView>
        )}

        <ScrollView style={styles.gridScroll} showsVerticalScrollIndicator={false}>
          {!query.trim() && activeTab === 'recent' && (
            <View style={styles.frequentSection}>
              <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>FREQUENTLY USED</Text>
              <View style={styles.grid}>
                {frequent.map((emoji) => (
                  <TouchableOpacity
                    key={`freq-${emoji}`}
                    onPress={() => handlePick(emoji)}
                    accessibilityRole="button"
                    accessibilityLabel={`Emoji ${emoji}`}
                    style={[styles.emojiCell, { backgroundColor: colors.surfaceSecondary }]}
                  >
                    <Text style={styles.emojiChar}>{emoji}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[styles.sectionLabel, { color: colors.textTertiary, marginTop: Spacing.xs }]}>RECENTLY USED</Text>
            </View>
          )}

          <View style={styles.grid}>
            {filteredItems.map((item, idx) => (
              <TouchableOpacity
                key={`${activeTab}-${idx}-${item.emoji}`}
                onPress={() => handlePick(item.emoji)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={[styles.emojiCell, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={styles.emojiChar}>{item.emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredItems.length === 0 && (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No matching emojis found.
            </Text>
          )}
        </ScrollView>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  tabsRow: { gap: Spacing.xs, paddingVertical: 2 },
  frequentSection: { gap: 6, marginBottom: 6 },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  gridScroll: { maxHeight: 280 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: Spacing.xs,
  },
  emojiCell: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiChar: { fontSize: 22 },
  emptyText: { fontSize: Typography.fontSize.sm, textAlign: 'center', paddingVertical: Spacing.md },
});
