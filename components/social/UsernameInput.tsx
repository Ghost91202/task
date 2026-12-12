import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { TextInputField } from '../ui/TextInput';
import { useSettingsStore } from '../../stores/settingsStore';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { normalizeUsername, validateUsernameFormat } from '../../utils/usernameUtils';
import { Typography } from '../../theme/typography';

interface UsernameInputProps {
  value: string;
  onChangeText: ( normalized: string ) => void;
  currentUsername?: string | null;
  onValidationChange?: ( isValidAndAvailable: boolean ) => void;
  label?: string;
}

export const UsernameInput: React.FC<UsernameInputProps> = ( {
  value,
  onChangeText,
  currentUsername = null,
  onValidationChange,
  label = 'Username',
} ) => {
  const { colors } = useSettingsStore();
  const [ checking, setChecking ] = useState( false );
  const [ status, setStatus ] = useState<{
    valid: boolean;
    available: boolean;
    message: string | null;
  }>( { valid: false, available: false, message: null } );

  useEffect( () => {
    const clean = normalizeUsername( value );
    if ( !clean ) {
      const reset = setTimeout(() => setStatus({valid:false,available:false,message:null}), 0);
      onValidationChange?.( false );
      return () => clearTimeout(reset);
    }

    if ( currentUsername && clean === currentUsername.toLowerCase() ) {
      const currentTimer = setTimeout(() => setStatus({valid:true,available:true,message:'Current username'}),0);
      onValidationChange?.( true );
      return () => clearTimeout(currentTimer);
    }

    const fmt = validateUsernameFormat( clean );
    if ( !fmt.valid ) {
      const invalidTimer = setTimeout(() => setStatus({valid:false,available:false,message:fmt.reason}),0);
      onValidationChange?.( false );
      return () => clearTimeout(invalidTimer);
    }

    onValidationChange?.(false);
    let active = true;
    const checkingTimer = setTimeout(() => setChecking(true), 0);
    const timer = setTimeout( () => {
      void socialProfileRepository
        .checkUsernameAvailability( clean )
        .then( ( res ) => {
          if ( !active ) return;
          setStatus( {
            valid: res.valid,
            available: res.available,
            message: res.reason,
          } );
          onValidationChange?.( res.valid && res.available );
        } )
        .catch(() => {
          if (active) setStatus({valid: true, available: false, message: 'Connect to check availability.'});
        })
        .finally( () => {
          if ( active ) setChecking( false );
        } );
    }, 360 );

    return () => {
      active = false;
      clearTimeout( timer );
      clearTimeout(checkingTimer);
    };
  }, [ currentUsername, onValidationChange, value ] );

  return (
    <View style={styles.wrap}>
      <TextInputField
        label={label}
        value={value}
        onChangeText={( txt ) => onChangeText( txt.replace( /\s+/g, '' ) )}
        placeholder="karan.codes"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={24}
        errorText={status.message && !status.available ? status.message : undefined}
        rightAccessory={
          checking ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : value.trim() ? (
            <Ionicons
              name={status.valid && status.available ? 'checkmark-circle' : 'alert-circle'}
              size={20}
              color={status.valid && status.available ? colors.success : colors.danger}
            />
          ) : null
        }
      />
      {status.valid && status.available && status.message ? (
        <Text style={[ styles.okText, { color: colors.success } ]}>@{normalizeUsername( value )} · {status.message}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: { gap: 4 },
  okText: { fontSize: Typography.fontSize.xs, fontWeight: '600' },
} );
