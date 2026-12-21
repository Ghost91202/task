import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useShallow } from 'zustand/react/shallow';
import { AppText as Text } from '../../components/ui/AppText';
import { ElysiumTopBar } from '../../components/ui/ElysiumTopBar';
import { ExpandableGlobalSearch } from '../../components/search/ExpandableGlobalSearch';
import { useAuthStore } from '../../stores/authStore';
import { useMessagingStore } from '../../stores/messagingStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { getPersonaConfig } from '../../utils/personaEngine';
import { MiniFocusTimer } from '../../components/timer/MiniFocusTimer';
import { BorderRadius, Spacing } from '../../theme/spacing';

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
  const { colors, userPersona } = useSettingsStore(
    useShallow((s) => ({ colors: s.colors, userPersona: s.userPersona }))
  );
  const personaConfig = getPersonaConfig(userPersona);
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
              backgroundColor: colors.accent,
            },
            { transform: [{ translateX: pillX }] },
          ]}
        />
      )}

      {state.routes.map((route) => {
        const { options } = descriptors[route.key];
        const isFocused = state.routes[state.index]?.key === route.key;
        const rawMeta = TAB_ICONS[route.name] ?? {
          active: 'ellipse',
          inactive: 'ellipse-outline',
          label: options.title || route.name,
        };
        const meta =
          route.name === 'subjects'
            ? {
                active: personaConfig.navigation.workspaceIconActive as keyof typeof Ionicons.glyphMap,
                inactive: personaConfig.navigation.workspaceIconInactive as keyof typeof Ionicons.glyphMap,
                label: personaConfig.navigation.workspace,
              }
            : route.name === 'growth'
              ? { ...rawMeta, label: personaConfig.navigation.growth }
              : route.name === 'index'
                ? { ...rawMeta, label: personaConfig.navigation.today }
                : route.name === 'tasks'
                  ? { ...rawMeta, label: personaConfig.navigation.plan }
                  : route.name === 'timer'
                    ? { ...rawMeta, label: personaConfig.navigation.focus }
                    : rawMeta;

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
                size={20}
                color={isFocused ? colors.onAccent : colors.textTertiary}
              />
              {route.name === 'timer' && isFocusSessionActive && (
                <View
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 6,
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: colors.highlight,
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
                  color: isFocused ? colors.text : colors.textTertiary,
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
  const { user, isGuest } = useAuthStore(
    useShallow((s) => ({ user: s.user, isGuest: s.isGuest }))
  );
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore(
    useShallow((s) => ({
      colors: s.colors,
      reducedMotion: s.reducedMotion,
      systemReducedMotion: s.systemReducedMotion,
    }))
  );
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const loadInbox = useMessagingStore((s) => s.loadInbox);
  const skipMotion = reducedMotion || systemReducedMotion;
  const router = useRouter();

  useEffect(() => {
    if (!isGuest && user?.id) {
      void loadInbox(user.id, 'all', undefined, false);
    }
  }, [isGuest, loadInbox, user?.id]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ paddingHorizontal: Spacing.base, backgroundColor: colors.background }}>
        <ElysiumTopBar
          rightExtra={
            <>
              <ExpandableGlobalSearch defaultCategory="all" placeholder="Search tasks, rooms, users…" />
              <TouchableOpacity
                onPress={() => router.push('/notifications' as never)}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                style={{
                  backgroundColor: colors.surface,
                  borderRadius: 18,
                  width: 36,
                  height: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                }}
              >
                <Ionicons name="notifications-outline" size={17} color={colors.textSecondary} />
                {unreadCount > 0 && (
                  <View
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      minWidth: 14,
                      height: 14,
                      borderRadius: 7,
                      backgroundColor: colors.danger,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: 3,
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 8, fontWeight: '800' }}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </>
          }
        />
      </View>
      <TopTabs
        backBehavior="history"
        tabBarPosition="bottom"
        tabBar={(props) => <View><MiniFocusTimer /><AnimatedTabBar {...props} /></View>}
        screenOptions={{
          animationEnabled: !skipMotion,
          swipeEnabled: !skipMotion,
          lazy: false,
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    position: 'relative',
  },
  slidingPill: {
    position: 'absolute',
    top: 8,
    left: 0,
    height: 32,
    borderRadius: BorderRadius.full,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    gap: 3,
  },
  iconBox: {
    width: 48,
    height: 32,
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
