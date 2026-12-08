import {AppText as Text} from './AppText';
// Subtle Connection and Sync Status Pill
// Displays offline/online/syncing state cleanly without cluttering the screen.

import React from 'react';
import { TouchableOpacity, StyleSheet, ActivityIndicator, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStudyStore } from '../../stores/studyStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { syncManager } from '../../services/sync/syncManager';
import { useAuthStore } from '../../stores/authStore';
import * as Haptics from 'expo-haptics';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

export function SyncStatusPill() {
  const { syncState, pendingQueueCount, blockedQueueCount } = useStudyStore();
  const { colors, hapticsEnabled } = useSettingsStore();
  const { user, isGuest } = useAuthStore();
  const userId = user?.id || 'guest_user';

  if ( isGuest || !user ) {
    return (
      <View style={[ styles.container, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
        <Ionicons name="phone-portrait-outline" size={12} color={colors.textSecondary} />
        <Text style={[ styles.label, { color: colors.textSecondary, marginLeft: 4 } ]}>Local</Text>
      </View>
    );
  }

  const handlePress = () => {
    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Light ).catch( () => {} );
    }
    void syncManager.syncNow( userId, blockedQueueCount > 0 );
  };

  // If online and fully synced with 0 pending, show minimal discrete pill or nothing
  if ( syncState === 'synced' && pendingQueueCount === 0 && blockedQueueCount === 0 ) {
    return (
      <View style={[ styles.container, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle } ]}>
        <View style={[ styles.dot, { backgroundColor: colors.success } ]} />
        <Text style={[ styles.label, { color: colors.textSecondary } ]}>Synced</Text>
      </View>
    );
  }

  if ( syncState === 'syncing' ) {
    return (
      <View style={[ styles.container, { backgroundColor: colors.surfaceSecondary, borderColor: colors.accent } ]}>
        <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.65 }] }} />
        <Text style={[ styles.label, { color: colors.accent, marginLeft: 2 } ]}>Syncing...</Text>
      </View>
    );
  }

  if ( syncState === 'offline' ) {
    return (
      <View style={[ styles.container, { backgroundColor: colors.surfaceSecondary, borderColor: colors.warning } ]}>
        <Ionicons name="cloud-offline-outline" size={13} color={colors.warning} />
        <Text style={[ styles.label, { color: colors.textSecondary, marginLeft: 4 } ]}>
          Offline {pendingQueueCount > 0 ? `(${ pendingQueueCount })` : ''}
        </Text>
      </View>
    );
  }

  // Error / Pending
  return (
    <TouchableOpacity
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel="Retry cloud synchronization"
      style={[
        styles.container,
        {
          backgroundColor: syncState === 'error' ? colors.dangerLight : colors.surfaceSecondary,
          borderColor: syncState === 'error' ? colors.danger : colors.border,
        },
      ]}
    >
      <Ionicons
        name={syncState === 'error' ? 'alert-circle' : 'cloud-upload-outline'}
        size={13}
        color={syncState === 'error' ? colors.danger : colors.accent}
      />
      <Text
        style={[
          styles.label,
          { color: syncState === 'error' ? colors.danger : colors.accent, marginLeft: 4 },
        ]}
      >
        {syncState === 'error' ? 'Retry Sync' : `${ pendingQueueCount } pending`}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create( {
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    minHeight: 24,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  label: {
    fontSize: Typography.fontSize.xs,
    fontWeight: '600',
  },
} );
