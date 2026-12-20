import React from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isNarrow: boolean;   // < 360dp
  isCompact: boolean;  // < 380dp
  isTablet: boolean;   // >= 720dp
  isLandscape: boolean;
  horizontalPadding: number;
  sectionGap: number;
  maxContentWidth: number;
}

/**
 * Computes responsive layout metrics from the actual window dimensions
 * (supports split-screen, resizable windows, 320dp phones, and tablets).
 */
export function useResponsiveLayout(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();
  const { contentDensity } = useSettingsStore();

  const isNarrow = width < 360;
  const isCompact = width < 380;
  const isTablet = width >= 720;
  const isLandscape = width > height;

  const basePad = isNarrow ? 12 : isTablet ? 24 : 16;
  const horizontalPadding = contentDensity === 'compact' ? Math.max(12, basePad - 2) : basePad;
  const sectionGap = isNarrow ? 16 : 24;
  const maxContentWidth = isTablet ? 760 : width;

  return {
    width,
    height,
    isNarrow,
    isCompact,
    isTablet,
    isLandscape,
    horizontalPadding,
    sectionGap,
    maxContentWidth,
  };
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightActions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightActions,
  style,
}) => {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const { isNarrow } = useResponsiveLayout();

  return (
    <View style={[styles.pageHeader, style]}>
      <View style={styles.pageHeaderLeft}>
        {showBack ? (
          <TouchableOpacity
            onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={[styles.backCircle, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.titleCol}>
          <Text
            style={[
              styles.pageTitle,
              { color: colors.text, fontSize: isNarrow ? 21 : 24 },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {rightActions ? <View style={styles.pageHeaderRight}>{rightActions}</View> : null}
    </View>
  );
};

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onActionPress?: () => void;
  rightNode?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  actionLabel,
  onActionPress,
  rightNode,
  style,
}) => {
  const { colors } = useSettingsStore();
  return (
    <View style={[styles.sectionHeader, style]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
      {rightNode ??
        (actionLabel && onActionPress ? (
          <TouchableOpacity
            onPress={onActionPress}
            accessibilityRole="button"
            style={styles.sectionActionBtn}
            hitSlop={8}
          >
            <Text style={[styles.sectionActionText, { color: colors.accent }]}>{actionLabel}</Text>
          </TouchableOpacity>
        ) : null)}
    </View>
  );
};

export const ResponsiveRow: React.FC<{
  children: React.ReactNode;
  gap?: number;
  align?: 'center' | 'flex-start' | 'flex-end';
  style?: StyleProp<ViewStyle>;
}> = ({ children, gap = Spacing.sm, align = 'center', style }) => (
  <View style={[styles.responsiveRow, { gap, alignItems: align }, style]}>{children}</View>
);

export const AdaptiveGrid: React.FC<{
  children: React.ReactNode[];
  columns?: number;
  minItemWidth?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ children, columns, minItemWidth = 148, gap = Spacing.sm, style }) => {
  const { width, horizontalPadding } = useResponsiveLayout();
  const available = Math.max(240, width - horizontalPadding * 2);
  const computedCols = columns ?? Math.max(2, Math.floor((available + gap) / (minItemWidth + gap)));
  const itemBasisPct = `${(100 / computedCols).toFixed(4)}%`;

  return (
    <View style={[styles.grid, { marginHorizontal: -gap / 2 }, style]}>
      {React.Children.map(children, (child, idx) => (
        <View
          key={idx}
          style={{
            width: itemBasisPct as unknown as number,
            paddingHorizontal: gap / 2,
            paddingBottom: gap,
          }}
        >
          {child}
        </View>
      ))}
    </View>
  );
};

export const StickyActionBar: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => {
  const insets = useSafeAreaInsets();
  const { colors } = useSettingsStore();
  const { horizontalPadding } = useResponsiveLayout();

  return (
    <View
      style={[
        styles.stickyBar,
        {
          backgroundColor: colors.background,
          borderTopColor: colors.borderSubtle,
          paddingHorizontal: horizontalPadding,
          paddingBottom: Math.max(insets.bottom, 12),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    gap: Spacing.sm,
  },
  pageHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: Spacing.sm,
  },
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  pageTitle: {
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 1,
  },
  pageHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionActionBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
    flexShrink: 0,
  },
  sectionActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  responsiveRow: {
    flexDirection: 'row',
    minWidth: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  stickyBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
  },
});
