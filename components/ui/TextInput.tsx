import React, { useState } from 'react';
import {
  Platform,
  View,
  TextInput as RNTextInput,
  TouchableOpacity,
  StyleSheet,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface AppTextInputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  errorText?: string;
  successText?: string;
  disabled?: boolean;
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
  rightAccessory?: React.ReactNode;
}

export const TextInputField: React.FC<AppTextInputProps> = ( {
  label,
  helperText,
  errorText,
  successText,
  disabled = false,
  onClear,
  containerStyle,
  rightAccessory,
  style,
  multiline,
  value,
  onFocus,
  onBlur,
  ...props
} ) => {
  const { colors } = useSettingsStore();
  const [ focused, setFocused ] = useState( false );

  const borderColor = errorText
    ? colors.danger
    : successText
      ? colors.success
      : focused
        ? colors.accent
        : colors.border;

  return (
    <View style={[ styles.wrapper, { opacity: disabled ? 0.6 : 1 }, containerStyle ]}>
      {label ? (
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surfaceSecondary,
            borderColor,
            minHeight: multiline ? 96 : 48,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        <RNTextInput
          editable={!disabled && props.editable !== false}
          value={value}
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
        {onClear && typeof value === 'string' && value.length > 0 && !disabled ? (
          <TouchableOpacity
            onPress={onClear}
            accessibilityRole="button"
            accessibilityLabel="Clear input"
            style={styles.clearBtn}
          >
            <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ) : null}
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>
      {errorText ? (
        <Text style={[ styles.helper, { color: colors.danger } ]} accessibilityLiveRegion="polite">
          {errorText}
        </Text>
      ) : successText ? (
        <Text style={[ styles.helper, { color: colors.success } ]} accessibilityLiveRegion="polite">
          {successText}
        </Text>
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
  clearBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accessory: {
    marginLeft: Spacing.sm,
  },
  helper: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 16,
  },
} );
