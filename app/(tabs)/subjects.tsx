import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { LearnHub } from '../../components/learning/LearnHub';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function LearnScreen() {
  const { section, opened } = useLocalSearchParams<{ section?: string; opened?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const targetSection =
    section === 'cards' || section === 'planner' || section === 'exams' || section === 'journal'
      ? section
      : 'cards';

  useFocusEffect(
    useCallback( () => {
      void loadSubjects( userId );
    }, [ loadSubjects, userId ] )
  );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.title, { color: colors.text } ]}>Learn</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Flashcards, exams, study journal & planner
            </Text>
          </View>
          <Button
            title="Subjects"
            variant="outline"
            size="sm"
            onPress={() => router.push( '/subjects/manage' as never )}
          />
        </View>

        <LearnHub
          key={opened || targetSection}
          initialSection={targetSection}
          userId={userId}
          subjects={subjects}
          onManageSubjects={() => router.push( '/subjects/manage' as never )}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  title: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.xs, marginTop: 2 },
} );
