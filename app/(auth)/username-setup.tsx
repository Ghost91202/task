import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AppText as Text } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { UsernameInput } from '../../components/social/UsernameInput';
import { useToastStore } from '../../components/ui/Toast';
import { socialProfileRepository } from '../../repositories/socialProfileRepository';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export default function UsernameSetupScreen() {
  const router = useRouter();
  const { signOut } = useAuthStore();
  const { colors } = useSettingsStore();
  const [ username, setUsername ] = useState( '' );
  const [ canClaim, setCanClaim ] = useState( false );
  const [ saving, setSaving ] = useState( false );

  const handleClaim = async () => {
    if ( !canClaim || saving ) return;
    setSaving( true );
    try {
      const claimed = await socialProfileRepository.claimUsername( username );
      useToastStore.getState().show( `Claimed @${ claimed }!`, 'success' );
      router.replace( '/(tabs)' );
    } catch ( error ) {
      useToastStore.getState().show(
        error instanceof Error ? error.message : 'Could not save username.',
        'error'
      );
    } finally {
      setSaving( false );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <Text style={[ styles.title, { color: colors.text } ]}>Choose Your @username</Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Pick a unique handle so study partners and friends can find you, invite you to Focus Rooms, or recognize your milestones.
            </Text>
          </View>

          <UsernameInput
            value={username}
            onChangeText={setUsername}
            onValidationChange={setCanClaim}
            label="Unique Handle"
          />

          <Text style={[ styles.note, { color: colors.textTertiary } ]}>
            Letters, numbers, underscores (_), and periods (.) · 3–24 characters · Private accounts never appear without permission.
          </Text>

          <Button
            title="Claim Username"
            onPress={() => void handleClaim()}
            loading={saving}
            disabled={!canClaim}
            size="lg"
            style={{ width: '100%' }}
          />

          <Button
            title="Switch Account"
            variant="ghost"
            onPress={() => {
              void signOut().then( () => router.replace( '/(auth)/login' ) ).catch( () => {} );
            }}
            style={{ width: '100%' }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: Spacing.xl, gap: Spacing.lg, justifyContent: 'center', flexGrow: 1 },
  hero: { gap: Spacing.sm },
  title: { fontSize: Typography.fontSize[ '2xl' ], fontWeight: '700' },
  subtitle: { fontSize: Typography.fontSize.sm, lineHeight: 20 },
  note: { fontSize: Typography.fontSize.xs, lineHeight: 18 },
} );
