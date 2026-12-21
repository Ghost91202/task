import {PlannerCalendar} from '../../components/planner/PlannerCalendar';
import { WorkScreen } from '../../components/adaptive/WorkScreen';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { LearnHub } from '../../components/learning/LearnHub';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function PlannerScreen() {
  const professional=useSettingsStore(s=>s.userPersona==='professional');
  const owner=useAuthStore(s=>s.user?.id??'guest_user');
  const {view}=useLocalSearchParams<{view?:string}>();
  if(view==='classic')return professional?<WorkScreen page="Plan" key={owner}/>:<StudyPlanner key={owner}/>;
  return <PlannerCalendar key={owner+String(professional)} professional={professional} owner={owner}/>;
}
function StudyPlanner() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const [filterOpen, setFilterOpen] = useState(false);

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
            Study Planner
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }} numberOfLines={1}>
            Time blocks, goals &amp; deadlines
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => setFilterOpen(true)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Filter and sort planner"
          >
            <Ionicons name="options-outline" size={20} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push('/planner/task-editor' as never)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Add task"
          >
            <Ionicons name="add" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <LearnHub
          initialSection="planner"
          hideSectionTabs
          externalFilterOpen={filterOpen}
          onCloseExternalFilter={() => setFilterOpen(false)}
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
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
