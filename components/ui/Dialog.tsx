import React from 'react';
import { Modal, View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface DialogProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  onConfirm?: () => void;
  confirmVariant?: 'primary' | 'danger';
  cancelLabel?: string;
  loading?: boolean;
}

export const Dialog: React.FC<DialogProps> = ( {
  visible,
  onClose,
  title,
  description,
  children,
  confirmLabel,
  onConfirm,
  confirmVariant = 'primary',
  cancelLabel = 'Cancel',
  loading = false,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <SafeAreaView style={[ styles.overlay, { backgroundColor: colors.overlay } ]}>
        <View style={[ styles.card, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
          <Text style={[ styles.title, { color: colors.text } ]}>{title}</Text>
          {description ? (
            <Text style={[ styles.description, { color: colors.textSecondary } ]}>{description}</Text>
          ) : null}
          {children ? (
            <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : null}
          <View style={styles.actions}>
            <Button
              title={cancelLabel}
              onPress={onClose}
              variant="outline"
              size="md"
              style={styles.btn}
            />
            {confirmLabel && onConfirm ? (
              <Button
                title={confirmLabel}
                onPress={onConfirm}
                variant={confirmVariant}
                size="md"
                loading={loading}
                style={styles.btn}
              />
            ) : null}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create( {
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '85%',
    borderRadius: BorderRadius[ '2xl' ],
    borderWidth: 1,
    padding: Spacing.xl,
  },
  title: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  description: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.md,
  },
  content: {
    marginBottom: Spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  btn: {
    flex: 1,
  },
} );
