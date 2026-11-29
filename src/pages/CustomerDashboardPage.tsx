import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Link2,
  Lock,
  LogOut,
  ShieldCheck,
  Store as StoreIcon,
  Trash2,
  Unlink,
} from 'lucide-react';
import { getUIStrings } from '../config/languages';
import {
  deleteCustomerAccountData,
  redeemCustomerInvite,
  subscribeCustomerLinkedStores,
  subscribeLinkedCustomerRecordAndTxs,
  unlinkCustomerStore,
} from '../services/firebaseLedgerService';
import type {
  Customer,
  CustomerStoreLink,
  LanguageCode,
  Transaction,
  UserProfile,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { formatISTDateTime } from '../utils/istTime';

export interface LinkedStoreLedgerView {
  link: CustomerStoreLink;
  customer: Customer | null;
  transactions: Transaction[];
}

interface CustomerDashboardPageProps {
  profile: UserProfile;
  language: LanguageCode;
  onToggleLanguage: () => void;
  onSignOut: () => Promise<void>;
  initialLinkedViews?: LinkedStoreLedgerView[];
  disableLiveSubscriptions?: boolean;
}

export const CustomerDashboardPage: React.FC<CustomerDashboardPageProps> = ({
  profile,
  language,
  onToggleLanguage,
  onSignOut,
  initialLinkedViews = [],
  disableLiveSubscriptions = false,
}) => {
  const isEn = language === 'en';
  const ui = getUIStrings(language);

  const [links, setLinks] = useState<CustomerStoreLink[]>(
    initialLinkedViews.map((v) => v.link),
  );
  const [storeRecords, setStoreRecords] = useState<Record<string, Customer | null>>(() => {
    const map: Record<string, Customer | null> = {};
    for (const v of initialLinkedViews) {
      map[v.link.storeId] = v.customer;
    }
    return map;
  });
  const [storeTxs, setStoreTxs] = useState<Record<string, Transaction[]>>(() => {
    const map: Record<string, Transaction[]> = {};
    for (const v of initialLinkedViews) {
      map[v.link.storeId] = v.transactions;
    }
    return map;
  });

  const [inviteCode, setInviteCode] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [confirmAccountDelete, setConfirmAccountDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (disableLiveSubscriptions) return;
    return subscribeCustomerLinkedStores(
      profile.uid,
      (liveLinks) => setLinks(liveLinks),
      (err) => setFeedback({ type: 'err', text: err.message }),
    );
  }, [profile.uid, disableLiveSubscriptions]);

  useEffect(() => {
    if (disableLiveSubscriptions || links.length === 0) return;
    const unsubs = links.map((link) =>
      subscribeLinkedCustomerRecordAndTxs(
        link,
        profile.uid,
        (cust) => {
          setStoreRecords((prev) => ({ ...prev, [link.storeId]: cust }));
        },
        (txs) => {
          setStoreTxs((prev) => ({ ...prev, [link.storeId]: txs }));
        },
      ),
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [links, profile.uid, disableLiveSubscriptions]);

  const totalNetBalance = useMemo(() => {
    let sum = 0;
    for (const link of links) {
      const cust = storeRecords[link.storeId];
      const txs = storeTxs[link.storeId] ?? [];
      if (txs.length > 0) {
        let cr = 0;
        let pay = 0;
        for (const tx of txs) {
          if (tx.status !== 'active' || tx.isReversal) continue;
          if (tx.type === 'credit') cr += tx.amount;
          else pay += tx.amount;
        }
        sum += cr - pay;
      } else if (cust) {
        sum += cust.cachedBalance ?? 0;
      }
    }
    return Math.round(sum * 100) / 100;
  }, [links, storeRecords, storeTxs]);

  const handleLinkInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const linked = await redeemCustomerInvite(profile.uid, inviteCode, consentAccepted);
      setInviteCode('');
      setConsentAccepted(false);
      setFeedback({
        type: 'ok',
        text: isEn
          ? `Linked to ${linked.storeName} successfully.`
          : `${linked.storeName} से खाता जुड़ गया।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not link invite code.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-slate-900">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="font-extrabold text-teal-900 text-base block truncate">
              {ui.appName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              {isEn ? 'हिं / EN' : 'EN / हिं'}
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              {isEn ? 'Sign Out' : 'लॉगआउट'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Customer Read-Only Summary Card */}
        <section className="bg-teal-800 text-white rounded-2xl p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-teal-100 font-medium">
                {isEn ? `Welcome, ${profile.displayName}` : `नमस्ते, ${profile.displayName}`}
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold font-mono-num mt-1">
                {formatINR(Math.abs(totalNetBalance))}
              </h1>
              <p className="text-xs text-teal-100 mt-0.5">
                {totalNetBalance > 0
                  ? isEn
                    ? 'Net Udhaar Due Across Linked Stores'
                    : 'सभी जुड़ी दुकानों का कुल बकाया'
                  : totalNetBalance < 0
                    ? isEn
                      ? 'Net Advance Credit'
                      : 'कुल एडवांस जमा'
                    : isEn
                      ? 'All Accounts Settled'
                      : 'सभी खाते बराबर हैं'}
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 bg-teal-900/70 text-teal-100 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              {isEn ? 'Read-Only Customer View' : 'केवल देखने के लिए (Read-Only)'}
            </span>
          </div>
        </section>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl p-3.5 text-sm font-medium border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Linked Store Cards */}
        {links.length === 0 ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              {isEn
                ? 'No kirana stores linked yet.'
                : 'अभी कोई किराना दुकान जुड़ी नहीं है।'}
            </p>
            <p className="text-xs text-slate-500">
              {isEn
                ? 'Ask your shopkeeper for an invite code and enter it below.'
                : 'अपनी किराना दुकान से आमंत्रण कोड लेकर नीचे जोड़ें।'}
            </p>
          </section>
        ) : (
          <div className="space-y-4">
            {links.map((link) => {
              const cust = storeRecords[link.storeId];
              const txs = storeTxs[link.storeId] ?? [];
              let balance = cust?.cachedBalance ?? 0;
              if (txs.length > 0) {
                let cr = 0;
                let pay = 0;
                for (const tx of txs) {
                  if (tx.status !== 'active' || tx.isReversal) continue;
                  if (tx.type === 'credit') cr += tx.amount;
                  else pay += tx.amount;
                }
                balance = Math.round((cr - pay) * 100) / 100;
              }

              return (
                <section
                  key={link.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center">
                        <StoreIcon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          {cust?.storeName || link.storeName}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {cust?.name ?? profile.displayName}
                          {cust?.creditLimit ? ` · Limit ${formatINR(cust.creditLimit)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <div className="text-right">
                        <span
                          className={`text-xl font-extrabold font-mono-num block ${
                            balance > 0
                              ? 'text-amber-800'
                              : balance < 0
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatINR(Math.abs(balance))}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          {balance > 0
                            ? ui.udhaarLabel
                            : balance < 0
                              ? ui.advanceLabel
                              : ui.settledLabel}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setFeedback(null);
                          try {
                            await unlinkCustomerStore(profile.uid, link);
                            setLinks((prev) => prev.filter((l) => l.id !== link.id));
                            setFeedback({
                              type: 'ok',
                              text: isEn
                                ? `Unlinked from ${link.storeName}. Consent withdrawn under DPDP Act 2023.`
                                : `${link.storeName} से खाता हटाया गया।`,
                            });
                          } catch (err) {
                            setFeedback({
                              type: 'err',
                              text: err instanceof Error ? err.message : 'Could not unlink store.',
                            });
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 inline-flex items-center gap-1 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                        {isEn ? 'Unlink Store' : 'दुकान हटाएँ'}
                      </button>
                    </div>
                  </div>

                  {/* Read-only transaction list */}
                  {txs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {isEn
                        ? 'Summary synced. Detailed history will appear as new entries or syncs occur.'
                        : 'कुल बकाया जुड़ा हुआ है।'}
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {txs.map((tx) => {
                        const isReversed = tx.status === 'reversed';
                        return (
                          <li
                            key={tx.id}
                            className={`py-2.5 flex items-center justify-between gap-3 ${
                              isReversed ? 'opacity-55' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-bold">
                                {tx.isReversal ? (
                                  <span className="text-slate-600">
                                    {isEn ? '↺ Reversal' : '↺ पलटा गया'}
                                  </span>
                                ) : tx.type === 'credit' ? (
                                  <span className="text-amber-800 inline-flex items-center gap-1">
                                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                                    {ui.udhaarLabel}
                                  </span>
                                ) : (
                                  <span className="text-emerald-700 inline-flex items-center gap-1">
                                    <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                    {ui.jamaLabel}
                                  </span>
                                )}
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-500 font-normal">
                                  {formatISTDateTime(tx.timestamp, language)}
                                </span>
                              </div>
                              {tx.description && (
                                <p
                                  className={`text-xs text-slate-700 truncate ${
                                    isReversed ? 'line-through' : ''
                                  }`}
                                >
                                  {tx.description}
                                </p>
                              )}
                            </div>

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
              );
            })}
          </div>
        )}

        {/* Link Another Store via Invite Code */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 inline-flex items-center gap-2">
            <Link2 className="w-4 h-4 text-teal-800" aria-hidden="true" />
            {isEn ? 'Link Another Store via Invite Code' : 'आमंत्रण कोड से दूसरी दुकान जोड़ें'}
          </h2>
          <form onSubmit={handleLinkInvite} className="space-y-3">
            <input
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder={isEn ? 'Enter Invite Code (e.g. SHAR-7K2P9Q)' : 'आमंत्रण कोड लिखें'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num uppercase"
            />
            <label className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-teal-700"
              />
              <span>
                {isEn
                  ? 'I consent under DPDP Act 2023 to link my read-only ledger with this kirana store.'
                  : 'मैं DPDP Act 2023 के तहत इस दुकान से अपना खाता जोड़ने की सहमति देता/देती हूँ।'}
              </span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[48px] px-5 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50"
            >
              {isEn ? 'Link Store' : 'दुकान जोड़ें'}
            </button>
          </form>
        </section>

        {/* DPDP Act 2023 Privacy & Erasure Rights */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
                {isEn ? 'Privacy & Data Erasure (DPDP Act 2023)' : 'गोपनीयता और डेटा हटाने के अधिकार'}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {ui.dpdpNotice}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAccountDelete((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-50 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              {isEn ? 'Delete My Account' : 'अपना खाता हटाएँ'}
            </button>
          </div>

          {confirmAccountDelete && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2 text-xs text-rose-950 font-medium">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {isEn
                    ? 'This withdraws consent, unlinks all kirana stores, deletes your profile, and clears cached data from this device. Your shopkeeper retains statutory ledger records.'
                    : 'इससे सभी जुड़ी दुकानें हट जाएँगी, आपका प्रोफ़ाइल मिट जाएगा और इस डिवाइस से डेटा साफ़ हो जाएगा।'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setFeedback(null);
                    try {
                      const res = await deleteCustomerAccountData(profile.uid, links);
                      if (!res.authDeleted) {
                        setFeedback({
                          type: 'ok',
                          text: isEn
                            ? 'Account data erased and signed out. Re-authenticate if needed to purge login credentials.'
                            : 'खाता डेटा हटा दिया गया और लॉगआउट हो गया।',
                        });
                      }
                    } catch (err) {
                      setFeedback({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Failed to erase account.',
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {isEn ? 'Confirm Account Deletion' : 'पक्का हटाएँ'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAccountDelete(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-medium"
                >
                  {ui.cancel}
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
