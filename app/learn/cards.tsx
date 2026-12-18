import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { LearnHub } from '../../components/learning/LearnHub';
import { FlashcardStack } from '../../components/learning/FlashcardStack';
import { learningRepository } from '../../repositories/learningRepository';
import type { SM2Rating } from '../../utils/spacedRepetition';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Flashcard } from '../../types';

export default function FlashcardsScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();
  const [ cardFormOpen, setCardFormOpen ] = useState( false );
  const [ stackOpen, setStackOpen ] = useState( false );
  const [ dueCards, setDueCards ] = useState<Flashcard[]>( [] );

  const userId = user?.id || 'guest_user';

  const loadDueCards = useCallback( async () => {
    try {
      const all = await learningRepository.getFlashcards( userId );
      const now = Date.now();
      const due = all.filter( ( c ) => new Date( c.due_at ).getTime() <= now );
      setDueCards( due.length > 0 ? due : all );
    } catch { }
  }, [ userId ] );

  useFocusEffect(
    useCallback( () => {
      void loadSubjects( userId );
      void loadDueCards();
    }, [ loadDueCards, loadSubjects, userId ] )
  );

  const handleRateCard = async ( card: Flashcard, rating: SM2Rating ) => {
    try {
      await learningRepository.reviewFlashcardWithRating( userId, card.id, rating );
    } catch { }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top' ]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => ( router.canGoBack() ? router.back() : router.replace( '/(tabs)/subjects' ) )}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.headerTitle, { color: colors.text } ]} numberOfLines={1}>
          Flashcards
        </Text>
        <TouchableOpacity
          onPress={() => setCardFormOpen( true )}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Create flashcard"
        >
          <Ionicons name="add" size={24} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {stackOpen ? (
          <FlashcardStack
            cards={dueCards}
            onRate={handleRateCard}
            onClose={() => {
              setStackOpen( false );
              void loadDueCards();
            }}
          />
        ) : (
          <LearnHub
            initialSection="cards"
            hideSectionTabs
            externalCardFormOpen={cardFormOpen}
            onCloseExternalCardForm={() => setCardFormOpen( false )}
            onStartCardReview={( cards ) => {
              setDueCards( cards );
              setStackOpen( true );
            }}
            userId={userId}
            subjects={subjects}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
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
    paddingBottom: Spacing[ '3xl' ],
  },
} );
