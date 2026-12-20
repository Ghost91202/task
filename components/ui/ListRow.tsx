import React from 'react';
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  left?: React.ReactNode;
  right?: React.ReactNode;
  showChevron?: boolean;
  showDivider?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export const ListRow: React.FC<ListRowProps> = ( {
  title,
  subtitle,
  icon,
  left,
  right,
  showChevron = true,
  showDivider = true,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
} ) => {
  const colors = useSettingsStore( ( s ) => s.colors );

  const body = (
    <View
      style={[
        styles.row,
        showDivider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSubtle },
        style,
      ]}
    >
      {left ? (
        left
      ) : icon ? (
        <View style={[ styles.tileIcon, { backgroundColor: colors.accentLight } ]}>
          <Ionicons name={icon} size={19} color={colors.accent} />
        </View>
      ) : null}
      <View style={styles.copy}>
        <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
      {onPress && showChevron && !right ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
      ) : null}
    </View>
  );

  if ( onPress ) {
    return (
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        style={{ opacity: disabled ? 0.55 : 1 }}
      >
        {body}
      </TouchableOpacity>
    );
  }

  return body;
};

const styles = StyleSheet.create( {
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  tileIcon: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
    lineHeight: 16,
  },
  right: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
} );
