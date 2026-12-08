import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Chip } from './Chip';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface DurationPickerFieldProps {
  label: string;
  minutes: number;
  onChange: ( nextMinutes: number ) => void;
  presets?: number[];
  step?: number;
  min?: number;
  max?: number;
  unit?: 'minutes' | 'hours';
}

export const DurationPickerField: React.FC<DurationPickerFieldProps> = ( {
  label,
  minutes,
  onChange,
  presets = [ 60, 180, 300, 480, 600 ],
  step = 30,
  min = 15,
  max = 2400,
  unit = 'minutes',
} ) => {
  const { colors } = useSettingsStore();

  const formatLabel = ( val: number ) => {
    if ( unit === 'hours' ) {
      const hrs = val / 60;
      return Number.isInteger( hrs ) ? `${ hrs }h` : `${ hrs.toFixed( 1 ) }h`;
    }
    return `${ val }m`;
  };

  return (
    <View style={styles.wrap}>
      <Text style={[ styles.label, { color: colors.textSecondary } ]}>{label}</Text>
      <View style={[ styles.stepperRow, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border } ]}>
        <TouchableOpacity
          onPress={() => onChange( Math.max( min, minutes - step ) )}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${ label }`}
          style={styles.stepBtn}
        >
          <Ionicons name="remove" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.valueText, { color: colors.text } ]}>
          {unit === 'hours'
            ? `${ ( minutes / 60 ).toFixed( minutes % 60 === 0 ? 0 : 1 ) } hrs / week (${ minutes }m)`
            : `${ minutes } min`}
        </Text>
        <TouchableOpacity
          onPress={() => onChange( Math.min( max, minutes + step ) )}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${ label }`}
          style={styles.stepBtn}
        >
          <Ionicons name="add" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.presetsRow}>
        {presets.map( ( p ) => (
          <Chip
            key={p}
            label={formatLabel( p )}
            selected={minutes === p}
            onPress={() => onChange( p )}
          />
        ) )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: { gap: 8 },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.xs,
  },
  stepBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  presetsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
} );
