import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { colors } = useSettingsStore();
  const bottomPad = Math.max( insets.bottom, 8 );

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: 1,
          height: Platform.OS === 'web' ? 74 : 66 + bottomPad,
          paddingBottom: Platform.OS === 'web' ? 10 : bottomPad,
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
        tabBarLabelStyle: {
          fontSize: 11,
          lineHeight: 15,
          fontWeight: '600',
          marginTop: 2,
          marginBottom: 2,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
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
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Profile',
          tabBarAccessibilityLabel: 'Profile and settings',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'person' : 'person-outline'} size={20} color={color as string} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create( {
  iconWrapper: {
    width: 44,
    height: 24,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
