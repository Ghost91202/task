export const MAX_VOICE_DURATION_SECONDS = 120;
export const MAX_VOICE_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_FILE_BYTES = 15 * 1024 * 1024;

export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function normalizeWaveformSamples(samples: number[], targetBars = 24): number[] {
  if (!Array.isArray(samples) || samples.length === 0) {
    return Array.from({ length: targetBars }, (_unused, idx) => 0.25 + ((idx * 17) % 5) * 0.12);
  }
  const bucketSize = Math.max(1, samples.length / targetBars);
  const normalized: number[] = [];
  for (let i = 0; i < targetBars; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * bucketSize)));
    let maxAmp = 0;
    for (let j = start; j < end; j += 1) {
      const val = Math.abs(samples[j]);
      if (Number.isFinite(val) && val > maxAmp) {
        maxAmp = val;
      }
    }
    normalized.push(Number(Math.min(1, Math.max(0.15, maxAmp)).toFixed(2)));
  }
  return normalized;
}

export function validateVoiceRecording(durationSeconds: number, sizeBytes?: number | null): { valid: boolean; reason?: string } {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 1) {
    return { valid: false, reason: 'Voice note is too short (minimum 1 second).' };
  }
  if (durationSeconds > MAX_VOICE_DURATION_SECONDS) {
    return { valid: false, reason: `Voice note exceeds ${MAX_VOICE_DURATION_SECONDS} seconds limit.` };
  }
  if (typeof sizeBytes === 'number' && sizeBytes > MAX_VOICE_FILE_BYTES) {
    return { valid: false, reason: 'Audio file exceeds 5 MB upload limit.' };
  }
  return { valid: true };
}

export function canAutoDownloadAttachment(mode: 'wifi_only' | 'always' | 'ask', connectionType: string | null | undefined, sizeBytes?: number | null): boolean {
  if (mode === 'ask') return false;
  if (mode === 'always') return true;
  if (typeof sizeBytes === 'number' && sizeBytes <= 250 * 1024) return true;
  return connectionType === 'wifi' || connectionType === 'ethernet';
}

export function getNextPlaybackRate(current: 1 | 1.5 | 2): 1 | 1.5 | 2 {
  if (current === 1) return 1.5;
  if (current === 1.5) return 2;
  return 1;
}
