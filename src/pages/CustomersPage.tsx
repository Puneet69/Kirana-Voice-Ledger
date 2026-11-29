import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Edit2,
  KeyRound,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { getUIStrings } from '../config/languages';
import { computeCustomerMetrics } from '../services/ledgerEngine';
import type {
  Customer,
  CustomerInvite,
  CustomerMetrics,
  LanguageCode,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDate, formatISTDateTime } from '../utils/istTime';

interface CustomersPageProps {
  language: LanguageCode;
  customers: Customer[];
  transactions: Transaction[];
  selectedCustomerId: string | null;
  onSelectCustomer: (id: string | null) => void;
  onAddCustomer: () => void;
  onEditCustomer: (customer: Customer) => void;
  onOpenManualEntryForCustomer: (customerId: string, type: TransactionType) => void;
  onOpenWhatsApp: (metrics: CustomerMetrics) => void;
  onReverseTransaction: (txId: string, reason: string) => void;
  onArchiveOrDeleteCustomer: (
    id: string,
    balance: number,
    txCount: number,
  ) => { action: string; message: string };
  onGenerateCustomerInvite?: (customer: Customer) => Promise<CustomerInvite>;
  hasMoreTransactions?: boolean;
  loadingMoreTransactions?: boolean;
  onLoadMoreTransactions?: () => void;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  language,
  customers,
  transactions,
  selectedCustomerId,
  onSelectCustomer,
  onAddCustomer,
  onEditCustomer,
  onOpenManualEntryForCustomer,
  onOpenWhatsApp,
  onReverseTransaction,
  onArchiveOrDeleteCustomer,
  onGenerateCustomerInvite,
  hasMoreTransactions = false,
  loadingMoreTransactions = false,
  onLoadMoreTransactions,
}) => {
  const ui = getUIStrings(language);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'balance' | 'name' | 'overdue'>('balance');
  const [filterMode, setFilterMode] = useState<'active' | 'with_balance' | 'overdue' | 'archived'>('active');
  const [reverseTargetId, setReverseTargetId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const allMetrics = useMemo(
    () => customers.map((c) => computeCustomerMetrics(c, transactions)),
    [customers, transactions],
  );

  const filteredMetrics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allMetrics
      .filter((m) => {
        if (filterMode === 'archived') return m.customer.archived;
        if (m.customer.archived) return false;
        if (filterMode === 'with_balance') return m.balance > 0;
        if (filterMode === 'overdue') return m.overdueAmount > 0;
        return true;
      })
      .filter((m) => {
        if (!q) return true;
        return (
          m.customer.name.toLowerCase().includes(q) ||
          m.customer.phone.includes(q) ||
          m.customer.aliases.some((a) => a.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.customer.name.localeCompare(b.customer.name);
        if (sortBy === 'overdue') return b.oldestUnpaidDays - a.oldestUnpaidDays || b.balance - a.balance;
        return b.balance - a.balance;
      });
  }, [allMetrics, search, sortBy, filterMode]);

  const selectedMetrics = selectedCustomerId
    ? allMetrics.find((m) => m.customer.id === selectedCustomerId) ?? null
    : null;

  const selectedTransactions = useMemo(() => {
    if (!selectedCustomerId) return [];
    return transactions
      .filter((t) => t.customerId === selectedCustomerId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [transactions, selectedCustomerId]);

  if (selectedMetrics) {
    const { customer, balance, ageing, creditLimitExceeded, transactionCount } = selectedMetrics;
    const canDeletePermanently = Math.abs(balance) < 0.01 && transactionCount === 0;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectCustomer(null)}
            className="min-h-[48px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {language === 'en' ? 'All Customers' : 'सभी ग्राहक'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditCustomer(customer)}
              className="min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Edit2 className="w-4 h-4" aria-hidden="true" />
              {ui.edit}
            </button>
            <button
              type="button"
              onClick={() => {
                const res = onArchiveOrDeleteCustomer(customer.id, balance, transactionCount);
                setActionBanner(res.message);
                if (res.action === 'deleted') onSelectCustomer(null);
              }}
              className="min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              {canDeletePermanently ? (
                <Trash2 className="w-4 h-4 text-rose-700" aria-hidden="true" />
              ) : (
                <Archive className="w-4 h-4 text-slate-600" aria-hidden="true" />
              )}
              {canDeletePermanently
                ? language === 'en'
                  ? 'Delete'
                  : 'हटाएँ'
                : customer.archived
                  ? language === 'en'
                    ? 'Unarchive'
                    : 'सक्रिय करें'
                  : language === 'en'
                    ? 'Archive'
                    : 'आर्काइव'}
            </button>
          </div>
        </div>

        {actionBanner && (
          <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs font-medium text-teal-900">
            {actionBanner}
          </div>
        )}

        {/* Customer Header Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">
                {customer.name}
                {customer.archived && (
                  <span className="ml-2 text-xs font-semibold text-slate-500">
                    ({language === 'en' ? 'Archived' : 'आर्काइव'})
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500">
                {customer.phone ? `+91 ${customer.phone}` : language === 'en' ? 'No phone' : 'फोन नंबर नहीं'}
                {customer.aliases.length > 0 ? ` · ${customer.aliases.join(', ')}` : ''}
                {customer.creditLimit > 0 ? ` · Limit ${formatINR(customer.creditLimit)}` : ''}
              </p>
            </div>

            <div className="text-left sm:text-right">
              <span className="text-xs font-semibold text-slate-500 block">
                {balance > 0
                  ? ui.udhaarLabel
                  : balance < 0
                    ? ui.advanceLabel
                    : ui.settledLabel}
              </span>
              <span
                className={`text-2xl sm:text-3xl font-extrabold font-mono-num ${
                  balance > 0
                    ? 'text-amber-800'
                    : balance < 0
                      ? 'text-emerald-700'
                      : 'text-slate-700'
                }`}
              >
                {formatINR(Math.abs(balance))}
              </span>
              {creditLimitExceeded && (
                <p className="text-xs font-semibold text-rose-700">
                  {language === 'en' ? 'Credit limit exceeded' : 'उधार सीमा पार'}
                </p>
              )}
            </div>
          </div>

          {/* FIFO Ageing Summary */}
          {balance > 0 && (
            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center">
              {(['0-30', '31-60', '61-90', '90+'] as const).map((bucket) => (
                <div key={bucket} className="bg-slate-50 rounded-xl p-2.5">
                  <span className="text-[11px] text-slate-500 block">{bucket}d</span>
                  <span
                    className={`text-xs sm:text-sm font-bold font-mono-num ${
                      bucket === '90+' && ageing[bucket] > 0
                        ? 'text-rose-700'
                        : ageing[bucket] > 0
                          ? 'text-slate-900'
                          : 'text-slate-400'
                    }`}
                  >
                    {formatINR(ageing[bucket])}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Customer Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onOpenManualEntryForCustomer(customer.id, 'credit')}
              className="min-h-[48px] rounded-xl bg-amber-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-amber-800"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              {ui.udhaarLabel}
            </button>
            <button
              type="button"
              onClick={() => onOpenManualEntryForCustomer(customer.id, 'payment')}
              className="min-h-[48px] rounded-xl bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-800"
            >
              <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
              {ui.jamaLabel}
            </button>
            <button
              type="button"
              onClick={() => onOpenWhatsApp(selectedMetrics)}
              className="min-h-[48px] rounded-xl border border-emerald-700 text-emerald-800 bg-emerald-50 text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-100"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              {ui.sendReminder}
            </button>
          </div>

          {/* Customer Read-Only Portal Invite Code */}
          {onGenerateCustomerInvite && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  {language === 'en' ? 'Customer Read-Only App Access' : 'ग्राहक के देखने के लिए कोड'}
                </p>
                {customer.linkedUserId ? (
                  <p className="text-xs text-emerald-700 font-semibold">
                    {language === 'en'
                      ? 'Linked with customer account (DPDP consent accepted).'
                      : 'ग्राहक का खाता जुड़ा हुआ है (सहमति प्राप्त)।'}
                  </p>
                ) : customer.inviteCode ? (
                  <p className="text-xs text-slate-600">
                    {language === 'en' ? 'Invite Code:' : 'आमंत्रण कोड:'}{' '}
                    <span className="font-mono-num font-bold text-teal-900">{customer.inviteCode}</span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    {language === 'en'
                      ? 'Generate a one-time invite code so this customer can view their khata read-only.'
                      : 'एक कोड बनाएँ ताकि यह ग्राहक केवल अपना खाता देख सके।'}
                  </p>
                )}
              </div>

              {!customer.linkedUserId && (
                <div className="flex items-center gap-2 shrink-0">
                  {customer.inviteCode && (
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard && customer.inviteCode) {
                          void navigator.clipboard.writeText(customer.inviteCode);
                          setCopiedCode(customer.inviteCode);
                          window.setTimeout(() => setCopiedCode(null), 2000);
                        }
                      }}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 inline-flex items-center gap-1"
                    >
                      {copiedCode === customer.inviteCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {copiedCode === customer.inviteCode
                        ? language === 'en'
                          ? 'Copied'
                          : 'कॉपी हुआ'
                        : language === 'en'
                          ? 'Copy Code'
                          : 'कॉपी करें'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={inviteBusy}
                    onClick={async () => {
                      setInviteBusy(true);
                      try {
                        const inv = await onGenerateCustomerInvite(customer);
                        setActionBanner(
                          language === 'en'
                            ? `Invite code generated: ${inv.code}`
                            : `नया आमंत्रण कोड तैयार: ${inv.code}`,
                        );
                      } catch (err) {
                        setActionBanner(
                          err instanceof Error ? err.message : 'Failed to generate invite code.',
                        );
                      } finally {
                        setInviteBusy(false);
                      }
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-teal-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {customer.inviteCode
                      ? language === 'en'
                        ? 'New Code'
                        : 'नया कोड'
                      : language === 'en'
                        ? 'Generate Invite'
                        : 'कोड बनाएँ'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Immutable Ledger History */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-slate-900">
            {language === 'en' ? 'Immutable Ledger History' : 'लेन-देन इतिहास (बदला नहीं जा सकता)'}
          </h3>

          {selectedTransactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">{ui.noTransactionsYet}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {selectedTransactions.map((tx) => {
                const isReversed = tx.status === 'reversed';
                const canReverse = tx.status === 'active' && !tx.isReversal;
                return (
                  <li key={tx.id} className="py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs">
                          <span
                            className={`font-bold ${
                              tx.isReversal
                                ? 'text-slate-600'
                                : tx.type === 'credit'
                                  ? 'text-amber-800'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {tx.isReversal
                              ? language === 'en'
                                ? '↺ Reversal Record'
                                : '↺ पलटी एंट्री'
                              : tx.type === 'credit'
                                ? ui.udhaarLabel
                                : ui.jamaLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            {formatISTDateTime(tx.timestamp, language)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="uppercase text-slate-500">{tx.mode}</span>
                        </div>
                        {tx.description && (
                          <p className={`text-sm text-slate-800 ${isReversed ? 'line-through text-slate-400' : ''}`}>
                            {tx.description}
                          </p>
                        )}
                        {tx.promiseDate && (
                          <p className="text-xs text-teal-800 font-medium">
                            {language === 'en' ? 'Promise Date:' : 'वादा तारीख:'}{' '}
                            {formatISTDate(tx.promiseDate, language)}
                          </p>
                        )}
                        {isReversed && (
                          <p className="text-xs text-rose-700 font-medium">
                            {language === 'en' ? 'Reversed (excluded from balance)' : 'रद्द / पलटी गई एंट्री'}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-base font-bold font-mono-num ${
                            isReversed
                              ? 'line-through text-slate-400'
                              : tx.type === 'credit'
                                ? 'text-amber-800'
                                : 'text-emerald-700'
                          }`}
                        >
                          {formatINR(tx.amount)}
                        </span>
                        {canReverse && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTargetId(tx.id);
                              setReverseReason('');
                            }}
                            className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            {language === 'en' ? 'Reverse' : 'पलटें'}
                          </button>
                        )}
                      </div>
                    </div>

                    {reverseTargetId === tx.id && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reverseReason}
                          onChange={(e) => setReverseReason(e.target.value)}
                          placeholder={language === 'en' ? 'Reason for reversal…' : 'पलटने का कारण लिखें…'}
                          className="flex-1 min-w-[160px] min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onReverseTransaction(tx.id, reverseReason || 'Correction');
                            setReverseTargetId(null);
                          }}
                          className="min-h-[40px] px-3 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                        >
                          {language === 'en' ? 'Confirm Reverse' : 'पक्का पलटें'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReverseTargetId(null)}
                          className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-medium"
                        >
                          {ui.cancel}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {hasMoreTransactions && onLoadMoreTransactions && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMoreTransactions}
                onClick={onLoadMoreTransactions}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {loadingMoreTransactions
                  ? language === 'en'
                    ? 'Loading older entries…'
                    : 'पुराना इतिहास खुल रहा है…'
                  : language === 'en'
                    ? 'Load Older History'
                    : 'पुराना इतिहास देखें'}
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={ui.searchCustomers}
            className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
          />
        </div>

        <button
          type="button"
          onClick={onAddCustomer}
          className="min-h-[48px] px-4 rounded-xl bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          {ui.addCustomer}
        </button>
      </div>

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-xl">
          {(
            [
              ['active', language === 'en' ? 'All' : 'सभी'],
              ['with_balance', language === 'en' ? 'Due > ₹0' : 'बकाया'],
              ['overdue', language === 'en' ? 'Overdue' : 'पुराना'],
              ['archived', language === 'en' ? 'Archived' : 'आर्काइव'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                filterMode === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          aria-label="Sort customers"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'balance' | 'name' | 'overdue')}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
        >
          <option value="balance">
            {language === 'en' ? 'Sort: Highest Balance' : 'सबसे ज़्यादा बकाया'}
          </option>
          <option value="overdue">
            {language === 'en' ? 'Sort: Oldest Overdue' : 'सबसे पुराना बकाया'}
          </option>
          <option value="name">
            {language === 'en' ? 'Sort: Name A–Z' : 'नाम (A–Z)'}
          </option>
        </select>
      </div>

      {/* Customer List */}
      {filteredMetrics.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm text-slate-600">{ui.noCustomersYet}</p>
          <button
            type="button"
            onClick={onAddCustomer}
            className="min-h-[48px] px-5 rounded-xl bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {ui.addCustomer}
          </button>
        </div>
      ) : (
        <ul className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {filteredMetrics.map((m) => (
            <li key={m.customer.id} className="p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectCustomer(m.customer.id)}
                className="min-w-0 flex-1 text-left py-1 hover:text-teal-800"
              >
                <p className="text-base font-bold text-slate-900 truncate">{m.customer.name}</p>
                <p className="text-xs text-slate-500 truncate">
                  {m.customer.phone ? `+91 ${m.customer.phone}` : language === 'en' ? 'No phone' : 'फोन नहीं'}
                  {m.oldestUnpaidDays > 30
                    ? ` · ${m.oldestUnpaidDays}d overdue`
                    : m.lastTransactionAt
                      ? ` · ${formatISTDate(m.lastTransactionAt, language)}`
                      : ''}
                </p>
              </button>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right">
                  <span
                    className={`text-base font-extrabold font-mono-num block ${
                      m.balance > 0
                        ? 'text-amber-800'
                        : m.balance < 0
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {formatINR(Math.abs(m.balance))}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 block">
                    {m.balance > 0
                      ? ui.udhaarLabel
                      : m.balance < 0
                        ? ui.advanceLabel
                        : ui.settledLabel}
                  </span>
                </div>

                {m.balance > 0 && (
                  <button
                    type="button"
                    aria-label={`Remind ${m.customer.name}`}
                    onClick={() => onOpenWhatsApp(m)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
