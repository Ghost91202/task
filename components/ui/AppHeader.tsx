import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightActions?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ( {
  title,
  subtitle,
  showBack = false,
  onBack,
  rightActions,
} ) => {
  const router = useRouter();
  const { colors } = useSettingsStore();

  return (
    <View style={styles.header}>
      <View style={styles.left}>
        {showBack ? (
          <TouchableOpacity
            onPress={() => ( onBack ? onBack() : router.canGoBack() ? router.back() : router.replace( '/(tabs)' ) )}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={[
              styles.backBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.titleWrap}>
          <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {rightActions ? <View style={styles.right}>{rightActions}</View> : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
    gap: Spacing.sm,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
} );
