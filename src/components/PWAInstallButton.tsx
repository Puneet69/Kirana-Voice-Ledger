import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { LanguageCode } from '../types/ledger';

export const PWAInstallButton: React.FC<{ language: LanguageCode }> = ({ language }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        {language === 'en' ? 'Install App' : 'ऐप इंस्टॉल करें'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4" aria-hidden="true" />
          {language === 'en' ? 'Install on iPhone' : 'iPhone पर जोड़ें'}
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4">
              <h3 id="ios-install-title" className="text-lg font-bold text-slate-900">
                {language === 'en' ? 'Install on iPhone / iPad' : 'iPhone / iPad पर इंस्टॉल करें'}
              </h3>
              <ol className="text-sm text-slate-700 space-y-2 list-decimal pl-5">
                <li>
                  {language === 'en'
                    ? 'Tap the Share icon in Safari.'
                    : 'Safari में नीचे Share बटन दबाएँ।'}
                </li>
                <li>
                  {language === 'en'
                    ? 'Scroll down and tap "Add to Home Screen".'
                    : '"Add to Home Screen" चुनें।'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                {language === 'en' ? 'Close' : 'बंद करें'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC<{ language: LanguageCode }> = ({ language }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-950 flex items-center justify-center gap-2"
    >
      <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
      <span>
        {language === 'en'
          ? 'Offline Mode — Cached app & local ledger reads/writes active.'
          : 'ऑफलाइन मोड — खाता पढ़ना और लिखना बिना इंटरनेट काम कर रहा है।'}
      </span>
    </div>
  );
};
