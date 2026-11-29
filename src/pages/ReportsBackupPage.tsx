import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { getUIStrings, SUPPORTED_LANGUAGES } from '../config/languages';
import { computeCustomerMetrics, computePeriodicReport } from '../services/ledgerEngine';
import type { AppSettings, Customer, LanguageCode, Transaction } from '../types/ledger';
import { buildSafeCsv } from '../utils/csv';
import { formatINR } from '../utils/currency';
import { formatISTDate } from '../utils/istTime';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type { StoreAggregateSummary } from '../services/firebaseLedgerService';

interface ReportsBackupPageProps {
  language: LanguageCode;
  settings: AppSettings;
  customers: Customer[];
  transactions: Transaction[];
  allStoresSummaries?: StoreAggregateSummary[];
  onRefreshAllStores?: () => Promise<unknown>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportBackupJson: () => string;
  onRestoreBackupJson: (jsonText: string) => { ok: boolean; error?: string; count?: number };
  onResetToEmpty: () => void;
  onLoadDemoSeed: () => void;
  onSetPinLock: (pin: string | null) => Promise<void>;
  onLockNow: () => void;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ReportsBackupPage: React.FC<ReportsBackupPageProps> = ({
  language,
  settings,
  customers,
  transactions,
  allStoresSummaries = [],
  onRefreshAllStores,
  onUpdateSettings,
  onExportBackupJson,
  onRestoreBackupJson,
  onResetToEmpty,
  onLoadDemoSeed,
  onSetPinLock,
  onLockNow,
}) => {
  const ui = getUIStrings(language);
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (onRefreshAllStores) {
      void onRefreshAllStores();
    }
  }, [onRefreshAllStores]);

  const report = useMemo(
    () => computePeriodicReport(customers, transactions, period),
    [customers, transactions, period],
  );

  const handleDownloadJsonBackup = () => {
    const json = onExportBackupJson();
    const dateSlug = new Date().toISOString().slice(0, 10);
    downloadTextFile(`kirana-ledger-backup-${dateSlug}.json`, json, 'application/json');
    setStatusMsg({
      type: 'ok',
      text: language === 'en' ? 'JSON backup downloaded.' : 'JSON बैकअप डाउनलोड हो गया।',
    });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = onRestoreBackupJson(text);
      if (res.ok) {
        setStatusMsg({
          type: 'ok',
          text:
            language === 'en'
              ? `Restored ${res.count} customers successfully.`
              : `${res.count} ग्राहकों का डेटा सफलतापूर्वक वापस आ गया।`,
        });
      } else {
        setStatusMsg({ type: 'err', text: res.error || 'Restore failed.' });
      }
    } catch {
      setStatusMsg({ type: 'err', text: 'Failed to read backup file.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleExportCustomersCsv = () => {
    const headers = [
      'Customer ID',
      'Name',
      'Phone',
      'Balance (INR)',
      '0-30 Days',
      '31-60 Days',
      '61-90 Days',
      '90+ Days',
      'Credit Limit',
      'Archived',
    ];
    const rows = customers.map((c) => {
      const m = computeCustomerMetrics(c, transactions);
      return [
        c.id,
        c.name,
        c.phone,
        m.balance,
        m.ageing['0-30'],
        m.ageing['31-60'],
        m.ageing['61-90'],
        m.ageing['90+'],
        c.creditLimit,
        c.archived ? 'Yes' : 'No',
      ];
    });
    const csv = buildSafeCsv(headers, rows);
    downloadTextFile(`kirana-customers-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportLedgerCsv = () => {
    const custMap = new Map(customers.map((c) => [c.id, c.name]));
    const headers = [
      'Transaction ID',
      'Customer',
      'Type',
      'Amount (INR)',
      'Mode',
      'Description',
      'Timestamp (UTC)',
      'Promise Date (IST)',
      'Status',
      'Is Reversal',
      'Reversal Of',
    ];
    const rows = transactions.map((t) => [
      t.id,
      custMap.get(t.customerId) ?? t.customerId,
      t.type,
      t.amount,
      t.mode,
      t.description,
      t.timestamp,
      t.promiseDate ?? '',
      t.status,
      t.isReversal ? 'Yes' : 'No',
      t.reversalOf ?? '',
    ]);
    const csv = buildSafeCsv(headers, rows);
    downloadTextFile(`kirana-transactions-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl p-3.5 text-sm font-medium border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Phase 2: Weekly / Monthly Reports & Safe CSV Export */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {language === 'en' ? 'Weekly & Monthly Report' : 'साप्ताहिक और मासिक रिपोर्ट'}
            </h2>
            <p className="text-xs text-slate-500">
              {formatISTDate(report.startDateIst, language)} — {formatISTDate(report.endDateIst, language)}
            </p>
          </div>

          <div className="flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setPeriod('weekly')}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-lg ${
                period === 'weekly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {language === 'en' ? '7 Days' : '7 दिन'}
            </button>
            <button
              type="button"
              onClick={() => setPeriod('monthly')}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-lg ${
                period === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {language === 'en' ? '30 Days' : '30 दिन'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-50 rounded-xl p-3.5">
            <span className="text-xs text-slate-500 block">{ui.udhaarLabel}</span>
            <span className="text-lg font-extrabold font-mono-num text-amber-800">
              {formatINR(report.totalCredit)}
            </span>
          </div>
          <div className="bg-slate-50 rounded-xl p-3.5">
            <span className="text-xs text-slate-500 block">{ui.jamaLabel}</span>
            <span className="text-lg font-extrabold font-mono-num text-emerald-700">
              {formatINR(report.totalPayment)}
            </span>
          </div>
          <div className="bg-slate-50 rounded-xl p-3.5">
            <span className="text-xs text-slate-500 block">
              {language === 'en' ? 'Net Change' : 'शुद्ध बदलाव'}
            </span>
            <span className="text-lg font-extrabold font-mono-num text-slate-900">
              {formatINR(report.netChange)}
            </span>
          </div>
          <div className="bg-slate-50 rounded-xl p-3.5">
            <span className="text-xs text-slate-500 block">
              {language === 'en' ? 'UPI / Cash' : 'UPI / नकद'}
            </span>
            <span className="text-xs font-bold font-mono-num text-slate-800 block mt-1">
              UPI {formatINR(report.modeBreakdown.upi)} · Cash {formatINR(report.modeBreakdown.cash)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExportCustomersCsv}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden="true" />
            {language === 'en' ? 'Export Customers CSV' : 'ग्राहक CSV डाउनलोड'}
          </button>
          <button
            type="button"
            onClick={handleExportLedgerCsv}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden="true" />
            {language === 'en' ? 'Export Ledger CSV' : 'पूरा खाता CSV डाउनलोड'}
          </button>
        </div>
      </section>

      {/* Optional Multi-Store Combined Report */}
      {allStoresSummaries.length > 1 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {language === 'en' ? 'All My Stores Combined Summary' : 'सभी दुकानों का संयुक्त हिसाब'}
              </h2>
              <p className="text-xs text-slate-500">
                {language === 'en'
                  ? `Combined total across ${allStoresSummaries.length} active stores`
                  : `${allStoresSummaries.length} दुकानों का कुल बकाया`}
              </p>
            </div>
            {onRefreshAllStores && (
              <button
                type="button"
                onClick={() => void onRefreshAllStores()}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                {language === 'en' ? 'Refresh' : 'ताज़ा करें'}
              </button>
            )}
          </div>
          <p className="text-2xl font-extrabold font-mono-num text-teal-900">
            {formatINR(allStoresSummaries.reduce((acc, s) => acc + s.totalOutstanding, 0))}
          </p>
          <ul className="divide-y divide-slate-100 text-sm">
            {allStoresSummaries.map((s) => (
              <li key={s.store.id} className="py-2 flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-800">{s.store.name}</span>
                <span className="font-bold font-mono-num text-amber-800">
                  {formatINR(s.totalOutstanding)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Backup, Restore & Reset */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-teal-700" aria-hidden="true" />
          <h2 className="text-lg font-extrabold text-slate-900">
            {language === 'en' ? 'JSON Backup & Restore' : 'JSON बैकअप और रीस्टोर'}
          </h2>
        </div>

        <p className="text-xs text-slate-600">
          {language === 'en'
            ? 'Backup and restore apply to the currently selected store. '
            : 'बैकअप और रीस्टोर वर्तमान चुनी हुई दुकान पर लागू होता है। '}
          {settings.lastBackupAt
            ? `${language === 'en' ? 'Last backup:' : 'आखिरी बैकअप:'} ${formatISTDate(settings.lastBackupAt, language)}`
            : language === 'en'
              ? 'No backup taken yet.'
              : 'अभी तक कोई बैकअप नहीं लिया गया।'}
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            className="min-h-[48px] px-4 rounded-xl bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-teal-800"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {language === 'en' ? 'Download JSON Backup' : 'JSON बैकअप डाउनलोड'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            {language === 'en' ? 'Restore JSON' : 'JSON वापस लाएँ'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleRestoreFile(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setConfirmReset((v) => !v)}
            className="min-h-[48px] px-4 rounded-xl border border-rose-200 text-rose-700 text-sm font-semibold inline-flex items-center gap-2 hover:bg-rose-50"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            {language === 'en' ? 'Reset Ledger' : 'खाता खाली करें'}
          </button>
        </div>

        {confirmReset && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2 text-xs text-rose-950 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {language === 'en'
                  ? 'This deletes all local customers and transactions (leaves an empty ledger, without re-seeding).'
                  : 'इससे फोन के सभी ग्राहक और लेन-देन मिट जाएंगे (खाली खाता बचेगा)। पहले बैकअप ज़रूर लें।'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetToEmpty();
                  setConfirmReset(false);
                  setStatusMsg({
                    type: 'ok',
                    text: language === 'en' ? 'Ledger reset to empty.' : 'खाता खाली कर दिया गया।',
                  });
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-700 text-white text-xs font-semibold"
              >
                {language === 'en' ? 'Yes, Clear Everything' : 'हाँ, सब मिटा दें'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadDemoSeed();
                  setConfirmReset(false);
                  setStatusMsg({
                    type: 'ok',
                    text: language === 'en' ? 'Demo customers loaded.' : 'डेमो ग्राहक लोड हो गए।',
                  });
                }}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold"
              >
                {language === 'en' ? 'Load Demo Data' : 'डेमो डेटा डालें'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-slate-600 text-xs font-medium"
              >
                {ui.cancel}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Settings: Language, Smart AI Fallback, PIN Lock, PWA Install */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <h2 className="text-lg font-extrabold text-slate-900">
          {language === 'en' ? 'Settings & Security' : 'सेटिंग्स और सुरक्षा'}
        </h2>

        {/* Shop Name & Language */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="shop-name" className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'en' ? 'Shop Name (for WhatsApp)' : 'दुकान का नाम'}
            </label>
            <input
              id="shop-name"
              type="text"
              value={settings.shopName}
              onChange={(e) => onUpdateSettings({ shopName: e.target.value })}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="app-lang" className="block text-xs font-semibold text-slate-700 mb-1">
              <Globe className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
              {language === 'en' ? 'App & Voice Language' : 'ऐप और वॉइस भाषा'}
            </label>
            <select
              id="app-lang"
              value={settings.language}
              onChange={(e) => onUpdateSettings({ language: e.target.value as LanguageCode })}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {Object.values(SUPPORTED_LANGUAGES).map((langCfg) => (
                <option key={langCfg.code} value={langCfg.code}>
                  {langCfg.nativeName} ({langCfg.name})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-3 pt-1">
          <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-slate-50 cursor-pointer">
            <span className="text-sm font-medium text-slate-800">
              {language === 'en' ? 'Hindi Voice Readout (TTS)' : 'बोलकर पुष्टि सुनाएँ (TTS)'}
            </span>
            <input
              type="checkbox"
              checked={settings.ttsEnabled}
              onChange={(e) => onUpdateSettings({ ttsEnabled: e.target.checked })}
              className="w-5 h-5 accent-teal-700"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-slate-50 cursor-pointer">
            <div className="space-y-0.5">
              <span className="text-sm font-medium text-slate-800 inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-teal-700" aria-hidden="true" />
                {language === 'en'
                  ? 'Optional Cloud Voice Fallback (via server proxy)'
                  : 'अतिरिक्त क्लाउड वॉइस सहायता (सर्वर प्रॉक्सी)'}
              </span>
              <p className="text-xs text-slate-500">
                {language === 'en'
                  ? 'Local parser is default and works offline. Only used online when local parser cannot understand.'
                  : 'लोकल पार्सर डिफ़ॉल्ट है और ऑफलाइन चलता है। केवल कठिन वाक्यों के लिए ऑनलाइन उपयोग।'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.enableLlmFallback}
              onChange={(e) => onUpdateSettings({ enableLlmFallback: e.target.checked })}
              className="w-5 h-5 accent-teal-700 shrink-0"
            />
          </label>
        </div>

        {/* PIN Lock (Phase 2) */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Lock className="w-4 h-4 text-teal-700" aria-hidden="true" />
              {language === 'en' ? '4-Digit Shopkeeper PIN Lock' : '4-अंक दुकानदार पिन लॉक'}
            </span>
            {settings.pinHash && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onLockNow}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  {language === 'en' ? 'Lock Now' : 'अभी लॉक करें'}
                </button>
                <button
                  type="button"
                  onClick={() => void onSetPinLock(null)}
                  className="min-h-[40px] px-3 rounded-lg border border-rose-200 text-rose-700 text-xs font-semibold"
                >
                  {language === 'en' ? 'Remove PIN' : 'पिन हटाएँ'}
                </button>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder={language === 'en' ? 'Set new 4-digit PIN' : 'नया 4-अंक पिन लिखें'}
              className="flex-1 min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num"
            />
            <button
              type="button"
              disabled={pinInput.length !== 4}
              onClick={() => {
                void onSetPinLock(pinInput);
                setPinInput('');
                setStatusMsg({
                  type: 'ok',
                  text: language === 'en' ? '4-digit PIN enabled.' : '4-अंक का पिन चालू हो गया।',
                });
              }}
              className="min-h-[48px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-40"
            >
              {language === 'en' ? 'Save PIN' : 'पिन सेव करें'}
            </button>
          </div>
        </div>

        {/* PWA Install & Privacy Notices */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <PWAInstallButton language={language} />

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-600 space-y-2 leading-relaxed">
            <p className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
              {language === 'en' ? 'Privacy & DPDP Act Notice' : 'गोपनीयता और DPDP नियम'}
            </p>
            <p>{ui.dpdpNotice}</p>
            <p>{ui.speechPrivacyNotice}</p>
          </div>
        </div>
      </section>
    </div>
  );
};
