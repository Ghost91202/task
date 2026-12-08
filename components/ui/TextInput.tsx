import React, { useState } from 'react';
import {
  Platform,
  View,
  TextInput as RNTextInput,
  StyleSheet,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface AppTextInputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  errorText?: string;
  containerStyle?: StyleProp<ViewStyle>;
  rightAccessory?: React.ReactNode;
}

export const TextInputField: React.FC<AppTextInputProps> = ( {
  label,
  helperText,
  errorText,
  containerStyle,
  rightAccessory,
  style,
  multiline,
  onFocus,
  onBlur,
  ...props
} ) => {
  const { colors } = useSettingsStore();
  const [ focused, setFocused ] = useState( false );

  return (
    <View style={[ styles.wrapper, containerStyle ]}>
      {label ? (
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surfaceSecondary,
            borderColor: errorText ? colors.danger : focused ? colors.accent : colors.border,
            minHeight: multiline ? 96 : 48,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        <RNTextInput
          placeholderTextColor={colors.textTertiary}
          multiline={multiline}
          onFocus={( e ) => {
            setFocused( true );
            onFocus?.( e );
          }}
          onBlur={( e ) => {
            setFocused( false );
            onBlur?.( e );
          }}
          style={[
            styles.input,
            {
              color: colors.text,
              textAlignVertical: multiline ? 'top' : 'center',
              paddingTop: multiline ? Spacing.md : 0,
            },
            Platform.OS === 'web' ? ( { outlineStyle: 'none' } as never ) : undefined,
            style,
          ]}
          {...props}
        />
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>
      {errorText ? (
        <Text style={[ styles.helper, { color: colors.danger } ]}>{errorText}</Text>
      ) : helperText ? (
        <Text style={[ styles.helper, { color: colors.textSecondary } ]}>{helperText}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  wrapper: {
    gap: 6,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wider,
    textTransform: 'uppercase',
  },
  inputRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.md,
  },
  input: {
    flex: 1,
    fontSize: Typography.fontSize.sm,
    minHeight: 46,
    paddingVertical: Spacing.sm,
  },
  accessory: {
    marginLeft: Spacing.sm,
  },
  helper: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
} );
