import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useToastStore } from '../ui/Toast';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  formatVoiceDuration,
  MAX_VOICE_DURATION_SECONDS,
  normalizeWaveformSamples,
  validateVoiceRecording,
} from '../../utils/voiceMessageUtils';

interface VoiceMessageComposerProps {
  onSendVoice: (payload: {
    uri: string;
    durationSeconds: number;
    waveform: number[];
    mimeType: string;
  }) => Promise<void>;
  onCancel: () => void;
}

export function VoiceMessageComposer({ onSendVoice, onCancel }: VoiceMessageComposerProps) {
  const { colors } = useSettingsStore();
  const [samples, setSamples] = useState<number[]>([]);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [sending, setSending] = useState(false);

  const recorder = useAudioRecorder({ ...RecordingPresets.LOW_QUALITY, isMeteringEnabled: true });
  const recorderState = useAudioRecorderState(recorder, 200);
  const previewPlayer = useAudioPlayer(recordedUri ? { uri: recordedUri } : null);
  const previewStatus = useAudioPlayerStatus(previewPlayer);

  useEffect(() => {
    if (!recorderState.isRecording) return undefined;
    const id = setInterval(() => {
      try {
        const m = (recorder.getStatus() as { metering?: number } | undefined)?.metering;
        if (typeof m === 'number' && Number.isFinite(m)) {
          const amp = Math.min(1, Math.max(0.12, (m + 60) / 60));
          setSamples((prev) => [...prev.slice(-60), amp]);
        }
      } catch {
        // ignore metering unavailable
      }
    }, 180);
    return () => clearInterval(id);
  }, [recorder, recorderState.isRecording]);

  const elapsedSeconds = Math.floor((recorderState.durationMillis || 0) / 1000);

  const stopRecording = async () => {
    try {
      const durationSec = Math.max(1, Math.round((recorderState.durationMillis || 1000) / 1000));
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) {
        useToastStore.getState().show('No audio recorded. Try speaking a bit longer.', 'error');
        return;
      }
      setRecordedUri(uri);
      setRecordedDuration(durationSec);
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Unable to stop recording.', 'error');
    }
  };

  useEffect(() => {
    if (recorderState.isRecording && elapsedSeconds >= MAX_VOICE_DURATION_SECONDS) {
      const timer = setTimeout(() => {
        void stopRecording();
      }, 0);
      return () => clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsedSeconds, recorderState.isRecording]);

  const startRecording = async () => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        useToastStore.getState().show('Microphone permission is needed only when recording voice notes.', 'info');
        return;
      }
      setRecordedUri(null);
      setSamples([]);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : 'Microphone unavailable on this device.', 'error');
    }
  };

  const handleDiscard = async () => {
    if (recorderState.isRecording) {
      try {
        await recorder.stop();
      } catch {
        // ignore cleanup errors
      }
    }
    try {
      previewPlayer.pause();
    } catch {
      // ignore cleanup
    }
    setRecordedUri(null);
    setSamples([]);
    onCancel();
  };

  const handleSend = async () => {
    if (!recordedUri || sending) return;
    const validation = validateVoiceRecording(recordedDuration);
    if (!validation.valid) {
      useToastStore.getState().show(validation.reason || 'Voice note too short.', 'error');
      return;
    }
    setSending(true);
    try {
      const waveform = normalizeWaveformSamples(samples, 24);
      await onSendVoice({
        uri: recordedUri,
        durationSeconds: recordedDuration,
        waveform,
        mimeType: recordedUri.includes('.webm') ? 'audio/webm' : 'audio/mp4',
      });
      setRecordedUri(null);
      setSamples([]);
    } finally {
      setSending(false);
    }
  };

  const bars = normalizeWaveformSamples(samples, 20);

  return (
    <View style={[styles.container, { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle }]}>
      <TouchableOpacity
        onPress={() => void handleDiscard()}
        accessibilityRole="button"
        accessibilityLabel="Cancel voice note"
        style={styles.iconBtn}
      >
        <Ionicons name="trash-outline" size={20} color={colors.danger} />
      </TouchableOpacity>

      {recordedUri ? (
        <View style={styles.previewRow}>
          <TouchableOpacity
            onPress={() => {
              if (previewStatus.playing) {
                previewPlayer.pause();
              } else {
                if (previewStatus.duration > 0 && previewStatus.currentTime >= previewStatus.duration - 0.1) {
                  void previewPlayer.seekTo(0);
                }
                previewPlayer.play();
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={previewStatus.playing ? 'Pause preview' : 'Play preview'}
            style={[styles.playBtn, { backgroundColor: colors.accent }]}
          >
            <Ionicons name={previewStatus.playing ? 'pause' : 'play'} size={16} color={colors.onAccent} />
          </TouchableOpacity>
          <View style={styles.waveRow}>
            {bars.map((amp, idx) => (
              <View
                key={`pv-${idx}`}
                style={[styles.waveBar, { height: Math.max(4, Math.round(amp * 22)), backgroundColor: colors.accent }]}
              />
            ))}
          </View>
          <Text style={[styles.timerText, { color: colors.textSecondary }]}>
            {formatVoiceDuration(recordedDuration)}
          </Text>
          <TouchableOpacity
            onPress={() => void handleSend()}
            disabled={sending}
            accessibilityRole="button"
            accessibilityLabel="Send voice message"
            style={[styles.sendBtn, { backgroundColor: colors.accent, opacity: sending ? 0.6 : 1 }]}
          >
            <Ionicons name={sending ? 'hourglass-outline' : 'send'} size={16} color={colors.onAccent} />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.recordRow}>
          <View style={[styles.dot, { backgroundColor: recorderState.isRecording ? colors.danger : colors.textTertiary }]} />
          <Text style={[styles.timerText, { color: colors.text }]}>
            {recorderState.isRecording ? formatVoiceDuration(elapsedSeconds) : 'Tap mic to record'}
          </Text>
          <View style={styles.waveRow}>
            {bars.map((amp, idx) => (
              <View
                key={`rec-${idx}`}
                style={[
                  styles.waveBar,
                  {
                    height: Math.max(4, Math.round(amp * 22)),
                    backgroundColor: recorderState.isRecording ? colors.accent : colors.border,
                  },
                ]}
              />
            ))}
          </View>
          {recorderState.isRecording ? (
            <TouchableOpacity
              onPress={() => void stopRecording()}
              accessibilityRole="button"
              accessibilityLabel="Stop recording"
              style={[styles.recordBtn, { backgroundColor: colors.danger }]}
            >
              <Ionicons name="stop" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => void startRecording()}
              accessibilityRole="button"
              accessibilityLabel="Start recording"
              style={[styles.recordBtn, { backgroundColor: colors.accent }]}
            >
              <Ionicons name="mic" size={18} color={colors.onAccent} />
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  timerText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  waveRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    height: 24,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  recordBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
