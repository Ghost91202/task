import React from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface UnderlineTabOption<T extends string> {
  id: T;
  label: string;
}

interface UnderlineTabsProps<T extends string> {
  options: UnderlineTabOption<T>[];
  selectedId: T;
  onSelect: ( id: T ) => void;
  scrollable?: boolean;
}

export function UnderlineTabs<T extends string>( {
  options,
  selectedId,
  onSelect,
  scrollable = false,
}: UnderlineTabsProps<T> ) {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handleSelect = ( id: T ) => {
    if ( id === selectedId ) return;
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => {} );
    }
    onSelect( id );
  };

  const isDense = !scrollable && options.length >= 5;
  const items = options.map( ( opt ) => {
    const active = opt.id === selectedId;
    return (
      <TouchableOpacity
        key={opt.id}
        onPress={() => handleSelect( opt.id )}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        style={[
          styles.tab,
          isDense && styles.tabDense,
          !scrollable && styles.tabFlex,
          active && { borderBottomColor: colors.accent },
        ]}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          style={[
            styles.label,
            isDense && { fontSize: 12 },
            {
              color: active ? colors.accent : colors.textSecondary,
              fontWeight: active ? '600' : '500',
            },
          ]}
        >
          {opt.label}
        </Text>
      </TouchableOpacity>
    );
  } );

  if ( scrollable ) {
    return (
      <View style={[ styles.wrapper, { borderBottomColor: colors.border } ]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {items}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[ styles.wrapper, styles.row, { borderBottomColor: colors.border } ]}>
      {items}
    </View>
  );
}

const styles = StyleSheet.create( {
  wrapper: {
    borderBottomWidth: 1,
    marginBottom: Spacing.base,
  },
  row: {
    flexDirection: 'row',
  },
  scrollContent: {
    flexDirection: 'row',
  },
  tab: {
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabDense: {
    paddingHorizontal: 4,
  },
  tabFlex: {
    flex: 1,
  },
  label: {
    fontSize: Typography.fontSize.sm,
  },
} );
