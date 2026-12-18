import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { useToastStore } from '../ui/Toast';
import { socialExtensionRepository } from '../../repositories/socialExtensionRepository';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import type { StudyStoryRecord } from '../../types/messaging';

export function StoriesStrip({
  refreshSignal = 0,
  hideCreateTile = false,
}: {
  refreshSignal?: number;
  hideCreateTile?: boolean;
}) {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const userId = user?.id ?? '';

  const [stories, setStories] = useState<StudyStoryRecord[]>([]);
  const [activeStory, setActiveStory] = useState<StudyStoryRecord | null>(null);
  const [viewNowMs, setViewNowMs] = useState(() => Date.now());

  const loadStories = useCallback(async (force = false) => {
    if (isGuest || !userId) return;
    try {
      const list = await socialExtensionRepository.listActiveStories(userId, force);
      setStories(list);
    } catch {
      // silent fallback
    }
  }, [isGuest, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadStories();
    }, [loadStories])
  );

  useEffect(() => {
    if (refreshSignal > 0) {
      const t = setTimeout(() => void loadStories(true), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [loadStories, refreshSignal]);

  if (isGuest || (hideCreateTile && stories.length === 0)) return null;

  const handleDelete = async (story: StudyStoryRecord) => {
    setActiveStory(null);
    try {
      await socialExtensionRepository.deleteStudyStory(userId, story.id);
      setStories((prev) => prev.filter((s) => s.id !== story.id));
      useToastStore.getState().show('Story removed.', 'info');
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to delete story.', 'error');
    }
  };

  const handleMuteAuthor = async (story: StudyStoryRecord) => {
    setActiveStory(null);
    try {
      await socialProfileRepository.muteUser(userId, story.user_id);
      setStories((prev) => prev.filter((s) => s.user_id !== story.user_id));
      useToastStore.getState().show('Muted stories from this user.', 'info');
    } catch {
      useToastStore.getState().show('Unable to mute user.', 'error');
    }
  };

  const handleReport = async (story: StudyStoryRecord) => {
    setActiveStory(null);
    await socialExtensionRepository.reportStory(userId, story.id, 'Reported study story from community');
    useToastStore.getState().show('Report submitted for moderation review.', 'info');
  };

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {!hideCreateTile && (
          <TouchableOpacity
            onPress={() => router.push('/community/story-editor' as never)}
            accessibilityRole="button"
            accessibilityLabel="Post 24h study update"
            style={[styles.storyTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
          >
            <View style={[styles.addCircle, { backgroundColor: colors.accentLight }]}>
              <Ionicons name="add" size={18} color={colors.accent} />
            </View>
            <Text style={[styles.nameLabel, { color: colors.text }]} numberOfLines={1}>
              Share update
            </Text>
          </TouchableOpacity>
        )}

        {stories.map((story) => {
          const authorName = story.author_display_name || (story.author_username ? `@${story.author_username}` : 'Student');
          return (
            <TouchableOpacity
              key={story.id}
              onPress={() => {
                setViewNowMs(Date.now());
                setActiveStory(story);
              }}
              accessibilityRole="button"
              accessibilityLabel={`View study story by ${authorName}`}
              style={[styles.storyTile, { backgroundColor: colors.surface, borderColor: colors.accent }]}
            >
              <Avatar name={authorName} uri={story.author_avatar_url} size={34} />
              <Text style={[styles.nameLabel, { color: colors.text }]} numberOfLines={1}>
                {story.user_id === userId ? 'Your update' : authorName}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <BottomSheet
        visible={Boolean(activeStory)}
        onClose={() => setActiveStory(null)}
        title={activeStory?.title || 'Study update'}
      >
        {activeStory && (
          <View style={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
            <Text style={[styles.storyMeta, { color: colors.accent }]}>
              {activeStory.category.toUpperCase()} · Expires in{' '}
              {Math.max(1, Math.round((Date.parse(activeStory.expires_at) - viewNowMs) / 3600000))}h
            </Text>
            {activeStory.caption ? (
              <Text style={[styles.storyCaption, { color: colors.text }]}>{activeStory.caption}</Text>
            ) : null}
            <Text style={[styles.storyAuthor, { color: colors.textSecondary }]}>
              By {activeStory.author_display_name || (activeStory.author_username ? `@${activeStory.author_username}` : 'Student')} ·{' '}
              {activeStory.visibility}
            </Text>

            <View style={styles.sheetActions}>
              {activeStory.user_id === userId ? (
                <Button title="Delete early" size="sm" variant="outline" onPress={() => void handleDelete(activeStory)} />
              ) : (
                <>
                  <Button title="Mute user" size="sm" variant="outline" onPress={() => void handleMuteAuthor(activeStory)} />
                  <Button title="Report" size="sm" variant="ghost" onPress={() => void handleReport(activeStory)} />
                </>
              )}
            </View>
          </View>
        )}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  strip: { gap: Spacing.xs, paddingVertical: 4 },
  storyTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    maxWidth: 165,
  },
  addCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameLabel: { fontSize: 12, fontWeight: '600', maxWidth: 100 },
  storyMeta: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  storyCaption: { fontSize: 15, lineHeight: 22 },
  storyAuthor: { fontSize: 12 },
  sheetActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
});
