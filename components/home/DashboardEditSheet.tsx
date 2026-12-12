import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { ToggleSwitch } from '../ui/SelectionControls';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  useSettingsStore,
  type ContentDensity,
  type PreferredHomeStat,
} from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { Subject } from '../../types';

interface DashboardEditSheetProps {
  visible: boolean;
  onClose: () => void;
  userId: string;
  subjects: Subject[];
}

export const DashboardEditSheet: React.FC<DashboardEditSheetProps> = ( {
  visible,
  onClose,
  userId,
  subjects,
} ) => {
  const {
    colors,
    dashboardWidgets,
    contentDensity,
    contextualHomeEnabled,
    preferredHomeStat,
    pinnedSubjectIds,
    setDashboardWidgets,
    setContentDensity,
    setContextualHomeEnabled,
    setPreferredHomeStat,
    togglePinnedSubject,
  } = useSettingsStore();

  const moveWidget = ( index: number, delta: -1 | 1 ) => {
    const nextIdx = index + delta;
    if ( nextIdx < 0 || nextIdx >= dashboardWidgets.length ) return;
    const copy = [ ...dashboardWidgets ];
    const [ item ] = copy.splice( index, 1 );
    copy.splice( nextIdx, 0, item );
    void setDashboardWidgets( copy, userId );
  };

  const toggleWidget = ( index: number ) => {
    const copy = dashboardWidgets.map( ( w, i ) => ( i === index ? { ...w, visible: !w.visible } : w ) );
    void setDashboardWidgets( copy, userId );
  };

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Edit Dashboard">
      <View style={styles.section}>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[ styles.labelTitle, { color: colors.text } ]}>Context-aware banner</Text>
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
              Adapt priority hints for morning, evening, exams, and offline mode
            </Text>
          </View>
          <ToggleSwitch
            value={contextualHomeEnabled}
            onValueChange={( next ) => void setContextualHomeEnabled( next, userId )}
            accessibilityLabel="Context-aware dashboard banner"
          />
        </View>

        <Text style={[ styles.groupLabel, { color: colors.textSecondary } ]}>CONTENT DENSITY</Text>
        <View style={styles.chipWrap}>
          {( [
            { id: 'comfortable', label: 'Comfortable' },
            { id: 'compact', label: 'Compact' },
          ] as { id: ContentDensity; label: string }[] ).map( ( item ) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={contentDensity === item.id}
              onPress={() => void setContentDensity( item.id, userId )}
            />
          ) )}
        </View>

        <Text style={[ styles.groupLabel, { color: colors.textSecondary } ]}>HERO STATISTIC</Text>
        <View style={styles.chipWrap}>
          {( [
            { id: 'focus_time', label: 'Focus today' },
            { id: 'streak', label: 'Streak' },
            { id: 'tasks_done', label: 'Today tasks' },
            { id: 'weekly_minutes', label: 'Weekly total' },
          ] as { id: PreferredHomeStat; label: string }[] ).map( ( item ) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={preferredHomeStat === item.id}
              onPress={() => void setPreferredHomeStat( item.id, userId )}
            />
          ) )}
        </View>

        {subjects.length > 0 && (
          <>
            <Text style={[ styles.groupLabel, { color: colors.textSecondary } ]}>PINNED SUBJECTS</Text>
            <View style={styles.chipWrap}>
              {subjects.slice( 0, 8 ).map( ( sub ) => (
                <Chip
                  key={sub.id}
                  label={sub.name}
                  selected={pinnedSubjectIds.includes( sub.id )}
                  onPress={() => void togglePinnedSubject( sub.id, userId )}
                />
              ) )}
            </View>
          </>
        )}

        <Text style={[ styles.groupLabel, { color: colors.textSecondary } ]}>DASHBOARD SECTIONS</Text>
        {dashboardWidgets.map( ( widget, idx ) => (
          <View
            key={widget.id}
            style={[ styles.widgetRow, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary } ]}
          >
            <TouchableOpacity
              onPress={() => toggleWidget( idx )}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: widget.visible }}
              style={styles.widgetCheck}
            >
              <Ionicons
                name={widget.visible ? 'eye-outline' : 'eye-off-outline'}
                size={18}
                color={widget.visible ? colors.accent : colors.textTertiary}
              />
              <Text style={[ styles.widgetLabel, { color: widget.visible ? colors.text : colors.textTertiary } ]}>
                {widget.label}
              </Text>
            </TouchableOpacity>
            <View style={styles.moveBtns}>
              <TouchableOpacity
                onPress={() => moveWidget( idx, -1 )}
                disabled={idx === 0}
                accessibilityRole="button"
                accessibilityLabel={`Move ${ widget.label } up`}
                style={[ styles.arrowBtn, { opacity: idx === 0 ? 0.3 : 1 } ]}
              >
                <Ionicons name="chevron-up" size={18} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => moveWidget( idx, 1 )}
                disabled={idx === dashboardWidgets.length - 1}
                accessibilityRole="button"
                accessibilityLabel={`Move ${ widget.label } down`}
                style={[ styles.arrowBtn, { opacity: idx === dashboardWidgets.length - 1 ? 0.3 : 1 } ]}
              >
                <Ionicons name="chevron-down" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
        ) )}

        <Button
          title="Restore default dashboard"
          variant="outline"
          onPress={() => void setDashboardWidgets( DEFAULT_DASHBOARD_WIDGETS, userId )}
        />
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  section: { gap: Spacing.md },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  labelTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  groupLabel: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  widgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    minHeight: TouchTarget.minimum,
  },
  widgetCheck: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TouchTarget.minimum,
  },
  widgetLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
  },
  moveBtns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  arrowBtn: {
    width: 40,
    height: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
