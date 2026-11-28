import { SUPPORTED_LANGUAGES } from '../config/languages';
import type { LanguageCode } from '../types/ledger';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechSupportStatus = {
  supported: boolean;
  ttsSupported: boolean;
  isLikelyUnsupportedBrowser: boolean;
  browserWarning: string | null;
};

export function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function detectSpeechSupport(): SpeechSupportStatus {
  const ctor = getSpeechRecognitionConstructor();
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isFirefox = ua.includes('firefox');
  const isIOS = /iphone|ipad|ipod/.test(ua);

  let browserWarning: string | null = null;
  if (!ctor) {
    browserWarning =
      'Speech recognition is not supported in this browser. Best on Chrome/Android over HTTPS. Use the text box below anytime.';
  } else if (isFirefox || isIOS) {
    browserWarning =
      'Voice recognition support on iOS/Firefox is limited. For best results use Chrome on Android over HTTPS, or type below.';
  }

  return {
    supported: Boolean(ctor),
    ttsSupported,
    isLikelyUnsupportedBrowser: !ctor || isFirefox || isIOS,
    browserWarning,
  };
}

/**
 * Speaks a confirmation prompt via Web Speech Synthesis with graceful fallback
 * returning `{ spoken: false }` if no synthesis engine or Hindi voice is available.
 */
export function speakText(
  text: string,
  language: LanguageCode = 'hi',
): { spoken: boolean; reason?: string } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { spoken: false, reason: 'TTS unavailable on this browser' };
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLocale = SUPPORTED_LANGUAGES[language]?.ttsLocale ?? 'hi-IN';
    utterance.lang = targetLocale;
    utterance.rate = 0.96;

    const voices = synth.getVoices ? synth.getVoices() : [];
    const matchingVoice =
      voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(language));

    if (matchingVoice) {
      utterance.voice = matchingVoice;
    }

    synth.speak(utterance);
    return { spoken: true };
  } catch {
    return { spoken: false, reason: 'TTS playback failed' };
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
