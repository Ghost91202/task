import React, { useState } from 'react';
import { Animated, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { EmojiPickerSheet } from './EmojiPickerSheet';
import { useSettingsStore } from '../../stores/settingsStore';
import { DEFAULT_QUICK_REACTIONS } from '../../utils/emojiData';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import type { ReactionSummary } from '../../types/social';

interface ReactionBarProps {
  reactions?: ReactionSummary[];
  onToggleReaction: ( emoji: string ) => void;
  compact?: boolean;
  allowAdd?: boolean;
  onInspectReactors?: ( reaction: ReactionSummary ) => void;
}

export function ReactionBar( {
  reactions = [],
  onToggleReaction,
  compact = false,
  allowAdd = true,
  onInspectReactors,
}: ReactionBarProps ) {
  const { colors, hapticsEnabled, reducedMotion, systemReducedMotion } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;
  const [ quickOpen, setQuickOpen ] = useState( false );
  const [ fullPickerOpen, setFullPickerOpen ] = useState( false );
  const [ scaleAnim ] = useState( () => new Animated.Value( 1 ) );

  const fireReaction = ( emoji: string ) => {
    if ( hapticsEnabled && Platform.OS !== 'web' ) {
      void Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Light ).catch( () => { } );
    }
    if ( !isReduced ) {
      scaleAnim.setValue( 0.88 );
      Animated.spring( scaleAnim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 28,
        bounciness: 10,
      } ).start();
    }
    onToggleReaction( emoji );
  };

  if ( reactions.length === 0 && !allowAdd ) return null;

  return (
    <>
      <Animated.View style={[ styles.row, { transform: [ { scale: scaleAnim } ] } ]}>
        {reactions.map( ( item ) => (
          <TouchableOpacity
            key={item.emoji}
            onPress={() => fireReaction( item.emoji )}
            onLongPress={() => onInspectReactors?.( item )}
            accessibilityRole="button"
            accessibilityLabel={`${ item.emoji } reaction, ${ item.count }${ item.reacted_by_me ? ', selected' : '' }`}
            style={[
              styles.pill,
              compact && styles.pillCompact,
              {
                backgroundColor: item.reacted_by_me ? colors.accentLight : colors.surfaceSecondary,
                borderColor: item.reacted_by_me ? colors.accent : colors.borderSubtle,
              },
            ]}
          >
            <Text style={compact ? styles.emojiSm : styles.emoji}>{item.emoji}</Text>
            <Text
              tabularNums
              style={[
                styles.count,
                { color: item.reacted_by_me ? colors.accent : colors.textSecondary },
              ]}
            >
              {item.count}
            </Text>
          </TouchableOpacity>
        ) )}

        {allowAdd && (
          <TouchableOpacity
            onPress={() => setQuickOpen( true )}
            accessibilityRole="button"
            accessibilityLabel="Add reaction"
            style={[
              styles.addBtn,
              compact && styles.pillCompact,
              { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
            ]}
          >
            <Ionicons name="happy-outline" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </Animated.View>

      <BottomSheet
        visible={quickOpen}
        onClose={() => setQuickOpen( false )}
        title="React"
      >
        <View style={styles.quickWrap}>
          {DEFAULT_QUICK_REACTIONS.map( ( item ) => {
            const active = reactions.some( ( r ) => r.emoji === item.emoji && r.reacted_by_me );
            return (
              <TouchableOpacity
                key={item.emoji}
                onPress={() => {
                  setQuickOpen( false );
                  fireReaction( item.emoji );
                }}
                accessibilityRole="button"
                accessibilityLabel={`${ item.label } ${ item.emoji }`}
                style={[
                  styles.quickBtn,
                  {
                    backgroundColor: active ? colors.accentLight : colors.surfaceSecondary,
                    borderColor: active ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ fontSize: 22 }}>{item.emoji}</Text>
                <Text style={[ styles.quickLabel, { color: colors.textSecondary } ]}>{item.label}</Text>
              </TouchableOpacity>
            );
          } )}
          <TouchableOpacity
            onPress={() => {
              setQuickOpen( false );
              setFullPickerOpen( true );
            }}
            accessibilityRole="button"
            accessibilityLabel="More emojis"
            style={[
              styles.quickBtn,
              { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
            ]}
          >
            <Ionicons name="add" size={22} color={colors.text} />
            <Text style={[ styles.quickLabel, { color: colors.textSecondary } ]}>More</Text>
          </TouchableOpacity>
        </View>
      </BottomSheet>

      <EmojiPickerSheet
        visible={fullPickerOpen}
        onClose={() => setFullPickerOpen( false )}
        onSelect={fireReaction}
        title="Choose reaction"
      />
    </>
  );
}

const styles = StyleSheet.create( {
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    minHeight: 28,
  },
  pillCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    minHeight: 24,
  },
  addBtn: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 13 },
  emojiSm: { fontSize: 12 },
  count: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  quickWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  quickBtn: {
    minWidth: 74,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  quickLabel: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
} );
