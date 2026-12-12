import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing } from '../../theme/spacing';

interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  keyboardAware?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}

export const ScreenContainer: React.FC<ScreenContainerProps> = ( {
  children,
  scroll = false,
  edges = [ 'top' ],
  keyboardAware = false,
  contentStyle,
  style,
} ) => {
  const { colors, contentDensity } = useSettingsStore();
  const horizontalPad = contentDensity === 'compact' ? Spacing.sm : Spacing.md;

  const inner = scroll ? (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        { paddingHorizontal: horizontalPad },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[ styles.flex, { paddingHorizontal: horizontalPad }, contentStyle ]}>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={[ styles.flex, { backgroundColor: colors.background }, style ]} edges={edges}>
      {keyboardAware ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.flex}
        >
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create( {
  flex: { flex: 1 },
  scrollContent: {
    paddingBottom: Spacing[ '4xl' ],
  },
} );
