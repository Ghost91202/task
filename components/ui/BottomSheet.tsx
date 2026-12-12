import React from 'react';
import {
  Modal,
  View,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ( {
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
} ) => {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isReduced ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={[ styles.backdrop, { backgroundColor: colors.overlay } ]}>
          <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
          <SafeAreaView
            edges={[ 'bottom' ]}
            style={[ styles.sheet, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
          >
            <View style={[ styles.handle, { backgroundColor: colors.border } ]} />
            {( title || subtitle ) ? (
              <View style={styles.header}>
                <View style={styles.headerCopy}>
                  {title ? <Text style={[ styles.title, { color: colors.text } ]}>{title}</Text> : null}
                  {subtitle ? (
                    <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>{subtitle}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close sheet"
                  style={styles.closeBtn}
                >
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : null}
            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </SafeAreaView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create( {
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: BorderRadius[ '2xl' ],
    borderTopRightRadius: BorderRadius[ '2xl' ],
    borderTopWidth: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.base,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: Spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  headerCopy: {
    flex: 1,
  },
  title: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    paddingBottom: Spacing.md,
  },
  footer: {
    paddingTop: Spacing.sm,
    zIndex: 2,
  },
} );
