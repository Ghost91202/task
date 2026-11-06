import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '../stores/authStore';
import { useTimerStore } from '../stores/timerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useSubjectStore } from '../stores/subjectStore';
import { syncPendingChanges } from '../services/supabase/syncService';

export default function RootLayout() {
  const initializeAuth = useAuthStore( ( state ) => state.initializeAuth );
  const isLoading = useAuthStore( ( state ) => state.isLoading );
  const user = useAuthStore( ( state ) => state.user );
  const isGuest = useAuthStore( ( state ) => state.isGuest );
  const hasCompletedOnboarding = useAuthStore( ( state ) => state.hasCompletedOnboarding );
  const initTimer = useTimerStore( ( state ) => state.initTimer );
  const clearSubjects = useSubjectStore( ( state ) => state.clearSubjects );
  const loadPreferences = useSettingsStore( ( state ) => state.loadPreferences );
  const resolvedTheme = useSettingsStore( ( state ) => state.resolvedTheme );
  const router = useRouter();
  const segments = useSegments();

  useEffect( () => {
    void initializeAuth();
  }, [ initializeAuth ] );

  const activeUserId = user?.id ?? ( isGuest ? 'guest_user' : null );

  useEffect( () => {
    if ( !isLoading && activeUserId ) {
      void initTimer( activeUserId );
    }
  }, [ activeUserId, initTimer, isLoading ] );

  useEffect( () => {
    clearSubjects();
  }, [ activeUserId, clearSubjects ] );


  useEffect( () => {
    if ( isLoading || isGuest || !user?.id ) return;

    const sync = () => {
      void syncPendingChanges( user.id ).catch( ( error ) => {
        console.error( '[Supabase Sync] Queue processing failed:', error );
      } );
    };

    void syncPendingChanges( user.id, true ).catch( ( error ) => {
      console.error( '[Supabase Sync] Could not prepare queued changes:', error );
    } );
    return NetInfo.addEventListener( ( state ) => {
      if ( state.isConnected ) sync();
    } );
  }, [ isGuest, isLoading, user?.id ] );
  useEffect( () => {
    if ( isLoading ) return;

    const activeGroup = segments[ 0 ];
    const isAuthRoute = activeGroup === '(auth)';
    const isPasswordResetRoute = segments.join( '/' ) === '(auth)/reset-password';
    const isOnboardingRoute = activeGroup === '(onboarding)';

    if ( !user && !isGuest ) {
      if ( !isAuthRoute && !isOnboardingRoute ) {
        router.replace( hasCompletedOnboarding ? '/(auth)/login' : '/(onboarding)' );
      }
      return;
    }

    if (
      ( user && !isGuest && isAuthRoute && !isPasswordResetRoute ) ||
      ( ( user || isGuest ) && isOnboardingRoute )
    ) {
      router.replace( '/(tabs)' );
    }
  }, [ hasCompletedOnboarding, isGuest, isLoading, router, segments, user ] );

  useEffect( () => {
    if ( !isLoading ) {
      void loadPreferences( activeUserId ?? 'guest_user' );
    }
  }, [ activeUserId, isLoading, loadPreferences ] );

  if ( isLoading ) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'fade',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(onboarding)/index" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/register" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/forgot-password" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/reset-password" options={{ headerShown: false }} />
        </Stack>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
