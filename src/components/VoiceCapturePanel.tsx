import React, { useState } from 'react';
import { Mic, MicOff, Send, Info, RotateCcw } from 'lucide-react';
import { getUIStrings, SUPPORTED_LANGUAGES } from '../config/languages';
import type { VoiceStatus } from '../hooks/useVoiceCapture';
import type { SpeechSupportStatus } from '../services/speechService';
import type { LanguageCode } from '../types/ledger';

interface VoiceCapturePanelProps {
  language: LanguageCode;
  micMode: 'tap' | 'hold';
  onMicModeChange: (mode: 'tap' | 'hold') => void;
  status: VoiceStatus;
  interimTranscript: string;
  errorMessage: string | null;
  support: SpeechSupportStatus;
  onStartListening: () => void;
  onStopListening: () => void;
  onSubmitText: (text: string) => void;
}

const SAMPLE_PHRASES = [
  'Sharma ji ko paanch sau udhaar likho',
  'गुप्ता जी से दो सौ रुपये आए',
  'Verma bhaiya ko dedh hazaar udhaar kal dega',
  'aaj ka hisab batao',
];

export const VoiceCapturePanel: React.FC<VoiceCapturePanelProps> = ({
  language,
  micMode,
  onMicModeChange,
  status,
  interimTranscript,
  errorMessage,
  support,
  onStartListening,
  onStopListening,
  onSubmitText,
}) => {
  const ui = getUIStrings(language);
  const [textInput, setTextInput] = useState('');
  const [showNotice, setShowNotice] = useState(false);

  const isListening = status === 'listening';

  const handleMicTap = () => {
    if (micMode !== 'tap') return;
    if (isListening) {
      onStopListening();
    } else {
      onStartListening();
    }
  };

  const handleHoldStart = () => {
    if (micMode !== 'hold' || isListening) return;
    onStartListening();
  };

  const handleHoldEnd = () => {
    if (micMode !== 'hold' || !isListening) return;
    onStopListening();
  };

  const handleTextForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    onSubmitText(textInput.trim());
    setTextInput('');
  };

  return (
    <section
      aria-label={language === 'en' ? 'Voice and text entry' : 'बोलकर या लिखकर एंट्री'}
      className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
    >
      {/* Top row: Mode switch + Speech privacy notice trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 bg-slate-100 rounded-xl"
          role="group"
          aria-label="Mic mode"
        >
          <button
            type="button"
            onClick={() => onMicModeChange('tap')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              micMode === 'tap'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {language === 'en' ? 'Tap to Talk' : 'दबाकर बोलें'}
          </button>
          <button
            type="button"
            onClick={() => onMicModeChange('hold')}
            className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              micMode === 'hold'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {language === 'en' ? 'Push to Hold' : 'दबाकर रखें'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowNotice((v) => !v)}
          aria-expanded={showNotice}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
        >
          <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{SUPPORTED_LANGUAGES[language].nativeName} · {language === 'en' ? 'Voice Info' : 'वॉइस जानकारी'}</span>
        </button>
      </div>

      {showNotice && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 leading-relaxed space-y-1">
          <p>{ui.speechPrivacyNotice}</p>
          {support.browserWarning && (
            <p className="text-amber-800 font-medium">{support.browserWarning}</p>
          )}
        </div>
      )}

      {/* Primary 96px+ Mic Button */}
      <div className="flex flex-col items-center justify-center py-2 space-y-3">
        <button
          type="button"
          aria-label={isListening ? 'Stop listening' : ui.tapToSpeak}
          aria-pressed={isListening}
          onClick={handleMicTap}
          onPointerDown={handleHoldStart}
          onPointerUp={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          className={`w-24 h-24 rounded-full flex items-center justify-center transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/40 select-none ${
            isListening
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-4 ring-rose-200 animate-pulse'
              : 'bg-teal-700 text-white shadow-md shadow-teal-900/20 hover:bg-teal-800'
          }`}
        >
          {isListening ? (
            <MicOff className="w-10 h-10" aria-hidden="true" />
          ) : (
            <Mic className="w-10 h-10" aria-hidden="true" />
          )}
        </button>

        <div className="text-center space-y-1">
          <p className="text-sm font-semibold text-slate-900">
            {isListening
              ? ui.listening
              : micMode === 'hold'
                ? ui.holdToSpeak
                : ui.tapToSpeak}
          </p>
          {interimTranscript && (
            <p
              aria-live="polite"
              className="text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2 max-w-md"
            >
              “{interimTranscript}”
            </p>
          )}
        </div>
      </div>

      {/* Error & "Dobara boliye" Retry Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between gap-3"
        >
          <p className="text-xs font-medium text-amber-950">{errorMessage}</p>
          <button
            type="button"
            onClick={onStartListening}
            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-700 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {language === 'en' ? 'Retry' : 'दोबारा बोलिए'}
          </button>
        </div>
      )}

      {/* Permanent Text Fallback */}
      <form onSubmit={handleTextForm} className="flex items-stretch gap-2">
        <label htmlFor="voice-text-fallback" className="sr-only">
          {ui.typeCommandPlaceholder}
        </label>
        <input
          id="voice-text-fallback"
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={ui.typeCommandPlaceholder}
          className="flex-1 min-w-0 min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
        />
        <button
          type="submit"
          disabled={!textInput.trim()}
          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>{ui.parseButton}</span>
        </button>
      </form>

      {/* Quick one-tap example phrases for low-literacy & noisy-shop testing */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-slate-600">
        <span className="font-medium text-slate-500">
          {language === 'en' ? 'Try:' : 'उदाहरण:'}
        </span>
        {SAMPLE_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => onSubmitText(phrase)}
            className="text-left text-teal-800 hover:underline py-1 font-medium"
          >
            “{phrase}”
          </button>
        ))}
      </div>
    </section>
  );
};
