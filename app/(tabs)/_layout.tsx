import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsStore } from '../../stores/settingsStore';
import { Typography } from '../../theme/typography';
import { BorderRadius } from '../../theme/spacing';

export default function TabLayout() {
  const { colors } = useSettingsStore();

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: 1,
          height: Platform.OS === 'android' ? 70 : 84,
          paddingBottom: Platform.OS === 'android' ? 10 : 28,
          paddingTop: 8,
          elevation: 8,
          shadowColor: colors.shadow,
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarLabelStyle: {
          fontSize: Typography.fontSize.xs,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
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
        name="stats"
        options={{
          title: 'Insights',
          tabBarAccessibilityLabel: 'Insights and analytics',
          tabBarIcon: ( { color, focused } ) => (
            <View style={[ styles.iconWrapper, focused && { backgroundColor: colors.tabBarActivePill } ]}>
              <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={20} color={color as string} />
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
              <Ionicons name={focused ? 'settings' : 'settings-outline'} size={20} color={color as string} />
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
    height: 28,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
