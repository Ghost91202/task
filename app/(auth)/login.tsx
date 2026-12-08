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
import { Ionicons } from '@expo/vector-icons';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../../components/ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const { authError, setAuthenticatedUser, setGuestMode, setOnboardingCompleted } = useAuthStore();

  const [ email, setEmail ] = useState( '' );
  const [ password, setPassword ] = useState( '' );
  const [ showPassword, setShowPassword ] = useState( false );
  const [ loading, setLoading ] = useState( false );

  const handleLogin = async () => {
    if ( !email.trim() || !password ) {
      Alert.alert( 'Required Fields', 'Please enter your email and password.' );
      return;
    }

    setLoading( true );
    try {
      if ( !isSupabaseConfigured ) {
        Alert.alert(
          'Cloud Sign-In Unavailable',
          'Configure a valid Supabase project URL and public anon/publishable key. You can continue as a guest instead.'
        );
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword( {
        email: email.trim(),
        password,
      } );

      if ( error ) {
        Alert.alert( 'Sign In Failed', error.message );
        return;
      }

      if ( data.user ) {
        await setAuthenticatedUser( data.user );
        await setOnboardingCompleted();
        router.replace( '/(tabs)' );
      }
    } catch ( error: unknown ) {
      Alert.alert(
        'Error',
        error instanceof Error ? error.message : 'An unexpected error occurred'
      );
    } finally {
      setLoading( false );
    }
  };

  const handleContinueAsGuest = async () => {
    await setGuestMode( true );
    await setOnboardingCompleted();
    router.replace( '/(tabs)' );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Logo / Header */}
          <View style={styles.header}>
            <Text style={styles.logo}>🌱</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>Welcome Back</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Sign in to sync your study habits across devices.
            </Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            {authError && (
              <Text style={[ styles.subtitle, { color: colors.danger, alignSelf: 'center' } ]}>{authError}</Text>
            )}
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
                autoComplete="email"
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.passwordHeader}>
                <Text style={[ styles.label, { color: colors.textSecondary } ]}>PASSWORD</Text>
                <TouchableOpacity
                  onPress={() => router.push( '/(auth)/forgot-password' )}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Forgot password"
                >
                  <Text style={[ styles.forgotLink, { color: colors.accent } ]}>Forgot password?</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.passwordInputWrap}>
                <TextInput
                  style={[
                    styles.input,
                    styles.passwordInput,
                    {
                      backgroundColor: colors.surface,
                      color: colors.text,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="••••••••"
                  placeholderTextColor={colors.textTertiary}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleLogin()}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword( ( prev ) => !prev )}
                  style={styles.eyeBtn}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>

            <Button
              title="Sign In"
              onPress={handleLogin}
              loading={loading}
              variant="primary"
              size="lg"
              style={styles.signInBtn}
            />

            <Button
              title="Continue as Guest"
              onPress={handleContinueAsGuest}
              variant="outline"
              size="md"
            />
          </View>

          {/* Bottom links */}
          <View style={styles.footer}>
            <Text style={[ styles.footerText, { color: colors.textSecondary } ]}>
              Don&apos;t have an account?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.push( '/(auth)/register' )} hitSlop={10} accessibilityRole="button">
              <Text style={[ styles.linkText, { color: colors.accent } ]}>Sign Up</Text>
            </TouchableOpacity>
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
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  forgotLink: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
  passwordInputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 48,
  },
  eyeBtn: {
    position: 'absolute',
    right: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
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
  signInBtn: {
    marginTop: Spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing[ '2xl' ],
    minHeight: 48,
  },
  footerText: {
    fontSize: Typography.fontSize.sm,
  },
  linkText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
} );
