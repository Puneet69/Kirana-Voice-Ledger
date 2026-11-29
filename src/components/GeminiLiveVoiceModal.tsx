import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import type { LanguageCode } from '../types/ledger';

interface GeminiLiveVoiceModalProps {
  open: boolean;
  language: LanguageCode;
  onClose: () => void;
  shopName: string;
}

export const GeminiLiveVoiceModal: React.FC<GeminiLiveVoiceModalProps> = ({
  open,
  language,
  onClose,
  shopName,
}) => {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<string>('Tap Start Voice Chat to talk with Kirana Live Voice.');
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);

  const isEn = language === 'en';

  const pcmToBase64 = (float32Array: Float32Array): string => {
    const int16 = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const uint8 = new Uint8Array(int16.buffer);
    let binary = '';
    const len = uint8.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(uint8[i]);
    }
    return btoa(binary);
  };

  const base64ToAudioBuffer = (base64: string, ctx: AudioContext): AudioBuffer => {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768.0;
    }
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);
    return buffer;
  };

  const playChunk = (ctx: AudioContext, base64: string) => {
    try {
      const buffer = base64ToAudioBuffer(base64, ctx);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now;
      }
      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += buffer.duration;
    } catch {
      // ignore
    }
  };

  const stopSession = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    setActive(false);
    setStatus(isEn ? 'Voice conversation ended.' : 'वॉइस बातचीत समाप्त हुई।');
  };

  const startMicrophoneStream = async (ws: WebSocket, inputCtx: AudioContext) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const source = inputCtx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const base64 = pcmToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: base64 }));
        }
      };

      setActive(true);
      setStatus(isEn ? 'Connected! Talk naturally…' : 'कनेक्ट हो गया! अब बोलें…');
    } catch {
      setError(isEn ? 'Microphone permission denied or unavailable.' : 'माइक्रोफ़ोन की अनुमति नहीं मिली।');
      stopSession();
    }
  };

  const startSession = async () => {
    setError(null);
    setStatus(isEn ? 'Connecting to Live Voice…' : 'लाइव वॉइस से कनेक्ट हो रहा है…');
    try {
      const idToken =
        auth.currentUser && typeof auth.currentUser.getIdToken === 'function'
          ? await auth.currentUser.getIdToken()
          : null;
      if (!idToken) {
        setError(
          isEn
            ? 'Please sign in with a verified account to use Live Voice.'
            : 'लाइव वॉइस के लिए कृपया सत्यापित खाते से लॉगिन करें।',
        );
        return;
      }

      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${location.host}/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: idToken }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            setError(String(msg.error));
            stopSession();
            return;
          }
          if (msg.ready) {
            void startMicrophoneStream(ws, inputCtx);
            return;
          }
          if (msg.audio) {
            playChunk(outputCtx, msg.audio);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setError(isEn ? 'Live WebSocket connection error.' : 'कनेक्शन त्रुटि।');
        stopSession();
      };

      ws.onclose = () => {
        stopSession();
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start live session.');
      stopSession();
    }
  };

  useEffect(() => {
    if (!open) {
      stopSession();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-inner">
              <Mic className="w-6 h-6 animate-pulse text-emerald-700" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {isEn ? 'Gemini Live Voice AI' : 'जेमिनी लाइव वॉइस एआई'}
              </h2>
              <p className="text-xs font-medium text-slate-500">
                {shopName} · {isEn ? 'Real-time Live API conversation' : 'रियल-टाइम लाइव बातचीत'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopSession();
              onClose();
            }}
            className="w-10 h-10 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${
                active ? 'bg-emerald-600 animate-ping' : 'bg-slate-400'
              }`}
            />
            <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
              {active ? (isEn ? 'Live Connected' : 'लाइव कनेक्टेड') : (isEn ? 'Ready' : 'तैयार')}
            </span>
          </div>
          <p className="text-sm font-medium text-slate-700 leading-relaxed">{status}</p>
          {error && (
            <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900">
              {error}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {!active ? (
            <button
              type="button"
              onClick={() => void startSession()}
              className="w-full min-h-[52px] rounded-2xl bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-700/20 hover:bg-emerald-800 inline-flex items-center justify-center gap-2"
            >
              <Mic className="w-5 h-5" aria-hidden="true" />
              {isEn ? 'Start Live Conversation' : 'लाइव बातचीत शुरू करें'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopSession}
              className="w-full min-h-[52px] rounded-2xl bg-rose-600 text-white font-bold text-sm shadow-lg shadow-rose-600/20 hover:bg-rose-700 inline-flex items-center justify-center gap-2"
            >
              <MicOff className="w-5 h-5" aria-hidden="true" />
              {isEn ? 'End Live Conversation' : 'लाइव बातचीत समाप्त करें'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopSession();
              onClose();
            }}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold text-xs hover:bg-slate-50"
          >
            {isEn ? 'Close' : 'बंद करें'}
          </button>
        </div>
      </div>
    </div>
  );
};
