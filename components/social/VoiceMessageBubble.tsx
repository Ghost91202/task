import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { formatVoiceDuration, getNextPlaybackRate, normalizeWaveformSamples } from '../../utils/voiceMessageUtils';

interface VoiceMessageBubbleProps {
  audioUrl: string | null;
  durationSeconds: number;
  waveform?: number[];
  isSelf?: boolean;
  allowAutoDownload?: boolean;
  onRetryUpload?: () => void;
  uploadFailed?: boolean;
}

export function VoiceMessageBubble({
  audioUrl,
  durationSeconds,
  waveform = [],
  isSelf = false,
  allowAutoDownload = true,
  onRetryUpload,
  uploadFailed = false,
}: VoiceMessageBubbleProps) {
  const { colors } = useSettingsStore();
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);
  const [downloaded, setDownloaded] = useState(allowAutoDownload);

  const player = useAudioPlayer(downloaded && audioUrl ? { uri: audioUrl } : null, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);

  const bars = normalizeWaveformSamples(waveform, 22);
  const totalSec = status.duration > 0 ? Math.round(status.duration) : Math.max(1, Math.round(durationSeconds || 1));
  const currentSec = Math.round(status.currentTime || 0);
  const progressRatio = status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;

  const togglePlay = () => {
    if (!audioUrl) return;
    if (!downloaded) {
      setDownloaded(true);
      return;
    }
    if (status.playing) {
      player.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.15) {
        void player.seekTo(0);
      }
      player.setPlaybackRate(rate);
      player.play();
    }
  };

  const cycleRate = () => {
    const next = getNextPlaybackRate(rate);
    setRate(next);
    if (downloaded && audioUrl) {
      player.setPlaybackRate(next);
    }
  };

  const fg = isSelf ? colors.onAccent : colors.text;
  const mutedFg = isSelf ? 'rgba(255,255,255,0.72)' : colors.textSecondary;

  return (
    <View style={styles.row}>
      <TouchableOpacity
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={!downloaded ? 'Download voice note' : status.playing ? 'Pause voice note' : 'Play voice note'}
        style={[styles.playBtn, { backgroundColor: isSelf ? 'rgba(255,255,255,0.18)' : colors.accentLight }]}
      >
        <Ionicons
          name={!downloaded ? 'cloud-download-outline' : status.playing ? 'pause' : 'play'}
          size={16}
          color={isSelf ? colors.onAccent : colors.accent}
        />
      </TouchableOpacity>

      <View style={styles.midCol}>
        <View style={styles.barsRow}>
          {bars.map((amp, idx) => {
            const active = idx / bars.length <= progressRatio;
            return (
              <View
                key={`b-${idx}`}
                style={[
                  styles.bar,
                  {
                    height: Math.max(4, Math.round(amp * 20)),
                    backgroundColor: active ? fg : mutedFg,
                    opacity: active ? 1 : 0.45,
                  },
                ]}
              />
            );
          })}
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.duration, { color: mutedFg }]}>
            {status.playing || currentSec > 0
              ? `${formatVoiceDuration(currentSec)} / ${formatVoiceDuration(totalSec)}`
              : formatVoiceDuration(totalSec)}
          </Text>
          {uploadFailed && onRetryUpload ? (
            <TouchableOpacity onPress={onRetryUpload} accessibilityRole="button">
              <Text style={[styles.retryLabel, { color: isSelf ? '#FFE0E0' : colors.danger }]}>Retry upload</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={cycleRate} accessibilityRole="button" accessibilityLabel="Change playback speed">
              <Text style={[styles.speedBadge, { color: fg, borderColor: mutedFg }]}>{rate}x</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 196,
    paddingVertical: 2,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  midCol: {
    flex: 1,
    gap: 4,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 22,
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  duration: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  speedBadge: {
    fontSize: 10,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  retryLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
});
