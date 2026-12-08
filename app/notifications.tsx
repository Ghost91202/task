import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { communityRepository } from '../repositories/communityRepository';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { formatShortDate } from '../utils/timeUtils';
import { Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type { SocialNotification } from '../types/social';

export default function NotificationsInboxScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();

  const [ notifications, setNotifications ] = useState<SocialNotification[]>( [] );

  const loadInbox = useCallback( async () => {
    if ( isGuest || !user?.id ) return;
    try {
      setNotifications( await communityRepository.getNotifications( user.id ) );
    } catch { }
  }, [ isGuest, user ] );

  useFocusEffect(
    useCallback( () => {
      void loadInbox();
    }, [ loadInbox ] )
  );

  const handleMarkAllRead = async () => {
    if ( !user?.id ) return;
    await communityRepository.markNotificationsRead( user.id );
    setNotifications( ( list ) => list.map( ( n ) => ( { ...n, is_read: true } ) ) );
  };

  const handleOpenNotification = ( item: SocialNotification ) => {
    if ( item.type === 'follow_request' || item.type === 'friend_request' ) {
      router.push( '/social/connections?tab=requests' as never );
    } else if ( item.entity_type === 'profile' && item.entity_id ) {
      router.push( `/profile/public?userId=${ item.entity_id }` as never );
    } else if ( item.entity_type === 'group' && item.entity_id ) {
      router.push( `/groups/${ item.entity_id }` as never );
    } else {
      router.push( '/(tabs)/community' );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Notifications</Text>
        {notifications.some( ( n ) => !n.is_read ) ? (
          <Button title="Mark Read" size="sm" variant="ghost" onPress={() => void handleMarkAllRead()} />
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {isGuest || !user?.id ? (
          <EmptyState
            icon="🔔"
            title="Sign In for Social Notifications"
            description="Follow requests, room invites, and milestone updates appear here for signed-in accounts."
            actionLabel="Sign In"
            onAction={() => router.push( '/(auth)/login' )}
          />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon="✨"
            title="You're All Caught Up"
            description="Social notifications pause automatically during Offline Focus sessions and quiet hours."
          />
        ) : (
          notifications.map( ( item ) => (
            <Card
              key={item.id}
              variant="outlined"
              style={[
                styles.itemCard,
                !item.is_read ? { borderColor: colors.accent, backgroundColor: colors.accentLight } : undefined,
              ]}
            >
              <TouchableOpacity onPress={() => handleOpenNotification( item )} accessibilityRole="button">
                <Text style={[ styles.title, { color: colors.text } ]}>{item.title}</Text>
                <Text style={[ styles.body, { color: colors.textSecondary } ]}>{item.body}</Text>
                <Text style={[ styles.date, { color: colors.textTertiary } ]}>{formatShortDate( item.created_at )}</Text>
              </TouchableOpacity>
            </Card>
          ) )
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  backBtn: { minWidth: TouchTarget.minimum, minHeight: TouchTarget.minimum, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: Typography.fontSize.md, fontWeight: '700' },
  content: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing[ '4xl' ] },
  itemCard: { padding: Spacing.md, gap: 4 },
  title: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  body: { fontSize: Typography.fontSize.xs, marginTop: 2, lineHeight: 18 },
  date: { fontSize: 11, marginTop: 4 },
} );
