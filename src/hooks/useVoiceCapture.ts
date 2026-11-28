import { useCallback, useEffect, useRef, useState } from 'react';
import { SUPPORTED_LANGUAGES } from '../config/languages';
import { parseVoiceWithOptionalLlm } from '../services/llmAdapter';
import {
  detectSpeechSupport,
  getSpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '../services/speechService';
import type { Customer, LanguageCode, ParsedVoiceItem } from '../types/ledger';

export type VoiceStatus = 'idle' | 'listening' | 'processing' | 'error';

export function useVoiceCapture(
  customers: Customer[],
  language: LanguageCode,
  enableLlmFallback: boolean,
) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [queue, setQueue] = useState<ParsedVoiceItem[]>([]);
  const [lowConfidenceWarning, setLowConfidenceWarning] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const latestTranscriptRef = useRef('');
  const latestConfidenceRef = useRef(0.92);
  const support = detectSpeechSupport();

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const processTranscript = useCallback(
    async (text: string, confidence = 0.92) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setStatus('error');
        setErrorMessage(
          language === 'en'
            ? 'Nothing heard. Please speak again ("Dobara boliye").'
            : 'कुछ सुनाई नहीं दिया। कृपया दोबारा बोलिए।',
        );
        return;
      }

      setStatus('processing');
      setErrorMessage(null);
      setFinalTranscript(trimmed);

      const output = await parseVoiceWithOptionalLlm(trimmed, customers, {
        language,
        confidence,
        enableLlmFallback,
      });

      setLowConfidenceWarning(output.lowConfidence);
      setQueue(output.items);
      setStatus('idle');
    },
    [customers, enableLlmFallback, language],
  );

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore already stopped
      }
    }
  }, [clearSilenceTimer]);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setStatus('error');
      setErrorMessage(
        language === 'en'
          ? 'Browser voice recognition unavailable here. Please type in the box below.'
          : 'इस ब्राउज़र में वॉइस पहचान उपलब्ध नहीं है। कृपया नीचे टाइप करके लिखें।',
      );
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('error');
      setErrorMessage(
        language === 'en'
          ? 'Offline: Browser speech recognition needs internet. Type your entry below — offline ledger works 100%!'
          : 'ऑफलाइन मोड: ब्राउज़र वॉइस के लिए इंटरनेट चाहिए। नीचे टाइप करें — खाता ऑफलाइन भी सेव होता है!',
      );
      return;
    }

    try {
      clearSilenceTimer();
      latestTranscriptRef.current = '';
      latestConfidenceRef.current = 0.9;
      setInterimTranscript('');
      setFinalTranscript('');
      setErrorMessage(null);

      const rec = new Ctor();
      rec.lang = SUPPORTED_LANGUAGES[language]?.speechLocale ?? 'hi-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      const resetSilenceTimeout = () => {
        clearSilenceTimer();
        silenceTimerRef.current = window.setTimeout(() => {
          stopListening();
        }, 4500);
      };

      rec.onstart = () => {
        setStatus('listening');
        resetSilenceTimeout();
      };

      rec.onresult = (event) => {
        resetSilenceTimeout();
        let interim = '';
        let finalText = '';
        let conf = 0.9;

        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const alt = result[0];
          if (!alt) continue;
          if (result.isFinal) {
            finalText += ` ${alt.transcript}`;
            if (typeof alt.confidence === 'number' && alt.confidence > 0) {
              conf = alt.confidence;
            }
          } else {
            interim += ` ${alt.transcript}`;
          }
        }

        const combined = `${finalText} ${interim}`.trim();
        latestTranscriptRef.current = combined;
        latestConfidenceRef.current = conf;
        setInterimTranscript(combined);
      };

      rec.onerror = (ev) => {
        clearSilenceTimer();
        recognitionRef.current = null;
        setStatus('error');
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setErrorMessage(
            language === 'en'
              ? 'Microphone permission denied. Allow mic access in browser settings or type below.'
              : 'माइक की अनुमति नहीं मिली। ब्राउज़र सेटिंग में माइक चालू करें या नीचे टाइप करें।',
          );
        } else if (ev.error === 'network') {
          setErrorMessage(
            language === 'en'
              ? 'Speech server unreachable. Type your entry below (works offline).'
              : 'वॉइस सर्वर से संपर्क नहीं हो पाया। नीचे टाइप करके एंट्री करें।',
          );
        } else if (ev.error === 'no-speech') {
          setErrorMessage(
            language === 'en'
              ? 'No speech detected. Dobara boliye (Tap mic and speak clearly).'
              : 'आवाज़ नहीं आई। कृपया दोबारा बोलिए।',
          );
        } else {
          setErrorMessage(
            language === 'en'
              ? `Voice error (${ev.error}). Dobara boliye or type below.`
              : `वॉइस समस्या (${ev.error})। दोबारा बोलिए या नीचे टाइप करें।`,
          );
        }
      };

      rec.onend = () => {
        clearSilenceTimer();
        recognitionRef.current = null;
        const captured = latestTranscriptRef.current.trim();
        if (captured) {
          void processTranscript(captured, latestConfidenceRef.current);
        } else {
          setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setStatus('error');
      setErrorMessage(
        language === 'en'
          ? 'Could not start microphone. Please use the text input below.'
          : 'माइक शुरू नहीं हो सका। कृपया नीचे टाइप करके लिखें।',
      );
    }
  }, [clearSilenceTimer, language, processTranscript, stopListening]);

  useEffect(() => {
    return () => {
      clearSilenceTimer();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, [clearSilenceTimer]);

  const dismissCurrentQueueItem = useCallback((id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const updateQueueItem = useCallback((id: string, patch: Partial<ParsedVoiceItem>) => {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const clearQueue = useCallback(() => {
    setQueue([]);
    setErrorMessage(null);
  }, []);

  return {
    status,
    interimTranscript,
    finalTranscript,
    errorMessage,
    queue,
    lowConfidenceWarning,
    support,
    startListening,
    stopListening,
    processTranscript,
    dismissCurrentQueueItem,
    updateQueueItem,
    clearQueue,
  };
}
