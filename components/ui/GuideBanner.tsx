import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface GuideBannerProps {
  guideKey: string;
  userId: string;
  title: string;
  description: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

export const GuideBanner: React.FC<GuideBannerProps> = ( {
  guideKey,
  userId,
  title,
  description,
  icon = 'bulb-outline',
} ) => {
  const { colors, seenGuides, markGuideSeen } = useSettingsStore();
  const timerStatus = useTimerStore( ( s ) => s.status );

  // Never interrupt an active focus session, and never repeat once dismissed.
  if ( timerStatus === 'running' || seenGuides.includes( guideKey ) ) {
    return null;
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.accentLight,
          borderColor: colors.accent,
        },
      ]}
    >
      <View style={styles.row}>
        <Ionicons name={icon} size={18} color={colors.accent} />
        <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={2}>
          {title}
        </Text>
        <TouchableOpacity
          onPress={() => void markGuideSeen( guideKey, userId )}
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${ title } tip`}
          style={styles.dismissBtn}
        >
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      <Text style={[ styles.desc, { color: colors.textSecondary } ]}>
        {description}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create( {
  card: {
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    flex: 1,
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  dismissBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desc: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
  },
} );
