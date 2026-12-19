import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { useToastStore } from '../components/ui/Toast';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { useAuthStore } from '../stores/authStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useTimerStore } from '../stores/timerStore';
import { evaluateSocialAlertSuppression } from '../utils/socialNotifications';
import { listUserReminders, type StoredReminderRecord } from '../utils/reminderEngine';
import { formatLocaleTime } from '../utils/i18n';
import { formatShortDate } from '../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type { SocialNotification } from '../types/social';

type NotificationFilter = 'all' | 'social' | 'study' | 'reminders';

interface Bucket {
  label: string;
  items: SocialNotification[];
}

function getNotificationCategoryMeta( item: SocialNotification ): {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
} {
  if ( item.entity_type === 'conversation' || item.type.includes( 'message' ) ) {
    return { icon: 'chatbubbles-outline', label: 'Message' };
  }
  if ( item.type === 'follow_request' || item.type === 'follow' ) {
    return { icon: 'person-add-outline', label: 'Connection' };
  }
  if ( item.type === 'friend_request' || item.type === 'friend_accepted' ) {
    return { icon: 'people-outline', label: 'Partner' };
  }
  if ( item.type === 'like' || item.type.includes( 'reaction' ) ) {
    return { icon: 'heart-outline', label: 'Reaction' };
  }
  if ( item.type === 'comment' || item.type === 'reply' || item.type === 'mention' ) {
    return { icon: 'chatbubble-outline', label: 'Comment' };
  }
  if ( item.entity_type === 'room' || item.type.includes( 'room' ) ) {
    return { icon: 'radio-outline', label: 'Study Room' };
  }
  if ( item.entity_type === 'plan' ) {
    return { icon: 'calendar-outline', label: 'Study Plan' };
  }
  if ( item.entity_type === 'journal' ) {
    return { icon: 'book-outline', label: 'Journal' };
  }
  if ( item.entity_type === 'challenge' ) {
    return { icon: 'trophy-outline', label: 'Challenge' };
  }
  if ( item.entity_type === 'group' ) {
    return { icon: 'albums-outline', label: 'Group' };
  }
  return { icon: 'notifications-outline', label: 'Update' };
}

function isStudyEvent( item: SocialNotification ): boolean {
  return (
    item.entity_type === 'room' ||
    item.entity_type === 'plan' ||
    item.entity_type === 'journal' ||
    item.type.includes( 'room' ) ||
    item.type.includes( 'plan' ) ||
    item.type.includes( 'journal' ) ||
    item.type.includes( 'achievement' )
  );
}

function groupNotifications( items: SocialNotification[] ): Bucket[] {
  const now = new Date();
  const startOfToday = new Date( now.getFullYear(), now.getMonth(), now.getDate() ).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfWeek = startOfToday - 6 * 86_400_000;

  const buckets: Record<'new' | 'today' | 'yesterday' | 'week' | 'earlier', SocialNotification[]> = {
    new: [],
    today: [],
    yesterday: [],
    week: [],
    earlier: [],
  };

  for ( const item of items ) {
    const ts = new Date( item.created_at ).getTime();
    if ( !item.is_read ) {
      buckets.new.push( item );
    } else if ( ts >= startOfToday ) {
      buckets.today.push( item );
    } else if ( ts >= startOfYesterday ) {
      buckets.yesterday.push( item );
    } else if ( ts >= startOfWeek ) {
      buckets.week.push( item );
    } else {
      buckets.earlier.push( item );
    }
  }

  return [
    { label: 'New', items: buckets.new },
    { label: 'Today', items: buckets.today },
    { label: 'Yesterday', items: buckets.yesterday },
    { label: 'This Week', items: buckets.week },
    { label: 'Earlier', items: buckets.earlier },
  ].filter( ( b ) => b.items.length > 0 );
}

function SwipeableNotificationRow( {
  item,
  isRead,
  onOpen,
  onToggleRead,
  onDelete,
  iconName,
  categoryLabel,
}: {
  item: SocialNotification;
  isRead: boolean;
  onOpen: () => void;
  onToggleRead: () => void;
  onDelete: () => void;
  iconName: keyof typeof Ionicons.glyphMap;
  categoryLabel: string;
} ) {
  const { colors } = useSettingsStore();
  const tx = useSharedValue( 0 );

  const pan = Gesture.Pan()
    .activeOffsetX( [ -18, 18 ] )
    .failOffsetY( [ -12, 12 ] )
    .onUpdate( ( e ) => {
      tx.set( Math.max( -116, Math.min( 116, e.translationX ) ) );
    } )
    .onEnd( ( e ) => {
      if ( e.translationX > 64 ) {
        tx.set( withTiming( 0, { duration: 150 } ) );
        runOnJS( onToggleRead )();
      } else if ( e.translationX < -64 ) {
        tx.set( withTiming( -220, { duration: 150 } ) );
        runOnJS( onDelete )();
      } else {
        tx.set( withSpring( 0, { damping: 22, stiffness: 280 } ) );
      }
    } );

  const rowStyle = useAnimatedStyle( () => ( {
    transform: [ { translateX: tx.value } ],
  } ) );

  return (
    <View style={styles.swipeContainer}>
      <View style={styles.swipeBackdrop}>
        <View style={[ styles.swipeLeftReveal, { backgroundColor: colors.accent } ]}>
          <Ionicons name={isRead ? 'mail-unread-outline' : 'mail-open-outline'} size={18} color="#FFFFFF" />
          <Text style={styles.swipeActionText}>{isRead ? 'Unread' : 'Read'}</Text>
        </View>
        <View style={[ styles.swipeRightReveal, { backgroundColor: colors.danger } ]}>
          <Text style={styles.swipeActionText}>Delete</Text>
          <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
        </View>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>
          <TouchableOpacity
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityActions={[
              { name: 'toggleRead', label: isRead ? 'Mark as unread' : 'Mark as read' },
              { name: 'delete', label: 'Delete notification' },
            ]}
            onAccessibilityAction={( ev ) => {
              if ( ev.nativeEvent.actionName === 'toggleRead' ) onToggleRead();
              else if ( ev.nativeEvent.actionName === 'delete' ) onDelete();
            }}
            style={[ styles.flatRow, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.background } ]}
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: isRead ? colors.surfaceSecondary : colors.accentLight },
              ]}
            >
              <Ionicons
                name={iconName}
                size={18}
                color={isRead ? colors.textSecondary : colors.accent}
              />
            </View>
            <View style={styles.rowBody}>
              <View style={styles.rowTitleLine}>
                <Text style={[ styles.title, { color: colors.text, flex: 1 } ]} numberOfLines={1}>
                  {item.title}
                </Text>
                <View style={[ styles.typePill, { backgroundColor: colors.surfaceSecondary } ]}>
                  <Text style={[ styles.typePillText, { color: colors.textSecondary } ]}>{categoryLabel}</Text>
                </View>
              </View>
              <Text style={[ styles.body, { color: colors.textSecondary } ]}>{item.body}</Text>
              <Text style={[ styles.date, { color: colors.textTertiary } ]}>
                {formatShortDate( item.created_at )}
              </Text>
            </View>
            {!isRead && <View style={[ styles.unreadDot, { backgroundColor: colors.accent } ]} />}
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function NotificationsInboxScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const activeUserId = user?.id || 'guest_user';
  const {
    colors,
    locale,
    timeFormat,
    notificationsEnabled,
    quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    notificationCategories,
  } = useSettingsStore();
  const timerStatus = useTimerStore( s => s.status );
  const studyEnvironment = useTimerStore( s => s.studyEnvironment );
  const {
    notifications,
    followRequests,
    refresh,
    markAllRead,
    setRead,
    deleteOne,
    clearAll,
    respondFollowRequest,
  } = useNotificationStore();

  const [ filter, setFilter ] = useState<NotificationFilter>( 'all' );
  const [ localReminders, setLocalReminders ] = useState<StoredReminderRecord[]>( [] );
  const [ refreshing, setRefreshing ] = useState( false );
  const [ reqBusyId, setReqBusyId ] = useState<string | null>( null );
  const [ pendingDeleteIds, setPendingDeleteIds ] = useState<Set<string>>( () => new Set() );
  const deleteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>( new Map() );

  const commitDelete = useCallback( async ( uid: string, notifId: string ) => {
    deleteTimersRef.current.delete( notifId );
    try {
      await deleteOne( uid, notifId );
    } catch {
      useToastStore.getState().show( 'Could not delete notification. Check connection and try again.', 'error' );
    } finally {
      setPendingDeleteIds( ( prev ) => {
        const next = new Set( prev );
        next.delete( notifId );
        return next;
      } );
    }
  }, [ deleteOne ] );

  useEffect( () => {
    const timers = deleteTimersRef.current;
    return () => {
      if ( !user?.id ) return;
      for ( const [ notifId, timer ] of timers.entries() ) {
        clearTimeout( timer );
        void deleteOne( user.id, notifId ).catch( () => {} );
      }
      timers.clear();
    };
  }, [ deleteOne, user?.id ] );

  const alertStatus = evaluateSocialAlertSuppression( {
    notificationsEnabled,
    socialCategoryEnabled: notificationCategories.social ?? true,
    quietHoursEnabled,
    quietHoursStart,
    quietHoursEnd,
    offlineFocusActive: studyEnvironment === 'offline' && ( timerStatus === 'running' || timerStatus === 'break' ),
  } );

  const signedInUserId = user?.id ?? null;
  const loadAll = useCallback( async () => {
    const tasks: Promise<unknown>[] = [
      listUserReminders( activeUserId, { enabledOnly: true } ).then( setLocalReminders ),
    ];
    if ( !isGuest && signedInUserId ) {
      tasks.push( refresh( signedInUserId ) );
    }
    await Promise.all( tasks );
  }, [ activeUserId, isGuest, refresh, signedInUserId ] );

  useFocusEffect(
    useCallback( () => {
      void loadAll();
    }, [ loadAll ] )
  );

  const handleRefresh = async () => {
    setRefreshing( true );
    try {
      await listUserReminders( activeUserId, { enabledOnly: true } ).then( setLocalReminders );
      if ( !isGuest && user?.id ) await refresh( user.id, true );
    } finally {
      setRefreshing( false );
    }
  };

  const handleRequestAction = async ( requestId: string, accept: boolean ) => {
    if ( !user?.id ) return;
    setReqBusyId( requestId );
    try {
      await respondFollowRequest( user.id, requestId, accept );
      useToastStore.getState().show(
        accept ? 'Follow request accepted.' : 'Follow request declined.',
        'success'
      );
    } catch {
      useToastStore.getState().show( 'Could not update request.', 'error' );
    } finally {
      setReqBusyId( null );
    }
  };

  const handleOpenNotification = async ( item: SocialNotification ) => {
    if ( !item.is_read && user?.id ) {
      void setRead( user.id, item.id, true ).catch( () => {} );
    }
    if ( item.entity_type === 'conversation' && item.entity_id ) {
      router.push( `/messages/${ item.entity_id }` as never );
      return;
    }
    if ( item.type === 'follow_request' || item.type === 'friend_request' ) {
      router.push( '/social/connections?tab=requests' as never );
      return;
    }
    if ( item.entity_type === 'room' && item.entity_id && isSupabaseConfigured ) {
      const { data } = await supabase.from( 'focus_rooms' ).select( 'id,is_active' ).eq( 'id', item.entity_id ).maybeSingle();
      if ( !data || !data.is_active ) {
        useToastStore.getState().show( 'This study room has ended.', 'info' );
        return;
      }
      router.push( `/rooms/${ item.entity_id }` as never );
      return;
    }
    if ( item.entity_type === 'journal' && item.entity_id ) {
      if ( isSupabaseConfigured ) {
        const { data } = await supabase.from( 'learning_notes' ).select( 'id' ).eq( 'id', item.entity_id ).maybeSingle();
        if ( !data ) {
          useToastStore.getState().show( 'This shared journal is no longer available.', 'info' );
          return;
        }
      }
      router.push( `/journal/shared?id=${ item.entity_id }` as never );
      return;
    }
    if ( item.entity_type === 'study_event' ) {
      router.push( ( item.entity_id ? `/events/create?eventId=${ item.entity_id }` : '/events/create' ) as never );
    } else if ( ( item.entity_type === 'post' || item.entity_type === 'comment' ) && item.entity_id ) {
      router.push( `/community/comments/${ item.entity_id }` as never );
    } else if ( item.entity_type === 'challenge' ) {
      router.push( '/community/engagement' as never );
    } else if ( item.entity_type === 'group' && item.entity_id ) {
      router.push( `/groups/${ item.entity_id }` as never );
    } else if ( item.entity_type === 'profile' && item.entity_id ) {
      router.push( `/profile/public?userId=${ item.entity_id }` as never );
    } else if ( item.entity_type === 'room' ) {
      router.push( '/(tabs)/timer?view=rooms' as never );
    } else if ( item.entity_type === 'plan' ) {
      router.push( '/planner/shared' as never );
    } else {
      router.push( '/community' as never );
    }
  };

  const filteredNotifications = useMemo( () => {
    const visible = notifications.filter( ( n ) => !pendingDeleteIds.has( n.id ) );
    if ( filter === 'reminders' ) return [];
    if ( filter === 'study' ) return visible.filter( isStudyEvent );
    if ( filter === 'social' ) return visible.filter( ( n ) => !isStudyEvent( n ) );
    return visible;
  }, [ filter, notifications, pendingDeleteIds ] );

  const sections = useMemo( () => groupNotifications( filteredNotifications ), [ filteredNotifications ] );
  const showFollowRequests = !isGuest && Boolean( user?.id ) && ( filter === 'all' || filter === 'social' ) && followRequests.length > 0;
  const showRemindersList = filter === 'reminders' || ( filter === 'all' && localReminders.length > 0 );

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.topBar, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity
          onPress={() => ( router.canGoBack() ? router.back() : router.replace( '/(tabs)/community' ) )}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.topTitle, { color: colors.text } ]}>Activity</Text>
        <View style={styles.topActions}>
          {notifications.some( ( n ) => !n.is_read ) && user?.id && (
            <Button
              title="Mark Read"
              size="sm"
              variant="ghost"
              onPress={() => {
                void markAllRead( user.id ).catch( () => {
                  useToastStore.getState().show( 'Could not mark notifications read.', 'error' );
                } );
              }}
            />
          )}
          {notifications.length > 0 && user?.id && (
            <Button
              title="Clear"
              size="sm"
              variant="ghost"
              onPress={() => {
                Alert.alert(
                  'Clear all notifications?',
                  'This permanently removes all social notifications from your inbox.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear All',
                      style: 'destructive',
                      onPress: () => {
                        void clearAll( user.id ).then( () => {
                          useToastStore.getState().show( 'Notifications cleared.', 'success' );
                        } ).catch( () => {
                          useToastStore.getState().show( 'Could not clear notifications.', 'error' );
                        } );
                      },
                    },
                  ]
                );
              }}
            />
          )}
          <TouchableOpacity
            onPress={() => router.push( '/notifications-settings' as never )}
            accessibilityRole="button"
            accessibilityLabel="Notification and alarm settings"
            style={styles.backBtn}
          >
            <Ionicons name="settings-outline" size={21} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={colors.accent} />
        }
      >
        <View style={styles.filterRow}>
          {( [
            [ 'all', 'All' ],
            [ 'social', 'Social' ],
            [ 'study', 'Study' ],
            [ 'reminders', 'Reminders' ],
          ] as [ NotificationFilter, string ][] ).map( ( [ id, label ] ) => (
            <Chip
              key={id}
              label={label}
              selected={filter === id}
              onPress={() => setFilter( id )}
            />
          ) )}
        </View>

        {alertStatus.suppressed && alertStatus.reason ? (
          <View style={[ styles.noticeBanner, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary } ]}>
            <Ionicons name="moon-outline" size={16} color={colors.accent} />
            <Text style={[ styles.bannerText, { color: colors.textSecondary } ]}>
              {alertStatus.reason}
            </Text>
          </View>
        ) : null}

        {filter === 'reminders' || showRemindersList ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
                ACTIVE REMINDERS & ALARMS ({localReminders.length})
              </Text>
              <TouchableOpacity onPress={() => router.push( '/notifications-settings' as never )}>
                <Text style={[ styles.manageLink, { color: colors.accent } ]}>Manage</Text>
              </TouchableOpacity>
            </View>
            {localReminders.length === 0 ? (
              <EmptyState
                icon="⏰"
                title="No Active Reminders"
                description="Schedule custom study alarms or task/exam countdowns from Notifications & Alarms."
                actionLabel="Open Alarms"
                onAction={() => router.push( '/notifications-settings' as never )}
              />
            ) : (
              localReminders.map( ( rem ) => (
                <TouchableOpacity
                  key={rem.id}
                  onPress={() =>
                    router.push(
                      rem.source_type === 'alarm'
                        ? `/alarm-editor?id=${ encodeURIComponent( rem.id ) }` as never
                        : '/notifications-settings' as never
                    )
                  }
                  style={[ styles.flatRow, { borderBottomColor: colors.borderSubtle } ]}
                >
                  <View style={[ styles.iconCircle, { backgroundColor: colors.accentLight } ]}>
                    <Ionicons
                      name={rem.notification_mode === 'alarm' ? 'alarm-outline' : 'notifications-outline'}
                      size={18}
                      color={colors.accent}
                    />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={1}>{rem.title}</Text>
                    <Text style={[ styles.body, { color: colors.textSecondary } ]} numberOfLines={2}>{rem.body}</Text>
                    <Text style={[ styles.date, { color: colors.textTertiary } ]}>
                      {formatLocaleTime( rem.next_occurrence ?? rem.scheduled_at, locale, timeFormat ) || rem.scheduled_at.slice( 11, 16 )} · {rem.recurrence_rule || 'ONCE'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              ) )
            )}
          </View>
        ) : isGuest || !user?.id ? (
          <EmptyState
            icon="🔔"
            title="Sign In for Social Activity"
            description="Follow requests, room invites, replies, and milestones appear here for signed-in accounts. Local alarms stay in the Reminders tab."
            actionLabel="Sign In"
            onAction={() => router.push( '/(auth)/login' )}
          />
        ) : (
          <>
            {showFollowRequests && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
                    FOLLOW REQUESTS ({followRequests.length})
                  </Text>
                  <TouchableOpacity onPress={() => router.push( '/social/connections?tab=requests' as never )}>
                    <Text style={[ styles.manageLink, { color: colors.accent } ]}>Manage all</Text>
                  </TouchableOpacity>
                </View>
                {followRequests.map( ( req ) => (
                  <View key={req.id} style={[ styles.flatRow, { borderBottomColor: colors.borderSubtle } ]}>
                    <TouchableOpacity
                      onPress={() => router.push( `/profile/public?userId=${ req.requester_id }` as never )}
                      style={styles.requestUser}
                    >
                      <View style={[ styles.reqAvatar, { backgroundColor: colors.accentLight } ]}>
                        <Text style={[ styles.reqInitial, { color: colors.accent } ]}>
                          {( req.requester?.display_name || req.requester?.username || 'S' ).charAt( 0 ).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[ styles.title, { color: colors.text } ]} numberOfLines={1}>
                          {req.requester?.display_name || 'Student'}
                        </Text>
                        <Text style={[ styles.meta, { color: colors.textSecondary } ]}>
                          @{req.requester?.username || 'user'} requested to follow you
                        </Text>
                      </View>
                    </TouchableOpacity>
                    <View style={styles.requestBtns}>
                      <Button
                        title="Accept"
                        size="sm"
                        loading={reqBusyId === req.id}
                        disabled={reqBusyId === req.id}
                        onPress={() => void handleRequestAction( req.id, true )}
                      />
                      <Button
                        title="Decline"
                        size="sm"
                        variant="outline"
                        disabled={reqBusyId === req.id}
                        onPress={() => void handleRequestAction( req.id, false )}
                      />
                    </View>
                  </View>
                ) )}
              </View>
            )}

            {sections.length === 0 && !showFollowRequests ? (
              <EmptyState
                icon="✨"
                title="You're All Caught Up"
                description="Follow requests, replies, room invites, shared materials, and milestone updates appear here."
              />
            ) : (
              sections.map( ( bucket ) => (
                <View key={bucket.label} style={styles.section}>
                  <Text style={[ styles.sectionLabel, { color: colors.textSecondary } ]}>
                    {bucket.label.toUpperCase()}
                  </Text>
                  {bucket.items
                    .map( ( item ) => {
                      const isRead = item.is_read;
                      const meta = getNotificationCategoryMeta( item );
                      return (
                        <SwipeableNotificationRow
                          key={item.id}
                          item={item}
                          isRead={isRead}
                          iconName={meta.icon}
                          categoryLabel={meta.label}
                          onOpen={() => void handleOpenNotification( item )}
                          onToggleRead={() => {
                            if ( !user?.id ) return;
                            const nextRead = !isRead;
                            void setRead( user.id, item.id, nextRead ).then( () => {
                              useToastStore.getState().show(
                                nextRead ? 'Marked as read.' : 'Marked as unread.',
                                'info'
                              );
                            } ).catch( () => {
                              useToastStore.getState().show( 'Could not update notification status.', 'error' );
                            } );
                          }}
                          onDelete={() => {
                            if ( !user?.id ) return;
                            const uid = user.id;
                            setPendingDeleteIds( ( prev ) => new Set( [ ...prev, item.id ] ) );
                            const timer = setTimeout( () => {
                              void commitDelete( uid, item.id );
                            }, 4200 );
                            deleteTimersRef.current.set( item.id, timer );
                            useToastStore.getState().show( 'Notification deleted.', 'info', 4000, {
                              label: 'Undo',
                              onPress: () => {
                                const pendingTimer = deleteTimersRef.current.get( item.id );
                                if ( pendingTimer ) {
                                  clearTimeout( pendingTimer );
                                  deleteTimersRef.current.delete( item.id );
                                }
                                setPendingDeleteIds( ( prev ) => {
                                  const next = new Set( prev );
                                  next.delete( item.id );
                                  return next;
                                } );
                              },
                            } );
                          }}
                        />
                      );
                    } )}
                </View>
              ) )
            )}
          </>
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
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    minHeight: 56,
  },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: Typography.fontSize.lg, fontWeight: '700' },
  content: { padding: Spacing.base, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerText: { flex: 1, fontSize: Typography.fontSize.xs, lineHeight: 17 },
  section: { gap: Spacing.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sectionLabel: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.5 },
  manageLink: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  flatRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rowBody: { flex: 1 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  typePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: BorderRadius.full },
  typePillText: { fontSize: 10, fontWeight: '700' },
  swipeContainer: { position: 'relative', overflow: 'hidden' },
  swipeBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swipeLeftReveal: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
  },
  swipeRightReveal: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    paddingHorizontal: Spacing.md,
  },
  swipeActionText: { color: '#FFFFFF', fontSize: Typography.fontSize.xs, fontWeight: '700' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  requestUser: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  reqAvatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  reqInitial: { fontSize: Typography.fontSize.sm, fontWeight: '800' },
  meta: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  requestBtns: { flexDirection: 'row', gap: Spacing.xs, alignItems: 'center' },
  title: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  body: { fontSize: Typography.fontSize.sm, lineHeight: 19, marginTop: 2 },
  date: { fontSize: Typography.fontSize.xs, marginTop: 4 },
} );
