import React, { useState } from 'react';
import { Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface TimePickerFieldProps {
  label: string;
  value: string | null; // 24h HH:MM
  onChange: ( next: string | null ) => void;
  placeholder?: string;
  allowClear?: boolean;
  errorText?: string | null;
}

const MINUTE_OPTIONS = [ 0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55 ];

function formatTimeDisplay( hhmm: string | null, use24Hour: boolean ): string {
  if ( !hhmm || !/^([01]\d|2[0-3]):([0-5]\d)$/.test( hhmm ) ) return '';
  const [ h, m ] = hhmm.split( ':' ).map( Number );
  if ( use24Hour ) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ h12 }:${ String( m ).padStart( 2, '0' ) } ${ period }`;
}

export const TimePickerField: React.FC<TimePickerFieldProps> = ( {
  label,
  value,
  onChange,
  placeholder = 'Select time',
  allowClear = true,
  errorText,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const [ open, setOpen ] = useState( false );
  const [ use24Hour, setUse24Hour ] = useState( false );
  const [ hour24, setHour24 ] = useState( 9 );
  const [ minute, setMinute ] = useState( 0 );

  const openPicker = () => {
    if ( value && /^([01]\d|2[0-3]):([0-5]\d)$/.test( value ) ) {
      const [ h, m ] = value.split( ':' ).map( Number );
      setHour24( h );
      setMinute( m );
    } else {
      setHour24( 9 );
      setMinute( 0 );
    }
    setOpen( true );
  };

  const formattedDraft = `${ String( hour24 ).padStart( 2, '0' ) }:${ String( minute ).padStart( 2, '0' ) }`;
  const isPm = hour24 >= 12;
  const displayHour = use24Hour ? hour24 : ( hour24 % 12 === 0 ? 12 : hour24 % 12 );

  const set12Hour = ( h12: number, pm: boolean ) => {
    const normalized = pm ? ( h12 === 12 ? 12 : h12 + 12 ) : ( h12 === 12 ? 0 : h12 );
    setHour24( normalized );
  };

  const togglePeriod = ( pm: boolean ) => {
    if ( pm && hour24 < 12 ) setHour24( hour24 + 12 );
    else if ( !pm && hour24 >= 12 ) setHour24( hour24 - 12 );
  };

  const hoursList = use24Hour
    ? Array.from( { length: 24 }, ( _, i ) => i )
    : Array.from( { length: 12 }, ( _, i ) => i + 1 );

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
          accessibilityLabel={`${ label }: ${ value ? formatTimeDisplay( value, use24Hour ) : placeholder }`}
          style={styles.triggerMain}
        >
          <Ionicons name="time-outline" size={18} color={colors.accent} />
          <Text
            style={[
              styles.triggerText,
              { color: value ? colors.text : colors.textTertiary },
            ]}
            numberOfLines={1}
          >
            {value ? formatTimeDisplay( value, use24Hour ) : placeholder}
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
      {errorText ? <Text style={[ styles.error, { color: colors.danger } ]}>{errorText}</Text> : null}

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
                onPress={() => setUse24Hour( ( prev ) => !prev )}
                accessibilityRole="button"
                style={[ styles.formatPill, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}
              >
                <Text style={[ styles.formatText, { color: colors.textSecondary } ]}>
                  {use24Hour ? '24h' : '12h AM/PM'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Clock Preview Header */}
            <View style={[ styles.clockBanner, { backgroundColor: colors.accentLight } ]}>
              <Text style={[ styles.clockText, { color: colors.accent } ]}>
                {formatTimeDisplay( formattedDraft, use24Hour )}
              </Text>
              {!use24Hour && (
                <View style={styles.periodToggle}>
                  {( [ 'AM', 'PM' ] as const ).map( ( labelPeriod ) => {
                    const active = labelPeriod === 'PM' ? isPm : !isPm;
                    return (
                      <TouchableOpacity
                        key={labelPeriod}
                        onPress={() => togglePeriod( labelPeriod === 'PM' )}
                        accessibilityRole="button"
                        style={[
                          styles.periodBtn,
                          { backgroundColor: active ? colors.accent : colors.surface },
                        ]}
                      >
                        <Text style={[ styles.periodText, { color: active ? colors.onAccent : colors.text } ]}>
                          {labelPeriod}
                        </Text>
                      </TouchableOpacity>
                    );
                  } )}
                </View>
              )}
            </View>

            <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>HOUR</Text>
            <View style={styles.minuteGrid}>
              {hoursList.map( ( h ) => {
                const selected = use24Hour ? hour24 === h : displayHour === h;
                return (
                  <TouchableOpacity
                    key={h}
                    onPress={() => ( use24Hour ? setHour24( h ) : set12Hour( h, isPm ) )}
                    accessibilityRole="button"
                    style={[
                      styles.dialChip,
                      {
                        backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[ styles.dialText, { color: selected ? colors.onAccent : colors.text } ]}>
                      {use24Hour ? String( h ).padStart( 2, '0' ) : h}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>MINUTE</Text>
            <View style={styles.minuteGrid}>
              {MINUTE_OPTIONS.map( ( m ) => {
                const selected = minute === m;
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setMinute( m )}
                    accessibilityRole="button"
                    style={[
                      styles.dialChip,
                      {
                        backgroundColor: selected ? colors.accent : colors.surfaceSecondary,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[ styles.dialText, { color: selected ? colors.onAccent : colors.text } ]}>
                      :{String( m ).padStart( 2, '0' )}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>

            <View style={styles.footerRow}>
              <Button title="Cancel" variant="outline" onPress={() => setOpen( false )} style={{ flex: 1 }} />
              <Button
                title="Confirm Time"
                variant="primary"
                onPress={() => {
                  onChange( formattedDraft );
                  setOpen( false );
                }}
                style={{ flex: 1 }}
              />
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
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  card: { width: '100%', maxWidth: 380, borderRadius: BorderRadius[ '2xl' ], borderWidth: 1, padding: Spacing.lg, gap: Spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  formatPill: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.full, borderWidth: 1 },
  formatText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
  clockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
  },
  clockText: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  periodToggle: { flexDirection: 'row', gap: 6 },
  periodBtn: { paddingHorizontal: Spacing.md, minHeight: 38, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center' },
  periodText: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  minuteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  dialChip: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialText: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  footerRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
} );
