import React, { useState } from 'react';
import { StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { CompanionAvatar } from './CompanionAvatar';
import { AVATAR_LIST, AVATAR_PERSONAS, type AvatarId } from '../../utils/avatarEngine';
import { useAvatarStore } from '../../stores/avatarStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface AvatarCompanionSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
}

export const AvatarCompanionSheet: React.FC<AvatarCompanionSheetProps> = ({
  visible,
  onClose,
  userId,
}) => {
  const router = useRouter();
  const { colors, avatarId, avatarName, avatarEnabled, setAvatarPreferences } = useSettingsStore();
  const syncPersona = useAvatarStore((s) => s.syncPersona);
  const avatarState = useAvatarStore((s) => s.state);
  const [nameInput, setNameInput] = useState(avatarName);

  const selectedPersona = AVATAR_PERSONAS[avatarId] || AVATAR_PERSONAS.zen;

  const handlePick = (id: AvatarId) => {
    void setAvatarPreferences({ avatarId: id }, userId);
    syncPersona(id);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Avatar Companion"
      subtitle="Optional, offline-first study companion"
    >
      <View style={styles.content}>
        <View
          style={[
            styles.toggleRow,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>Show companion</Text>
            <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
              Always stays quiet during deep focus sessions.
            </Text>
          </View>
          <Switch
            value={avatarEnabled}
            onValueChange={(value) => void setAvatarPreferences({ avatarEnabled: value }, userId)}
            trackColor={{ false: colors.border, true: colors.accent }}
            accessibilityLabel="Show avatar companion"
          />
        </View>

        <View style={styles.grid}>
          {AVATAR_LIST.map((persona) => {
            const active = persona.id === avatarId;
            return (
              <TouchableOpacity
                key={persona.id}
                onPress={() => handlePick(persona.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.card,
                  {
                    backgroundColor: active ? colors.accentLight : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <CompanionAvatar
                  personaId={persona.id}
                  state={active ? avatarState : 'idle'}
                  size={50}
                />
                <View style={styles.cardHeader}>
                  <Text style={[styles.cardName, { color: colors.text }]}>
                    {persona.defaultName}
                  </Text>
                  {active && <Ionicons name="checkmark-circle" size={16} color={colors.accent} />}
                </View>
                <Text
                  numberOfLines={2}
                  style={[styles.cardDesc, { color: colors.textSecondary }]}
                >
                  {persona.title}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.nameSection}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>CUSTOM NAME</Text>
          <View style={styles.nameRow}>
            <TextInput
              style={[
                styles.input,
                {
                  color: colors.text,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder={selectedPersona.defaultName}
              placeholderTextColor={colors.textTertiary}
              maxLength={24}
              accessibilityLabel="Companion custom name"
            />
            <Button
              size="sm"
              title="Save"
              onPress={() =>
                void setAvatarPreferences({ avatarName: nameInput.trim() }, userId)
              }
            />
          </View>
          <Text style={[styles.disclaimer, { color: colors.textTertiary }]}>
            Runs locally with zero AI calls and stores no personal conversation history.
          </Text>
          <Button
            variant="secondary"
            title="Open Tasklings World & Training"
            onPress={() => {
              onClose();
              router.push('/taskling' as never);
            }}
            style={{ width: '100%' }}
          />
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: Spacing.md, paddingBottom: Spacing.base },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  rowTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  rowSub: { fontSize: Typography.fontSize.xs, marginTop: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  card: {
    width: '48.4%',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  cardName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  cardDesc: { fontSize: Typography.fontSize.xs, textAlign: 'center', lineHeight: 16 },
  nameSection: { gap: Spacing.xs + 2 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    minHeight: TouchTarget.compact,
    fontSize: Typography.fontSize.sm,
  },
  disclaimer: { fontSize: 11, lineHeight: 16, marginTop: 2 },
});
