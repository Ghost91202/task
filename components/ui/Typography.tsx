import {AppText as Text} from './AppText';
import React from 'react';
import { type TextProps, StyleSheet } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography as Typo } from '../../theme/typography';

interface CustomTextProps extends TextProps {
  color?: string;
  weight?: 'regular' | 'medium' | 'semiBold' | 'bold';
  align?: 'left' | 'center' | 'right';
}

export const Title: React.FC<CustomTextProps> = ({ children, style, color, weight = 'bold', align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.title,
        { color: color || colors.text, textAlign: align, fontWeight: weight === 'bold' ? '700' : '600' },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const Subtitle: React.FC<CustomTextProps> = ({ children, style, color, weight = 'medium', align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.subtitle,
        { color: color || colors.textSecondary, textAlign: align, fontWeight: weight === 'medium' ? '500' : '400' },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const Body: React.FC<CustomTextProps> = ({ children, style, color, weight = 'regular', align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.body,
        { color: color || colors.text, textAlign: align, fontWeight: weight === 'bold' ? '700' : weight === 'medium' ? '500' : '400' },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const Caption: React.FC<CustomTextProps> = ({ children, style, color, align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.caption,
        { color: color || colors.textTertiary, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const ScreenTitle: React.FC<CustomTextProps> = ({ children, style, color, align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.screenTitle,
        { color: color || colors.text, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const SectionTitle: React.FC<CustomTextProps> = ({ children, style, color, align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.sectionTitle,
        { color: color || colors.text, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const Metadata: React.FC<CustomTextProps> = ({ children, style, color, align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.metadata,
        { color: color || colors.textSecondary, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const NumericStat: React.FC<CustomTextProps> = ({ children, style, color, align = 'left', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      tabularNums
      style={[
        styles.numericStat,
        { color: color || colors.text, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

export const Monospace: React.FC<CustomTextProps> = ({ children, style, color, align = 'center', ...props }) => {
  const { colors } = useSettingsStore();
  return (
    <Text
      style={[
        styles.monospace,
        { color: color || colors.text, textAlign: align },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  );
};

const styles = StyleSheet.create({
  title: {
    fontSize: Typo.fontSize['2xl'],
    lineHeight: Typo.fontSize['2xl'] * 1.25,
    letterSpacing: Typo.letterSpacing.tight,
  },
  subtitle: {
    fontSize: Typo.fontSize.base,
    lineHeight: Typo.fontSize.base * 1.4,
  },
  body: {
    fontSize: Typo.fontSize.base,
    lineHeight: Typo.fontSize.base * 1.5,
  },
  caption: {
    fontSize: Typo.fontSize.xs,
    lineHeight: Typo.fontSize.xs * 1.4,
    letterSpacing: Typo.letterSpacing.wide,
  },
  screenTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  metadata: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  numericStat: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  monospace: {
    fontSize: Typo.fontSize['5xl'],
    fontVariant: ['tabular-nums'],
    letterSpacing: Typo.letterSpacing.wider,
    fontWeight: '300',
  },
});
