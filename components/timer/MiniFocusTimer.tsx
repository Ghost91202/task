import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { useSubjectStore } from '../../stores/subjectStore';
import { useTimerStore } from '../../stores/timerStore';
import { Shadows } from '../../theme/shadows';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';
import { formatSeconds } from '../../utils/timeUtils';

export const MiniFocusTimer: React.FC<{ bottomOffset?: number }> = ( { bottomOffset = 84 } ) => {
  const router = useRouter();
  const segments = useSegments();
  const { colors } = useSettingsStore();
  const { subjects } = useSubjectStore();
  const status = useTimerStore( ( s ) => s.status );
  const mode = useTimerStore( ( s ) => s.mode );
  const isBreak = useTimerStore( ( s ) => s.isBreak );
  const remainingSeconds = useTimerStore( ( s ) => s.remainingSeconds );
  const elapsedSeconds = useTimerStore( ( s ) => s.elapsedSeconds );
  const selectedSubjectId = useTimerStore( ( s ) => s.selectedSubjectId );
  const pauseTimer = useTimerStore( ( s ) => s.pauseTimer );
  const resumeTimer = useTimerStore( ( s ) => s.resumeTimer );

  const [ keyboardVisible, setKeyboardVisible ] = useState( false );

  useEffect( () => {
    const showSub = Keyboard.addListener( 'keyboardDidShow', () => setKeyboardVisible( true ) );
    const hideSub = Keyboard.addListener( 'keyboardDidHide', () => setKeyboardVisible( false ) );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [] );

  const segs = segments as string[];
  const isOnFocusTab = segs[ 0 ] === '(tabs)' && segs[ 1 ] === 'timer';
  const isActive = status === 'running' || status === 'paused' || status === 'break';

  if ( !isActive || isOnFocusTab || keyboardVisible ) {
    return null;
  }

  const isStopwatch = mode === 'stopwatch' && !isBreak;
  const displayTime = formatSeconds( isStopwatch ? elapsedSeconds : remainingSeconds );
  const subject = subjects.find( ( s ) => s.id === selectedSubjectId );
  const accentColor = isBreak ? colors.breakRing : colors.accent;

  const stateLabel = isBreak
    ? 'Break'
    : status === 'paused'
      ? 'Paused'
      : subject?.name ?? 'Focus session';

  return (
    <View style={[ styles.container, { bottom: bottomOffset } ]} pointerEvents="box-none">
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.elevatedSurface,
            borderColor: accentColor,
            shadowColor: colors.shadow,
          },
          Shadows.md,
        ]}
      >
        <TouchableOpacity
          onPress={() => router.push( '/(tabs)/timer' as never )}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`Open active focus timer, ${ displayTime } ${ stateLabel }`}
          style={styles.openArea}
        >
          <View style={[ styles.dot, { backgroundColor: status === 'paused' ? colors.warning : accentColor } ]} />
          <View style={styles.copy}>
            <Text style={[ styles.time, { color: colors.text } ]} tabularNums numberOfLines={1}>
              {displayTime}
            </Text>
            <Text style={[ styles.meta, { color: colors.textSecondary } ]} numberOfLines={1}>
              {stateLabel}
            </Text>
          </View>
        </TouchableOpacity>

        {!isBreak ? (
          <TouchableOpacity
            onPress={() => {
              if ( status === 'running' ) void pauseTimer();
              else if ( status === 'paused' ) void resumeTimer();
            }}
            accessibilityRole="button"
            accessibilityLabel={status === 'running' ? 'Pause focus session' : 'Resume focus session'}
            style={[ styles.controlBtn, { backgroundColor: accentColor } ]}
          >
            <Ionicons
              name={status === 'running' ? 'pause' : 'play'}
              size={18}
              color={colors.onAccent}
            />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => router.push( '/(tabs)/timer' as never )}
            accessibilityRole="button"
            accessibilityLabel="View break timer"
            style={[ styles.controlBtn, { backgroundColor: colors.accentLight } ]}
          >
            <Ionicons name="cafe-outline" size={18} color={colors.accent} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create( {
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 50,
    paddingHorizontal: Spacing.md,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: BorderRadius.xl,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    paddingVertical: 4,
    minHeight: 54,
    gap: Spacing.sm,
  },
  openArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TouchTarget.minimum,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: BorderRadius.full,
  },
  copy: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.sm,
    minWidth: 0,
  },
  time: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  meta: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    fontWeight: '500',
  },
  controlBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
} );
