import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { Button } from '../../components/ui/Button';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { storage } from '../../utils/storage';
import {
  isDigitalWellbeingModuleAvailable,
  openAccessibilitySettings,
  setAccessibilityConsent,
} from '../../modules/digital-wellbeing';

const GOALS = [
  { id: 'exam', label: 'Prepare for Exams', icon: '📝' },
  { id: 'coding', label: 'Master Coding & Projects', icon: '💻' },
  { id: 'habit', label: 'Build Daily Consistency', icon: '🌱' },
  { id: 'deep_work', label: 'Deep Focused Work', icon: '⚡' },
];

const TARGETS = [
  { minutes: 60, label: '1 hour / day', desc: 'Light & consistent' },
  { minutes: 120, label: '2 hours / day', desc: 'Standard balance (Recommended)' },
  { minutes: 240, label: '4 hours / day', desc: 'Intensive study' },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useSettingsStore();
  const { setOnboardingCompleted, setGuestMode, updateDailyGoal } = useAuthStore();
  const hasAccessibilityDisclosure = Platform.OS === 'android' && isDigitalWellbeingModuleAvailable;
  const notificationStep = hasAccessibilityDisclosure ? 4 : 3;
  const readyStep = notificationStep + 1;

  const [ step, setStep ] = useState( 0 );
  const [ selectedGoal, setSelectedGoal ] = useState( 'habit' );
  const [ selectedTarget, setSelectedTarget ] = useState( 120 );

  const handleFinish = async ( isGuest: boolean = true ) => {
    await setGuestMode( isGuest );
    await setOnboardingCompleted();
    await updateDailyGoal( selectedTarget );
    router.replace( '/(tabs)' );
  };

  const handleNext = async () => {
    if ( step === notificationStep ) {
      try {
        if ( Platform.OS !== 'web' ) {
          const Notifications = await import( 'expo-notifications' );
          await Notifications.requestPermissionsAsync();
        }
      } catch { }
      setStep( readyStep );
    } else if ( step < readyStep ) {
      setStep( step + 1 );
    } else {
      await handleFinish( true );
    }
  };

  const handleAccessibilityConsent = () => {
    setAccessibilityConsent( true );
    setStep( notificationStep );
    openAccessibilitySettings();
  };

  const handleContinueWithoutRestrictions = () => {
    setAccessibilityConsent( false );
    setStep( notificationStep );
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]}>
      {/* Top bar with Skip button */}
      <View style={styles.topBar}>
        <View style={styles.stepIndicator}>
          {Array.from( { length: readyStep + 1 }, ( _, i ) => i ).map( ( i ) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: i === step ? colors.accent : colors.surfaceSecondary,
                  width: i === step ? 24 : 8,
                },
              ]}
            />
          ) )}
        </View>

        {step < readyStep && (
          <TouchableOpacity onPress={() => handleFinish( true )} hitSlop={12}>
            <Text style={[ styles.skipText, { color: colors.textSecondary } ]}>Skip</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {step === 0 && (
          <View style={styles.slide}>
            <Text style={styles.heroEmoji}>🌱</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Focus Without Distraction
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              A calm, minimalist study companion designed to cultivate deep work habits and track your true productivity.
            </Text>
          </View>
        )}

        {step === 1 && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              What is your primary goal?
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              We&apos;ll tailor your daily dashboard and session recommendations.
            </Text>

            <View style={styles.optionsList}>
              {GOALS.map( ( g ) => {
                const isSelected = selectedGoal === g.id;
                return (
                  <TouchableOpacity
                    key={g.id}
                    onPress={() => setSelectedGoal( g.id )}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? colors.surface : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text style={styles.optionIcon}>{g.icon}</Text>
                    <Text
                      style={[
                        styles.optionLabel,
                        { color: isSelected ? colors.accent : colors.text },
                      ]}
                    >
                      {g.label}
                    </Text>
                  </TouchableOpacity>
                );
              } )}
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.slide}>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Daily Study Target
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              How much focused study time do you aspire to achieve each day?
            </Text>

            <View style={styles.optionsList}>
              {TARGETS.map( ( t ) => {
                const isSelected = selectedTarget === t.minutes;
                return (
                  <TouchableOpacity
                    key={t.minutes}
                    onPress={() => setSelectedTarget( t.minutes )}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? colors.surface : colors.surfaceSecondary,
                        borderColor: isSelected ? colors.accent : 'transparent',
                      },
                    ]}
                  >
                    <View>
                      <Text
                        style={[
                          styles.optionLabel,
                          { color: isSelected ? colors.accent : colors.text },
                        ]}
                      >
                        {t.label}
                      </Text>
                      <Text style={[ styles.optionDesc, { color: colors.textSecondary } ]}>
                        {t.desc}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              } )}
            </View>
          </View>
        )}

        {hasAccessibilityDisclosure && step === 3 && (
          <View style={styles.slide}>
            <Text style={styles.heroEmoji}>⛨</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Optional app restrictions
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              If you enable this feature, Focus uses Android Accessibility access to read the foreground app&apos;s package identifier when the active window changes. It compares that identifier with apps and schedules you selected, then returns you to Home during an active restriction. It does not inspect screen text, passwords, or other content, and does not send foreground identifiers to Focus&apos;s servers.
            </Text>
            <Text style={[ styles.disclosureNote, { color: colors.textSecondary } ]}>
              You must enable the service in Android Settings. You can revoke it there at any time. Usage tracking is a separate optional access.
            </Text>
          </View>
        )}

        {step === notificationStep && (
          <View style={styles.slide}>
            <Text style={styles.heroEmoji}>🔔</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>
              Stay in the Flow
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Allow notifications so we can gently inform you when your focus period or break timer finishes, even if your phone is locked.
            </Text>
          </View>
        )}

        {step === readyStep && (
          <View style={styles.slide}>
            <Text style={styles.heroEmoji}>✨</Text>
            <Text style={[ styles.title, { color: colors.text } ]}>
              You&apos;re Ready
            </Text>
            <Text style={[ styles.subtitle, { color: colors.textSecondary } ]}>
              Start studying right away as a guest or sign in to sync seamlessly with the cloud.
            </Text>

            <View style={styles.authButtons}>
              <Button
                title="Continue as Guest"
                onPress={() => handleFinish( true )}
                variant="primary"
                size="lg"
                style={styles.fullWidth}
              />
              <Button
                title="Sign In with Account"
                onPress={async () => {
                  await storage.setPendingOnboardingDailyGoal( selectedTarget );
                  await setOnboardingCompleted();
                  router.push( '/(auth)/login' );
                }}
                variant="outline"
                size="md"
                style={styles.fullWidth}
              />
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Action Bar */}
      {step < readyStep && (
        <View style={styles.bottomBar}>
          {hasAccessibilityDisclosure && step === 3 ? (
            <View style={styles.accessibilityActions}>
              <Button
                title="I agree and open Android Settings"
                onPress={handleAccessibilityConsent}
                variant="primary"
                size="md"
                style={styles.fullWidth}
              />
              <Button
                title="Continue without restrictions"
                onPress={handleContinueWithoutRestrictions}
                variant="outline"
                size="md"
                style={styles.fullWidth}
              />
            </View>
          ) : (
            <Button
              title={step === notificationStep ? 'Enable & Continue' : 'Continue'}
              onPress={handleNext}
              variant="primary"
              size="lg"
              style={styles.fullWidth}
            />
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    height: 48,
  },
  stepIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  skipText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '500',
  },
  contentContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing[ '2xl' ],
  },
  slide: {
    alignItems: 'center',
  },
  heroEmoji: {
    fontSize: 56,
    marginBottom: Spacing.xl,
  },
  title: {
    fontSize: Typography.fontSize[ '2xl' ],
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: Typography.fontSize.base,
    textAlign: 'center',
    lineHeight: Typography.fontSize.base * 1.5,
    marginBottom: Spacing[ '2xl' ],
    maxWidth: 320,
  },
  optionsList: {
    width: '100%',
    gap: Spacing.md,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.base,
    borderRadius: BorderRadius.xl,
    borderWidth: 1.5,
  },
  optionIcon: {
    fontSize: 24,
    marginRight: Spacing.base,
  },
  optionLabel: {
    fontSize: Typography.fontSize.md,
    fontWeight: '600',
  },
  optionDesc: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  bottomBar: {
    padding: Spacing.xl,
  },
  accessibilityActions: {
    gap: Spacing.sm,
  },
  disclosureNote: {
    fontSize: Typography.fontSize.sm,
    lineHeight: Typography.fontSize.sm * 1.5,
    textAlign: 'center',
    maxWidth: 320,
  },
  fullWidth: {
    width: '100%',
  },
  authButtons: {
    width: '100%',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
} );
