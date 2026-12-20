import {AppText as Text} from './AppText';
import React from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  icon?: string;
  badge?: number | string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  selectedId: T;
  onSelect: ( id: T ) => void;
  style?: StyleProp<ViewStyle>;
  scrollable?: boolean;
}

export function SegmentedControl<T extends string>( {
  options,
  selectedId,
  onSelect,
  style,
  scrollable = false,
}: SegmentedControlProps<T> ) {
  const { colors, hapticsEnabled } = useSettingsStore();

  const handleSelect = ( id: T ) => {
    if ( id === selectedId ) return;
    if ( hapticsEnabled ) {
      Haptics.selectionAsync().catch( () => { } );
    }
    onSelect( id );
  };

  const content = (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
        },
        style,
      ]}
    >
      {options.map( ( opt ) => {
        const isSelected = opt.id === selectedId;
        return (
          <TouchableOpacity
            key={opt.id}
            accessibilityRole="tab"
            accessibilityState={{selected: isSelected}}
            activeOpacity={0.8}
            onPress={() => handleSelect( opt.id )}
            style={[
              styles.segment,
              isSelected && [
                styles.segmentSelected,
                {
                  backgroundColor: colors.surfaceSecondary,
                  shadowColor: colors.shadow,
                },
              ],
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: isSelected ? colors.text : colors.textSecondary,
                  fontWeight: isSelected ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {opt.badge !== undefined && (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: isSelected ? colors.accent : colors.border,
                  },
                ]}
              >
                  <Text
                    style={[
                      styles.badgeText,
                      {
                        color: isSelected ? colors.onAccent : colors.textSecondary,
                      },
                    ]}
                  >
                    {opt.badge}
                  </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      } )}
    </View>
  );

  if ( scrollable ) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {content}
      </ScrollView>
    );
  }

  return content;
}

const styles = StyleSheet.create( {
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.xs,
  },
  container: {
    flexDirection: 'row',
    borderRadius: BorderRadius.full,
    padding: 4,
    borderWidth: 1,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: BorderRadius.full,
  },
  segmentSelected: {
    elevation: 2,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    letterSpacing: 0.1,
    textAlign: 'center',
  },
  badge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
} );
