import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Button } from '../../components/ui/Button';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

function getLinkParams( url: string ): URLSearchParams {
  const [ urlWithoutFragment, fragment = '' ] = url.split( '#', 2 );
  const queryStart = urlWithoutFragment.indexOf( '?' );
  const params = new URLSearchParams(
    queryStart >= 0 ? urlWithoutFragment.slice( queryStart + 1 ) : ''
  );
  const fragmentParams = new URLSearchParams( fragment );
  fragmentParams.forEach( ( value, key ) => {
    if ( !params.has( key ) ) params.set( key, value );
  } );
  return params;
}

function getErrorMessage( error: unknown ): string {
  return error instanceof Error ? error.message : 'Unable to verify the password reset link.';
}

export default function ResetPasswordScreen() {
  const router = useRouter();
  const recoveryUrl = Linking.useLinkingURL();
  const { colors } = useSettingsStore();
  const [ isCheckingLink, setIsCheckingLink ] = useState( true );
  const [ isRecoveryValid, setIsRecoveryValid ] = useState( false );
  const [ isSubmitting, setIsSubmitting ] = useState( false );
  const [ password, setPassword ] = useState( '' );
  const [ confirmPassword, setConfirmPassword ] = useState( '' );
  const [ errorMessage, setErrorMessage ] = useState<string | null>( null );

  useEffect( () => {
    let isCurrent = true;

    const verifyRecoveryLink = async () => {
      if ( !recoveryUrl ) {
        setErrorMessage( 'Open this screen from the password reset email.' );
        setIsCheckingLink( false );
        return;
      }

      try {
        if ( !isSupabaseConfigured ) {
          throw new Error( 'Password reset is unavailable because Supabase is not configured.' );
        }

        const params = getLinkParams( recoveryUrl );
        const authError = params.get( 'error_description' ) ?? params.get( 'error' );
        if ( authError ) throw new Error( authError );
        if ( params.get( 'type' ) !== 'recovery' ) {
          throw new Error( 'This link is not a valid password reset link.' );
        }

        const code = params.get( 'code' );
        if ( code ) {
          const { error } = await supabase.auth.exchangeCodeForSession( code );
          if ( error ) throw error;
        } else {
          const accessToken = params.get( 'access_token' );
          const refreshToken = params.get( 'refresh_token' );
          if ( accessToken && refreshToken ) {
            const { error } = await supabase.auth.setSession( {
              access_token: accessToken,
              refresh_token: refreshToken,
            } );
            if ( error ) throw error;
          } else {
            const tokenHash = params.get( 'token_hash' );
            if ( !tokenHash ) throw new Error( 'The password reset link is incomplete or expired.' );
            const { error } = await supabase.auth.verifyOtp( {
              token_hash: tokenHash,
              type: 'recovery',
            } );
            if ( error ) throw error;
          }
        }

        if ( isCurrent ) {
          setIsRecoveryValid( true );
          setErrorMessage( null );
        }
      } catch ( error: unknown ) {
        if ( isCurrent ) setErrorMessage( getErrorMessage( error ) );
      } finally {
        if ( isCurrent ) setIsCheckingLink( false );
      }
    };

    void verifyRecoveryLink();
    return () => {
      isCurrent = false;
    };
  }, [ recoveryUrl ] );

  const handleUpdatePassword = async () => {
    if ( password.length < 6 ) {
      Alert.alert( 'Password Too Short', 'Password must be at least 6 characters.' );
      return;
    }
    if ( password !== confirmPassword ) {
      Alert.alert( 'Passwords Do Not Match', 'Enter the same password in both fields.' );
      return;
    }

    setIsSubmitting( true );
    try {
      const { error } = await supabase.auth.updateUser( { password } );
      if ( error ) throw error;
      Alert.alert( 'Password Updated', 'Your password has been changed.' );
      router.replace( '/(tabs)' );
    } catch ( error: unknown ) {
      Alert.alert( 'Password Update Failed', getErrorMessage( error ) );
    } finally {
      setIsSubmitting( false );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <KeyboardAvoidingView
        behavior={ Platform.OS === 'ios' ? 'padding' : undefined }
        style={ styles.keyboardView }
      >
        <View style={ styles.content }>
          <Text style={[ styles.title, { color: colors.text } ]}>Choose a New Password</Text>
          <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
            {isCheckingLink
              ? 'Verifying your password reset link...'
              : isRecoveryValid
                ? 'Enter a new password for your account.'
                : errorMessage}
          </Text>

          {isRecoveryValid && (
            <View style={ styles.form }>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                placeholder="New password"
                placeholderTextColor={ colors.textTertiary }
                value={ password }
                onChangeText={ setPassword }
                secureTextEntry
                autoCapitalize="none"
              />
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                placeholder="Confirm new password"
                placeholderTextColor={ colors.textTertiary }
                value={ confirmPassword }
                onChangeText={ setConfirmPassword }
                secureTextEntry
                autoCapitalize="none"
              />
              <Button
                title="Update Password"
                onPress={ handleUpdatePassword }
                loading={ isSubmitting }
                variant="primary"
                size="lg"
              />
            </View>
          )}

          {!isCheckingLink && !isRecoveryValid && (
            <Button
              title="Back to Sign In"
              onPress={() => router.replace( '/(auth)/login' )}
              variant="outline"
              size="lg"
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing[ '2xl' ],
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    marginBottom: Spacing.xl,
  },
  form: {
    gap: Spacing.base,
  },
  input: {
    height: 50,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    fontSize: Typography.fontSize.base,
    borderWidth: 1,
  },
} );
