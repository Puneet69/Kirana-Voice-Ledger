import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Clock,
  Download,
  FilePlus2,
  MessageCircle,
  Mic,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import { getUIStrings } from '../config/languages';
import type { VoiceStatus } from '../hooks/useVoiceCapture';
import type { SpeechSupportStatus } from '../services/speechService';
import type {
  Customer,
  CustomerMetrics,
  DashboardMetrics,
  LanguageCode,
  ParsedVoiceItem,
  PaymentMode,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDateTime } from '../utils/istTime';
import { VoiceCapturePanel } from '../components/VoiceCapturePanel';
import { VoiceConfirmationQueue } from '../components/VoiceConfirmationQueue';
import type { StoreAggregateSummary } from '../services/firebaseLedgerService';

interface DashboardPageProps {
  language: LanguageCode;
  storeName?: string;
  allStoresSummaries?: StoreAggregateSummary[];
  customers: Customer[];
  transactions: Transaction[];
  metrics: DashboardMetrics;
  micMode: 'tap' | 'hold';
  ttsEnabled: boolean;
  backupDue: boolean;
  voiceStatus: VoiceStatus;
  interimTranscript: string;
  voiceError: string | null;
  voiceQueue: ParsedVoiceItem[];
  speechSupport: SpeechSupportStatus;
  onMicModeChange: (mode: 'tap' | 'hold') => void;
  onStartListening: () => void;
  onStopListening: () => void;
  onSubmitVoiceText: (text: string) => void;
  onConfirmVoiceTx: (input: {
    customerId: string;
    type: TransactionType;
    amount: number;
    timestamp: string;
    mode: PaymentMode;
    description: string;
    promiseDate: string | null;
  }) => void;
  onCreateCustomerAndBind: (
    itemId: string,
    customerInput: {
      name: string;
      phone: string;
      aliases: string[];
      creditLimit: number;
      preferredLanguage: LanguageCode;
    },
  ) => Customer;
  onUpdateVoiceItem: (id: string, patch: Partial<ParsedVoiceItem>) => void;
  onDismissVoiceItem: (id: string) => void;
  onOpenAddCustomer: () => void;
  onOpenManualEntry: () => void;
  onOpenReports: () => void;
  onOpenOverdue: () => void;
  onOpenCustomer: (customerId: string) => void;
  onOpenWhatsApp: (customerMetrics: CustomerMetrics) => void;
  onUndoLatest: () => void;
  onQuickBackup: () => void;
  transactionsHasMore?: boolean;
  loadingOlderTransactions?: boolean;
  recomputingBalances?: boolean;
  onLoadOlderTransactions?: () => Promise<void> | void;
  onRecomputeAllBalances?: () => Promise<unknown>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  language,
  storeName,
  allStoresSummaries,
  customers,
  transactions,
  metrics,
  micMode,
  ttsEnabled,
  backupDue,
  voiceStatus,
  interimTranscript,
  voiceError,
  voiceQueue,
  speechSupport,
  onMicModeChange,
  onStartListening,
  onStopListening,
  onSubmitVoiceText,
  onConfirmVoiceTx,
  onCreateCustomerAndBind,
  onUpdateVoiceItem,
  onDismissVoiceItem,
  onOpenAddCustomer,
  onOpenManualEntry,
  onOpenReports,
  onOpenOverdue,
  onOpenCustomer,
  onOpenWhatsApp,
  onUndoLatest,
  onQuickBackup,
  transactionsHasMore = false,
  loadingOlderTransactions = false,
  recomputingBalances = false,
  onLoadOlderTransactions,
  onRecomputeAllBalances,
}) => {
  const ui = getUIStrings(language);
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  return (
    <div className="space-y-6">
      {transactionsHasMore && (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-teal-950 font-medium">
            {language === 'en'
              ? `Showing latest ${transactions.length} transactions. Totals use live cached balances; load all entries to compute complete ageing.`
              : `ताज़ा ${transactions.length} लेन-देन दिख रहे हैं। कुल बकाया सही है; पूरी उम्र-गणना (ageing) के लिए पुराना रिकॉर्ड लोड करें।`}
          </p>
          <div className="flex flex-wrap gap-2">
            {onLoadOlderTransactions && (
              <button
                type="button"
                disabled={loadingOlderTransactions}
                onClick={() => void onLoadOlderTransactions()}
                className="min-h-[36px] px-3 rounded-xl border border-teal-300 bg-white text-xs font-semibold text-teal-900 disabled:opacity-50"
              >
                {loadingOlderTransactions
                  ? language === 'en'
                    ? 'Loading…'
                    : 'लोड हो रहा है…'
                  : language === 'en'
                    ? 'Load older'
                    : 'पुराना लोड करें'}
              </button>
            )}
            {onRecomputeAllBalances && (
              <button
                type="button"
                disabled={recomputingBalances}
                onClick={() => void onRecomputeAllBalances()}
                className="min-h-[36px] px-3 rounded-xl bg-teal-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {recomputingBalances
                  ? language === 'en'
                    ? 'Loading all…'
                    : 'सभी लोड हो रहे हैं…'
                  : language === 'en'
                    ? 'Load all & recompute ageing'
                    : 'सभी लोड करें'}
              </button>
            )}
          </div>
        </div>
      )}
      {/* Backup Reminder */}
      {backupDue && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-amber-950">
              {language === 'en' ? 'Backup your ledger' : 'खाते का बैकअप लें'}
            </p>
            <p className="text-xs text-amber-900">
              {language === 'en'
                ? 'All records stay on your device. Download a JSON backup to prevent data loss.'
                : 'सभी डेटा आपके फोन में है। सुरक्षित रखने के लिए JSON बैकअप डाउनलोड करें।'}
            </p>
          </div>
          <button
            type="button"
            onClick={onQuickBackup}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-800 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {language === 'en' ? 'Backup Now' : 'अभी बैकअप लें'}
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <section aria-label="Ledger summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="col-span-2 lg:col-span-1 bg-teal-800 text-white rounded-2xl p-4 sm:p-5 space-y-1">
          <span className="text-xs font-medium text-teal-100 block">{ui.totalOutstanding}</span>
          <span className="text-2xl sm:text-3xl font-extrabold font-mono-num block">
            {formatINR(metrics.totalOutstanding)}
          </span>
          <span className="text-xs text-teal-100 block">
            {metrics.activeDebtorsCount} {ui.activeDebtors}
            {metrics.totalAdvance > 0 && ` · ${ui.advanceLabel}: ${formatINR(metrics.totalAdvance)}`}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <span className="text-xs font-semibold text-amber-800 inline-flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            {ui.todayUdhaar}
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 block">
            {formatINR(metrics.todayCredit)}
          </span>
          <span className="text-xs text-slate-500 block">
            {language === 'en' ? 'Given today (IST)' : 'आज दिया गया'}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
          <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {ui.todayJama}
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 block">
            {formatINR(metrics.todayPayment)}
          </span>
          <span className="text-xs text-slate-500 block">
            {language === 'en' ? 'Received today (IST)' : 'आज प्राप्त हुआ'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenOverdue}
          className="col-span-2 lg:col-span-1 text-left bg-white border border-slate-200 hover:border-rose-300 rounded-2xl p-4 space-y-1 transition-colors"
        >
          <span className="text-xs font-semibold text-rose-700 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {language === 'en' ? 'Overdue (30+ Days)' : 'पुराना बकाया (30+ दिन)'}
          </span>
          <span className="text-xl sm:text-2xl font-bold font-mono-num text-slate-900 block">
            {metrics.overdueCount}{' '}
            <span className="text-sm font-medium text-slate-600">
              {language === 'en' ? 'customers' : 'ग्राहक'}
            </span>
          </span>
          <span className="text-xs text-rose-700 font-medium block">
            {metrics.total90Plus > 0
              ? `90+d: ${formatINR(metrics.total90Plus)}`
              : language === 'en'
                ? 'Tap to review ageing'
                : 'बकाया उम्र देखें →'}
          </span>
        </button>
      </section>

      {/* Main 2-column responsive workspace on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Top: Voice Entry + Confirmation Queue + Quick Actions */}
        <div className="lg:col-span-7 space-y-5">
          <VoiceConfirmationQueue
            queue={voiceQueue}
            customers={customers}
            transactions={transactions}
            dashboardMetrics={metrics}
            language={language}
            ttsEnabled={ttsEnabled}
            storeName={storeName}
            allStoresSummaries={allStoresSummaries}
            onConfirmTransaction={onConfirmVoiceTx}
            onCreateCustomerAndBind={onCreateCustomerAndBind}
            onUpdateItem={onUpdateVoiceItem}
            onDismissItem={onDismissVoiceItem}
            onNavigateToCustomer={onOpenCustomer}
            onNavigateToOverdue={onOpenOverdue}
          />

          <VoiceCapturePanel
            language={language}
            micMode={micMode}
            onMicModeChange={onMicModeChange}
            status={voiceStatus}
            interimTranscript={interimTranscript}
            errorMessage={voiceError}
            support={speechSupport}
            onStartListening={onStartListening}
            onStopListening={onStopListening}
            onSubmitText={onSubmitVoiceText}
          />

          {/* Quick Actions */}
          <section aria-label={ui.quickActions} className="space-y-2.5">
            <h2 className="text-sm font-bold text-slate-700">{ui.quickActions}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={onStartListening}
                className="min-h-[56px] bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-3 flex items-center gap-2.5 text-left transition-colors"
              >
                <Mic className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">{ui.qaVoice}</span>
              </button>

              <button
                type="button"
                onClick={onOpenAddCustomer}
                className="min-h-[56px] bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-3 flex items-center gap-2.5 text-left transition-colors"
              >
                <UserPlus className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">{ui.qaAddCustomer}</span>
              </button>

              <button
                type="button"
                onClick={onOpenManualEntry}
                className="min-h-[56px] bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-3 flex items-center gap-2.5 text-left transition-colors"
              >
                <FilePlus2 className="w-5 h-5 text-amber-700 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">{ui.qaManualEntry}</span>
              </button>

              <button
                type="button"
                onClick={onOpenReports}
                className="min-h-[56px] bg-white border border-slate-200 hover:border-teal-600 rounded-xl p-3 flex items-center gap-2.5 text-left transition-colors"
              >
                <BarChart3 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">{ui.qaDailyReport}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right/Bottom: Top Overdue Defaulters + Latest 5 Transactions */}
        <div className="lg:col-span-5 space-y-5">
          {/* Top Overdue Defaulters */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">{ui.topOverdue}</h2>
              <button
                type="button"
                onClick={onOpenOverdue}
                className="min-h-[40px] px-2 text-xs font-semibold text-teal-800 hover:underline whitespace-nowrap"
              >
                {ui.viewAll}
              </button>
            </div>

            {metrics.topOverdue.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                {language === 'en'
                  ? 'No overdue customers above 30 days.'
                  : '30 दिन से ज़्यादा पुराना कोई बकाया नहीं है।'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {metrics.topOverdue.map((item) => (
                  <li key={item.customer.id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenCustomer(item.customer.id)}
                      className="min-w-0 flex-1 text-left py-1 hover:text-teal-800"
                    >
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {item.customer.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.oldestUnpaidDays} {language === 'en' ? 'days old' : 'दिन पुराना'} ·{' '}
                        {language === 'en' ? 'Overdue' : 'बकाया'}{' '}
                        <span className="font-mono-num text-rose-700 font-semibold">
                          {formatINR(item.overdueAmount)}
                        </span>
                      </p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold font-mono-num text-amber-800">
                        {formatINR(item.balance)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Send WhatsApp reminder to ${item.customer.name}`}
                        onClick={() => onOpenWhatsApp(item)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Latest 5 Transactions + Undo */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">{ui.latestTransactions}</h2>
              {transactions.some((t) => t.status === 'active' && !t.isReversal) && (
                <button
                  type="button"
                  onClick={onUndoLatest}
                  className="min-h-[40px] px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  {ui.undoLast}
                </button>
              )}
            </div>

            {metrics.latestTransactions.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">{ui.noTransactionsYet}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {metrics.latestTransactions.map((tx) => {
                  const cust = customerMap.get(tx.customerId);
                  const isReversed = tx.status === 'reversed';
                  return (
                    <li
                      key={tx.id}
                      className={`py-3 flex items-center justify-between gap-3 ${
                        isReversed ? 'opacity-55' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => cust && onOpenCustomer(cust.id)}
                        className="min-w-0 flex-1 text-left py-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-bold ${
                              tx.isReversal
                                ? 'text-slate-600'
                                : tx.type === 'credit'
                                  ? 'text-amber-800'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {tx.isReversal
                              ? language === 'en'
                                ? '↺ Reversal'
                                : '↺ पलटा गया'
                              : tx.type === 'credit'
                                ? ui.udhaarLabel
                                : ui.jamaLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`text-sm font-semibold text-slate-900 truncate ${
                              isReversed ? 'line-through' : ''
                            }`}
                          >
                            {cust?.name ?? 'Unknown'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {formatISTDateTime(tx.timestamp, language)}
                          {tx.description ? ` · ${tx.description}` : ''}
                          {isReversed ? (language === 'en' ? ' · Reversed' : ' · रद्द') : ''}
                        </p>
                      </button>

                      <span
                        className={`text-sm font-bold font-mono-num shrink-0 ${
                          isReversed
                            ? 'line-through text-slate-400'
                            : tx.type === 'credit'
                              ? 'text-amber-800'
                              : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(tx.amount)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
