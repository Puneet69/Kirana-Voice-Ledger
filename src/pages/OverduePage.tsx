import React, { useMemo, useState } from 'react';
import { Calendar, MessageCircle } from 'lucide-react';
import { getUIStrings } from '../config/languages';
import { computeCustomerMetrics } from '../services/ledgerEngine';
import type { Customer, CustomerMetrics, LanguageCode, Transaction } from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDate } from '../utils/istTime';

interface OverduePageProps {
  language: LanguageCode;
  customers: Customer[];
  transactions: Transaction[];
  onOpenCustomer: (customerId: string) => void;
  onOpenWhatsApp: (metrics: CustomerMetrics) => void;
  transactionsHasMore?: boolean;
  loadingOlderTransactions?: boolean;
  recomputingBalances?: boolean;
  onLoadOlderTransactions?: () => Promise<void> | void;
  onRecomputeAllBalances?: () => Promise<unknown>;
}

type BucketFilter = 'all' | '0-30' | '31-60' | '61-90' | '90+';

export const OverduePage: React.FC<OverduePageProps> = ({
  language,
  customers,
  transactions,
  onOpenCustomer,
  onOpenWhatsApp,
  transactionsHasMore = false,
  loadingOlderTransactions = false,
  recomputingBalances = false,
  onLoadOlderTransactions,
  onRecomputeAllBalances,
}) => {
  const ui = getUIStrings(language);
  const [bucket, setBucket] = useState<BucketFilter>('all');

  const metricsList = useMemo(
    () =>
      customers
        .filter((c) => !c.archived)
        .map((c) =>
          computeCustomerMetrics(c, transactions, new Date(), { truncated: transactionsHasMore }),
        )
        .filter((m) => m.balance > 0)
        .sort((a, b) => b.oldestUnpaidDays - a.oldestUnpaidDays || b.balance - a.balance),
    [customers, transactions, transactionsHasMore],
  );

  const totals = useMemo(() => {
    return metricsList.reduce(
      (acc, m) => {
        acc['0-30'] += m.ageing['0-30'];
        acc['31-60'] += m.ageing['31-60'];
        acc['61-90'] += m.ageing['61-90'];
        acc['90+'] += m.ageing['90+'];
        return acc;
      },
      { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 },
    );
  }, [metricsList]);

  const filtered = useMemo(() => {
    if (bucket === 'all') return metricsList;
    return metricsList.filter((m) => m.ageing[bucket] > 0);
  }, [metricsList, bucket]);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-xl font-extrabold text-slate-900">{ui.overdueAgeing}</h2>
        <p className="text-xs text-slate-600">
          {language === 'en'
            ? 'Calculated via FIFO allocation (oldest unpaid bills first).'
            : 'FIFO नियम के अनुसार सबसे पुराने बिना चुकाए बिल पहले गिने जाते हैं।'}
        </p>
      </div>

      {transactionsHasMore && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-950 font-medium">
            {language === 'en'
              ? 'Older transactions are not loaded yet. FIFO ageing is paused so partial history cannot miscalculate overdue buckets.'
              : 'पुराने लेन-देन अभी लोड नहीं हैं। गलत बकाया गणना रोकने के लिए FIFO उम्र-गणना रुकी हुई है।'}
          </p>
          <div className="flex flex-wrap gap-2">
            {onLoadOlderTransactions && (
              <button
                type="button"
                disabled={loadingOlderTransactions}
                onClick={() => void onLoadOlderTransactions()}
                className="min-h-[40px] px-3 rounded-xl border border-amber-400 bg-white text-xs font-semibold text-amber-950 disabled:opacity-50"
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
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {recomputingBalances
                  ? language === 'en'
                    ? 'Loading all…'
                    : 'सभी लोड हो रहे हैं…'
                  : language === 'en'
                    ? 'Load all & compute ageing'
                    : 'सभी लोड करें और गिनें'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Ageing Bucket Interactive Filter Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setBucket('all')}
          className={`min-h-[64px] rounded-2xl p-3 text-left border transition-colors ${
            bucket === 'all'
              ? 'bg-teal-800 text-white border-teal-800'
              : 'bg-white text-slate-900 border-slate-200'
          }`}
        >
          <span className={`text-xs block ${bucket === 'all' ? 'text-teal-100' : 'text-slate-500'}`}>
            {language === 'en' ? 'All Dues' : 'कुल बाकी'}
          </span>
          <span className="text-base font-extrabold font-mono-num">
            {formatINR(totals['0-30'] + totals['31-60'] + totals['61-90'] + totals['90+'])}
          </span>
        </button>

        {(['0-30', '31-60', '61-90', '90+'] as const).map((bKey) => (
          <button
            key={bKey}
            type="button"
            onClick={() => setBucket(bKey)}
            className={`min-h-[64px] rounded-2xl p-3 text-left border transition-colors ${
              bucket === bKey
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-900 border-slate-200'
            }`}
          >
            <span className={`text-xs block ${bucket === bKey ? 'text-slate-300' : 'text-slate-500'}`}>
              {bKey} {language === 'en' ? 'days' : 'दिन'}
            </span>
            <span
              className={`text-base font-extrabold font-mono-num ${
                bucket === bKey
                  ? 'text-white'
                  : bKey === '90+' && totals[bKey] > 0
                    ? 'text-rose-700'
                    : 'text-slate-900'
              }`}
            >
              {formatINR(totals[bKey])}
            </span>
          </button>
        ))}
      </div>

      {/* Overdue List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          {language === 'en'
            ? 'No outstanding dues in this ageing bucket.'
            : 'इस श्रेणी में कोई बकाया नहीं है।'}
        </div>
      ) : (
        <ul className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {filtered.map((m) => (
            <li key={m.customer.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenCustomer(m.customer.id)}
                className="min-w-[200px] flex-1 text-left py-1 hover:text-teal-800 space-y-1"
              >
                <p className="text-base font-bold text-slate-900">{m.customer.name}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                  <span className={m.oldestUnpaidDays > 60 ? 'text-rose-700 font-semibold' : ''}>
                    {m.oldestUnpaidDays} {language === 'en' ? 'days oldest bill' : 'दिन पुराना बिल'}
                  </span>
                  {m.latestPromiseDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-teal-800 font-medium">
                        <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                        {language === 'en' ? 'Promise:' : 'वादा:'}{' '}
                        {formatISTDate(m.latestPromiseDate, language)}
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <span className="text-base font-extrabold font-mono-num text-amber-800 block">
                    {formatINR(bucket === 'all' ? m.balance : m.ageing[bucket])}
                  </span>
                  {bucket !== 'all' && (
                    <span className="text-[11px] text-slate-500 font-mono-num">
                      Total {formatINR(m.balance)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenWhatsApp(m)}
                  className="min-h-[48px] px-3.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-800 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  {language === 'en' ? 'Remind' : 'रिमाइंडर'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
