// Optional local-first voice narration abstraction.
// Never forces playback, never pretends an external TTS service is configured,
// and always pairs spoken text with visible captions.

export interface VoiceNarrationResult {
  spoke: boolean;
  provider: 'custom' | 'web_speech' | 'none';
  reason?: string;
}

export interface VoiceNarrationProvider {
  id: 'custom' | 'web_speech';
  isAvailable(): boolean;
  speak(text: string, options?: { rate?: number; pitch?: number; lang?: string; onEnd?: () => void }): Promise<VoiceNarrationResult>;
  stop(): void;
}

let customProvider: VoiceNarrationProvider | null = null;

export function registerVoiceProvider(provider: VoiceNarrationProvider | null): void {
  customProvider = provider;
}

function getWebSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as { speechSynthesis?: SpeechSynthesis };
  return g.speechSynthesis ?? null;
}

export function isVoiceNarrationAvailable(): boolean {
  if (customProvider?.isAvailable()) return true;
  return Boolean(getWebSpeechSynthesis());
}

export const WELCOME_NARRATION_SCRIPT =
  "Welcome to Task. A little space for big things. Let's build a better day, one moment at a time.";

export async function speakCaption(
  text: string,
  options?: { muted?: boolean; rate?: number; pitch?: number; lang?: string; onEnd?: () => void },
): Promise<VoiceNarrationResult> {
  if (options?.muted || !text.trim()) {
    return { spoke: false, provider: 'none', reason: options?.muted ? 'muted' : 'empty' };
  }

  if (customProvider?.isAvailable()) {
    return customProvider.speak(text, options);
  }

  const synth = getWebSpeechSynthesis();
  if (synth && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = options?.rate ?? 0.96;
      utterance.pitch = options?.pitch ?? 1.0;
      utterance.lang = options?.lang ?? 'en-US';
      utterance.onend = () => options?.onEnd?.();
      utterance.onerror = () => options?.onEnd?.();
      synth.speak(utterance);
      return { spoke: true, provider: 'web_speech' };
    } catch {
      return { spoke: false, provider: 'none', reason: 'synthesis_error' };
    }
  }

  // No TTS engine installed on this runtime; captions remain visible.
  return { spoke: false, provider: 'none', reason: 'unavailable_on_runtime' };
}

export function stopVoiceNarration(): void {
  if (customProvider) {
    try {
      customProvider.stop();
    } catch {
      // Ignore provider stop errors
    }
  }
  const synth = getWebSpeechSynthesis();
  if (synth) {
    try {
      synth.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}
