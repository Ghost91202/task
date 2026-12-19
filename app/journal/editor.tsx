import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { JournalSharing } from '../../components/journal/JournalSharing';
import { Chip } from '../../components/ui/Chip';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { SubjectSelectorSheet } from '../../components/ui/SubjectSelectorSheet';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { learningRepository } from '../../repositories/learningRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { JournalMood, LearningNote } from '../../types';

const MOODS: { id: JournalMood; label: string; emoji: string }[] = [
  { id: 'focused', label: 'Focused', emoji: '🎯' },
  { id: 'productive', label: 'Productive', emoji: '⚡' },
  { id: 'calm', label: 'Calm', emoji: '🌿' },
  { id: 'tired', label: 'Tired', emoji: '😴' },
  { id: 'stressed', label: 'Stressed', emoji: '🌀' },
];

const SNIPPETS = [
  { label: 'H1', prefix: '# ' },
  { label: 'H2', prefix: '## ' },
  { label: 'List', prefix: '- ' },
  { label: 'Check', prefix: '- [ ] ' },
  { label: 'Quote', prefix: '> ' },
];

const REFLECTION_PROMPTS = [
  { label: 'What I learned', block: '## What I learned today\n' },
  { label: 'Went well', block: '## What went well\n' },
  { label: 'Distractions', block: '## What distracted me\n' },
  { label: 'Tomorrow', block: '## Improve tomorrow\n- [ ] ' },
];

export default function JournalEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { subjects, loadSubjects } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const draftKey = `journal_draft:${ userId }:${ id || 'new' }`;

  const [ loadedNote, setLoadedNote ] = useState<LearningNote | null>( null );
  const [ title, setTitle ] = useState( '' );
  const [ content, setContent ] = useState( '' );
  const [ subjectId, setSubjectId ] = useState<string | null>( null );
  const [ mood, setMood ] = useState<JournalMood>( 'focused' );
  const [ tagsInput, setTagsInput ] = useState( '' );
  const [ subjectPickerOpen, setSubjectPickerOpen ] = useState( false );
  const [ titleError, setTitleError ] = useState<string | null>( null );
  const [ saving, setSaving ] = useState( false );
  const [ draftRestored, setDraftRestored ] = useState( false );

  useEffect( () => {
    void loadSubjects( userId );
    let active = true;
    ( async () => {
      if ( id ) {
        const list = await learningRepository.getNotes( userId );
        if ( !active ) return;
        const found = list.find( ( n ) => n.id === id );
        if ( found ) {
          setLoadedNote( found );
          setTitle( found.title );
          setContent( found.content );
          setSubjectId( found.subject_id );
          setMood( found.mood ?? 'focused' );
          setTagsInput( ( found.tags ?? [] ).join( ', ' ) );
        }
      }
      try {
        const rawDraft = await AsyncStorage.getItem( draftKey );
        if ( active && rawDraft ) {
          const parsed = JSON.parse( rawDraft ) as {
            title?: string;
            content?: string;
            mood?: JournalMood;
            tagsInput?: string;
            subjectId?: string | null;
          };
          if ( parsed.title || parsed.content ) {
            setTitle( parsed.title ?? '' );
            setContent( parsed.content ?? '' );
            if ( parsed.mood ) setMood( parsed.mood );
            if ( parsed.tagsInput ) setTagsInput( parsed.tagsInput );
            if (parsed.subjectId !== undefined) setSubjectId(parsed.subjectId);
            setDraftRestored( true );
          }
        }
      } catch { }
    } )();
    return () => {
      active = false;
    };
  }, [ draftKey, id, loadSubjects, userId ] );

  // Draft autosave while editing
  useEffect( () => {
    if ( !title.trim() && !content.trim() ) return;
    const timer = setTimeout( () => {
      void AsyncStorage.setItem(
        draftKey,
        JSON.stringify( { title, content, mood, tagsInput, subjectId } )
      ).catch( () => {} );
    }, 450 );
    return () => clearTimeout( timer );
  }, [ content, draftKey, mood, tagsInput, title, subjectId ] );

  const selectedSubject = useMemo(
    () => subjects.find( ( s ) => s.id === subjectId ) ?? null,
    [ subjects, subjectId ]
  );

  const insertSnippet = ( prefix: string ) => {
    setContent( ( prev ) => ( prev.trim().length === 0 ? prefix : `${ prev.replace( /\n*$/, '' ) }\n${ prefix }` ) );
  };

  const handleSave = async () => {
    if (id && !loadedNote) return;
    if ( !title.trim() ) {
      setTitleError( 'Give your journal entry a short title.' );
      return;
    }
    setTitleError( null );
    setSaving( true );
    try {
      const parsedTags = tagsInput
        .split( ',' )
        .map( ( t ) => t.trim() )
        .filter( Boolean );
      await learningRepository.saveNote( userId, {
        id: loadedNote?.id,
        title: title.trim(),
        content: content.trim(),
        subjectId,
        mood,
        tags: parsedTags,
      } );
      useToastStore.getState().show(
        loadedNote ? 'Journal entry updated.' : 'Journal entry saved privately.',
        'success'
      );
      await AsyncStorage.removeItem( draftKey ).catch( () => {} );
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save journal entry.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  const dirty = loadedNote
    ? title.trim() !== loadedNote.title || content.trim() !== loadedNote.content
    : title.trim().length > 0 || content.trim().length > 0;

  return (
    <FullScreenEditor
      title={loadedNote ? 'Edit note' : 'Write note'}
      subtitle="🔒 Private by default · draft autosaves automatically"
      primaryLabel="Save"
      onBack={() => router.back()}
      onPrimaryAction={handleSave}
      hasUnsavedChanges={dirty}
      saving={saving}
    >
      {draftRestored && (
        <View style={[ styles.draftBanner, { backgroundColor: colors.accentLight, borderColor: colors.border } ]}>
          <Ionicons name="document-outline" size={16} color={colors.accent} />
          <Text style={[ styles.draftText, { color: colors.text } ]}>Restored your local unsaved draft.</Text>
        </View>
      )}

      <TextInputField
        label="Title"
        value={title}
        onChangeText={( txt ) => {
          setTitle( txt );
          if ( titleError ) setTitleError( null );
        }}
        placeholder="e.g. Graphs BFS vs Dijkstra Takeaways"
        errorText={titleError ?? undefined}
        maxLength={140}
      />

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>MOOD</Text>
        <View style={styles.moodWrap}>
          {MOODS.map( ( m ) => (
            <Chip
              key={m.id}
              label={`${ m.emoji } ${ m.label }`}
              selected={mood === m.id}
              onPress={() => setMood( m.id )}
            />
          ) )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>SUBJECT</Text>
        <TouchableOpacity
          onPress={() => setSubjectPickerOpen( true )}
          accessibilityRole="button"
          style={[ styles.selectorBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
        >
          <Text style={[ styles.selectorText, { color: colors.text } ]}>
            {selectedSubject ? `${ selectedSubject.icon || '📚' } ${ selectedSubject.name }` : 'General / Unassigned'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>GUIDED REFLECTION PROMPTS</Text>
        <View style={styles.toolbarRow}>
          {REFLECTION_PROMPTS.map( ( p ) => (
            <TouchableOpacity
              key={p.label}
              onPress={() => insertSnippet( p.block )}
              accessibilityRole="button"
              accessibilityLabel={`Insert ${ p.label } reflection prompt`}
              style={[ styles.formatBtn, { backgroundColor: colors.accentLight, borderColor: colors.borderSubtle } ]}
            >
              <Text style={[ styles.formatBtnText, { color: colors.accent } ]}>+ {p.label}</Text>
            </TouchableOpacity>
          ) )}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.toolbarHeader}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>WRITING &amp; FORMATTING</Text>
          <Text style={[ styles.charCount, { color: colors.textTertiary } ]}>
            {content.trim() ? `${ content.trim().split( /\s+/ ).length } words · ~${ Math.max( 1, Math.ceil( content.trim().split( /\s+/ ).length / 200 ) ) }m read` : '0 words'}
          </Text>
        </View>
        <View style={styles.toolbarRow}>
          {SNIPPETS.map( ( s ) => (
            <TouchableOpacity
              key={s.label}
              onPress={() => insertSnippet( s.prefix )}
              accessibilityRole="button"
              accessibilityLabel={`Insert ${ s.label }`}
              style={[ styles.formatBtn, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
            >
              <Text style={[ styles.formatBtnText, { color: colors.text } ]}>{s.label}</Text>
            </TouchableOpacity>
          ) )}
        </View>
        <TextInputField
          value={content}
          onChangeText={setContent}
          placeholder="Write freely — key concepts, blockers, breakthroughs, or tomorrow's plan…"
          multiline
          style={styles.bodyTextarea}
          maxLength={30000}
        />
      </View>

      <TextInputField
        label="Tags (comma-separated)"
        value={tagsInput}
        onChangeText={setTagsInput}
        placeholder="e.g. algorithms, revision, lecture-4"
      />

      {loadedNote && user && <JournalSharing note={loadedNote} dirty={dirty} />}

      <SubjectSelectorSheet
        visible={subjectPickerOpen}
        onClose={() => setSubjectPickerOpen( false )}
        subjects={subjects}
        selectedSubjectId={subjectId}
        onSelect={setSubjectId}
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  draftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  draftText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  section: { gap: 6 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  moodWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  selectorText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  toolbarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  charCount: { fontSize: Typography.fontSize.xs },
  toolbarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  formatBtn: {
    minWidth: 48,
    minHeight: 38,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatBtnText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  bodyTextarea: { minHeight: 220 },
} );
