import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { TopTabs, type MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/ui/AppText';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { MiniFocusTimer } from '../../components/timer/MiniFocusTimer';
import { BorderRadius } from '../../theme/spacing';

const TAB_ICONS: Record<string, { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap; label: string }> = {
  index: { active: 'sunny', inactive: 'sunny-outline', label: 'Today' },
  tasks: { active: 'calendar', inactive: 'calendar-outline', label: 'Plan' },
  timer: { active: 'timer', inactive: 'timer-outline', label: 'Focus' },
  subjects: { active: 'book', inactive: 'book-outline', label: 'Study' },
  growth: { active: 'trending-up', inactive: 'trending-up-outline', label: 'Growth' },
  // Legacy / contextual routes kept hidden from the 5-tab bar so deep links continue to work
  taskling: { active: 'sparkles', inactive: 'sparkles-outline', label: 'Taskling' },
  community: { active: 'people', inactive: 'people-outline', label: 'Community' },
};

function AnimatedTabBar({ state, descriptors, emitter, navigateToTab, position }: MaterialTopTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { colors } = useSettingsStore();
  const totalUnreadMessages = useMessagingStore((s) => s.totalUnreadMessages);
  const timerStatus = useTimerStore((s) => s.status);

  const tabCount = Math.max(1, state.routes.length);
  const tabWidth = width / tabCount;
  const pillWidth = Math.min(54, Math.max(40, tabWidth - 18));
  const pillX = position.interpolate({
    inputRange: state.routes.map((_, index) => index),
    outputRange: state.routes.map((_, index) => index * tabWidth + (tabWidth - pillWidth) / 2),
    extrapolate: 'clamp',
  });

  const isFocusSessionActive =
    timerStatus === 'running' || timerStatus === 'paused' || timerStatus === 'break';

  const bottomPad = Math.max(insets.bottom, 8);
  const tabHeight = Platform.OS === 'web' ? 74 : 66 + bottomPad;
  const labelFontSize = width < 360 ? 9.5 : 10.5;

  return (
    <View
      style={[
        styles.bar,
        {
          height: tabHeight,
          paddingBottom: Platform.OS === 'web' ? 10 : bottomPad,
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
        },
      ]}
    >
      {state.routes.length > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingPill,
            {
              width: pillWidth,
              backgroundColor: colors.tabBarActivePill,
            },
            { transform: [{ translateX: pillX }] },
          ]}
        />
      )}

      {state.routes.map((route) => {
        const { options } = descriptors[route.key];
        const isFocused = state.routes[state.index]?.key === route.key;
        const meta = TAB_ICONS[route.name] ?? {
          active: 'ellipse',
          inactive: 'ellipse-outline',
          label: options.title || route.name,
        };

        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <TouchableOpacity
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={options.tabBarAccessibilityLabel || meta.label}
            onPress={onPress}
            style={styles.tabItem}
          >
            <View style={styles.iconBox}>
              <Ionicons
                name={isFocused ? meta.active : meta.inactive}
                size={21}
                color={isFocused ? colors.accent : colors.textTertiary}
              />
              {route.name === 'timer' && isFocusSessionActive && (
                <View
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 8,
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: colors.success,
                  }}
                />
              )}
              {route.name === 'community' && totalUnreadMessages > 0 && (
                <View style={[styles.tabBadge, { backgroundColor: colors.danger }]}>
                  <Text style={styles.tabBadgeText}>
                    {totalUnreadMessages > 99 ? '99+' : totalUnreadMessages}
                  </Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.tabLabel,
                {
                  fontSize: labelFontSize,
                  color: isFocused ? colors.accent : colors.textTertiary,
                  fontWeight: isFocused ? '700' : '500',
                },
              ]}
            >
              {meta.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  const { user, isGuest } = useAuthStore();
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const loadInbox = useMessagingStore((s) => s.loadInbox);
  const skipMotion = reducedMotion || systemReducedMotion;

  useEffect(() => {
    if (!isGuest && user?.id) {
      void loadInbox(user.id, 'all', undefined, false);
    }
  }, [isGuest, loadInbox, user?.id]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <TopTabs
        backBehavior="history"
        tabBarPosition="bottom"
        tabBar={(props) => <View><MiniFocusTimer /><AnimatedTabBar {...props} /></View>}
        screenOptions={{
          animationEnabled: !skipMotion,
          swipeEnabled: !skipMotion,
          lazy: true,
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <TopTabs.Screen name="index" options={{ title: 'Today', tabBarAccessibilityLabel: 'Today dashboard' }} />
        <TopTabs.Screen name="tasks" options={{ swipeEnabled: false, title: 'Plan', tabBarAccessibilityLabel: 'Plan, tasks, and habits' }} />
        <TopTabs.Screen name="timer" options={{ title: 'Focus', tabBarAccessibilityLabel: 'Focus timer and wellbeing' }} />
        <TopTabs.Screen name="subjects" options={{ title: 'Study', tabBarAccessibilityLabel: 'Study workspace' }} />
        <TopTabs.Screen name="growth" options={{ title: 'Growth', tabBarAccessibilityLabel: 'Growth, progress, and insights' }} />
        <TopTabs.Screen
          name="taskling"
          options={{
            swipeEnabled: false,
            title: 'Taskling',
            tabBarAccessibilityLabel: 'Living Taskling companion',
            hidden: true,
          }}
        />
        <TopTabs.Screen
          name="community"
          options={{
            swipeEnabled: false,
            title: 'Community',
            tabBarAccessibilityLabel: 'Community and study rooms',
            hidden: true,
          }}
        />
      </TopTabs>

    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 7,
    position: 'relative',
  },
  slidingPill: {
    position: 'absolute',
    top: 7,
    left: 0,
    height: 30,
    borderRadius: BorderRadius.full,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    gap: 2,
  },
  iconBox: {
    width: 48,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabLabel: {
    lineHeight: 13,
  },
  tabBadge: {
    position: 'absolute',
    top: 0,
    right: 4,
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
});
