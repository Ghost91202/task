import React from 'react';
import { View, TouchableOpacity, Switch, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import {
  useSettingsStore,
  type AppearanceAutomation,
  type ContentDensity,
  type FocusBackgroundStyle,
  type TimerAppearance,
} from '../../stores/settingsStore';
import {
  ACCENT_COLOR_OPTIONS,
  THEME_PALETTES,
  type AppearanceMode,
  type TextSizePreference,
  type ThemePalette,
} from '../../theme/colors';
import { MOTION_PROFILES, type MotionProfile } from '../../theme/motion';
import { Alert } from '../../utils/appAlert';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface AppearanceSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
}

const TIMER_APPEARANCES: { id: TimerAppearance; label: string }[] = [
  { id: 'circular', label: 'Circular Ring' },
  { id: 'minimal', label: 'Minimal Digital' },
  { id: 'progress_bar', label: 'Progress Bar' },
  { id: 'fullscreen', label: 'Full-Screen' },
];

const FOCUS_BACKGROUNDS: { id: FocusBackgroundStyle; label: string }[] = [
  { id: 'none', label: 'Clean Solid' },
  { id: 'sage_mist', label: 'Sage Mist' },
  { id: 'deep_calm', label: 'Deep Calm' },
  { id: 'warm_paper', label: 'Warm Paper' },
];

export const AppearanceSheet: React.FC<AppearanceSheetProps> = ( {
  visible,
  onClose,
  userId,
} ) => {
  const {
    colors,
    resolvedTheme,
    themePalette,
    appearanceMode,
    customAccentColor,
    textSize,
    motionProfile,
    reducedMotion,
    highContrastMode,
    hapticsEnabled,
    timerAppearance,
    focusBackground,
    dashboardWidgets,
    contentDensity,
    appearanceAutomation,
    locale,
    timeFormat,
    setThemePalette,
    setAppearanceMode,
    setAppearanceAutomation,
    setContentDensity,
    setLocalePreference,
    setTimeFormat,
    setCustomAccentColor,
    setTextSize,
    setMotionProfile,
    toggleReducedMotion,
    setHighContrastMode,
    toggleHaptics,
    setTimerAppearance,
    setFocusBackground,
    setDashboardWidgets,
    resetToDefault,
  } = useSettingsStore();

  const activePaletteAccent = THEME_PALETTES[ themePalette ][ resolvedTheme ].accent;

  const moveWidget = ( index: number, direction: -1 | 1 ) => {
    const target = index + direction;
    if ( target < 0 || target >= dashboardWidgets.length ) return;
    const next = [ ...dashboardWidgets ];
    const [ item ] = next.splice( index, 1 );
    next.splice( target, 0, item );
    void setDashboardWidgets( next, userId );
  };

  const toggleWidgetVisibility = ( index: number ) => {
    const next = dashboardWidgets.map( ( w, i ) =>
      i === index ? { ...w, visible: !w.visible } : w
    );
    void setDashboardWidgets( next, userId );
  };

  const handleReset = () => {
    Alert.alert( 'Reset Appearance?', 'Restore Midnight Sage defaults, text size, motion profile, and widget layout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: () => {
          void resetToDefault( userId );
        },
      },
    ] );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Appearance & Personalization"
      subtitle="Live preview updates across the entire app"
    >
      {/* Live Theme Preview Card */}
      <View style={[ styles.previewCard, { backgroundColor: colors.background, borderColor: colors.border } ]}>
        <View style={[ styles.previewSurface, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}>
          <View style={styles.previewRow}>
            <View style={{ flex: 1 }}>
              <Text style={[ styles.previewEyebrow, { color: colors.accent } ]}>LIVE PREVIEW</Text>
              <Text style={[ styles.previewTitle, { color: colors.text } ]}>
                {THEME_PALETTES[ themePalette ].name} ({resolvedTheme === 'dark' ? 'Dark' : 'Light'})
              </Text>
            </View>
            <View style={[ styles.previewBadge, { backgroundColor: colors.accent } ]}>
              <Text style={{ color: colors.onAccent, fontSize: 11, fontWeight: '700' }}>25:00</Text>
            </View>
          </View>
          <View style={[ styles.previewBarTrack, { backgroundColor: colors.surfaceSecondary } ]}>
            <View style={[ styles.previewBarFill, { backgroundColor: colors.accent } ]} />
          </View>
        </View>
      </View>

      {/* Light / Dark / System */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>MODE</Text>
      <View style={styles.rowWrap}>
        {( [ 'system', 'light', 'dark' ] as AppearanceMode[] ).map( ( mode ) => (
          <Chip
            key={mode}
            label={mode.charAt( 0 ).toUpperCase() + mode.slice( 1 )}
            selected={appearanceMode === mode}
            onPress={() => void setAppearanceMode( mode, userId )}
            style={styles.flexChip}
          />
        ) )}
      </View>

      {/* Appearance Automation */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>APPEARANCE AUTOMATION</Text>
      <View style={styles.rowWrap}>
        {( [
          { id: 'system', label: 'System' },
          { id: 'scheduled', label: 'Day / Night' },
          { id: 'focus_dark', label: 'Dark Focus' },
          { id: 'amoled_focus', label: 'AMOLED' },
          { id: 'manual', label: 'Manual' },
        ] as { id: AppearanceAutomation; label: string }[] ).map( ( opt ) => (
          <Chip
            key={opt.id}
            label={opt.label}
            selected={appearanceAutomation === opt.id}
            onPress={() => void setAppearanceAutomation( opt.id, userId )}
          />
        ) )}
      </View>

      {/* Theme Presets */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>THEME PRESETS</Text>
      <View style={styles.paletteGrid}>
        {( Object.keys( THEME_PALETTES ) as ThemePalette[] ).map( ( key ) => {
          const pal = THEME_PALETTES[ key ];
          const selected = themePalette === key;
          const previewSet = pal[ resolvedTheme ];
          return (
            <TouchableOpacity
              key={key}
              onPress={() => void setThemePalette( key, userId )}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[
                styles.paletteCard,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: selected ? colors.accent : colors.borderSubtle,
                  borderWidth: selected ? 2 : 1,
                },
              ]}
            >
              <View style={styles.paletteHeader}>
                <Text style={[ styles.paletteName, { color: colors.text } ]}>{pal.name}</Text>
                {selected && <Ionicons name="checkmark-circle" size={16} color={colors.accent} />}
              </View>
              <Text style={[ styles.paletteDesc, { color: colors.textSecondary } ]}>
                {pal.description}
              </Text>
              <View style={styles.swatchRow}>
                <View style={[ styles.swatch, { backgroundColor: previewSet.background, borderColor: colors.border, borderWidth: 1 } ]} />
                <View style={[ styles.swatch, { backgroundColor: previewSet.surface, borderColor: colors.border, borderWidth: 1 } ]} />
                <View style={[ styles.swatch, { backgroundColor: previewSet.accent } ]} />
                <View style={[ styles.swatch, { backgroundColor: previewSet.highlight } ]} />
              </View>
            </TouchableOpacity>
          );
        } )}
      </View>

      {/* Accent Color */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>ACCENT COLOR</Text>
      <View style={styles.accentRow}>
        {ACCENT_COLOR_OPTIONS.map( ( opt ) => {
          const swatchColor = opt.color ?? activePaletteAccent;
          const selected = opt.id === 'default'
            ? customAccentColor === null
            : customAccentColor === opt.color;
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => void setCustomAccentColor( opt.color, userId )}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Accent ${ opt.label }`}
              style={[
                styles.accentChip,
                {
                  borderColor: selected ? colors.text : 'transparent',
                  backgroundColor: colors.surfaceSecondary,
                },
              ]}
            >
              <View style={[ styles.accentDot, { backgroundColor: swatchColor } ]}>
                {selected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
              </View>
              <Text style={[ styles.accentLabel, { color: colors.textSecondary } ]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        } )}
      </View>

      {/* Font Size */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>FONT SIZE</Text>
      <View style={styles.rowWrap}>
        {( [ 'small', 'normal', 'large' ] as TextSizePreference[] ).map( ( size ) => (
          <Chip
            key={size}
            label={size.charAt( 0 ).toUpperCase() + size.slice( 1 )}
            selected={textSize === size}
            onPress={() => void setTextSize( size, userId )}
            style={styles.flexChip}
          />
        ) )}
      </View>

      {/* Content Density */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>CONTENT DENSITY</Text>
      <View style={styles.rowWrap}>
        {( [
          { id: 'comfortable', label: 'Comfortable' },
          { id: 'compact', label: 'Compact' },
        ] as { id: ContentDensity; label: string }[] ).map( ( item ) => (
          <Chip
            key={item.id}
            label={item.label}
            selected={contentDensity === item.id}
            onPress={() => void setContentDensity( item.id, userId )}
            style={styles.flexChip}
          />
        ) )}
      </View>

      {/* Language & Time Format */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>LANGUAGE & TIME FORMAT</Text>
      <View style={styles.rowWrap}>
        <Chip label="English" selected={locale === 'en'} onPress={() => void setLocalePreference( 'en', userId )} />
        <Chip label="हिन्दी (Hindi)" selected={locale === 'hi'} onPress={() => void setLocalePreference( 'hi', userId )} />
        <Chip label="System Time" selected={timeFormat === 'system'} onPress={() => void setTimeFormat( 'system', userId )} />
        <Chip label="12h" selected={timeFormat === '12h'} onPress={() => void setTimeFormat( '12h', userId )} />
        <Chip label="24h" selected={timeFormat === '24h'} onPress={() => void setTimeFormat( '24h', userId )} />
      </View>

      {/* Timer Appearance & Focus Background */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>TIMER APPEARANCE</Text>
      <View style={styles.rowWrap}>
        {TIMER_APPEARANCES.map( ( item ) => (
          <Chip
            key={item.id}
            label={item.label}
            selected={timerAppearance === item.id}
            onPress={() => void setTimerAppearance( item.id, userId )}
          />
        ) )}
      </View>

      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>FOCUS BACKGROUND</Text>
      <View style={styles.rowWrap}>
        {FOCUS_BACKGROUNDS.map( ( item ) => (
          <Chip
            key={item.id}
            label={item.label}
            selected={focusBackground === item.id}
            onPress={() => void setFocusBackground( item.id, userId )}
          />
        ) )}
      </View>

      {/* Motion Profile & Haptics */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>ANIMATION PROFILE</Text>
      <View style={styles.rowWrap}>
        {( Object.keys( MOTION_PROFILES ) as MotionProfile[] ).map( ( profile ) => (
          <Chip
            key={profile}
            label={MOTION_PROFILES[ profile ].name}
            selected={motionProfile === profile}
            onPress={() => void setMotionProfile( profile, userId )}
            style={styles.flexChip}
          />
        ) )}
      </View>

      <View style={[ styles.toggleBox, { backgroundColor: colors.surfaceSecondary } ]}>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Reduce Motion</Text>
            <Text style={[ styles.toggleDesc, { color: colors.textSecondary } ]}>
              Disables screen & sheet animations
            </Text>
          </View>
          <Switch
            value={reducedMotion}
            onValueChange={() => void toggleReducedMotion( userId )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.toggleTitle, { color: colors.text } ]}>High Contrast</Text>
            <Text style={[ styles.toggleDesc, { color: colors.textSecondary } ]}>
              Boosts text & border contrast (WCAG 2.2 AA+)
            </Text>
          </View>
          <Switch
            value={highContrastMode}
            onValueChange={( value ) => void setHighContrastMode( value, userId )}
            trackColor={{ false: colors.border, true: colors.accent }}
            accessibilityLabel="High contrast mode"
          />
        </View>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.toggleTitle, { color: colors.text } ]}>Haptic Feedback</Text>
            <Text style={[ styles.toggleDesc, { color: colors.textSecondary } ]}>
              Tactile confirmation on actions
            </Text>
          </View>
          <Switch
            value={hapticsEnabled}
            onValueChange={() => void toggleHaptics( userId )}
            trackColor={{ false: colors.border, true: colors.accent }}
          />
        </View>
      </View>

      {/* Dashboard Layout */}
      <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>HOME DASHBOARD WIDGETS</Text>
      <View style={styles.widgetList}>
        {dashboardWidgets.map( ( widget, idx ) => (
          <View
            key={widget.id}
            style={[ styles.widgetRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}
          >
            <TouchableOpacity
              onPress={() => toggleWidgetVisibility( idx )}
              style={styles.widgetToggle}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: widget.visible }}
            >
              <Ionicons
                name={widget.visible ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={widget.visible ? colors.accent : colors.textTertiary}
              />
              <Text style={[ styles.widgetLabel, { color: widget.visible ? colors.text : colors.textTertiary } ]}>
                {widget.label}
              </Text>
            </TouchableOpacity>
            <View style={styles.widgetArrows}>
              <TouchableOpacity
                onPress={() => moveWidget( idx, -1 )}
                disabled={idx === 0}
                style={[ styles.arrowBtn, { opacity: idx === 0 ? 0.3 : 1 } ]}
                accessibilityLabel={`Move ${ widget.label } up`}
              >
                <Ionicons name="chevron-up" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => moveWidget( idx, 1 )}
                disabled={idx === dashboardWidgets.length - 1}
                style={[ styles.arrowBtn, { opacity: idx === dashboardWidgets.length - 1 ? 0.3 : 1 } ]}
                accessibilityLabel={`Move ${ widget.label } down`}
              >
                <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>
        ) )}
      </View>

      <Button
        title="Reset to Midnight Sage Defaults"
        onPress={handleReset}
        variant="outline"
        size="md"
        style={{ marginTop: Spacing.lg }}
      />
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  previewCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  previewSurface: {
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  previewEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  previewTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  previewBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  previewBarTrack: {
    height: 6,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  previewBarFill: {
    width: '68%',
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: Spacing.md,
    marginBottom: Spacing.xs,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  flexChip: {
    flex: 1,
    minWidth: 92,
  },
  paletteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  paletteCard: {
    flexBasis: '48%',
    flexGrow: 1,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    gap: 4,
  },
  paletteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paletteName: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  paletteDesc: {
    fontSize: 11,
    lineHeight: 15,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  accentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  accentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
  },
  accentDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  toggleBox: {
    marginTop: Spacing.md,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 44,
  },
  toggleTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  toggleDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  widgetList: {
    gap: Spacing.xs,
  },
  widgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
  },
  widgetToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
  },
  widgetLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  widgetArrows: {
    flexDirection: 'row',
    gap: 4,
  },
  arrowBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
