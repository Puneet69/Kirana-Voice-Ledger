import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Edit3,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { getUIStrings } from '../config/languages';
import { computeCustomerBalance } from '../services/ledgerEngine';
import { speakText } from '../services/speechService';
import { findRecentDuplicateTransaction } from '../services/storage';
import type {
  Customer,
  DashboardMetrics,
  LanguageCode,
  ParsedVoiceItem,
  PaymentMode,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDate, getISTCalendarDayKey, istDayKeyWithOffset } from '../utils/istTime';
import type { StoreAggregateSummary } from '../services/firebaseLedgerService';

interface VoiceConfirmationQueueProps {
  queue: ParsedVoiceItem[];
  customers: Customer[];
  transactions: Transaction[];
  dashboardMetrics: DashboardMetrics;
  language: LanguageCode;
  ttsEnabled: boolean;
  storeName?: string;
  allStoresSummaries?: StoreAggregateSummary[];
  onConfirmTransaction: (input: {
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
  onUpdateItem: (id: string, patch: Partial<ParsedVoiceItem>) => void;
  onDismissItem: (id: string) => void;
  onNavigateToCustomer: (customerId: string) => void;
  onNavigateToOverdue: () => void;
}

export const VoiceConfirmationQueue: React.FC<VoiceConfirmationQueueProps> = ({
  queue,
  customers,
  transactions,
  dashboardMetrics,
  language,
  ttsEnabled,
  storeName,
  allStoresSummaries,
  onConfirmTransaction,
  onCreateCustomerAndBind,
  onUpdateItem,
  onDismissItem,
  onNavigateToCustomer,
  onNavigateToOverdue,
}) => {
  const ui = getUIStrings(language);
  const current = queue[0];

  const [isEditing, setIsEditing] = useState(false);
  const [editType, setEditType] = useState<TransactionType>('credit');
  const [editAmount, setEditAmount] = useState('');
  const [editMode, setEditMode] = useState<PaymentMode>('other');
  const [editDesc, setEditDesc] = useState('');
  const [editPromise, setEditPromise] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');

  const [highAmountAck, setHighAmountAck] = useState(false);
  const [overpayAck, setOverpayAck] = useState(false);
  const [duplicateAck, setDuplicateAck] = useState(false);
  const [ttsFallbackText, setTtsFallbackText] = useState<string | null>(null);

  // Add new customer inline state
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustLimit, setNewCustLimit] = useState('5000');

  const computeSpokenPromptForItem = (item: ParsedVoiceItem): string => {
    const useAllStores = Boolean(item.allStoresScope && allStoresSummaries && allStoresSummaries.length > 0);
    if (item.intent === 'daily_summary') {
      const offset = item.reportDayOffset ?? 0;
      const targetDayKey = istDayKeyWithOffset(offset);
      const sourceTxs = useAllStores
        ? allStoresSummaries!.flatMap((s) => s.transactions)
        : transactions;
      let creditSum = 0;
      let paymentSum = 0;
      for (const tx of sourceTxs) {
        if (tx.status !== 'active' || tx.isReversal) continue;
        if (getISTCalendarDayKey(new Date(tx.timestamp)) === targetDayKey) {
          if (tx.type === 'credit') creditSum += tx.amount;
          else paymentSum += tx.amount;
        }
      }
      const outstandingSum = useAllStores
        ? allStoresSummaries!.reduce((acc, s) => acc + s.totalOutstanding, 0)
        : dashboardMetrics.totalOutstanding;
      const hasAllStoreTxs = useAllStores && sourceTxs.length > 0;
      const scopeLabelHi = useAllStores ? 'सभी दुकानों का ' : storeName ? `${storeName} का ` : '';
      const scopeLabelEn = useAllStores ? 'across all stores' : storeName ? `for ${storeName}` : '';
      const dayHi = offset === -1 ? 'कल' : 'आज';
      const dayEn = offset === -1 ? 'Yesterday' : 'Today';
      if (useAllStores && !hasAllStoreTxs) {
        return language === 'en'
          ? `Total outstanding ${scopeLabelEn} (${allStoresSummaries!.length} stores) is ${formatINR(outstandingSum)}. Open Reports for store-wise breakdown.`
          : `${scopeLabelHi}(${allStoresSummaries!.length} दुकानें) कुल बकाया ${formatINR(outstandingSum)} है।`;
      }
      return language === 'en'
        ? `${dayEn} ${scopeLabelEn}: ${formatINR(creditSum)} udhaar given, ${formatINR(paymentSum)} jama received. Total outstanding is ${formatINR(outstandingSum)}.`
        : `${scopeLabelHi}${dayHi} ${formatINR(creditSum)} उधार दिया गया और ${formatINR(paymentSum)} जमा प्राप्त हुआ। कुल बकाया ${formatINR(outstandingSum)} है।`;
    }
    if (item.intent === 'list_overdue') {
      const topNames = dashboardMetrics.topOverdue
        .slice(0, 3)
        .map((m) => `${m.customer.name} (${formatINR(m.balance)})`)
        .join(', ');
      return language === 'en'
        ? `${dashboardMetrics.overdueCount} overdue customers. Total outstanding ${formatINR(dashboardMetrics.totalOutstanding)}. ${topNames ? `Top: ${topNames}` : ''}`
        : `${dashboardMetrics.overdueCount} ग्राहकों का बकाया पुराना है। कुल लेना है ${formatINR(dashboardMetrics.totalOutstanding)}। ${topNames ? `मुख्य ग्राहक: ${topNames}` : ''}`;
    }
    if (item.intent === 'check_balance' && item.match.bestMatch) {
      const bal = computeCustomerBalance(item.match.bestMatch.id, transactions);
      return language === 'en'
        ? `${item.match.bestMatch.name} balance is ${formatINR(Math.abs(bal))} ${bal >= 0 ? 'due' : 'advance'}.`
        : `${item.match.bestMatch.name} का बकाया ${formatINR(Math.abs(bal))} है।`;
    }
    return language === 'en' ? item.responseTextEn : item.responseTextHi;
  };

  useEffect(() => {
    if (!current) return;
    setIsEditing(false);
    setEditType(current.intent === 'add_payment' ? 'payment' : 'credit');
    setEditAmount(current.amount !== null ? String(current.amount) : '');
    setEditMode(current.mode);
    setEditDesc(current.description);
    setEditPromise(current.promiseDate ?? '');
    setSelectedCustomerId(current.match.bestMatch?.id ?? '');
    setHighAmountAck(false);
    setOverpayAck(false);
    setDuplicateAck(false);
    setShowNewCustomer(false);
    setNewCustName(current.customerQuery || '');
    setNewCustPhone('');

    const spokenPrompt = computeSpokenPromptForItem(current);
    if (ttsEnabled) {
      const res = speakText(spokenPrompt, language);
      setTtsFallbackText(res.spoken ? null : spokenPrompt);
    } else {
      setTtsFallbackText(spokenPrompt);
    }
  }, [current?.id, language, ttsEnabled]);

  if (!current) return null;

  const activeCustomer =
    customers.find((c) => c.id === selectedCustomerId) ?? current.match.bestMatch ?? null;

  const isTxIntent = current.intent === 'add_credit' || current.intent === 'add_payment';
  const txType: TransactionType = isEditing
    ? editType
    : current.intent === 'add_payment'
      ? 'payment'
      : 'credit';
  const numericAmount = isEditing ? parseFloat(editAmount) : current.amount ?? 0;

  const currentBalance = activeCustomer
    ? computeCustomerBalance(activeCustomer.id, transactions)
    : 0;
  const projectedBalance =
    txType === 'credit' ? currentBalance + numericAmount : currentBalance - numericAmount;

  const isHighAmount = Number.isFinite(numericAmount) && numericAmount >= 50000;
  const isOverpayment = txType === 'payment' && activeCustomer !== null && projectedBalance < 0;
  const isCreditLimitExceeded =
    txType === 'credit' &&
    activeCustomer !== null &&
    activeCustomer.creditLimit > 0 &&
    projectedBalance > activeCustomer.creditLimit;

  const recentDuplicate =
    activeCustomer && Number.isFinite(numericAmount) && numericAmount > 0
      ? findRecentDuplicateTransaction(transactions, activeCustomer.id, txType, numericAmount)
      : null;

  const canConfirmTx =
    isTxIntent &&
    activeCustomer !== null &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0 &&
    (!isHighAmount || highAmountAck) &&
    (!isOverpayment || overpayAck) &&
    (!recentDuplicate || duplicateAck);

  const handleConfirm = () => {
    if (!activeCustomer || !canConfirmTx) return;
    onConfirmTransaction({
      customerId: activeCustomer.id,
      type: txType,
      amount: numericAmount,
      timestamp: current.timestampIso,
      mode: isEditing ? editMode : current.mode,
      description: isEditing ? editDesc : current.description,
      promiseDate: isEditing ? editPromise || null : current.promiseDate,
    });
    onDismissItem(current.id);
  };

  const handleCreateNewCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const created = onCreateCustomerAndBind(current.id, {
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
      aliases: current.customerQuery ? [current.customerQuery] : [],
      creditLimit: Number(newCustLimit) || 5000,
      preferredLanguage: language,
    });
    setSelectedCustomerId(created.id);
    setShowNewCustomer(false);
  };

  return (
    <section
      aria-label="Voice Confirmation"
      className="bg-white border-2 border-teal-700 rounded-2xl p-5 shadow-md space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <span>
              {language === 'en' ? 'Confirm Entry' : 'पुष्टि करें'} ({queue.length}{' '}
              {language === 'en' ? 'pending' : 'बाकी'})
            </span>
            <span aria-hidden="true">·</span>
            <span>{current.source === 'llm' ? 'Smart AI' : 'Local Parser'}</span>
          </div>
          <p className="text-sm text-slate-700">“{current.rawSegment}”</p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Read aloud"
            onClick={() => {
              const txt = computeSpokenPromptForItem(current);
              const res = speakText(txt, language);
              if (!res.spoken) setTtsFallbackText(txt);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <Volume2 className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => onDismissItem(current.id)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Text TTS readout fallback / prompt */}
      {ttsFallbackText && (
        <p className="text-xs text-teal-900 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2">
          {ttsFallbackText}
        </p>
      )}

      {/* Query Intents (Non-mutating) */}
      {current.intent === 'daily_summary' && (() => {
        const offset = current.reportDayOffset ?? 0;
        const targetDayKey = istDayKeyWithOffset(offset);
        const useAllStores = Boolean(
          current.allStoresScope && allStoresSummaries && allStoresSummaries.length > 0,
        );
        const sourceTxs = useAllStores
          ? allStoresSummaries!.flatMap((s) => s.transactions)
          : transactions;
        let reportCredit = 0;
        let reportPayment = 0;
        for (const tx of sourceTxs) {
          if (tx.status !== 'active' || tx.isReversal) continue;
          if (getISTCalendarDayKey(new Date(tx.timestamp)) === targetDayKey) {
            if (tx.type === 'credit') reportCredit += tx.amount;
            else reportPayment += tx.amount;
          }
        }
        const allStoresOutstanding = useAllStores
          ? allStoresSummaries!.reduce((acc, s) => acc + s.totalOutstanding, 0)
          : dashboardMetrics.totalOutstanding;
        const showOutstandingOnly = useAllStores && sourceTxs.length === 0;
        return (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="font-bold text-slate-900">
              {offset === -1
                ? language === 'en'
                  ? "Yesterday's Summary (IST)"
                  : 'कल का हिसाब'
                : language === 'en'
                  ? "Today's Summary (IST)"
                  : 'आज का हिसाब'}
              {useAllStores
                ? language === 'en'
                  ? ' · All Stores'
                  : ' · सभी दुकानें'
                : storeName
                  ? ` · ${storeName}`
                  : ''}
            </h3>
            {showOutstandingOnly ? (
              <div className="text-sm">
                <span className="text-slate-500 block text-xs">
                  {language === 'en' ? 'Total Outstanding Across Stores' : 'सभी दुकानों का कुल बकाया'}
                </span>
                <span className="text-lg font-extrabold text-teal-900 font-mono-num">
                  {formatINR(allStoresOutstanding)}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-slate-500 block text-xs">
                    {offset === -1 ? (language === 'en' ? 'Udhaar Given' : 'कल का उधार') : ui.todayUdhaar}
                  </span>
                  <span className="font-bold text-amber-800 font-mono-num">
                    {formatINR(reportCredit)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-xs">
                    {offset === -1 ? (language === 'en' ? 'Jama Received' : 'कल की जमा') : ui.todayJama}
                  </span>
                  <span className="font-bold text-emerald-700 font-mono-num">
                    {formatINR(reportPayment)}
                  </span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => onDismissItem(current.id)}
              className="mt-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              {language === 'en' ? 'Done' : 'ठीक है'}
            </button>
          </div>
        );
      })()}

      {current.intent === 'list_overdue' && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <p className="text-sm font-semibold text-slate-900">
            {dashboardMetrics.overdueCount}{' '}
            {language === 'en' ? 'overdue customers found.' : 'ग्राहकों का बकाया 30 दिन से ज़्यादा पुराना है।'}
          </p>
          {dashboardMetrics.topOverdue.length > 0 && (
            <ul className="space-y-1 text-xs text-slate-700">
              {dashboardMetrics.topOverdue.slice(0, 3).map((m) => (
                <li key={m.customer.id} className="flex justify-between">
                  <span>{m.customer.name}</span>
                  <span className="font-mono-num font-bold text-amber-800">{formatINR(m.balance)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onDismissItem(current.id);
                onNavigateToOverdue();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold"
            >
              {language === 'en' ? 'Open Overdue List' : 'बकाया लिस्ट खोलें'}
            </button>
            <button
              type="button"
              onClick={() => onDismissItem(current.id)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
            >
              {ui.cancel}
            </button>
          </div>
        </div>
      )}

      {(current.intent === 'check_balance' || current.intent === 'transaction_history') && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          {activeCustomer ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{activeCustomer.name}</span>
                <span
                  className={`font-bold font-mono-num ${
                    currentBalance > 0 ? 'text-amber-800' : 'text-emerald-700'
                  }`}
                >
                  {currentBalance > 0
                    ? `${ui.udhaarLabel}: ${formatINR(currentBalance)}`
                    : currentBalance < 0
                      ? `${ui.advanceLabel}: ${formatINR(Math.abs(currentBalance))}`
                      : ui.settledLabel}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDismissItem(current.id);
                    onNavigateToCustomer(activeCustomer.id);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                >
                  {language === 'en' ? 'Open Customer Ledger' : 'ग्राहक खाता देखें'}
                </button>
                <button
                  type="button"
                  onClick={() => onDismissItem(current.id)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
                >
                  {ui.cancel}
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-amber-800">
              {language === 'en'
                ? `Customer "${current.customerQuery}" not found.`
                : `"${current.customerQuery}" नाम का ग्राहक नहीं मिला।`}
            </p>
          )}
        </div>
      )}

      {current.intent === 'unknown' && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <p className="text-sm font-semibold text-amber-950">
            {language === 'en'
              ? 'Could not understand this command. Please speak again ("Dobara boliye") or convert it manually.'
              : 'यह बात समझ नहीं आई। कृपया दोबारा बोलिए या नीचे बदलकर सेव करें।'}
          </p>
          <button
            type="button"
            onClick={() => onUpdateItem(current.id, { intent: 'add_credit' })}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
          >
            {language === 'en' ? 'Enter as Udhaar / Jama' : 'उधार / जमा के रूप में लिखें'}
          </button>
        </div>
      )}

      {/* Transaction Confirmation Card (add_credit / add_payment) */}
      {isTxIntent && (
        <div className="space-y-4">
          {!isEditing ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                    txType === 'credit' ? 'text-amber-800' : 'text-emerald-700'
                  }`}
                >
                  {txType === 'credit' ? (
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                  )}
                  {txType === 'credit' ? ui.udhaarLabel : ui.jamaLabel}
                </span>
                <span className="text-2xl font-extrabold font-mono-num text-slate-900">
                  {numericAmount > 0 ? formatINR(numericAmount) : '₹?'}
                </span>
              </div>

              <div className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-900">
                  {activeCustomer ? activeCustomer.name : current.customerQuery || '—'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatISTDate(current.timestampIso, language)}</span>
                <span aria-hidden="true">·</span>
                <span className="uppercase text-xs font-medium">{current.mode}</span>
                {current.description && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{current.description}</span>
                  </>
                )}
                {current.promiseDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-800 font-medium">
                      {language === 'en' ? 'Promise:' : 'वादा:'} {formatISTDate(current.promiseDate, language)}
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditType('credit')}
                  className={`min-h-[44px] rounded-xl text-sm font-semibold border ${
                    editType === 'credit'
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {ui.udhaarLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setEditType('payment')}
                  className={`min-h-[44px] rounded-xl text-sm font-semibold border ${
                    editType === 'payment'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {ui.jamaLabel}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {language === 'en' ? 'Amount (₹)' : 'रकम (₹)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {language === 'en' ? 'Mode' : 'तरीका'}
                  </label>
                  <select
                    value={editMode}
                    onChange={(e) => setEditMode(e.target.value as PaymentMode)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="other">Other / Udhaar</option>
                    <option value="cash">Cash / नकद</option>
                    <option value="upi">UPI</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {language === 'en' ? 'Description' : 'विवरण / सामान'}
                  </label>
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {language === 'en' ? 'Promise Date' : 'वादा तारीख'}
                  </label>
                  <input
                    type="date"
                    value={editPromise}
                    onChange={(e) => setEditPromise(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Customer Selector / Ambiguity Picker / Add New Customer */}
          {(current.match.status === 'ambiguous' ||
            current.match.status === 'not_found' ||
            !activeCustomer ||
            isEditing) && (
            <div className="space-y-2">
              {current.match.status === 'ambiguous' && (
                <p className="text-xs font-semibold text-amber-800">
                  {language === 'en'
                    ? `Multiple matches for "${current.customerQuery}". Select customer:`
                    : `"${current.customerQuery}" से मिलते-जुलते कई ग्राहक मिले। सही ग्राहक चुनें:`}
                </p>
              )}

              {current.match.candidates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {current.match.candidates.map((cand) => (
                    <button
                      key={cand.customer.id}
                      type="button"
                      onClick={() => setSelectedCustomerId(cand.customer.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                        selectedCustomerId === cand.customer.id
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {cand.customer.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select customer"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="flex-1 min-w-[180px] min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">
                    {language === 'en' ? '— Pick existing customer —' : '— ग्राहक चुनें —'}
                  </option>
                  {customers
                    .filter((c) => !c.archived)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowNewCustomer((v) => !v)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-teal-700 text-teal-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-teal-50"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  {language === 'en' ? 'Add New Customer' : 'नया ग्राहक जोड़ें'}
                </button>
              </div>
            </div>
          )}

          {showNewCustomer && (
            <form
              onSubmit={handleCreateNewCustomer}
              className="bg-teal-50/70 border border-teal-200 rounded-xl p-3.5 space-y-2.5"
            >
              <p className="text-xs font-bold text-teal-900">
                {language === 'en' ? 'Create New Customer' : 'नया ग्राहक बनाएँ'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder={language === 'en' ? 'Customer Name' : 'ग्राहक का नाम'}
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />
                <input
                  type="tel"
                  placeholder={language === 'en' ? '10-digit Phone (optional)' : '10 अंकों का फोन (वैकल्पिक)'}
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  placeholder={language === 'en' ? 'Credit Limit' : 'उधार सीमा'}
                  value={newCustLimit}
                  onChange={(e) => setNewCustLimit(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold"
              >
                {language === 'en' ? 'Create & Select' : 'बनाएँ और चुनें'}
              </button>
            </form>
          )}

          {/* Guardrails: Credit Limit, ₹50,000+, Overpayment, Duplicate */}
          {isCreditLimitExceeded && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {language === 'en'
                  ? `Credit limit warning: Balance will reach ${formatINR(projectedBalance)} (limit ${formatINR(activeCustomer!.creditLimit)}).`
                  : `उधार सीमा चेतावनी: नया बकाया ${formatINR(projectedBalance)} होगा (सीमा ${formatINR(activeCustomer!.creditLimit)})।`}
              </span>
            </div>
          )}

          {isHighAmount && (
            <label className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-rose-950 cursor-pointer">
              <input
                type="checkbox"
                checked={highAmountAck}
                onChange={(e) => setHighAmountAck(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-rose-700"
              />
              <span>
                {language === 'en'
                  ? `High-value entry (${formatINR(numericAmount)} ≥ ₹50,000). Check to confirm this amount is accurate.`
                  : `बड़ी राशि (${formatINR(numericAmount)} ≥ ₹50,000)। पक्का करने के लिए टिक करें।`}
              </span>
            </label>
          )}

          {isOverpayment && (
            <label className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-emerald-950 cursor-pointer">
              <input
                type="checkbox"
                checked={overpayAck}
                onChange={(e) => setOverpayAck(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-emerald-700"
              />
              <span>
                {language === 'en'
                  ? `Overpayment: Payment exceeds current due (${formatINR(currentBalance)}). Confirm recording ${formatINR(Math.abs(projectedBalance))} as advance credit?`
                  : `अतिरिक्त जमा: बकाया (${formatINR(currentBalance)}) से ज़्यादा जमा हो रहा है। ${formatINR(Math.abs(projectedBalance))} एडवांस जमा के रूप में लिखें?`}
              </span>
            </label>
          )}

          {recentDuplicate && (
            <label className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={duplicateAck}
                onChange={(e) => setDuplicateAck(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-amber-700"
              />
              <span>
                {language === 'en'
                  ? `Duplicate guard: Same ${txType} of ${formatINR(numericAmount)} was just saved for ${activeCustomer?.name}. Check to save another.`
                  : `दोहरी एंट्री चेतावनी: ${activeCustomer?.name} के लिए ${formatINR(numericAmount)} की एंट्री अभी-अभी हुई थी। फिर भी जोड़ने के लिए टिक करें।`}
              </span>
            </label>
          )}

          {/* Action Buttons: Confirm, Edit, Cancel */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={!canConfirmTx}
              onClick={handleConfirm}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              {ui.confirmEntry}
            </button>

            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4" aria-hidden="true" />
              {isEditing ? (language === 'en' ? 'Preview' : 'पूर्वावलोकन') : ui.edit}
            </button>

            <button
              type="button"
              onClick={() => onDismissItem(current.id)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              {ui.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
