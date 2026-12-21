import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  FOCUS_PROFILES,
  PERSONA_CONFIGS,
  getDefaultSubtype,
  getPersonaConfig,
  getRecommendedFocusProfiles,
} from '../../utils/personaEngine';
import { PROFESSIONAL_ROLE_LIST } from '../../utils/roleIntelligence';
import { EXPERIENCE_MODE_LIST, type ExperienceMode } from '../../theme/experienceModes';
import type { FocusProfileKind, PersonaSubtype, UserPersona } from '../../types/adaptive';
import type { ProfessionalJobRole } from '../../types/roleIntelligence';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface PersonaSwitcherSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function PersonaSwitcherSheet({ visible, onClose }: PersonaSwitcherSheetProps) {
  const user = useAuthStore((s) => s.user);
  const userId = user?.id || 'guest_user';
  const {
    colors,
    userPersona,
    personaSubtype,
    jobRole,
    experienceMode,
    activeFocusProfile,
    setUserPersona,
    setPersonaSubtype,
    setJobRole,
    setExperienceMode,
    setActiveFocusProfile,
  } = useSettingsStore();

  const personaConfig = getPersonaConfig(userPersona);
  const recommendedProfiles = getRecommendedFocusProfiles(userPersona);

  const handleSelectPersona = (persona: UserPersona) => {
    void setUserPersona(persona, userId, getDefaultSubtype(persona));
  };

  const handleSelectSubtype = (subtype: PersonaSubtype) => {
    void setPersonaSubtype(subtype, userId);
  };

  const handleSelectMode = (mode: ExperienceMode) => {
    void setExperienceMode(mode, userId, true);
  };

  const handleSelectFocusProfile = (profile: FocusProfileKind) => {
    void setActiveFocusProfile(profile, userId);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Personalize 7ask"
      subtitle="Switching personas preserves all tasks, history, plans, and Taskling progress."
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* A. User Persona */}
        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
          1 · USER PERSONA (WHAT 7ASK DOES)
        </Text>
        <View style={styles.personaRow}>
          {(['student', 'professional'] as UserPersona[]).map((id) => {
            const cfg = PERSONA_CONFIGS[id];
            const active = userPersona === id;
            return (
              <TouchableOpacity
                key={id}
                onPress={() => handleSelectPersona(id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.personaCard,
                  {
                    backgroundColor: active ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: active ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons
                  name={id === 'student' ? 'school-outline' : 'briefcase-outline'}
                  size={22}
                  color={active ? colors.accent : colors.textSecondary}
                />
                <Text style={[styles.personaTitle, { color: colors.text }]}>{cfg.label}</Text>
                <Text style={[styles.personaDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                  {id === 'student' ? 'Exams, syllabus, mocks, revisions' : 'Big 3, projects, time logs, reviews'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Subtypes */}
        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
          {personaConfig.label.toUpperCase()} FOCUS
        </Text>
        <View style={styles.chipWrap}>
          {personaConfig.subtypes.map((sub) => {
            const selected = personaSubtype === sub.id;
            return (
              <TouchableOpacity
                key={sub.id}
                onPress={() => handleSelectSubtype(sub.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons
                  name={sub.icon as keyof typeof Ionicons.glyphMap}
                  size={15}
                  color={selected ? colors.onAccent : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.chipText,
                    { color: selected ? colors.onAccent : colors.text },
                  ]}
                >
                  {sub.shortLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Job Role Picker (Professional only) */}
        {userPersona === 'professional' && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
              JOB ROLE (CONTROLS WORKSPACE & TASK FIELDS)
            </Text>
            <View style={styles.chipWrap}>
              {PROFESSIONAL_ROLE_LIST.map((role) => {
                const selected = jobRole === role.id;
                return (
                  <TouchableOpacity
                    key={role.id}
                    onPress={() => void setJobRole(role.id as ProfessionalJobRole, userId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Ionicons
                      name={role.icon as keyof typeof Ionicons.glyphMap}
                      size={14}
                      color={selected ? colors.onAccent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        { color: selected ? colors.onAccent : colors.text },
                      ]}
                    >
                      {role.shortLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {/* B. Experience Mode (Independent!) */}
        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
          2 · EXPERIENCE MODE (HOW 7ASK FEELS)
        </Text>
        <View style={styles.chipWrap}>
          {EXPERIENCE_MODE_LIST.map((mode) => {
            const selected = experienceMode === mode.id;
            return (
              <TouchableOpacity
                key={mode.id}
                onPress={() => handleSelectMode(mode.id)}
                style={[
                  styles.modeChip,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={[styles.modeTitle, { color: colors.text }]}>{mode.name}</Text>
                <Text style={[styles.modeTag, { color: colors.textTertiary }]} numberOfLines={1}>
                  {mode.defaultDensity} · {mode.defaultMotionProfile}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* C. Focus Profile (Never auto-activates permissions) */}
        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
          3 · DEFAULT FOCUS PROFILE (SMART SHIELD)
        </Text>
        <View style={styles.profileList}>
          {recommendedProfiles.concat(FOCUS_PROFILES.night_lock, FOCUS_PROFILES.custom).map((profile) => {
            const selected = activeFocusProfile === profile.id;
            return (
              <TouchableOpacity
                key={profile.id}
                onPress={() => handleSelectFocusProfile(profile.id)}
                style={[
                  styles.profileRow,
                  {
                    backgroundColor: selected ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: selected ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons
                  name={profile.icon as keyof typeof Ionicons.glyphMap}
                  size={18}
                  color={selected ? colors.accent : colors.textSecondary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.profileName, { color: colors.text }]}>{profile.name}</Text>
                  <Text style={[styles.profileDesc, { color: colors.textSecondary }]} numberOfLines={1}>
                    {profile.description}
                  </Text>
                </View>
                {selected && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={[styles.noteText, { color: colors.textTertiary }]}>
          Selecting a Focus Profile only saves your preference. Android app restrictions require your explicit setup inside Smart Shield.
        </Text>
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: Spacing.xl, gap: Spacing.sm },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: Spacing.sm,
  },
  personaRow: { flexDirection: 'row', gap: Spacing.sm },
  personaCard: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    padding: Spacing.md,
    gap: 4,
    minHeight: 104,
  },
  personaTitle: { fontSize: Typography.fontSize.base, fontWeight: '800' },
  personaDesc: { fontSize: 11, lineHeight: 15 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minHeight: 38,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  modeChip: {
    width: '48%',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: Spacing.sm,
  },
  modeTitle: { fontSize: 13, fontWeight: '700' },
  modeTag: { fontSize: 10, marginTop: 2 },
  profileList: { gap: Spacing.xs },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: Spacing.sm,
    minHeight: 52,
  },
  profileName: { fontSize: 13, fontWeight: '700' },
  profileDesc: { fontSize: 11 },
  noteText: { fontSize: 11, lineHeight: 15, marginTop: 4 },
});
