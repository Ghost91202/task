import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { AppText as Text } from '../ui/AppText';
import { listenForActivity, reaction, screenGroup } from '../../utils/companionEvents';
import { AvatarRig } from './AvatarRig';
import { useTasklingStore } from '../../stores/tasklingStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useTimerStore } from '../../stores/timerStore';
import { useSceneMotion } from '../motion/useSceneMotion';
import {
  getEffectiveVisualStage,
  isInQuietHours,
  resolveScreenAnimation,
  resolveStudioConfig,
} from '../../utils/tasklingEngine';
import {
  clampSafePosition,
  surfaceRegistry,
} from '../../features/taskling/avatar/surfaceRegistry';
import {
  pickNextRoamWaypoint,
  selectFamilyMovement,
} from '../../features/taskling/avatar/movementPhysics';
import type { TasklingAnimationState } from '../../types/taskling';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface TasklingOverlayProps {
  owner?: string;
}

/**
 * Global Living Screen-Mate Engine.
 * Persistent root-level physics-enabled avatar that walks across safe surfaces,
 * climbs screen edges, responds to drag-and-drop with surface landing, and opens
 * a compact graphical interaction wheel without obscuring UI controls or keyboards.
 */
export const TasklingOverlay: React.FC<TasklingOverlayProps> = ({ owner }) => {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useSettingsStore();
  const sceneMotion = useSceneMotion();

  const identity = useTasklingStore((s) => s.snapshot?.identity);
  const activeUserId = useTasklingStore((s) => s.activeUserId);
  const updateControls = useTasklingStore((s) => s.updateControls);
  const emitEvent = useTasklingStore((s) => s.emitEvent);
  const status = useTimerStore((s) => s.status);
  const isBreak = useTimerStore((s) => s.isBreak);

  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const [roamAnim, setRoamAnim] = useState<TasklingAnimationState | null>(null);

  const avatarSize =
    identity?.controls.size === 'compact' ? 48 : identity?.controls.size === 'large' ? 64 : 52;

  const safeRightX = Math.max(12, width - avatarSize - 16);
  const safeBottomY = Math.max(88, height - insets.bottom - avatarSize - 88);
  const posX = useSharedValue(safeRightX);
  const posY = useSharedValue(safeBottomY);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  // Keep avatar inside viewport bounds whenever screen size or orientation changes
  useEffect(() => {
    posX.set(Math.max(12, Math.min(width - avatarSize - 16, posX.value)));
    posY.set(Math.max(72, Math.min(height - insets.bottom - avatarSize - 88, posY.value)));
  }, [avatarSize, height, insets.bottom, posX, posY, width]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 260);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const presenceMode = identity?.controls.presenceMode ?? 'calm';
  // Hide floating overlay on routes where Taskling is already integrated inline
  // or where primary focus/editing controls occupy the screen edges.
  const isIntegratedHomeRoute = pathname === '/' || pathname === '/(tabs)' || pathname === '/(tabs)/index';
  const isTimerActiveRoute =
    (pathname === '/timer' || pathname === '/(tabs)/timer') && status === 'running';
  const hiddenByRoute =
    isIntegratedHomeRoute ||
    isTimerActiveRoute ||
    pathname.startsWith('/taskling') ||
    pathname.startsWith('/(tabs)/taskling') ||
    pathname.startsWith('/community') ||
    pathname.startsWith('/(tabs)/community') ||
    pathname.startsWith('/planner') ||
    pathname.startsWith('/rooms') ||
    pathname.startsWith('/preferences') ||
    pathname.startsWith('/settings') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/subjects') ||
    pathname.startsWith('/exams') ||
    pathname.startsWith('/journal') ||
    pathname.startsWith('/groups') ||
    pathname.startsWith('/(auth)') ||
    pathname.startsWith('/(onboarding)') ||
    pathname === '/messages' ||
    pathname.startsWith('/messages/') ||
    Boolean(identity?.controls.hiddenScreens.some((s) => pathname.startsWith(s)));

  const shouldRender =
    !(owner && activeUserId && owner !== activeUserId) &&
    Boolean(identity) &&
    Boolean(identity?.controls.enabled) &&
    Boolean(identity?.controls.overlayVisible) &&
    presenceMode !== 'hidden' &&
    keyboardHeight === 0 &&
    !hiddenByRoute;

  const hour = new Date().getHours();
  const isFocusActive = status === 'running' && !isBreak;
  const isBreakActive = status === 'break' || (status === 'running' && isBreak);
  const quietNow = identity ? isInQuietHours(identity.controls, hour) : false;

  const [response,setResponse] = useState<TasklingAnimationState | null>(null);
  const group = screenGroup(pathname);
  const learning = useTasklingStore(s=>s.intelligence.learningControls);
  const enabled = !!owner && activeUserId === owner && !!identity?.controls.enabled;
  useEffect(()=>{
    if (!enabled) return;
    let timer:ReturnType<typeof setTimeout>;
    const off=listenForActivity((user,event)=>{
      const store=useTasklingStore.getState();
      const snapshot=store.snapshot;
      if (user!==owner || user!==store.activeUserId || !snapshot?.identity?.controls.enabled ||
          (event.id && snapshot.processedEventIds.includes(event.id))) return;
      const pose=reaction[event.type];
      if (pose) {
        clearTimeout(timer);
        setResponse(pose);
        timer=setTimeout(()=>setResponse(null),3200);
      }
      const controls=store.intelligence.learningControls;
      if (controls.paused || ['ROOM_JOINED','FOCUS_PAUSED','PLAN_CREATED','JOURNAL_SAVED','RESTRICTION_ACTIVATED'].includes(event.type)) return;
      if (event.type.startsWith('FOCUS_') || event.type==='BREAK_STARTED') {
        if (!controls.categories.durations || !controls.categories.studyHours) return;
      }
      void store.emitEvent(event).catch(()=>{});
    });
    return ()=>{off();clearTimeout(timer);};
  },[enabled,owner]);
  useEffect(()=>{
    if (enabled && group && !learning.paused && identity?.learningMode!=='parent_training' &&
        !identity?.controls.hiddenScreens.some(route=>pathname.startsWith(route))) {
      void useTasklingStore.getState().emitEvent({type:'SCREEN_VISITED',screen:group}).catch(()=>{});
    }
  },[enabled,group,learning.paused,identity?.learningMode,identity?.controls.hiddenScreens,pathname]);

  // Bounded autonomous screen-mate roaming across registered safe surfaces;
  // stay cleanly docked at the bottom-right safe edge on dense tool/tab screens.
  useEffect(() => {
    if (!shouldRender || !identity || !sceneMotion || identity.controls.lowBatteryMode) return;
    const isDenseScreen =
      pathname.includes('timer') ||
      pathname.includes('subjects') ||
      pathname.includes('growth') ||
      pathname.includes('tasks') ||
      pathname.includes('insights');
    if (isDenseScreen || keyboardHeight > 0 || (isFocusActive && identity.controls.focusSessionSilence)) {
      posX.set(withTiming(safeRightX, { duration: 300 }));
      posY.set(withTiming(safeBottomY, { duration: 300 }));
      return;
    }

    const studio = resolveStudioConfig(identity.appearance);
    const intervalMs = presenceMode === 'playful' ? 5500 : 9500;

    const timer = setInterval(() => {
      const surfaces = surfaceRegistry.getSurfacesForScreen(
        pathname,
        width,
        height,
        insets.top,
        insets.bottom,
        keyboardHeight
      );
      const zones = surfaceRegistry.getForbiddenZones(width, height, keyboardHeight);
      const waypoint = pickNextRoamWaypoint(surfaces, avatarSize, presenceMode, Math.random());
      if (!waypoint) return;

      const safe = clampSafePosition(
        waypoint.x,
        waypoint.y,
        avatarSize,
        width,
        height,
        surfaces,
        zones
      );
      setFacing(safe.x >= posX.value ? 'right' : 'left');
      setRoamAnim(selectFamilyMovement(studio.family, studio.variant, waypoint.action));
      posX.set(withTiming(safe.x, { duration: 1100 }));
      posY.set(withSpring(safe.y, { damping: 14, stiffness: 120 }));
      setTimeout(() => setRoamAnim(null), 1300);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [
    avatarSize,
    height,
    identity,
    insets.bottom,
    insets.top,
    isFocusActive,
    keyboardHeight,
    pathname,
    posX,
    posY,
    presenceMode,
    safeBottomY,
    safeRightX,
    sceneMotion,
    shouldRender,
    width,
  ]);

  const avatarAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: posX.value + dragX.value }, { translateY: posY.value + dragY.value }],
  }));

  if (!shouldRender || !identity) return null;

  if (identity.controls.overlayMinimized) {
    return (
      <TouchableOpacity
        style={[
          styles.miniDot,
          { backgroundColor: identity.appearance.primaryColor, borderColor: colors.surface },
        ]}
        onPress={() => void updateControls({ overlayMinimized: false })}
        accessibilityRole="button"
        accessibilityLabel={`Show ${identity.name}`}
      >
        <Ionicons name="sparkles" size={14} color="#102820" />
      </TouchableOpacity>
    );
  }

  const visualStage = getEffectiveVisualStage(identity);
  const baseAnim = resolveScreenAnimation(
    pathname,
    hour,
    isFocusActive,
    isBreakActive,
    identity.hasHatched
  );
  const activeAnim =
    quietNow || presenceMode === 'rest' ? 'sleeping' : isFocusActive ? 'studying'
      : isBreakActive ? baseAnim : response ?? roamAnim ?? baseAnim;

  const settleDrop = (rawX: number, rawY: number) => {
    const surfaces = surfaceRegistry.getSurfacesForScreen(
      pathname,
      width,
      height,
      insets.top,
      insets.bottom,
      keyboardHeight
    );
    const zones = surfaceRegistry.getForbiddenZones(width, height, keyboardHeight);
    const safe = clampSafePosition(rawX, rawY, avatarSize, width, height, surfaces, zones);
    posX.set(withSpring(safe.x, { damping: 14 }));
    posY.set(withSpring(safe.y, { damping: 12 }));
  };

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      dragX.set(e.translationX);
      dragY.set(e.translationY);
    })
    .onEnd((e) => {
      const targetX = posX.value + e.translationX;
      const targetY = posY.value + e.translationY;
      dragX.set(0);
      dragY.set(0);
      runOnJS(settleDrop)(targetX, targetY);
    });

  const tapGesture = Gesture.Tap().onEnd(() => {
    runOnJS(setMenuOpen)(true);
  });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      runOnJS(setRoamAnim)('celebrating');
      runOnJS(emitEvent)({ type: 'COMPANION_INTERACTED', metadata: { style: 'playful' } });
    });

  const composed = Gesture.Race(panGesture, Gesture.Exclusive(doubleTapGesture, tapGesture));

  const go = (route: string) => {
    setMenuOpen(false);
    router.push(route as never);
  };

  const wheelActions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    { label: 'Talk', icon: 'chatbubble-ellipses-outline', onPress: () => go('/taskling/chat') },
    { label: 'Teach', icon: 'school-outline', onPress: () => go('/taskling/train') },
    { label: 'Play', icon: 'happy-outline', onPress: () => { setMenuOpen(false); setRoamAnim('dancing'); } },
    { label: 'Study', icon: 'book-outline', onPress: () => go('/(tabs)/timer') },
    { label: 'Style', icon: 'shirt-outline', onPress: () => go('/taskling/adopt') },
    { label: 'World', icon: 'home-outline', onPress: () => go('/taskling/world') },
    { label: 'Plan', icon: 'calendar-outline', onPress: () => go('/taskling/planner') },
    { label: 'Inside', icon: 'analytics-outline', onPress: () => go('/taskling/inside') },
    { label: 'Minimize', icon: 'contract-outline', onPress: () => { setMenuOpen(false); void updateControls({ overlayMinimized: true }); } },
    { label: 'Hide', icon: 'eye-off-outline', onPress: () => { setMenuOpen(false); void updateControls({ presenceMode: 'hidden', overlayVisible: false }); } },
  ];

  return (
    <>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <GestureDetector gesture={composed}>
          <Animated.View
            style={[
              styles.avatarActor,
              {
                width: avatarSize,
                height: avatarSize,
                borderRadius: avatarSize / 2,
                backgroundColor: colors.surface,
                borderColor: isFocusActive ? colors.accent : colors.border,
                opacity: quietNow || (isFocusActive && identity.controls.focusSessionSilence) ? 0.8 : 1,
              },
              avatarAnimatedStyle,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${identity.name} living avatar`}
            accessibilityHint="Tap for quick actions or drag across surfaces"
          >
            <AvatarRig
              appearance={identity.appearance}
              stage={visualStage}
              animation={activeAnim}
              size={Math.max(40, Math.round(avatarSize * 0.84))}
              facing={facing}
              lowBattery={identity.controls.lowBatteryMode}
              nightMode={hour >= 23 || hour < 5}
            />
            <View
              pointerEvents="none"
              style={[
                styles.moodDot,
                {
                  borderColor: colors.surface,
                  backgroundColor: isFocusActive
                    ? colors.accent
                    : isBreakActive
                      ? colors.warning ?? '#F5A524'
                      : quietNow || presenceMode === 'rest'
                        ? colors.textTertiary ?? colors.textSecondary
                        : colors.success,
                },
              ]}
            />
          </Animated.View>
        </GestureDetector>
      </View>

      {/* Graphical Interaction Wheel */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={[styles.wheelCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.wheelHeader}>
              <AvatarRig appearance={identity.appearance} stage={visualStage} animation="waving" size={64} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.wheelTitle, { color: colors.text }]}>{identity.name}</Text>
                <Text style={{ fontSize: 11, color: colors.accent, fontWeight: '700' }}>
                  {Platform.OS === 'web' ? 'Tap an icon or drag me around' : 'Tap an action or drag me'}
                </Text>
              </View>
            </View>
            <View style={styles.wheelGrid}>
              {wheelActions.map((act) => (
                <TouchableOpacity
                  key={act.label}
                  onPress={act.onPress}
                  style={[styles.wheelBtn, { backgroundColor: colors.surfaceSecondary }]}
                  accessibilityRole="button"
                  accessibilityLabel={act.label}
                >
                  <Ionicons name={act.icon} size={20} color={colors.accent} />
                  <Text style={{ fontSize: 10, fontWeight: '700', color: colors.text }}>{act.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  avatarActor: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 45,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 6,
  },
  moodDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  miniDot: {
    position: 'absolute',
    right: Spacing.md,
    bottom: 94,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 45,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 14, 18, 0.55)',
    justifyContent: 'flex-end',
    padding: Spacing.base,
  },
  wheelCard: {
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  wheelHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wheelTitle: { fontSize: Typography.fontSize.base, fontWeight: '800' },
  wheelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wheelBtn: {
    width: '18.2%',
    minWidth: 58,
    paddingVertical: 10,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
});
