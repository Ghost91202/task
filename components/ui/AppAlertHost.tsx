import React from 'react';
import { Modal, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { create } from 'zustand';
import type { AlertButton } from 'react-native';
import { AppText as Text } from './AppText';
import { Button } from './Button';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface QueuedAlert {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
}

interface AppAlertState {
  queue: QueuedAlert[];
  enqueue: ( title: string, message?: string, buttons?: AlertButton[] ) => void;
  dismissTop: () => void;
}

let nextAlertId = 1;

export const useAppAlertStore = create<AppAlertState>( ( set ) => ( {
  queue: [],
  enqueue: ( title, message, buttons ) => {
    const normalizedButtons: AlertButton[] = buttons && buttons.length > 0
      ? buttons
      : [ { text: 'OK', style: 'default' } ];
    set( ( state ) => ( {
      queue: [
        ...state.queue,
        { id: nextAlertId++, title, message, buttons: normalizedButtons },
      ],
    } ) );
  },
  dismissTop: () => {
    set( ( state ) => ( { queue: state.queue.slice( 1 ) } ) );
  },
} ) );

export const AppAlertHost: React.FC = () => {
  const top = useAppAlertStore( ( state ) => state.queue[ 0 ] ?? null );
  const dismissTop = useAppAlertStore( ( state ) => state.dismissTop );
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();

  if ( !top ) return null;

  const cancelButton = top.buttons.find( ( b ) => b.style === 'cancel' );
  const actionButtons = top.buttons.filter( ( b ) => b.style !== 'cancel' );

  const handlePress = ( button?: AlertButton ) => {
    dismissTop();
    button?.onPress?.();
  };

  return (
    <Modal
      visible
      transparent
      animationType={reducedMotion || systemReducedMotion ? 'none' : 'fade'}
      onRequestClose={() => handlePress( cancelButton )}
    >
      <SafeAreaView style={[ styles.overlay, { backgroundColor: colors.overlay } ]}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityViewIsModal
        >
          <Text style={[ styles.title, { color: colors.text } ]}>{top.title}</Text>
          {top.message ? (
            <Text style={[ styles.message, { color: colors.textSecondary } ]}>{top.message}</Text>
          ) : null}
          <View style={top.buttons.length > 2 ? styles.actionsColumn : styles.actionsRow}>
            {cancelButton ? (
              <Button
                title={cancelButton.text || 'Cancel'}
                onPress={() => handlePress( cancelButton )}
                variant="outline"
                size="md"
                style={top.buttons.length > 2 ? undefined : styles.btnFlex}
              />
            ) : null}
            {actionButtons.map( ( btn, idx ) => (
              <Button
                key={`${ btn.text ?? 'ok' }-${ idx }`}
                title={btn.text || 'OK'}
                onPress={() => handlePress( btn )}
                variant={btn.style === 'destructive' ? 'danger' : 'primary'}
                size="md"
                style={top.buttons.length > 2 ? undefined : styles.btnFlex}
              />
            ) )}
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
    maxWidth: 400,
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
  message: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.lg,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  actionsColumn: {
    gap: Spacing.sm,
  },
  btnFlex: {
    flex: 1,
  },
} );
