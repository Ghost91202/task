import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { BottomSheet } from './BottomSheet';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Subject } from '../../types';

interface SubjectSelectorSheetProps {
  visible: boolean;
  onClose: () => void;
  subjects: Subject[];
  selectedSubjectId: string | null;
  onSelect: ( subjectId: string | null ) => void;
  allowNone?: boolean;
}

export const SubjectSelectorSheet: React.FC<SubjectSelectorSheetProps> = ( {
  visible,
  onClose,
  subjects,
  selectedSubjectId,
  onSelect,
  allowNone = true,
} ) => {
  const { colors } = useSettingsStore();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Select Subject"
      subtitle="Associate this item with a study subject."
    >
      <View style={styles.list}>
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
            <Text style={[ styles.name, { color: colors.text } ]}>General / No Subject</Text>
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
              <Text style={styles.icon}>{sub.icon || '📚'}</Text>
              <Text style={[ styles.name, { color: colors.text } ]} numberOfLines={1}>{sub.name}</Text>
              {selected && <Ionicons name="checkmark" size={18} color={colors.accent} />}
            </TouchableOpacity>
          );
        } )}
      </View>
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
} );
