import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import type { LanguageCode } from '../types/ledger';

interface PinLockScreenProps {
  language: LanguageCode;
  shopName: string;
  onVerify: (pin: string) => Promise<boolean>;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  language,
  shopName,
  onVerify,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4) {
      setError(language === 'en' ? 'Enter 4-digit PIN' : '4 अंकों का पिन डालें');
      return;
    }
    setChecking(true);
    const ok = await onVerify(pin);
    setChecking(false);
    if (!ok) {
      setError(language === 'en' ? 'Incorrect PIN. Try again.' : 'गलत पिन। फिर कोशिश करें।');
      setPin('');
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
            <Lock className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{shopName}</h1>
          <p className="text-sm text-slate-600">
            {language === 'en' ? 'Enter 4-digit shopkeeper PIN' : 'दुकानदार पिन (4 अंक) दर्ज करें'}
          </p>
        </div>

        <div>
          <label htmlFor="unlock-pin" className="sr-only">
            4-digit PIN
          </label>
          <input
            id="unlock-pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            autoFocus
            value={pin}
            onChange={(e) => {
              setError(null);
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
            }}
            placeholder="••••"
            className="w-full min-h-[52px] text-center text-2xl tracking-[0.6em] font-mono-num border border-slate-300 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
          {error && <p className="mt-2 text-xs text-rose-700 font-medium text-center">{error}</p>}
        </div>

        <button
          type="submit"
          disabled={checking || pin.length !== 4}
          className="w-full min-h-[48px] rounded-xl bg-teal-700 text-white font-semibold text-sm hover:bg-teal-800 disabled:opacity-50 transition-colors"
        >
          {language === 'en' ? 'Unlock Ledger' : 'खाता खोलें'}
        </button>
      </form>
    </div>
  );
};
