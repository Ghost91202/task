import React, { useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { subjectRepository } from '../../repositories/subjectRepository';
import { getVocabulary } from '../../utils/roleIntelligence';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Subject } from '../../types';

const QUICK_SUBJECT_COLORS = ['#7864E8', '#8AC6A0', '#F1BD91', '#4C9BE8', '#F0B6D5', '#E9B96E'];

interface SubjectSelectorSheetProps {
  visible: boolean;
  onClose: () => void;
  subjects: (Pick<Subject,'name'|'id'|'color'> & {icon?:string|null})[];
  createProject?: (name:string,color:string)=>Promise<string>;
  selectedSubjectId: string | null;
  onSelect: ( subjectId: string | null ) => void;
  allowNone?: boolean;
  userId?: string;
}

export const SubjectSelectorSheet: React.FC<SubjectSelectorSheetProps> = ( {
  visible,
  onClose,
  subjects,
  selectedSubjectId,
  onSelect,
  createProject,
  allowNone = true,
  userId,
} ) => {
  const { colors, jobRole } = useSettingsStore();
  const isPro = !!createProject;
  const vocab = getVocabulary( isPro ? 'professional' : 'student', jobRole );
  const entityLower = vocab.entitySingular.toLowerCase();
  const authUserId = useAuthStore( ( s ) => s.user?.id );
  const loadSubjects = useSubjectStore( ( s ) => s.loadSubjects );
  const effectiveUserId = userId || authUserId || 'guest_user';

  const [ creating, setCreating ] = useState( false );
  const [ name, setName ] = useState( '' );
  const [ color, setColor ] = useState( QUICK_SUBJECT_COLORS[ 0 ] );
  const [ busy, setBusy ] = useState( false );
  const [ error, setError ] = useState( '' );

  const handleCreate = async () => {
    const trimmed = name.trim();
    if ( !trimmed ) {
      setError( `Enter a ${ entityLower } name.` );
      return;
    }
    const existing = subjects.find(
      ( s ) => s.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if ( existing ) {
      onSelect( existing.id );
      setCreating( false );
      setName( '' );
      setError( '' );
      onClose();
      return;
    }
    setBusy( true );
    setError( '' );
    try {
      if (createProject) {
        onSelect(await createProject(trimmed,color));
        setCreating(false);
        setName('');
        onClose();
        return;
      }
      const created = await subjectRepository.create( effectiveUserId, {
        name: trimmed,
        color,
        icon: '📚',
      } );
      await loadSubjects( effectiveUserId );
      onSelect( created.id );
      setCreating( false );
      setName( '' );
      onClose();
    } catch ( err ) {
      setError( err instanceof Error ? err.message : `Could not create ${ entityLower }.` );
    } finally {
      setBusy( false );
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        setCreating( false );
        setError( '' );
        onClose();
      }}
      title={creating ? `Create ${ vocab.entitySingular }` : vocab.selectEntity}
      subtitle={creating ? 'Saved locally and synced automatically.' : `Associate this session with a ${ entityLower }.`}
    >
      {creating ? (
        <View style={styles.createBox}>
          <TextInput
            autoFocus
            value={name}
            onChangeText={( t ) => {
              setName( t );
              if ( error ) setError( '' );
            }}
            placeholder={isPro ? 'e.g. Mobile App v2' : 'e.g. Organic Chemistry'}
            placeholderTextColor={colors.textTertiary}
            maxLength={48}
            accessibilityLabel={`New ${ entityLower } name`}
            style={[
              styles.input,
              {
                color: colors.text,
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          />
          <View style={styles.colorRow}>
            {QUICK_SUBJECT_COLORS.map( ( c ) => (
              <TouchableOpacity
                key={c}
                onPress={() => setColor( c )}
                accessibilityRole="button"
                accessibilityLabel={`Choose color ${ c }`}
                style={[
                  styles.colorSwatch,
                  {
                    backgroundColor: c,
                    borderColor: color === c ? colors.text : 'transparent',
                  },
                ]}
              />
            ) )}
          </View>
          {error ? <Text style={[ styles.errorText, { color: colors.danger } ]}>{error}</Text> : null}
          <View style={styles.createActions}>
            <Button
              size="sm"
              variant="outline"
              title="Cancel"
              onPress={() => {
                setCreating( false );
                setError( '' );
              }}
              style={{ flex: 1 }}
            />
            <Button
              size="sm"
              title="Create & Select"
              loading={busy}
              onPress={() => void handleCreate()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.list}>
          <TouchableOpacity
            onPress={() => {
              setCreating( true );
              setError( '' );
            }}
            accessibilityRole="button"
            accessibilityLabel={`Create new ${ entityLower }`}
            style={[
              styles.row,
              {
                backgroundColor: colors.accentLight,
                borderColor: colors.accent,
                borderStyle: 'dashed',
              },
            ]}
          >
            <Ionicons name="add-circle-outline" size={20} color={colors.accent} />
            <Text style={[ styles.name, { color: colors.accent } ]}>{`+ Create ${ entityLower }`}</Text>
          </TouchableOpacity>

          {allowNone && (
            <TouchableOpacity
              onPress={() => {
                onSelect( null );
                onClose();
              }}
              accessibilityRole="button"
              style={[
                styles.row,
                {
                  backgroundColor: selectedSubjectId === null ? colors.accentLight : colors.surfaceSecondary,
                  borderColor: selectedSubjectId === null ? colors.accent : colors.border,
                },
              ]}
            >
              <Ionicons name="albums-outline" size={18} color={colors.textSecondary} />
              <Text style={[ styles.name, { color: colors.text } ]}>{`General / No ${ vocab.entitySingular }`}</Text>
              {selectedSubjectId === null && <Ionicons name="checkmark" size={18} color={colors.accent} />}
            </TouchableOpacity>
          )}

          {subjects.map( ( sub ) => {
            const selected = sub.id === selectedSubjectId;
            return (
              <TouchableOpacity
                key={sub.id}
                onPress={() => {
                  onSelect( sub.id );
                  onClose();
                }}
                accessibilityRole="button"
                style={[
                  styles.row,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}
              >
                <View style={[ styles.dot, { backgroundColor: sub.color } ]} />
                <Text style={styles.icon}>{isPro ? '💼' : ( sub.icon || '📚' )}</Text>
                <Text style={[ styles.name, { color: colors.text } ]} numberOfLines={1}>{sub.name}</Text>
                {selected && <Ionicons name="checkmark" size={18} color={colors.accent} />}
              </TouchableOpacity>
            );
          } )}
        </View>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  list: { gap: Spacing.xs, paddingBottom: Spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  icon: { fontSize: 16 },
  name: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  createBox: { gap: Spacing.md, paddingBottom: Spacing.xl },
  input: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    minHeight: TouchTarget.minimum,
    fontSize: Typography.fontSize.sm,
  },
  colorRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  colorSwatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
  createActions: { flexDirection: 'row', gap: Spacing.sm },
  errorText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
} );
