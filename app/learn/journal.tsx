import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { LearnHub } from '../../components/learning/LearnHub';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function JournalScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const userId = user?.id || 'guest_user';

  useFocusEffect(
    useCallback(() => {
      void loadSubjects(userId);
    }, [loadSubjects, userId])
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/subjects'))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: Spacing.xs }}>
          <Text style={[styles.headerTitle, { color: colors.text, marginLeft: 0 }]} numberOfLines={1}>
            Journal
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }} numberOfLines={1}>
            Calm reflections &amp; study notes
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => router.push('/journal/editor' as never)}
          style={[styles.iconBtn, { backgroundColor: colors.accentLight, borderRadius: 22 }]}
          accessibilityRole="button"
          accessibilityLabel="Write note"
        >
          <Ionicons name="add" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <LearnHub
          initialSection="journal"
          hideSectionTabs
          userId={userId}
          subjects={subjects}
        />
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
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  headerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    marginLeft: Spacing.xs,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing['3xl'],
  },
});
