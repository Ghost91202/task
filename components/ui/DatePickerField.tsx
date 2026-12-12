import React, { useMemo, useState } from 'react';
import { Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import { getCurrentLocalDate } from '../../utils/dateUtils';

interface DatePickerFieldProps {
  label: string;
  value: string | null; // YYYY-MM-DD
  onChange: ( next: string | null ) => void;
  placeholder?: string;
  allowClear?: boolean;
  errorText?: string | null;
  helperText?: string | null;
}

const WEEKDAYS = [ 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa' ];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseDateParts( isoDate: string | null ): { year: number; month: number; day: number } {
  const fallback = getCurrentLocalDate();
  const src = isoDate && /^\d{4}-\d{2}-\d{2}$/.test( isoDate ) ? isoDate : fallback;
  const [ y, m, d ] = src.split( '-' ).map( Number );
  return { year: y, month: m - 1, day: d };
}

function formatDateKey( year: number, monthIndex: number, day: number ): string {
  return `${ year }-${ String( monthIndex + 1 ).padStart( 2, '0' ) }-${ String( day ).padStart( 2, '0' ) }`;
}

function formatDisplayDate( isoDate: string | null ): string {
  if ( !isoDate || !/^\d{4}-\d{2}-\d{2}$/.test( isoDate ) ) return '';
  const [ y, m, d ] = isoDate.split( '-' ).map( Number );
  const local = new Date( y, m - 1, d, 12, 0, 0 );
  return local.toLocaleDateString( undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  } );
}

export const DatePickerField: React.FC<DatePickerFieldProps> = ( {
  label,
  value,
  onChange,
  placeholder = 'Select date',
  allowClear = true,
  errorText,
  helperText,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const [ open, setOpen ] = useState( false );
  const initialParts = parseDateParts( value );
  const [ viewYear, setViewYear ] = useState( initialParts.year );
  const [ viewMonth, setViewMonth ] = useState( initialParts.month );
  const [ draftDate, setDraftDate ] = useState<string>( value || getCurrentLocalDate() );

  const todayKey = getCurrentLocalDate();

  const openPicker = () => {
    const parts = parseDateParts( value );
    setViewYear( parts.year );
    setViewMonth( parts.month );
    setDraftDate( value && /^\d{4}-\d{2}-\d{2}$/.test( value ) ? value : todayKey );
    setOpen( true );
  };

  const calendarCells = useMemo( () => {
    const firstDayWeekday = new Date( viewYear, viewMonth, 1 ).getDay();
    const daysInMonth = new Date( viewYear, viewMonth + 1, 0 ).getDate();
    const cells: ( number | null )[] = [];
    for ( let i = 0; i < firstDayWeekday; i++ ) cells.push( null );
    for ( let d = 1; d <= daysInMonth; d++ ) cells.push( d );
    while ( cells.length % 7 !== 0 ) cells.push( null );
    return cells;
  }, [ viewYear, viewMonth ] );

  const stepMonth = ( delta: number ) => {
    const d = new Date( viewYear, viewMonth + delta, 1 );
    setViewYear( d.getFullYear() );
    setViewMonth( d.getMonth() );
  };

  const jumpToday = () => {
    const t = parseDateParts( todayKey );
    setViewYear( t.year );
    setViewMonth( t.month );
    setDraftDate( todayKey );
  };

  const confirm = () => {
    onChange( draftDate );
    setOpen( false );
  };

  return (
    <View style={styles.wrap}>
      <Text style={[ styles.label, { color: colors.textSecondary } ]}>{label}</Text>
      <View
        style={[
          styles.trigger,
          {
            backgroundColor: colors.surfaceSecondary,
            borderColor: errorText ? colors.danger : colors.border,
          },
        ]}
      >
        <TouchableOpacity
          onPress={openPicker}
          accessibilityRole="button"
          accessibilityLabel={`${ label }: ${ value ? formatDisplayDate( value ) : placeholder }`}
          style={styles.triggerMain}
        >
          <Ionicons name="calendar-outline" size={18} color={colors.accent} />
          <Text
            style={[
              styles.triggerText,
              { color: value ? colors.text : colors.textTertiary },
            ]}
            numberOfLines={1}
          >
            {value ? formatDisplayDate( value ) : placeholder}
          </Text>
          {!( allowClear && value ) && (
            <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
          )}
        </TouchableOpacity>
        {allowClear && value ? (
          <TouchableOpacity
            onPress={() => onChange( null )}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${ label }`}
            style={styles.clearInline}
          >
            <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {errorText ? (
        <Text style={[ styles.error, { color: colors.danger } ]}>{errorText}</Text>
      ) : helperText ? (
        <Text style={[ styles.helper, { color: colors.textTertiary } ]}>{helperText}</Text>
      ) : null}

      <Modal
        visible={open}
        transparent
        animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
        onRequestClose={() => setOpen( false )}
      >
        <SafeAreaView style={[ styles.overlay, { backgroundColor: colors.overlay } ]}>
          <View style={[ styles.card, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
            <View style={styles.headerRow}>
              <Text style={[ styles.modalTitle, { color: colors.text } ]}>{label}</Text>
              <TouchableOpacity
                onPress={jumpToday}
                accessibilityRole="button"
                accessibilityLabel="Select today"
                style={[ styles.todayPill, { backgroundColor: colors.accentLight } ]}
              >
                <Text style={[ styles.todayPillText, { color: colors.accent } ]}>Today</Text>
              </TouchableOpacity>
            </View>

            {/* Year & Month Navigation */}
            <View style={styles.navBar}>
              <TouchableOpacity
                onPress={() => setViewYear( ( y ) => y - 1 )}
                accessibilityRole="button"
                accessibilityLabel="Previous year"
                style={styles.navBtn}
              >
                <Ionicons name="play-back-outline" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => stepMonth( -1 )}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                style={styles.navBtn}
              >
                <Ionicons name="chevron-back" size={20} color={colors.text} />
              </TouchableOpacity>
              <Text style={[ styles.monthYearTitle, { color: colors.text } ]}>
                {MONTHS[ viewMonth ]} {viewYear}
              </Text>
              <TouchableOpacity
                onPress={() => stepMonth( 1 )}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                style={styles.navBtn}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setViewYear( ( y ) => y + 1 )}
                accessibilityRole="button"
                accessibilityLabel="Next year"
                style={styles.navBtn}
              >
                <Ionicons name="play-forward-outline" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Weekday Header */}
            <View style={styles.weekRow}>
              {WEEKDAYS.map( ( w ) => (
                <Text key={w} style={[ styles.weekdayLabel, { color: colors.textTertiary } ]}>{w}</Text>
              ) )}
            </View>

            {/* Calendar Grid */}
            <View style={styles.grid}>
              {calendarCells.map( ( dayNum, idx ) => {
                if ( dayNum === null ) {
                  return <View key={`empty-${ idx }`} style={styles.cell} />;
                }
                const cellKey = formatDateKey( viewYear, viewMonth, dayNum );
                const isSelected = cellKey === draftDate;
                const isToday = cellKey === todayKey;
                return (
                  <TouchableOpacity
                    key={cellKey}
                    onPress={() => setDraftDate( cellKey )}
                    accessibilityRole="button"
                    accessibilityLabel={cellKey}
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.cell,
                      isSelected && { backgroundColor: colors.accent },
                      !isSelected && isToday && { borderWidth: 1, borderColor: colors.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cellText,
                        { color: isSelected ? colors.onAccent : isToday ? colors.accent : colors.text },
                      ]}
                    >
                      {dayNum}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <Text style={[ styles.selectedPreview, { color: colors.textSecondary } ]}>
              Selected: {formatDisplayDate( draftDate )}
            </Text>

            <View style={styles.footerRow}>
              <Button title="Cancel" variant="outline" onPress={() => setOpen( false )} style={{ flex: 1 }} />
              <Button title="Confirm Date" variant="primary" onPress={confirm} style={{ flex: 1 }} />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: { gap: 6 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  triggerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    paddingRight: Spacing.xs,
    gap: Spacing.sm,
  },
  triggerText: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '500' },
  clearInline: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  helper: { fontSize: Typography.fontSize.xs },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  card: { width: '100%', maxWidth: 380, borderRadius: BorderRadius[ '2xl' ], borderWidth: 1, padding: Spacing.lg, gap: Spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  todayPill: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.full, minHeight: 34, justifyContent: 'center' },
  todayPillText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { minWidth: 38, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  monthYearTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', flex: 1, textAlign: 'center' },
  weekRow: { flexDirection: 'row' },
  weekdayLabel: { flex: 1, textAlign: 'center', fontSize: Typography.fontSize.xs, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.full },
  cellText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  selectedPreview: { fontSize: Typography.fontSize.xs, textAlign: 'center', fontWeight: '600' },
  footerRow: { flexDirection: 'row', gap: Spacing.sm },
} );
