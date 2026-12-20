import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface FullScreenEditorProps {
  title: string;
  subtitle?: string;
  primaryLabel?: string;
  hideHeaderPrimaryAction?: boolean;
  onBack: () => void;
  onPrimaryAction: () => void | Promise<void>;
  hasUnsavedChanges?: boolean;
  saving?: boolean;
  children: React.ReactNode;
}

export const FullScreenEditor: React.FC<FullScreenEditorProps> = ( {
  title,
  subtitle,
  primaryLabel = 'Save',
  hideHeaderPrimaryAction = false,
  onBack,
  onPrimaryAction,
  hasUnsavedChanges = false,
  saving = false,
  children,
} ) => {
  const { colors } = useSettingsStore();
  const [ discardDialogVisible, setDiscardDialogVisible ] = useState( false );

  const handleBackPress = () => {
    if ( hasUnsavedChanges ) {
      setDiscardDialogVisible( true );
      return;
    }
    onBack();
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={handleBackPress}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={1}>{title}</Text>
          {subtitle ? (
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]} numberOfLines={1}>{subtitle}</Text>
          ) : null}
        </View>
        {!hideHeaderPrimaryAction && (
          <Button
            title={primaryLabel}
            onPress={() => void onPrimaryAction()}
            loading={saving}
            size="sm"
          />
        )}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>

      <Dialog
        visible={discardDialogVisible}
        title="Discard unsaved changes?"
        description="You have unsaved edits on this screen. Going back now will discard them."
        confirmLabel="Discard"
        confirmVariant="danger"
        onClose={() => setDiscardDialogVisible( false )}
        onConfirm={() => {
          setDiscardDialogVisible( false );
          onBack();
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create( {
  container: { flex: 1 },
  flex: { flex: 1, width: '100%' },
  scroll: { flex: 1, width: '100%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 58,
  },
  backBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  content: {
    width: '100%',
    maxWidth: '100%',
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing[ '4xl' ],
  },
} );
