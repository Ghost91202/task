import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useSettingsStore } from '../../stores/settingsStore';
import { useResponsiveLayout } from './ResponsiveLayout';
import { Spacing } from '../../theme/spacing';

interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  keyboardAware?: boolean;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}

export const ScreenContainer: React.FC<ScreenContainerProps> = ( {
  children,
  scroll = false,
  edges = [ 'top' ],
  keyboardAware = false,
  header,
  footer,
  contentStyle,
  style,
} ) => {
  const { colors } = useSettingsStore();
  const { horizontalPadding } = useResponsiveLayout();

  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        { paddingHorizontal: horizontalPadding },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[ styles.flex, { paddingHorizontal: horizontalPadding }, contentStyle ]}>
      {children}
    </View>
  );

  const body = (
    <>
      {header ? (
        <View style={{ paddingHorizontal: horizontalPadding, paddingTop: Spacing.xs }}>
          {header}
        </View>
      ) : null}
      {inner}
      {footer}
    </>
  );

  return (
    <SafeAreaView
      style={[ styles.flex, styles.rootClip, { backgroundColor: colors.background }, style ]}
      edges={edges}
    >
      {keyboardAware ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.flex}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create( {
  flex: { flex: 1, minWidth: 0 },
  rootClip: { overflow: 'hidden', width: '100%' },
  scrollContent: {
    paddingBottom: Spacing[ '4xl' ],
  },
} );
