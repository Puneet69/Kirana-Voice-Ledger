import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import { getUIStrings } from '../config/languages';
import { computeCustomerBalance } from '../services/ledgerEngine';
import { findRecentDuplicateTransaction } from '../services/storage';
import type {
  Customer,
  LanguageCode,
  PaymentMode,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { formatINR } from '../utils/currency';

interface ManualEntryModalProps {
  open: boolean;
  language: LanguageCode;
  customers: Customer[];
  transactions: Transaction[];
  preselectedCustomerId?: string;
  initialType?: TransactionType;
  onClose: () => void;
  onSave: (input: {
    customerId: string;
    type: TransactionType;
    amount: number;
    mode: PaymentMode;
    description: string;
    promiseDate: string | null;
  }) => void;
}

export const ManualEntryModal: React.FC<ManualEntryModalProps> = ({
  open,
  language,
  customers,
  transactions,
  preselectedCustomerId,
  initialType = 'credit',
  onClose,
  onSave,
}) => {
  const ui = getUIStrings(language);
  const activeCustomers = customers.filter((c) => !c.archived);

  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TransactionType>(initialType);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('other');
  const [description, setDescription] = useState('');
  const [promiseDate, setPromiseDate] = useState('');
  const [highAmountAck, setHighAmountAck] = useState(false);
  const [overpayAck, setOverpayAck] = useState(false);
  const [duplicateAck, setDuplicateAck] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCustomerId(preselectedCustomerId || activeCustomers[0]?.id || '');
    setType(initialType);
    setAmount('');
    setMode(initialType === 'payment' ? 'cash' : 'other');
    setDescription('');
    setPromiseDate('');
    setHighAmountAck(false);
    setOverpayAck(false);
    setDuplicateAck(false);
  }, [open, preselectedCustomerId, initialType]);

  if (!open) return null;

  const selectedCustomer = activeCustomers.find((c) => c.id === customerId) ?? null;
  const numericAmount = parseFloat(amount);
  const validAmount = Number.isFinite(numericAmount) && numericAmount > 0;
  const currentBalance = selectedCustomer
    ? computeCustomerBalance(selectedCustomer.id, transactions)
    : 0;
  const projectedBalance =
    type === 'credit'
      ? currentBalance + (validAmount ? numericAmount : 0)
      : currentBalance - (validAmount ? numericAmount : 0);

  const isHighAmount = validAmount && numericAmount >= 50000;
  const isOverpayment = type === 'payment' && selectedCustomer !== null && projectedBalance < 0;
  const isLimitExceeded =
    type === 'credit' &&
    selectedCustomer !== null &&
    selectedCustomer.creditLimit > 0 &&
    projectedBalance > selectedCustomer.creditLimit;

  const recentDuplicate =
    selectedCustomer && validAmount
      ? findRecentDuplicateTransaction(transactions, selectedCustomer.id, type, numericAmount)
      : null;

  const canSubmit =
    selectedCustomer !== null &&
    validAmount &&
    (!isHighAmount || highAmountAck) &&
    (!isOverpayment || overpayAck) &&
    (!recentDuplicate || duplicateAck);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !selectedCustomer) return;
    onSave({
      customerId: selectedCustomer.id,
      type,
      amount: numericAmount,
      mode,
      description: description.trim(),
      promiseDate: promiseDate || null,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-entry-title"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 id="manual-entry-title" className="text-lg font-bold text-slate-900">
            {language === 'en' ? 'Manual Ledger Entry' : 'हाथ से एंट्री लिखें'}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {activeCustomers.length === 0 ? (
          <p className="text-sm text-slate-600">
            {language === 'en'
              ? 'Please add a customer first before recording a transaction.'
              : 'लेन-देन लिखने से पहले कम से कम एक ग्राहक जोड़ें।'}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setType('credit');
                  setMode('other');
                }}
                className={`min-h-[48px] rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-1.5 border ${
                  type === 'credit'
                    ? 'bg-amber-700 text-white border-amber-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                {ui.udhaarLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setType('payment');
                  setMode('cash');
                }}
                className={`min-h-[48px] rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-1.5 border ${
                  type === 'payment'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                {ui.jamaLabel}
              </button>
            </div>

            <div>
              <label htmlFor="manual-cust" className="block text-xs font-semibold text-slate-700 mb-1">
                {language === 'en' ? 'Customer *' : 'ग्राहक चुनें *'}
              </label>
              <select
                id="manual-cust"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {activeCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="manual-amt" className="block text-xs font-semibold text-slate-700 mb-1">
                  {language === 'en' ? 'Amount (₹) *' : 'रकम (₹) *'}
                </label>
                <input
                  id="manual-amt"
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="500"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base font-bold font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="manual-mode" className="block text-xs font-semibold text-slate-700 mb-1">
                  {language === 'en' ? 'Mode' : 'तरीका'}
                </label>
                <select
                  id="manual-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as PaymentMode)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="other">Other / Udhaar</option>
                  <option value="cash">Cash / नकद</option>
                  <option value="upi">UPI</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="manual-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                {language === 'en' ? 'Items / Notes' : 'सामान / विवरण'}
              </label>
              <input
                id="manual-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={language === 'en' ? 'e.g. Atta, Chawal, Tel' : 'जैसे: आटा, चावल, तेल'}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            {type === 'credit' && (
              <div>
                <label htmlFor="manual-promise" className="block text-xs font-semibold text-slate-700 mb-1">
                  {language === 'en' ? 'Promise to Pay Date (optional)' : 'भुगतान वादा तारीख (वैकल्पिक)'}
                </label>
                <input
                  id="manual-promise"
                  type="date"
                  value={promiseDate}
                  onChange={(e) => setPromiseDate(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
            )}

            {isLimitExceeded && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {language === 'en'
                    ? `Credit limit exceeded: balance will be ${formatINR(projectedBalance)} (limit ${formatINR(selectedCustomer!.creditLimit)}).`
                    : `उधार सीमा पार: नया बकाया ${formatINR(projectedBalance)} होगा (सीमा ${formatINR(selectedCustomer!.creditLimit)})।`}
                </span>
              </div>
            )}

            {isHighAmount && (
              <label className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2 text-xs text-rose-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={highAmountAck}
                  onChange={(e) => setHighAmountAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-rose-700"
                />
                <span>
                  {language === 'en'
                    ? `High-value entry (≥ ₹50,000). Check to confirm.`
                    : `₹50,000+ की बड़ी राशि। पक्का करने के लिए टिक करें।`}
                </span>
              </label>
            )}

            {isOverpayment && (
              <label className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overpayAck}
                  onChange={(e) => setOverpayAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-700"
                />
                <span>
                  {language === 'en'
                    ? `Overpayment: ${formatINR(Math.abs(projectedBalance))} will be recorded as advance credit.`
                    : `अतिरिक्त जमा: ${formatINR(Math.abs(projectedBalance))} एडवांस जमा के रूप में लिखा जाएगा।`}
                </span>
              </label>
            )}

            {recentDuplicate && (
              <label className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={duplicateAck}
                  onChange={(e) => setDuplicateAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-700"
                />
                <span>
                  {language === 'en'
                    ? 'Duplicate entry within 15 seconds. Check to save anyway.'
                    : '15 सेकंड में वैसी ही एंट्री पहले हो चुकी है। फिर भी सेव करने के लिए टिक करें।'}
                </span>
              </label>
            )}

            <div className="flex gap-2.5 pt-2">
              <button
                type="submit"
                disabled={!canSubmit}
                className="flex-1 min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-40"
              >
                {ui.confirmEntry}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
              >
                {ui.cancel}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
