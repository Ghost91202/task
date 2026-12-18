import React from 'react';
import { StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { EXPERIENCE_MODE_LIST, type ExperienceMode } from '../../theme/experienceModes';
import { AGE_PROFILE_LIST, type AgeProfileId } from '../../theme/ageProfiles';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

const MODE_ICONS: Record<ExperienceMode, keyof typeof Ionicons.glyphMap> = {
  student: 'school-outline',
  professional: 'briefcase-outline',
  comfort: 'accessibility-outline',
  minimal: 'ellipse-outline',
};

interface ExperienceModeSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
}

export const ExperienceModeSheet: React.FC<ExperienceModeSheetProps> = ({
  visible,
  onClose,
  userId,
}) => {
  const {
    colors,
    experienceMode,
    ageProfile,
    highContrastMode,
    hapticsEnabled,
    setExperienceMode,
    setAgeProfile,
    setHighContrastMode,
  } = useSettingsStore();

  const handleSelect = (mode: ExperienceMode) => {
    if (hapticsEnabled) {
      void Haptics.selectionAsync().catch(() => {});
    }
    void setExperienceMode(mode, userId, true);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Experience Mode"
      subtitle="Switch layout, readability, and companion defaults anytime"
    >
      <View style={styles.content}>
        {EXPERIENCE_MODE_LIST.map((mode) => {
          const active = mode.id === experienceMode;
          return (
            <TouchableOpacity
              key={mode.id}
              onPress={() => handleSelect(mode.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={[
                styles.modeCard,
                {
                  backgroundColor: active ? colors.accentLight : colors.surface,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: active ? colors.accent : colors.surfaceSecondary },
                ]}
              >
                <Ionicons
                  name={MODE_ICONS[mode.id]}
                  size={20}
                  color={active ? colors.onAccent : colors.textSecondary}
                />
              </View>
              <View style={styles.textWrap}>
                <View style={styles.titleRow}>
                  <Text style={[styles.modeName, { color: colors.text }]}>{mode.name}</Text>
                  {active && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
                </View>
                <Text style={[styles.modeDesc, { color: colors.textSecondary }]}>
                  {mode.tagline}
                </Text>
                <Text style={[styles.modeMeta, { color: colors.textTertiary }]}>
                  {mode.recommendedFor}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}

        <View
          style={[
            styles.contrastRow,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.modeName, { color: colors.text }]}>High contrast</Text>
            <Text style={[styles.modeDesc, { color: colors.textSecondary }]}>
              Boost text and border contrast across all palettes (WCAG 2.2 AA+).
            </Text>
          </View>
          <Switch
            value={highContrastMode}
            onValueChange={(value) => void setHighContrastMode(value, userId)}
            trackColor={{ false: colors.border, true: colors.accent }}
            accessibilityLabel="High contrast mode"
          />
        </View>

        <Text style={[styles.sectionEyebrow, { color: colors.textSecondary }]}>
          AGE & SAFETY PROFILE
        </Text>
        {AGE_PROFILE_LIST.map((profile) => {
          const active = profile.id === ageProfile;
          return (
            <TouchableOpacity
              key={profile.id}
              onPress={() => {
                if (hapticsEnabled) void Haptics.selectionAsync().catch(() => {});
                void setAgeProfile(profile.id as AgeProfileId, userId);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={[
                styles.modeCard,
                {
                  backgroundColor: active ? colors.accentLight : colors.surface,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <View style={styles.textWrap}>
                <View style={styles.titleRow}>
                  <Text style={[styles.modeName, { color: colors.text }]}>
                    {profile.label} · {profile.ageRangeLabel}
                  </Text>
                  {active && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
                </View>
                <Text style={[styles.modeDesc, { color: colors.textSecondary }]}>
                  {profile.description}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: Spacing.sm, paddingBottom: Spacing.base },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modeName: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  modeDesc: { fontSize: Typography.fontSize.xs, lineHeight: 17 },
  modeMeta: { fontSize: 11, marginTop: 2 },
  sectionEyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, marginTop: Spacing.sm },
  contrastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginTop: Spacing.xs,
  },
});
