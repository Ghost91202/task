import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { MiniFocusTimer } from '../../components/timer/MiniFocusTimer';
import { BorderRadius } from '../../theme/spacing';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors } = useSettingsStore();
  const { user, isGuest } = useAuthStore();
  const totalUnreadMessages = useMessagingStore( ( s ) => s.totalUnreadMessages );
  const loadInbox = useMessagingStore( ( s ) => s.loadInbox );
  const bottomPad = Math.max( insets.bottom, 8 );

  useEffect( () => {
    if ( !isGuest && user?.id ) {
      void loadInbox( user.id, 'all', undefined, false );
    }
  }, [ isGuest, loadInbox, user?.id ] );

  const tabHeight = Platform.OS === 'web' ? 76 : 68 + bottomPad;
  const labelFontSize = width < 360 ? 9 : 10;

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: colors.tabBar,
            borderTopColor: colors.tabBarBorder,
            borderTopWidth: 1,
            height: tabHeight,
          paddingBottom: Platform.OS === 'web' ? 12 : bottomPad,
          paddingTop: 6,
          elevation: 8,
          shadowColor: colors.shadow,
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarLabelPosition: 'below-icon',
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontSize: labelFontSize,
          lineHeight: 13,
          fontWeight: '600',
          marginTop: 2,
          marginBottom: 0,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
          paddingHorizontal: 0,
          minHeight: 56,
          justifyContent: 'center',
        },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home dashboard',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'home' : 'home-outline'} size={20} color={color as string} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="timer"
        options={{
          title: 'Focus',
          tabBarAccessibilityLabel: 'Focus timer',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'timer' : 'timer-outline'} size={20} color={color as string} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="subjects"
        options={{
          title: 'Learn',
          tabBarAccessibilityLabel: 'Learning center',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'book' : 'book-outline'} size={20} color={color as string} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarAccessibilityLabel: 'Community and study rooms',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'people' : 'people-outline'} size={20} color={color as string} />
              {totalUnreadMessages > 0 && (
                <View style={[ styles.tabBadge, { backgroundColor: colors.danger } ]}>
                  <Text style={styles.tabBadgeText}>
                    {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                  </Text>
                </View>
              )}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarAccessibilityLabel: 'Profile and account',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'person' : 'person-outline'} size={20} color={color as string} />
            </View>
          ),
        }}
      />
      </Tabs>
      <MiniFocusTimer bottomOffset={tabHeight + 8} />
    </View>
  );
}

const styles = StyleSheet.create( {
  iconWrapper: {
    width: 44,
    height: 24,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabBadge: {
    position: 'absolute',
    top: -3,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
} );
