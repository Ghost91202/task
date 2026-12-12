import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import {
  clearRecentSearches,
  getRecentSearches,
  saveRecentSearch,
  searchAllContent,
  type SearchCategory,
  type SearchHit,
} from '../../repositories/searchRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ExpandableGlobalSearchProps {
  defaultCategory?: SearchCategory;
  placeholder?: string;
}

const SUGGESTED = [ 'pomodoro', 'exam', 'calculus', 'journal' ];

const CATEGORIES: { id: SearchCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'users', label: 'Users' },
  { id: 'posts', label: 'Posts' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'groups', label: 'Groups' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'subjects', label: 'Subjects' },
  { id: 'exams', label: 'Exams' },
  { id: 'journals', label: 'Journals' },
];

export const ExpandableGlobalSearch: React.FC<ExpandableGlobalSearchProps> = ( {
  defaultCategory = 'all',
  placeholder = 'Search users, posts, rooms, tasks…',
} ) => {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const userId = user?.id || 'guest_user';
  const isReduced = reducedMotion || systemReducedMotion;

  const [ open, setOpen ] = useState( false );
  const [ query, setQuery ] = useState( '' );
  const [ category, setCategory ] = useState<SearchCategory>( defaultCategory );
  const [ recent, setRecent ] = useState<string[]>( [] );
  const [ loading, setLoading ] = useState( false );
  const [ error, setError ] = useState<string | null>( null );
  const [ personalHits, setPersonalHits ] = useState<SearchHit[]>( [] );
  const [ publicHits, setPublicHits ] = useState<SearchHit[]>( [] );

  const inputRef = useRef<React.ComponentRef<typeof TextInput>>( null );
  const requestTicket = useRef( 0 );

  const openSearch = () => {
    setOpen( true );
    void getRecentSearches( userId ).then( setRecent );
    setTimeout( () => {
      inputRef.current?.focus();
    }, 60 );
  };

  const closeSearch = () => {
    Keyboard.dismiss();
    setOpen( false );
    setError( null );
  };

  const handleQueryChange = ( txt: string ) => {
    setQuery( txt );
    if ( txt.trim().length < 2 ) {
      setPersonalHits( [] );
      setPublicHits( [] );
      setLoading( false );
      setError( null );
    } else {
      setLoading( true );
      setError( null );
    }
  };

  useEffect( () => {
    if ( !open ) return;
    const trimmed = query.trim();
    if ( trimmed.length < 2 ) return;

    const ticket = ++requestTicket.current;

    const timer = setTimeout( () => {
      void searchAllContent( { userId, query: trimmed, category, isGuest } )
        .then( ( res ) => {
          if ( requestTicket.current !== ticket ) return;
          setPersonalHits( res.personal );
          setPublicHits( res.publicItems );
        } )
        .catch( () => {
          if ( requestTicket.current !== ticket ) return;
          setError( 'Search could not complete. Try again.' );
        } )
        .finally( () => {
          if ( requestTicket.current === ticket ) setLoading( false );
        } );
    }, 260 );

    return () => clearTimeout( timer );
  }, [ category, isGuest, open, query, userId ] );

  const handleSelectHit = async ( hit: SearchHit ) => {
    await saveRecentSearch( userId, query ).then( setRecent );
    closeSearch();
    router.push( hit.route as never );
  };

  return (
    <>
      <TouchableOpacity
        onPress={openSearch}
        accessibilityRole="button"
        accessibilityLabel="Search 7ask"
        style={[
          styles.iconTrigger,
          { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
        ]}
      >
        <Ionicons name="search" size={20} color={colors.text} />
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent={false}
        animationType={isReduced ? 'none' : 'fade'}
        onRequestClose={closeSearch}
      >
        <SafeAreaView style={[ styles.modalContainer, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
          <Animated.View
            entering={isReduced ? undefined : FadeInRight.duration( 220 )}
            style={[
              styles.searchHeader,
              { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface },
            ]}
          >
            <View style={[ styles.inputWrap, { backgroundColor: colors.surfaceSecondary, borderColor: colors.accent } ]}>
              <Ionicons name="search" size={18} color={colors.accent} />
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={handleQueryChange}
                placeholder={placeholder}
                placeholderTextColor={colors.textTertiary}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                onSubmitEditing={() => {
                  if ( query.trim().length >= 2 ) {
                    void saveRecentSearch( userId, query ).then( setRecent );
                  }
                }}
                style={[ styles.textInput, { color: colors.text } ]}
              />
              {query.length > 0 && (
                <TouchableOpacity onPress={() => handleQueryChange( '' )} accessibilityLabel="Clear query" style={styles.clearBtn}>
                  <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity onPress={closeSearch} accessibilityRole="button" style={styles.cancelBtn}>
              <Text style={[ styles.cancelText, { color: colors.accent } ]}>Cancel</Text>
            </TouchableOpacity>
          </Animated.View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.catBar}
            contentContainerStyle={styles.catRow}
            keyboardShouldPersistTaps="handled"
          >
            {CATEGORIES.map( ( c ) => (
              <Chip
                key={c.id}
                label={c.label}
                selected={category === c.id}
                onPress={() => setCategory( c.id )}
              />
            ) )}
          </ScrollView>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.resultsScroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          >
            {query.trim().length < 2 ? (
              <View style={styles.section}>
                {recent.length > 0 && (
                  <>
                    <View style={styles.sectionRow}>
                      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>RECENT SEARCHES</Text>
                      <TouchableOpacity onPress={() => void clearRecentSearches( userId ).then( () => setRecent( [] ) )}>
                        <Text style={[ styles.clearHistory, { color: colors.accent } ]}>Clear</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.chipWrap}>
                      {recent.map( ( item ) => (
                        <Chip key={item} label={item} onPress={() => handleQueryChange( item )} />
                      ) )}
                    </View>
                  </>
                )}

                <Text style={[ styles.sectionLabel, { color: colors.textSecondary, marginTop: Spacing.md } ]}>
                  SUGGESTED
                </Text>
                <View style={styles.chipWrap}>
                  {SUGGESTED.map( ( item ) => (
                    <Chip key={item} label={item} onPress={() => handleQueryChange( item )} />
                  ) )}
                </View>
              </View>
            ) : loading ? (
              <View style={styles.centered}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[ styles.muted, { color: colors.textSecondary } ]}>Searching 7ask…</Text>
              </View>
            ) : error ? (
              <View style={styles.centered}>
                <Text style={[ styles.muted, { color: colors.danger } ]}>{error}</Text>
              </View>
            ) : personalHits.length === 0 && publicHits.length === 0 ? (
              <View style={styles.centered}>
                <Ionicons name="search-outline" size={32} color={colors.textTertiary} />
                <Text style={[ styles.emptyTitle, { color: colors.text } ]}>No matching results</Text>
                <Text style={[ styles.muted, { color: colors.textSecondary } ]}>
                  Try another keyword or switch category filter.
                </Text>
              </View>
            ) : (
              <>
                {publicHits.length > 0 && (
                  <View style={styles.section}>
                    <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
                      COMMUNITY & PUBLIC ({publicHits.length})
                    </Text>
                    {publicHits.map( ( hit ) => (
                      <TouchableOpacity
                        key={hit.id}
                        onPress={() => void handleSelectHit( hit )}
                        style={[ styles.hitRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
                      >
                        <View style={styles.hitCopy}>
                          <Text style={[ styles.hitTitle, { color: colors.text } ]} numberOfLines={1}>
                            {hit.title}
                          </Text>
                          <Text style={[ styles.hitSub, { color: colors.textSecondary } ]} numberOfLines={1}>
                            {hit.subtitle}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                      </TouchableOpacity>
                    ) )}
                  </View>
                )}

                {personalHits.length > 0 && (
                  <View style={styles.section}>
                    <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
                      YOUR STUDY DATA ({personalHits.length})
                    </Text>
                    {personalHits.map( ( hit ) => (
                      <TouchableOpacity
                        key={hit.id}
                        onPress={() => void handleSelectHit( hit )}
                        style={[ styles.hitRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
                      >
                        <View style={styles.hitCopy}>
                          <Text style={[ styles.hitTitle, { color: colors.text } ]} numberOfLines={1}>
                            {hit.title}
                          </Text>
                          <Text style={[ styles.hitSub, { color: colors.textSecondary } ]} numberOfLines={1}>
                            {hit.subtitle}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                      </TouchableOpacity>
                    ) )}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create( {
  iconTrigger: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalContainer: { flex: 1 },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.sm,
    minHeight: 44,
  },
  textInput: {
    flex: 1,
    fontSize: Typography.fontSize.sm,
    minHeight: 40,
    ...( Platform.OS === 'web' ? ( { outlineStyle: 'none' } as Record<string, unknown> ) : {} ),
  },
  clearBtn: { padding: 4 },
  cancelBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  cancelText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  catBar: { maxHeight: 52, flexGrow: 0 },
  catRow: {
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.xs,
    gap: Spacing.xs,
    alignItems: 'center',
  },
  resultsScroll: {
    padding: Spacing.base,
    gap: Spacing.lg,
    paddingBottom: Spacing[ '4xl' ],
  },
  section: { gap: Spacing.xs },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  clearHistory: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 4 },
  centered: { alignItems: 'center', paddingVertical: Spacing[ '3xl' ], gap: Spacing.sm },
  emptyTitle: { fontSize: Typography.fontSize.base, fontWeight: '700' },
  muted: { fontSize: Typography.fontSize.xs, textAlign: 'center' },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    minHeight: 52,
  },
  hitCopy: { flex: 1 },
  hitTitle: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  hitSub: { fontSize: Typography.fontSize.xs, marginTop: 2 },
} );
