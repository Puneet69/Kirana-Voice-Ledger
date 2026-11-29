import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  adminRegisterShopkeeper,
  adminSendShopkeeperPasswordReset,
  adminUpdateShopkeeperStatus,
  formatFirebaseAuthError,
  subscribeAllUsers,
  subscribeAuditLogs,
} from '../services/firebaseLedgerService';
import type { AdminAuditLog, LanguageCode, UserProfile } from '../types/ledger';
import { formatISTDateTime } from '../utils/istTime';

interface AdminDashboardPageProps {
  profile: UserProfile;
  language: LanguageCode;
  onToggleLanguage: () => void;
  onSignOut: () => Promise<void>;
  initialUsers?: UserProfile[];
  initialAuditLogs?: AdminAuditLog[];
  disableLiveSubscriptions?: boolean;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  profile,
  language,
  onToggleLanguage,
  onSignOut,
  initialUsers = [],
  initialAuditLogs = [],
  disableLiveSubscriptions = false,
}) => {
  const isEn = language === 'en';
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>(initialAuditLogs);
  const [filter, setFilter] = useState<'all' | 'pending' | 'active' | 'suspended'>('all');

  // Register shopkeeper form
  const [shopName, setShopName] = useState('');
  const [shopEmail, setShopEmail] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (disableLiveSubscriptions) return;
    const unsubUsers = subscribeAllUsers(
      (list) => setUsers(list),
      (err) => setFeedback({ type: 'err', text: err.message }),
    );
    const unsubLogs = subscribeAuditLogs(
      (list) => setAuditLogs(list),
      () => undefined,
    );
    return () => {
      unsubUsers();
      unsubLogs();
    };
  }, [disableLiveSubscriptions]);

  const shopkeepers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'shopkeeper')
        .filter((u) => (filter === 'all' ? true : u.status === filter)),
    [users, filter],
  );

  const customersCount = useMemo(
    () => users.filter((u) => u.role === 'customer').length,
    [users],
  );

  const handleRegisterShopkeeper = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const created = await adminRegisterShopkeeper({
        displayName: shopName,
        email: shopEmail,
        phone: shopPhone,
        tempPassword,
        actorProfile: profile,
      });
      setUsers((prev) => [created, ...prev]);
      setShopName('');
      setShopEmail('');
      setShopPhone('');
      setTempPassword('');
      setFeedback({
        type: 'ok',
        text: isEn
          ? `Shopkeeper "${created.displayName}" registered & verification email sent.`
          : `दुकानदार "${created.displayName}" पंजीकृत हो गए।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFirebaseAuthError(err, isEn),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (target: UserProfile, nextStatus: 'active' | 'suspended') => {
    setFeedback(null);
    setBusy(true);
    try {
      await adminUpdateShopkeeperStatus(target, nextStatus, profile);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, status: nextStatus } : u)),
      );
      setFeedback({
        type: 'ok',
        text: isEn
          ? `${target.displayName} marked ${nextStatus}.`
          : `${target.displayName} की स्थिति ${nextStatus} कर दी गई।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (target: UserProfile) => {
    setFeedback(null);
    setBusy(true);
    try {
      await adminSendShopkeeperPasswordReset(target, profile);
      setFeedback({
        type: 'ok',
        text: isEn
          ? `Password reset email sent to ${target.email}.`
          : `${target.email} पर पासवर्ड रीसेट लिंक भेजा गया।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: formatFirebaseAuthError(err, isEn),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-slate-900">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-800" aria-hidden="true" />
            <span className="font-extrabold text-slate-900 text-sm sm:text-base">
              {isEn ? 'Kirana Admin Panel' : 'किराना एडमिन पैनल'}
            </span>
          </div>

          <div className="flex items-center gap-2">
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

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Privacy / Isolation Guarantee */}
        <section className="bg-teal-900 text-white rounded-2xl p-4 sm:p-5 flex items-start gap-3">
          <Lock className="w-5 h-5 text-teal-200 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-bold">
              {isEn
                ? 'Zero-Ledger-Access Admin Isolation Active'
                : 'एडमिन गोपनीयता नियम लागू'}
            </p>
            <p className="text-teal-100">
              {isEn
                ? `Signed in as ${profile.email}. Admin sees account metadata only (${users.filter((u) => u.role === 'shopkeeper').length} shopkeepers, ${customersCount} linked customers). Store ledgers, customer lists, and transactions are strictly blocked by Firestore security rules.`
                : `एडमिन को केवल खातों की स्थिति दिखती है। किसी भी दुकान का उधार या लेन-देन डेटा एडमिन नहीं देख सकता।`}
            </p>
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

        {/* Register Shopkeeper Form */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-teal-800" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-slate-900">
              {isEn ? 'Register New Shopkeeper Account' : 'नया दुकानदार खाता बनाएँ'}
            </h2>
          </div>

          <form onSubmit={handleRegisterShopkeeper} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder={isEn ? 'Shopkeeper Name *' : 'दुकानदार का नाम *'}
              className="min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
            <input
              type="email"
              required
              value={shopEmail}
              onChange={(e) => setShopEmail(e.target.value)}
              placeholder={isEn ? 'Email Address *' : 'ईमेल पता *'}
              className="min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
            <input
              type="tel"
              value={shopPhone}
              onChange={(e) => setShopPhone(e.target.value)}
              placeholder={isEn ? 'Phone (optional)' : 'मोबाइल नंबर (वैकल्पिक)'}
              className="min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num"
            />
            <input
              type="password"
              required
              minLength={8}
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder={isEn ? 'Temporary Password (min 8 chars, A-Z & 0-9) *' : 'अस्थायी पासवर्ड (कम से कम 8 अक्षर और अंक) *'}
              className="min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] px-5 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-50"
              >
                {isEn ? 'Register & Activate Shopkeeper' : 'दुकानदार पंजीकृत करें'}
              </button>
            </div>
          </form>
        </section>

        {/* Shopkeeper Accounts Management */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900 inline-flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-800" aria-hidden="true" />
              {isEn ? 'Shopkeeper Accounts' : 'दुकानदार खाते'}
            </h2>

            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
              {(['all', 'pending', 'active', 'suspended'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold capitalize ${
                    filter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {shopkeepers.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              {isEn ? 'No shopkeepers match this filter.' : 'कोई दुकानदार खाता नहीं मिला।'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shopkeepers.map((sk) => (
                <li
                  key={sk.uid}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{sk.displayName}</span>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                          sk.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800'
                            : sk.status === 'pending'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-rose-50 text-rose-800'
                        }`}
                      >
                        {sk.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {sk.email}
                      {sk.phone ? ` · ${sk.phone}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sk.status !== 'active' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange(sk, 'active')}
                        className="min-h-[40px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {sk.status === 'pending'
                          ? isEn
                            ? 'Approve'
                            : 'स्वीकृत करें'
                          : isEn
                            ? 'Reactivate'
                            : 'पुनः चालू करें'}
                      </button>
                    )}

                    {sk.status === 'active' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusChange(sk, 'suspended')}
                        className="min-h-[40px] px-3 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-rose-50"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        {isEn ? 'Suspend' : 'रोकें'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePasswordReset(sk)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 hover:bg-slate-50"
                    >
                      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                      {isEn ? 'Reset Password' : 'पासवर्ड रीसेट'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Immutable Audit Trail */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-slate-900">
            {isEn ? 'Immutable Admin Audit Trail' : 'एडमिन ऑडिट लॉग'}
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isEn ? 'No administrative actions recorded yet.' : 'अभी कोई ऑडिट लॉग नहीं है।'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {auditLogs.slice(0, 20).map((log) => (
                <li key={log.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">{log.action}</span> ·{' '}
                    <span className="text-slate-700">{log.details}</span>
                  </div>
                  <span className="text-slate-500">{formatISTDateTime(log.createdAt, language)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
};
