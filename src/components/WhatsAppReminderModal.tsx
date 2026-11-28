import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, MessageCircle, ShieldCheck, X } from 'lucide-react';
import { getUIStrings } from '../config/languages';
import type { CustomerMetrics, LanguageCode } from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDate } from '../utils/istTime';
import {
  buildWhatsAppUrl,
  generateWhatsAppReminderMessage,
  validateIndianPhone,
  wasRemindedWithinDays,
  type ReminderScript,
  type ReminderTone,
} from '../utils/whatsapp';

interface WhatsAppReminderModalProps {
  open: boolean;
  language: LanguageCode;
  shopName: string;
  metrics: CustomerMetrics | null;
  onClose: () => void;
  onOpenedWhatsApp: (customerId: string) => void;
}

export const WhatsAppReminderModal: React.FC<WhatsAppReminderModalProps> = ({
  open,
  language,
  shopName,
  metrics,
  onClose,
  onOpenedWhatsApp,
}) => {
  const ui = getUIStrings(language);
  const [tone, setTone] = useState<ReminderTone>('polite');
  const [script, setScript] = useState<ReminderScript>('hi');
  const [customMessage, setCustomMessage] = useState('');
  const [overrideCooldown, setOverrideCooldown] = useState(false);

  useEffect(() => {
    if (!open || !metrics) return;
    const defaultTone: ReminderTone = metrics.latestPromiseDate
      ? 'promise_followup'
      : metrics.oldestUnpaidDays > 45
        ? 'firm'
        : 'polite';
    const defaultScript: ReminderScript = language === 'en' ? 'en' : 'hi';
    setTone(defaultTone);
    setScript(defaultScript);
    setOverrideCooldown(false);
    setCustomMessage(
      generateWhatsAppReminderMessage({
        customerName: metrics.customer.name,
        balance: metrics.balance,
        shopName,
        tone: defaultTone,
        script: defaultScript,
        promiseDate: metrics.latestPromiseDate,
        oldestUnpaidDays: metrics.oldestUnpaidDays,
      }),
    );
  }, [open, metrics, shopName, language]);

  if (!open || !metrics) return null;

  const regenerate = (nextTone: ReminderTone, nextScript: ReminderScript) => {
    setTone(nextTone);
    setScript(nextScript);
    setCustomMessage(
      generateWhatsAppReminderMessage({
        customerName: metrics.customer.name,
        balance: metrics.balance,
        shopName,
        tone: nextTone,
        script: nextScript,
        promiseDate: metrics.latestPromiseDate,
        oldestUnpaidDays: metrics.oldestUnpaidDays,
      }),
    );
  };

  const phoneCheck = validateIndianPhone(metrics.customer.phone);
  const recentlyReminded = wasRemindedWithinDays(metrics.customer.lastReminderAt, 3);
  const waUrl = phoneCheck.valid ? buildWhatsAppUrl(metrics.customer.phone, customMessage) : null;
  const canOpen = Boolean(waUrl) && (!recentlyReminded || overrideCooldown);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <h2 id="wa-modal-title" className="text-lg font-bold text-slate-900">
              {ui.sendReminder}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold text-slate-900">{metrics.customer.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num font-bold text-amber-800">{formatINR(metrics.balance)}</span>
          {metrics.customer.phone && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">+91 {phoneCheck.normalized10 || metrics.customer.phone}</span>
            </>
          )}
        </div>

        {!phoneCheck.valid && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900">
            {language === 'en'
              ? 'Valid 10-digit Indian mobile number missing. Edit customer details to add phone number first.'
              : 'सही 10 अंकों का भारतीय मोबाइल नंबर नहीं है। पहले ग्राहक विवरण में नंबर जोड़ें।'}
          </div>
        )}

        {recentlyReminded && (
          <label className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={overrideCooldown}
              onChange={(e) => setOverrideCooldown(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-amber-700"
            />
            <span>
              {language === 'en'
                ? `Reminder was already opened within the last 3 days (${formatISTDate(metrics.customer.lastReminderAt!, language)}). Check to send another anyway.`
                : `पिछले 3 दिनों में (${formatISTDate(metrics.customer.lastReminderAt!, language)}) रिमाइंडर खोला गया था। फिर भी भेजने के लिए टिक करें।`}
            </span>
          </label>
        )}

        {/* Tone & Script selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="block text-xs font-semibold text-slate-600 mb-1">
              {language === 'en' ? 'Tone' : 'लहजा'}
            </span>
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  ['polite', language === 'en' ? 'Polite' : 'विनम्र'],
                  ['firm', language === 'en' ? 'Firm' : 'सख्त'],
                  ['promise_followup', language === 'en' ? 'Promise' : 'वादा'],
                ] as const
              ).map(([tKey, tLabel]) => (
                <button
                  key={tKey}
                  type="button"
                  onClick={() => regenerate(tKey, script)}
                  className={`flex-1 min-h-[40px] px-2 text-xs font-semibold rounded-lg ${
                    tone === tKey ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {tLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 mb-1">
              {language === 'en' ? 'Message Language' : 'संदेश की भाषा'}
            </span>
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  ['hi', 'हिन्दी'],
                  ['hinglish', 'Hinglish'],
                  ['en', 'English'],
                ] as const
              ).map(([sKey, sLabel]) => (
                <button
                  key={sKey}
                  type="button"
                  onClick={() => regenerate(tone, sKey)}
                  className={`flex-1 min-h-[40px] px-2 text-xs font-semibold rounded-lg ${
                    script === sKey ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {sLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="wa-preview" className="block text-xs font-semibold text-slate-700 mb-1">
            {language === 'en' ? 'Message Preview (editable)' : 'संदेश पूर्वावलोकन (बदल सकते हैं)'}
          </label>
          <textarea
            id="wa-preview"
            rows={4}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2 text-xs text-slate-600">
          <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {ui.dpdpNotice}{' '}
            {language === 'en'
              ? 'This opens WhatsApp with your draft — message is only sent when you tap Send inside WhatsApp.'
              : 'यह केवल WhatsApp में ड्राफ्ट खोलेगा — भेजने के लिए आपको WhatsApp में Send दबाना होगा।'}
          </span>
        </div>

        <div className="flex gap-2.5 pt-1">
          {canOpen && waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                onOpenedWhatsApp(metrics.customer.id);
                onClose();
              }}
              className="flex-1 min-h-[48px] rounded-xl bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-emerald-800 transition-colors"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              {language === 'en' ? 'Open in WhatsApp' : 'WhatsApp में खोलें'}
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 min-h-[48px] rounded-xl bg-slate-200 text-slate-500 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed"
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              {language === 'en' ? 'Cannot Open Link' : 'लिंक तैयार नहीं'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
          >
            {ui.cancel}
          </button>
        </div>
      </div>
    </div>
  );
};
