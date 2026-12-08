import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { DurationPickerField } from '../../components/ui/DurationPickerField';
import { FullScreenEditor } from '../../components/ui/FullScreenEditor';
import { TextInputField } from '../../components/ui/TextInput';
import { useToastStore } from '../../components/ui/Toast';
import { SUBJECT_COLORS } from '../../constants/focusModes';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const EMOJI_OPTIONS = [ '📚', '💻', '📐', '🔬', '🎨', '📝', '🌍', '💼', '⚡', '🧠' ];

export default function SubjectEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { allSubjects, createSubject, updateSubject } = useSubjectStore();

  const userId = user?.id || 'guest_user';
  const existing = useMemo(
    () => ( id ? allSubjects.find( ( s ) => s.id === id ) ?? null : null ),
    [ allSubjects, id ]
  );

  const [ name, setName ] = useState( existing?.name ?? '' );
  const [ description, setDescription ] = useState( existing?.description ?? '' );
  const [ icon, setIcon ] = useState( existing?.icon || '📚' );
  const [ color, setColor ] = useState( existing?.color || SUBJECT_COLORS[ 0 ] );
  const [ goalMinutes, setGoalMinutes ] = useState( existing?.goal_minutes_per_week || 300 );
  const [ nameError, setNameError ] = useState<string | null>( null );
  const [ saving, setSaving ] = useState( false );

  const dirty = existing
    ? name.trim() !== existing.name ||
      description.trim() !== ( existing.description ?? '' ) ||
      icon !== ( existing.icon || '📚' ) ||
      color !== existing.color ||
      goalMinutes !== existing.goal_minutes_per_week
    : name.trim().length > 0 || description.trim().length > 0;

  const handleSave = async () => {
    const trimmed = name.trim();
    if ( trimmed.length < 2 ) {
      setNameError( 'Enter a subject name (at least 2 characters).' );
      return;
    }
    setNameError( null );
    setSaving( true );
    try {
      if ( existing ) {
        await updateSubject( userId, existing.id, {
          name: trimmed,
          description: description.trim() || null,
          icon,
          color,
          goal_minutes_per_week: goalMinutes,
        } );
        useToastStore.getState().show( `Updated "${ trimmed }".`, 'success' );
      } else {
        await createSubject( userId, {
          name: trimmed,
          description: description.trim() || null,
          icon,
          color,
          goal_minutes_per_week: goalMinutes,
        } );
        useToastStore.getState().show( `Created "${ trimmed }".`, 'success' );
      }
      router.back();
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Unable to save subject.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  return (
    <FullScreenEditor
      title={existing ? 'Edit Subject' : 'New Subject'}
      subtitle="Customize icon, color, description, and weekly goal"
      primaryLabel={existing ? 'Save' : 'Create'}
      onBack={() => router.back()}
      onPrimaryAction={handleSave}
      hasUnsavedChanges={dirty}
      saving={saving}
    >
      <TextInputField
        label="Subject Name"
        value={name}
        onChangeText={( txt ) => {
          setName( txt );
          if ( nameError ) setNameError( null );
        }}
        placeholder="e.g. Data Structures & Algorithms"
        errorText={nameError ?? undefined}
        maxLength={80}
      />

      <TextInputField
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Syllabus scope, exam board, or study focus…"
        multiline
        maxLength={300}
      />

      <View style={styles.section}>
        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>SUBJECT ICON</Text>
        <View style={styles.iconGrid}>
          {EMOJI_OPTIONS.map( ( emoji ) => {
            const selected = icon === emoji;
            return (
              <TouchableOpacity
                key={emoji}
                onPress={() => setIcon( emoji )}
                accessibilityRole="button"
                accessibilityLabel={`Select icon ${ emoji }`}
                accessibilityState={{ selected }}
                style={[
                  styles.iconChip,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : colors.border,
                    borderWidth: selected ? 2 : 1,
                  },
                ]}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </TouchableOpacity>
            );
          } )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>SUBJECT COLOR</Text>
        <View style={styles.colorGrid}>
          {SUBJECT_COLORS.map( ( swatch ) => {
            const selected = color === swatch;
            return (
              <TouchableOpacity
                key={swatch}
                onPress={() => setColor( swatch )}
                accessibilityRole="button"
                accessibilityLabel={`Select color ${ swatch }`}
                accessibilityState={{ selected }}
                style={[
                  styles.colorDot,
                  {
                    backgroundColor: swatch,
                    borderColor: selected ? colors.text : 'transparent',
                    borderWidth: selected ? 3 : 0,
                  },
                ]}
              >
                {selected && <Ionicons name="checkmark" size={18} color="#FFFFFF" />}
              </TouchableOpacity>
            );
          } )}
        </View>
      </View>

      <DurationPickerField
        label="Weekly Focus Target"
        minutes={goalMinutes}
        onChange={setGoalMinutes}
        presets={[ 120, 180, 300, 480, 600 ]}
        step={30}
        min={30}
        max={3000}
        unit="hours"
      />

      <Button
        title={existing ? 'Save Changes' : 'Create Subject'}
        onPress={() => void handleSave()}
        loading={saving}
        style={{ width: '100%', marginTop: Spacing.sm }}
      />
    </FullScreenEditor>
  );
}

const styles = StyleSheet.create( {
  section: { gap: 8 },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  iconChip: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: { fontSize: 22 },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  colorDot: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
