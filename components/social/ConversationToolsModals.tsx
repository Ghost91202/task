import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ListRow } from '../ui/ListRow';
import { SearchInput } from '../ui/SearchInput';
import { SettingsRow } from '../ui/SettingsRow';
import { useToastStore } from '../ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import type {
  ChatAccentId,
  ChatMessage,
  ChatPollRecord,
  ChatSpacingMode,
  ChatWallpaperStyle,
  ConversationSearchFilter,
  MediaDownloadMode,
} from '../../types/messaging';

export const CHAT_ACCENTS: Record<ChatAccentId, string> = {
  sage: '#34D399',
  mint: '#5EEAD4',
  amber: '#F59E0B',
  ocean: '#38BDF8',
  lavender: '#A78BFA',
};

export function ConversationToolsModals({
  userId,
  conversationId,
  messages,
  pollOpen,
  onClosePoll,
  onPollCreated,
  searchOpen,
  onCloseSearch,
  resourcesOpen,
  onCloseResources,
  personalizeOpen,
  onClosePersonalize,
  onOpenResource,
}: {
  userId: string;
  conversationId: string;
  messages: ChatMessage[];
  pollOpen: boolean;
  onClosePoll: () => void;
  onPollCreated: (poll: ChatPollRecord) => Promise<void>;
  searchOpen: boolean;
  onCloseSearch: () => void;
  resourcesOpen: boolean;
  onCloseResources: () => void;
  personalizeOpen: boolean;
  onClosePersonalize: () => void;
  onOpenResource: (msg: ChatMessage) => void;
}) {
  const {
    colors,
    chatWallpaper,
    chatAccentId,
    chatSpacing,
    mediaDownloadMode,
    chatSoundEnabled,
    updateChatPersonalization,
  } = useSettingsStore();

  // Poll form state
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState(['Today at 7 PM', 'Tomorrow morning', 'Weekend session']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [creatingPoll, setCreatingPoll] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<ConversationSearchFilter>('all');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [searching, setSearching] = useState(false);

  const sharedResources = useMemo(
    () =>
      messages.filter(
        (m) =>
          !m.deleted_for_everyone_at &&
          [
            'image',
            'document',
            'voice',
            'study_plan',
            'flashcard_deck',
            'journal',
            'room_invite',
            'study_event',
            'task_share',
            'goal_share',
            'challenge',
          ].includes(m.message_type)
      ),
    [messages]
  );

  const runSearch = async (nextFilter: ConversationSearchFilter = searchFilter, nextQuery = searchQuery) => {
    setSearching(true);
    try {
      const rows = await socialExtensionRepository.searchConversationMessages(userId, conversationId, nextQuery, nextFilter);
      setSearchResults(rows);
    } finally {
      setSearching(false);
    }
  };

  const handleCreatePoll = async () => {
    const cleanOpts = optionsText.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOpts.length < 2) {
      useToastStore.getState().show('Enter a question and at least 2 options.', 'info');
      return;
    }
    setCreatingPoll(true);
    try {
      const poll = await socialExtensionRepository.createChatPoll(userId, {
        conversationId,
        question: question.trim(),
        options: cleanOpts,
        allowMultiple,
        isAnonymous,
        expiresInHours: 48,
      });
      await onPollCreated(poll);
      setQuestion('');
      onClosePoll();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to create poll.', 'error');
    } finally {
      setCreatingPoll(false);
    }
  };

  return (
    <>
      <BottomSheet visible={pollOpen} onClose={onClosePoll} title="Create study poll">
        <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder="Ask a question (e.g., What should we revise tonight?)"
            placeholderTextColor={colors.textTertiary}
            maxLength={180}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
          />
          {optionsText.map((opt, idx) => (
            <TextInput
              key={`opt-${idx}`}
              value={opt}
              onChangeText={(txt) =>
                setOptionsText((prev) => prev.map((v, i) => (i === idx ? txt : v)))
              }
              placeholder={`Option ${idx + 1}`}
              placeholderTextColor={colors.textTertiary}
              maxLength={80}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}
            />
          ))}
          {optionsText.length < 5 && (
            <TouchableOpacity
              onPress={() => setOptionsText((prev) => [...prev, ''])}
              style={styles.addOptBtn}
            >
              <Ionicons name="add-circle-outline" size={16} color={colors.accent} />
              <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '600' }}>Add option</Text>
            </TouchableOpacity>
          )}
          <SettingsRow
            title="Allow multiple choices"
            value={allowMultiple}
            onValueChange={setAllowMultiple}
          />
          <SettingsRow
            title="Anonymous voting"
            value={isAnonymous}
            onValueChange={setIsAnonymous}
          />
          <Button title="Send Poll" loading={creatingPoll} onPress={() => void handleCreatePoll()} />
        </View>
      </BottomSheet>

      <BottomSheet visible={searchOpen} onClose={onCloseSearch} title="Search in conversation">
        <View style={{ gap: Spacing.sm, maxHeight: 420 }}>
          <SearchInput
            value={searchQuery}
            onChangeText={(txt) => {
              setSearchQuery(txt);
              void runSearch(searchFilter, txt);
            }}
            placeholder="Search messages, files, links…"
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'images', label: 'Images' },
                { id: 'documents', label: 'Documents' },
                { id: 'links', label: 'Links' },
                { id: 'resources', label: 'Resources' },
                { id: 'invitations', label: 'Invites' },
                { id: 'voice', label: 'Voice' },
              ] as { id: ConversationSearchFilter; label: string }[]
            ).map((f) => (
              <Chip
                key={f.id}
                label={f.label}
                selected={searchFilter === f.id}
                onPress={() => {
                  setSearchFilter(f.id);
                  void runSearch(f.id, searchQuery);
                }}
              />
            ))}
          </ScrollView>
          <Button title={searching ? 'Searching…' : 'Search history'} size="sm" variant="outline" onPress={() => void runSearch()} />
          <ScrollView style={{ maxHeight: 230 }}>
            {searchResults.length === 0 ? (
              <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
                {searching ? 'Searching indexed conversation history…' : 'No matching messages found yet.'}
              </Text>
            ) : (
              searchResults.slice(0, 20).map((m) => (
                <ListRow
                  key={m.id}
                  title={m.content || m.attachment_name || m.message_type}
                  subtitle={new Date(m.created_at).toLocaleString()}
                  onPress={() => {
                    onCloseSearch();
                    onOpenResource(m);
                  }}
                />
              ))
            )}
          </ScrollView>
        </View>
      </BottomSheet>

      <BottomSheet visible={resourcesOpen} onClose={onCloseResources} title="Shared resources & media">
        <ScrollView style={{ maxHeight: 380 }}>
          {sharedResources.length === 0 ? (
            <Text style={[styles.emptyHint, { color: colors.textSecondary }]}>
              Shared study plans, flashcard decks, documents, images, and room invites will appear here.
            </Text>
          ) : (
            sharedResources.map((m) => (
              <ListRow
                key={`res-${m.id}`}
                icon={
                  m.message_type === 'image'
                    ? 'image-outline'
                    : m.message_type === 'voice'
                      ? 'mic-outline'
                      : m.message_type === 'study_event'
                        ? 'calendar-outline'
                        : 'document-text-outline'
                }
                title={m.attachment_name || m.content || m.message_type.replace('_', ' ')}
                subtitle={`${m.message_type.replace('_', ' ')} · ${new Date(m.created_at).toLocaleDateString()}`}
                onPress={() => {
                  onCloseResources();
                  onOpenResource(m);
                }}
              />
            ))
          )}
        </ScrollView>
      </BottomSheet>

      <BottomSheet visible={personalizeOpen} onClose={onClosePersonalize} title="Chat personalization">
        <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>WALLPAPER</Text>
          <View style={styles.filterRow}>
            {(
              [
                { id: 'default', label: 'Default' },
                { id: 'sage_flow', label: 'Sage Flow' },
                { id: 'midnight_grid', label: 'Midnight Tint' },
                { id: 'deep_moss', label: 'Deep Moss' },
                { id: 'quiet_paper', label: 'Quiet Surface' },
              ] as { id: ChatWallpaperStyle; label: string }[]
            ).map((w) => (
              <Chip
                key={w.id}
                label={w.label}
                selected={chatWallpaper === w.id}
                onPress={() => void updateChatPersonalization({ chatWallpaper: w.id }, userId)}
              />
            ))}
          </View>

          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>BUBBLE ACCENT</Text>
          <View style={styles.filterRow}>
            {(['sage', 'mint', 'amber', 'ocean', 'lavender'] as ChatAccentId[]).map((id) => (
              <Chip
                key={id}
                label={id.charAt(0).toUpperCase() + id.slice(1)}
                selected={chatAccentId === id}
                onPress={() => void updateChatPersonalization({ chatAccentId: id }, userId)}
              />
            ))}
          </View>

          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>MESSAGE SPACING</Text>
          <View style={styles.filterRow}>
            {(['comfortable', 'compact'] as ChatSpacingMode[]).map((mode) => (
              <Chip
                key={mode}
                label={mode === 'comfortable' ? 'Comfortable' : 'Compact'}
                selected={chatSpacing === mode}
                onPress={() => void updateChatPersonalization({ chatSpacing: mode }, userId)}
              />
            ))}
          </View>

          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>MEDIA DOWNLOAD</Text>
          <View style={styles.filterRow}>
            {(
              [
                { id: 'wifi_only', label: 'Wi-Fi Only' },
                { id: 'always', label: 'Always' },
                { id: 'ask', label: 'Tap to Download' },
              ] as { id: MediaDownloadMode; label: string }[]
            ).map((d) => (
              <Chip
                key={d.id}
                label={d.label}
                selected={mediaDownloadMode === d.id}
                onPress={() => void updateChatPersonalization({ mediaDownloadMode: d.id }, userId)}
              />
            ))}
          </View>

          <SettingsRow
            title="In-chat sound cues"
            value={chatSoundEnabled}
            onValueChange={(val) => void updateChatPersonalization({ chatSoundEnabled: val }, userId)}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  addOptBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  emptyHint: { textAlign: 'center', fontSize: 13, paddingVertical: 18 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginTop: 4 },
});
