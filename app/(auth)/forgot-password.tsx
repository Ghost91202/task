import {AppText as Text} from '../../components/ui/AppText';
import { Alert } from '../../utils/appAlert';
import React, { useState } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../../components/ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();

  const [ email, setEmail ] = useState( '' );
  const [ loading, setLoading ] = useState( false );

  const handleReset = async () => {
    if ( !email.trim() ) {
      Alert.alert( 'Required', 'Please enter your account email.' );
      return;
    }

    setLoading( true );
    try {
      if ( !isSupabaseConfigured ) {
        Alert.alert(
          'Password Reset Unavailable',
          'Configure a valid Supabase project URL and public anon/publishable key before requesting a password reset.'
        );
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail( email.trim(), {
        redirectTo: Linking.createURL( 'reset-password' ),
      } );
      if ( error ) {
        Alert.alert( 'Error', error.message );
        return;
      }
      Alert.alert(
        'Password Reset Sent',
        'If an account exists for this email, password reset instructions have been dispatched.',
        [ { text: 'Back to Sign In', onPress: () => router.replace( '/(auth)/login' ) } ]
      );
    } catch ( error: unknown ) {
      Alert.alert(
        'Error',
        error instanceof Error ? error.message : 'Unable to request password reset.'
      );
    } finally {
      setLoading( false );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <TouchableOpacity onPress={() => router.replace( '/(auth)/login' )} style={styles.backBtn} hitSlop={10}>
            <Text style={[ styles.backText, { color: colors.accent } ]}>← Back to Login</Text>
          </TouchableOpacity>

          <View style={styles.header}>
            <Text style={styles.logo}>🔐</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>Reset Password</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Enter your email and we&apos;ll send you recovery instructions.
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>EMAIL</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                placeholder="you@domain.com"
                placeholderTextColor={colors.textTertiary}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <Button
              title="Send Instructions"
              onPress={handleReset}
              loading={loading}
              variant="primary"
              size="lg"
              style={{ marginTop: Spacing.sm }}
            />
          </View>
        </ScrollView>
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
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing[ '2xl' ],
  },
  backBtn: {
    marginBottom: Spacing.xl,
  },
  backText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing[ '2xl' ],
  },
  logo: {
    fontSize: 48,
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  subtitle: {
    fontSize: Typography.fontSize.sm,
    textAlign: 'center',
    maxWidth: 280,
  },
  form: {
    gap: Spacing.base,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wider,
  },
  input: {
    height: 50,
    borderRadius: BorderRadius.lg,
    paddingHorizontal: Spacing.base,
    fontSize: Typography.fontSize.base,
    borderWidth: 1,
  },
} );
