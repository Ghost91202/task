import React from 'react';
import { TouchableOpacity, View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface ListItemProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export const ListItem: React.FC<ListItemProps> = ( {
  title,
  subtitle,
  left,
  right,
  onPress,
  disabled = false,
  style,
  accessibilityLabel,
} ) => {
  const { colors } = useSettingsStore();

  const content = (
    <View style={[ styles.row, style ]}>
      {left ? <View style={styles.left}>{left}</View> : null}
      <View style={styles.copy}>
        <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]} numberOfLines={3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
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
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

const styles = StyleSheet.create( {
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget.minimum,
    paddingVertical: Spacing.sm,
    gap: Spacing.md,
  },
  left: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: Typography.fontSize.sm,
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
