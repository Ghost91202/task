import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../../components/ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const { setAuthenticatedUser, setOnboardingCompleted } = useAuthStore();

  const [ name, setName ] = useState( '' );
  const [ email, setEmail ] = useState( '' );
  const [ password, setPassword ] = useState( '' );
  const [ loading, setLoading ] = useState( false );

  const handleRegister = async () => {
    if ( !email || !password || !name ) {
      Alert.alert( 'Required Fields', 'Please fill in all fields.' );
      return;
    }

    if ( password.length < 6 ) {
      Alert.alert( 'Password Too Short', 'Password must be at least 6 characters.' );
      return;
    }

    setLoading( true );
    try {
      if ( !isSupabaseConfigured ) {
        Alert.alert(
          'Cloud Sign-Up Unavailable',
          'Configure a valid Supabase project URL and public anon/publishable key before creating an account.'
        );
        return;
      }

      const { data, error } = await supabase.auth.signUp( {
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: name.trim(),
          },
        },
      } );

      if ( error ) {
        Alert.alert( 'Registration Failed', error.message );
        return;
      }

      if ( data.user ) {
        if ( !data.session ) {
          Alert.alert(
            'Confirm Your Email',
            'Your account was created. Confirm your email address, then sign in.'
          );
          router.replace( '/(auth)/login' );
          return;
        }

        await setAuthenticatedUser( data.user );
        await setOnboardingCompleted();
        Alert.alert(
          'Account Created',
          'Your account has been successfully created. Welcome to Focus!'
        );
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

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.logo}>✨</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>Create Account</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Begin your journey toward distraction-free mastery.
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>NAME</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                placeholder="Alex Morgan"
                placeholderTextColor={colors.textTertiary}
                value={name}
                onChangeText={setName}
              />
            </View>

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

            <View style={styles.inputGroup}>
              <Text style={[ styles.label, { color: colors.textSecondary } ]}>PASSWORD</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                placeholder="At least 6 characters"
                placeholderTextColor={colors.textTertiary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
            </View>

            <Button
              title="Create Account"
              onPress={handleRegister}
              loading={loading}
              variant="primary"
              size="lg"
              style={styles.btn}
            />
          </View>

          <View style={styles.footer}>
            <Text style={[ styles.footerText, { color: colors.textSecondary } ]}>
              Already have an account?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.back()}>
              <Text style={[ styles.linkText, { color: colors.accent } ]}>Sign In</Text>
            </TouchableOpacity>
          </View>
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
  btn: {
    marginTop: Spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing[ '2xl' ],
  },
  footerText: {
    fontSize: Typography.fontSize.sm,
  },
  linkText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
  },
} );
