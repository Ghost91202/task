import React from 'react';
import { Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { ProgressBar } from '../ui/ProgressBar';
import { formatSeconds } from '../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

import { FocusScene, scenes, type Scene } from './FocusScene';
import { useSettingsStore } from '../../stores/settingsStore';

export type ZenThemeId = Scene;

interface ZenModeOverlayProps {
  still: boolean;
  toggleStill: () => void;
  visible: boolean;
  onExit: () => void;
  zenTheme: ZenThemeId;
  onChangeTheme: ( theme: ZenThemeId ) => void;
  status: string;
  isStopwatch: boolean;
  isBreak: boolean;
  remainingSeconds: number;
  elapsedSeconds: number;
  totalDurationSeconds: number;
  taskTitle?: string | null;
  subjectName?: string | null;
  strictFocusEnabled: boolean;
  onTogglePause: () => void;
  onEmergencyEnd: () => void;
}

export const ZenModeOverlay: React.FC<ZenModeOverlayProps> = ( {
  visible, still, toggleStill,
  onExit,
  zenTheme,
  onChangeTheme,
  status,
  isStopwatch,
  isBreak,
  remainingSeconds,
  elapsedSeconds,
  totalDurationSeconds,
  taskTitle,
  subjectName,
  strictFocusEnabled,
  onTogglePause,
  onEmergencyEnd,
} ) => {
  const reduced = useSettingsStore(s => s.reducedMotion || s.systemReducedMotion);
  const [,bg,accent] = scenes[zenTheme];
  const palette = {bg, accent, fg:'#ffffff', sub:'#e0e5f2'};
  if (!visible) return null;
  const displayTime = formatSeconds( isStopwatch ? elapsedSeconds : remainingSeconds );
  const progress = isStopwatch || totalDurationSeconds <= 0
    ? elapsedSeconds / (elapsedSeconds + 1500)
    : Math.max( 0, Math.min( 1, ( totalDurationSeconds - remainingSeconds ) / totalDurationSeconds ) );

  return (
    <Modal visible={visible} animationType={reduced ? "none" : "fade"} onRequestClose={onExit}>
      <SafeAreaView style={[ styles.container, { backgroundColor: palette.bg } ]} edges={[ 'top', 'bottom' ]}>
        <View style={styles.topRow}>
          <View style={[ styles.statusBadge, { borderColor: palette.sub } ]}>
            <View style={[ styles.dot, { backgroundColor: palette.accent } ]} />
            <Text style={{ color: palette.sub, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
              {strictFocusEnabled ? 'Focus profile selected' : isBreak ? 'Rest break' : 'Zen Focus'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onExit}
            accessibilityRole="button"
            accessibilityLabel="Exit Zen Mode"
            style={styles.exitBtn}
          >
            <Ionicons name="contract-outline" size={20} color={palette.fg} />
            <Text style={{ color: palette.fg, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
              Exit
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{flexGrow:1, justifyContent:'space-evenly'}} showsVerticalScrollIndicator={false}>
        <FocusScene scene={zenTheme} progress={progress} still={still || status === 'paused'} height={144}/>
        <View style={styles.center}>
          <Text style={[ styles.subject, { color: palette.accent } ]} numberOfLines={1}>
            {subjectName || 'Deep Focus'}
          </Text>
          {taskTitle ? (
            <Text style={[ styles.taskTitle, { color: palette.fg } ]} numberOfLines={2}>
              {taskTitle}
            </Text>
          ) : null}

          <Text style={[ styles.timerText, { color: palette.fg } ]} tabularNums>
            {displayTime}
          </Text>

          {!isStopwatch && (
            <View style={styles.progressWrap}>
              <ProgressBar progress={progress} color={palette.accent} height={6} />
            </View>
          )}

          {!isBreak && <View style={styles.controls}>
            <TouchableOpacity
              onPress={onTogglePause}
              accessibilityRole="button"
              accessibilityLabel={status === 'running' ? 'Pause session' : status === 'idle' ? 'Start session' : 'Resume session'}
              style={[ styles.mainBtn, { backgroundColor: palette.accent } ]}
            >
              <Ionicons name={status === 'running' ? 'pause' : 'play'} size={28} color="#0E181E" />
            </TouchableOpacity>

            {status !== 'idle' && <TouchableOpacity
              onPress={onEmergencyEnd}
              accessibilityRole="button"
              accessibilityLabel="End session"
              style={[ styles.endBtn, { borderColor: palette.sub } ]}
            >
              <Ionicons name="stop" size={20} color={palette.fg} />
            </TouchableOpacity>}
          </View>}
        </View>

        <View style={styles.themeBar}>
          {( Object.keys( scenes ) as ZenThemeId[] ).map( ( id ) => (
            <Chip
              key={id}
              label={scenes[id][0]}
              selected={zenTheme === id}
              onPress={() => onChangeTheme( id )}
            />
          ) )}
          {!reduced && <Chip label="Still scene" selected={still} onPress={toggleStill}/>}
        </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create( {
  container: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: BorderRadius.full,
  },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: TouchTarget.minimum,
    paddingHorizontal: Spacing.sm,
  },
  center: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  subject: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  taskTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 300,
  },
  timerText: {
    fontSize: 64,
    fontWeight: '700',
    letterSpacing: -1,
    marginVertical: Spacing.sm,
  },
  progressWrap: {
    width: '75%',
    maxWidth: 280,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    marginTop: Spacing.lg,
  },
  mainBtn: {
    width: 68,
    height: 68,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endBtn: {
    width: 52,
    height: 52,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
} );
