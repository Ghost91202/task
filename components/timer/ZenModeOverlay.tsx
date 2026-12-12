import React from 'react';
import { Modal, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { ProgressBar } from '../ui/ProgressBar';
import { formatSeconds } from '../../utils/timeUtils';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export type ZenThemeId = 'midnight' | 'ocean' | 'forest' | 'sunrise' | 'amoled';

const ZEN_THEMES: Record<ZenThemeId, { label: string; bg: string; fg: string; sub: string; accent: string }> = {
  midnight: { label: 'Midnight', bg: '#0E181E', fg: '#EDF5F3', sub: '#9BB2AD', accent: '#65D6B0' },
  ocean: { label: 'Ocean', bg: '#0A1926', fg: '#EAF4FB', sub: '#94B4C9', accent: '#58C4DD' },
  forest: { label: 'Forest', bg: '#0E1C14', fg: '#EAF4EE', sub: '#95B49F', accent: '#6BD494' },
  sunrise: { label: 'Soft sunrise', bg: '#211815', fg: '#F8EFE9', sub: '#C7AFA3', accent: '#F2A97E' },
  amoled: { label: 'AMOLED', bg: '#000000', fg: '#F4F7F6', sub: '#8C9E9A', accent: '#65D6B0' },
};

interface ZenModeOverlayProps {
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
  visible,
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
  const palette = ZEN_THEMES[ zenTheme ] ?? ZEN_THEMES.midnight;
  const displayTime = formatSeconds( isStopwatch ? elapsedSeconds : remainingSeconds );
  const progress = isStopwatch || totalDurationSeconds <= 0
    ? 1
    : Math.max( 0, Math.min( 1, ( totalDurationSeconds - remainingSeconds ) / totalDurationSeconds ) );

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onExit}>
      <SafeAreaView style={[ styles.container, { backgroundColor: palette.bg } ]} edges={[ 'top', 'bottom' ]}>
        <View style={styles.topRow}>
          <View style={[ styles.statusBadge, { borderColor: palette.sub } ]}>
            <View style={[ styles.dot, { backgroundColor: palette.accent } ]} />
            <Text style={{ color: palette.sub, fontSize: Typography.fontSize.xs, fontWeight: '600' }}>
              {strictFocusEnabled ? 'Strict protection active' : isBreak ? 'Rest break' : 'Zen Focus'}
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

          <View style={styles.controls}>
            <TouchableOpacity
              onPress={onTogglePause}
              accessibilityRole="button"
              accessibilityLabel={status === 'running' ? 'Pause session' : 'Resume session'}
              style={[ styles.mainBtn, { backgroundColor: palette.accent } ]}
            >
              <Ionicons name={status === 'running' ? 'pause' : 'play'} size={28} color="#0E181E" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onEmergencyEnd}
              accessibilityRole="button"
              accessibilityLabel="End session"
              style={[ styles.endBtn, { borderColor: palette.sub } ]}
            >
              <Ionicons name="stop" size={20} color={palette.fg} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.themeBar}>
          {( Object.keys( ZEN_THEMES ) as ZenThemeId[] ).map( ( id ) => (
            <Chip
              key={id}
              label={ZEN_THEMES[ id ].label}
              selected={zenTheme === id}
              onPress={() => onChangeTheme( id )}
            />
          ) )}
        </View>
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
