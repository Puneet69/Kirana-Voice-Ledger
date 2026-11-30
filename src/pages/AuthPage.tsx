import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  MailCheck,
  ShieldCheck,
  Store as StoreIcon,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  getLoginRateLimitStatus,
  sendAccountPasswordReset,
  signInWithEmail,
  signInWithGoogleRole,
  signUpCustomerWithInvite,
  signUpShopkeeper,
} from '../services/firebaseLedgerService';
import type { LanguageCode } from '../types/ledger';

type RoleTab = 'shopkeeper' | 'customer' | 'admin';
type AuthMode = 'login' | 'register' | 'reset';

interface AuthPageProps {
  language: LanguageCode;
  onToggleLanguage: () => void;
  needsEmailVerification?: boolean;
  pendingEmail?: string | null;
  signedInEmail?: string | null;
  accountStatusGate?: 'pending' | 'suspended' | null;
  authError?: string | null;
  onRefreshVerification?: () => Promise<boolean>;
  onResendVerification?: () => Promise<void>;
  onRetryProfile?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  language,
  onToggleLanguage,
  needsEmailVerification = false,
  pendingEmail = null,
  signedInEmail = null,
  accountStatusGate = null,
  authError = null,
  onRefreshVerification,
  onResendVerification,
  onRetryProfile,
  onSignOut,
}) => {
  const [roleTab, setRoleTab] = useState<RoleTab>('shopkeeper');
  const [mode, setMode] = useState<AuthMode>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocalError(null);
    if (signedInEmail || accountStatusGate) {
      setStatusMsg(null);
    }
  }, [needsEmailVerification, signedInEmail, accountStatusGate]);

  const isEn = language === 'en';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMsg(null);

    const rate = getLoginRateLimitStatus();
    if (mode === 'login' && rate.blocked) {
      setLocalError(
        isEn
          ? `Too many failed attempts. Wait ${rate.remainingSeconds}s before trying again.`
          : `बहुत ज़्यादा गलत प्रयास हुए। कृपया ${rate.remainingSeconds} सेकंड बाद कोशिश करें।`,
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        if (!email.trim()) {
          throw new Error(isEn ? 'Enter your account email.' : 'अपना ईमेल पता लिखें।');
        }
        await sendAccountPasswordReset(email);
        setStatusMsg(
          isEn
            ? 'If an account matches this email, a password reset link has been sent.'
            : 'यदि इस ईमेल से खाता जुड़ा है, तो पासवर्ड रीसेट लिंक भेज दिया गया है।',
        );
        setMode('login');
      } else if (mode === 'login') {
        await signInWithEmail(email, password, roleTab);
      } else if (roleTab === 'shopkeeper') {
        if (!displayName.trim()) {
          throw new Error(isEn ? 'Shopkeeper name is required.' : 'दुकानदार का नाम लिखें।');
        }
        await signUpShopkeeper({ email, password, displayName, phone });
        setStatusMsg(
          isEn
            ? 'Verification email sent. Verify your email to activate pending approval.'
            : 'सत्यापन ईमेल भेजा गया है। ईमेल सत्यापित करें।',
        );
      } else if (roleTab === 'customer') {
        if (!displayName.trim()) {
          throw new Error(isEn ? 'Your full name is required.' : 'अपना पूरा नाम लिखें।');
        }
        if (!consentAccepted) {
          throw new Error(
            isEn
              ? 'Please accept the DPDP Act 2023 consent notice.'
              : 'कृपया DPDP Act 2023 सहमति चेकबॉक्स पर टिक करें।',
          );
        }
        await signUpCustomerWithInvite({
          email,
          password,
          displayName,
          phone,
          inviteCode,
          consentAccepted,
        });
        setStatusMsg(
          isEn
            ? 'Account created! Verify your email to view your kirana khata.'
            : 'खाता बन गया! अपना किराना खाता देखने के लिए ईमेल सत्यापित करें।',
        );
      }
    } catch (err) {
      setLocalError(formatFirebaseAuthError(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setStatusMsg(null);
    if (roleTab === 'customer' && mode === 'register') {
      if (inviteCode.trim().length < 6) {
        setLocalError(
          isEn
            ? 'Enter your shopkeeper invite code first, then continue with Google.'
            : 'पहले दुकानदार का आमंत्रण कोड भरें, फिर Google से जुड़ें।',
        );
        return;
      }
      if (!consentAccepted) {
        setLocalError(
          isEn
            ? 'Please accept the DPDP Act 2023 consent notice.'
            : 'कृपया DPDP Act 2023 सहमति चेकबॉक्स पर टिक करें।',
        );
        return;
      }
    }
    setBusy(true);
    try {
      await signInWithGoogleRole({
        roleTab,
        mode: mode === 'reset' ? 'login' : mode,
        displayName,
        phone,
        inviteCode,
        consentAccepted,
      });
    } catch (err) {
      setLocalError(formatFirebaseAuthError(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  if (needsEmailVerification) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-800 flex items-center justify-center">
              <MailCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-800"
            >
              {isEn ? 'हिं / EN' : 'EN / हिं'}
            </button>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-slate-900">
              {isEn ? 'Verify Your Email' : 'अपना ईमेल सत्यापित करें'}
            </h1>
            <p className="text-sm text-slate-600">
              {isEn
                ? `We sent a verification link to ${pendingEmail ?? 'your email'}. Open the link, then tap Continue below.`
                : `हमने ${pendingEmail ?? 'आपके ईमेल'} पर सत्यापन लिंक भेजा है। लिंक खोलकर नीचे "आगे बढ़ें" दबाएँ।`}
            </p>
          </div>

          {(localError || authError) && (
            <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900">
              {localError || authError}
            </div>
          )}
          {statusMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900">
              {statusMsg}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setLocalError(null);
                try {
                  const ok = await onRefreshVerification?.();
                  if (!ok) {
                    setLocalError(
                      isEn
                        ? 'Email not verified yet. Please click the link in your inbox first.'
                        : 'ईमेल अभी सत्यापित नहीं हुआ है। पहले अपने इनबॉक्स का लिंक खोलें।',
                    );
                  }
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50"
            >
              {isEn ? "I've Verified — Continue" : 'सत्यापित हो गया — आगे बढ़ें'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onResendVerification?.();
                  setStatusMsg(
                    isEn ? 'Verification email resent.' : 'सत्यापन ईमेल दोबारा भेज दिया गया।',
                  );
                } catch (err) {
                  setLocalError(formatFirebaseAuthError(err, isEn));
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"
            >
              {isEn ? 'Resend Verification Email' : 'दोबारा ईमेल भेजें'}
            </button>

            <button
              type="button"
              onClick={() => void onSignOut?.()}
              className="w-full min-h-[44px] rounded-xl text-slate-600 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              {isEn ? 'Sign Out' : 'लॉगआउट'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (accountStatusGate === 'pending' || accountStatusGate === 'suspended') {
    const isPending = accountStatusGate === 'pending';
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                isPending ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700'
              }`}
            >
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-800"
            >
              {isEn ? 'हिं / EN' : 'EN / हिं'}
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-slate-900">
              {isPending
                ? isEn
                  ? 'Shopkeeper Approval Pending'
                  : 'दुकानदार खाता स्वीकृति बाकी है'
                : isEn
                  ? 'Account Suspended'
                  : 'खाता अस्थायी रूप से बंद है'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isPending
                ? isEn
                  ? `Your verified account (${pendingEmail ?? ''}) is awaiting approval from the Kirana Admin panel.`
                  : `आपका ईमेल (${pendingEmail ?? ''}) सत्यापित हो गया है। एडमिन द्वारा स्वीकृति मिलते ही आपका खाता खुल जाएगा।`
                : isEn
                  ? 'This account has been suspended by an administrator. Contact support for reactivation.'
                  : 'यह खाता एडमिन द्वारा निलंबित किया गया है। सहायता के लिए संपर्क करें।'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void onSignOut?.()}
            className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            {isEn ? 'Sign Out' : 'लॉगआउट करें'}
          </button>
        </div>
      </div>
    );
  }

  if (signedInEmail && !needsEmailVerification && !accountStatusGate) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="min-h-[40px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-800"
            >
              {isEn ? 'हिं / EN' : 'EN / हिं'}
            </button>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-slate-900">
              {isEn ? 'Could Not Load Account Profile' : 'खाता प्रोफ़ाइल लोड नहीं हो सकी'}
            </h1>
            <p className="text-sm text-slate-600">
              {isEn
                ? `Signed in as ${signedInEmail}. Please retry loading your profile or sign out and log in again.`
                : `${signedInEmail} से लॉगिन हैं। कृपया दोबारा कोशिश करें या लॉगआउट करके फिर लॉगिन करें।`}
            </p>
          </div>

          {(localError || authError) && (
            <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 break-words">
              {localError || authError}
            </div>
          )}

          <div className="space-y-2.5">
            {onRetryProfile && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setLocalError(null);
                  try {
                    await onRetryProfile();
                  } catch (err) {
                    setLocalError(formatFirebaseAuthError(err, isEn));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50"
              >
                {busy
                  ? isEn
                    ? 'Retrying…'
                    : 'कोशिश हो रही है…'
                  : isEn
                    ? 'Retry Loading Profile'
                    : 'प्रोफ़ाइल दोबारा लोड करें'}
              </button>
            )}

            <button
              type="button"
              onClick={() => void onSignOut?.()}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              {isEn ? 'Sign Out' : 'लॉगआउट करें'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-4">
        {/* Top Brand + Language Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-teal-900">
              {isEn ? 'Kirana Voice Ledger' : 'किराना वॉइस लेजर'}
            </h1>
            <p className="text-xs font-medium text-slate-600">
              {isEn ? 'Bolkar Likho, Udhar Sambhalo.' : 'बोलकर लिखो, उधार संभालो।'}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label="Switch language"
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            {isEn ? 'हिं / EN' : 'EN / हिं'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
          {/* Role Tabs */}
          <div role="tablist" aria-label="Account Role" className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'shopkeeper', labelEn: 'Shopkeeper', labelHi: 'दुकानदार', icon: StoreIcon },
                { id: 'customer', labelEn: 'Customer', labelHi: 'ग्राहक', icon: Users },
                { id: 'admin', labelEn: 'Admin', labelHi: 'एडमिन', icon: ShieldCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = roleTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setRoleTab(tab.id);
                    if (tab.id === 'admin') setMode('login');
                    setLocalError(null);
                    setStatusMsg(null);
                  }}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    active ? 'bg-white text-teal-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{isEn ? tab.labelEn : tab.labelHi}</span>
                </button>
              );
            })}
          </div>

          {/* Login / Register Toggle (for Shopkeeper & Customer) */}
          {roleTab !== 'admin' && (
            <div className="flex gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                }}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold border ${
                  mode === 'login'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {isEn ? 'Sign In' : 'लॉगिन'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setLocalError(null);
                }}
                className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold border ${
                  mode === 'register'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {roleTab === 'customer'
                  ? isEn
                    ? 'Join with Invite Code'
                    : 'कोड से जुड़ें'
                  : isEn
                    ? 'Register Store'
                    : 'नया पंजीकरण'}
              </button>
            </div>
          )}

          {roleTab === 'admin' && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600">
              {isEn
                ? 'Admin Panel manages shopkeeper onboarding and status only. Store ledger balances remain strictly isolated.'
                : 'एडमिन पैनल केवल दुकानदारों के खाते बनाता और नियंत्रित करता है। किसी भी दुकान का उधार डेटा एडमिन को नहीं दिखता।'}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && roleTab !== 'admin' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    {isEn ? 'Full Name *' : 'पूरा नाम *'}
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={roleTab === 'shopkeeper' ? 'e.g. Rajesh Kirana' : 'e.g. Ramesh Sharma'}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    {isEn ? 'Mobile Number (optional)' : 'मोबाइल नंबर (वैकल्पिक)'}
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num"
                  />
                </div>
              </>
            )}

            {mode === 'register' && roleTab === 'customer' && (
              <div>
                <label htmlFor="auth-invite" className="block text-xs font-semibold text-slate-700 mb-1">
                  {isEn ? 'Shopkeeper Invite Code *' : 'दुकानदार का आमंत्रण कोड *'}
                </label>
                <input
                  id="auth-invite"
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SHAR-7K2P9Q"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num uppercase tracking-wider"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
                {isEn ? 'Email Address *' : 'ईमेल पता *'}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                  {isEn ? 'Password *' : 'पासवर्ड *'}
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  required
                  minLength={mode === 'login' ? 6 : 8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
                {mode === 'register' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isEn
                      ? 'Minimum 8 characters, including at least one letter and one number.'
                      : 'कम से कम 8 अक्षर, जिसमें अक्षर और अंक दोनों शामिल हों।'}
                  </p>
                )}
              </div>
            )}

            {mode === 'register' && roleTab === 'customer' && (
              <label className="bg-teal-50 border border-teal-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-teal-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-teal-700"
                />
                <span>
                  {isEn
                    ? 'I consent to view my store udhaar/jama ledger digitally under DPDP Act 2023. My data is read-only and isolated to my linked stores.'
                    : 'मैं DPDP Act 2023 के तहत अपना उधार/जमा खाता डिजिटल रूप से देखने की सहमति देता/देती हूँ।'}
                </span>
              </label>
            )}

            {(localError || authError) && (
              <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900">
                {localError || authError}
              </div>
            )}

            {statusMsg && (
              <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{statusMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <UserCheck className="w-4 h-4" aria-hidden="true" />
              {busy
                ? isEn
                  ? 'Please wait…'
                  : 'कृपया प्रतीक्षा करें…'
                : mode === 'reset'
                  ? isEn
                    ? 'Send Reset Email'
                    : 'रीसेट लिंक भेजें'
                  : mode === 'login'
                    ? isEn
                      ? 'Sign In'
                      : 'लॉगिन करें'
                    : isEn
                      ? 'Create Account'
                      : 'खाता बनाएँ'}
            </button>
          </form>

          {mode !== 'reset' && (
            <div className="space-y-3 pt-1">
              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-2.5 text-[11px] font-semibold text-slate-500 uppercase">
                  {isEn ? 'or' : 'या'}
                </span>
                <div className="border-t border-slate-200 w-full" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                {roleTab === 'customer' && mode === 'register'
                  ? isEn
                    ? 'Join with Google & Invite Code'
                    : 'Google और कोड से जुड़ें'
                  : isEn
                    ? 'Continue with Google'
                    : 'Google से लॉगिन करें'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-xs pt-1">
            {mode !== 'reset' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setLocalError(null);
                  setStatusMsg(null);
                }}
                className="text-teal-800 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                {isEn ? 'Forgot password?' : 'पासवर्ड भूल गए?'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  setStatusMsg(null);
                }}
                className="text-teal-800 font-semibold hover:underline"
              >
                {isEn ? 'Back to Sign In' : 'लॉगिन पर वापस जाएँ'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
