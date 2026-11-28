import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { normalizeNameForMatching } from '../services/customerMatcher';
import type { Customer, LanguageCode } from '../types/ledger';
import { validateIndianPhone } from '../utils/whatsapp';

interface CustomerModalProps {
  open: boolean;
  language: LanguageCode;
  existingCustomers: Customer[];
  editingCustomer?: Customer | null;
  onClose: () => void;
  onSave: (data: {
    name: string;
    phone: string;
    aliases: string[];
    creditLimit: number;
    preferredLanguage: LanguageCode;
  }) => void;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  open,
  language,
  existingCustomers,
  editingCustomer,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [creditLimit, setCreditLimit] = useState('5000');
  const [prefLang, setPrefLang] = useState<LanguageCode>('hi');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingCustomer) {
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone);
      setAliasesText(editingCustomer.aliases.join(', '));
      setCreditLimit(String(editingCustomer.creditLimit));
      setPrefLang(editingCustomer.preferredLanguage);
    } else {
      setName('');
      setPhone('');
      setAliasesText('');
      setCreditLimit('5000');
      setPrefLang(language);
    }
    setError(null);
  }, [open, editingCustomer, language]);

  if (!open) return null;

  const normName = normalizeNameForMatching(name);
  const phoneDigits = phone.replace(/\D/g, '').slice(-10);

  const duplicateName = existingCustomers.find(
    (c) =>
      c.id !== editingCustomer?.id &&
      normName.length >= 2 &&
      normalizeNameForMatching(c.name) === normName,
  );

  const duplicatePhone = existingCustomers.find(
    (c) =>
      c.id !== editingCustomer?.id &&
      phoneDigits.length === 10 &&
      c.phone.replace(/\D/g, '').slice(-10) === phoneDigits,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(language === 'en' ? 'Customer name is required.' : 'ग्राहक का नाम लिखें।');
      return;
    }
    let cleanPhone = '';
    if (phone.trim()) {
      const check = validateIndianPhone(phone.trim());
      if (!check.valid) {
        setError(
          language === 'en'
            ? 'Enter a valid 10-digit Indian mobile number (starts with 6–9).'
            : 'सही 10 अंकों का भारतीय मोबाइल नंबर डालें (6–9 से शुरू)।',
        );
        return;
      }
      cleanPhone = check.normalized10;
    }

    onSave({
      name: name.trim(),
      phone: cleanPhone,
      aliases: aliasesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      creditLimit: Math.max(0, Number(creditLimit) || 0),
      preferredLanguage: prefLang,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-modal-title"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 id="customer-modal-title" className="text-lg font-bold text-slate-900">
            {editingCustomer
              ? language === 'en'
                ? 'Edit Customer'
                : 'ग्राहक विवरण बदलें'
              : language === 'en'
                ? 'Add Customer'
                : 'नया ग्राहक जोड़ें'}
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="cust-name" className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'en' ? 'Full Name *' : 'ग्राहक का पूरा नाम *'}
            </label>
            <input
              id="cust-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ramesh Sharma"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="cust-phone" className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'en' ? 'Mobile Number (WhatsApp)' : 'मोबाइल नंबर (WhatsApp के लिए)'}
            </label>
            <input
              id="cust-phone"
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9876543210"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div>
            <label htmlFor="cust-aliases" className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'en'
                ? 'Voice Aliases / Nicknames (comma-separated)'
                : 'पुकारने के नाम / उपनाम (कॉमा से अलग)'}
            </label>
            <input
              id="cust-aliases"
              type="text"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
              placeholder="Sharma ji, शर्मा, Ramesh bhai"
              className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cust-limit" className="block text-xs font-semibold text-slate-700 mb-1">
                {language === 'en' ? 'Credit Limit (₹)' : 'उधार सीमा (₹)'}
              </label>
              <input
                id="cust-limit"
                type="number"
                min="0"
                step="100"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>

            <div>
              <label htmlFor="cust-lang" className="block text-xs font-semibold text-slate-700 mb-1">
                {language === 'en' ? 'Reminder Language' : 'भाषा'}
              </label>
              <select
                id="cust-lang"
                value={prefLang}
                onChange={(e) => setPrefLang(e.target.value as LanguageCode)}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="en">English</option>
                <option value="mr">मराठी (Marathi)</option>
                <option value="gu">ગુજરાતી (Gujarati)</option>
                <option value="ta">தமிழ் (Tamil)</option>
              </select>
            </div>
          </div>

          {(duplicateName || duplicatePhone) && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                {duplicateName && (
                  <p>
                    {language === 'en'
                      ? `Warning: A customer named "${duplicateName.name}" already exists.`
                      : `चेतावनी: "${duplicateName.name}" नाम का ग्राहक पहले से मौजूद है।`}
                  </p>
                )}
                {duplicatePhone && (
                  <p>
                    {language === 'en'
                      ? `Warning: Phone number already belongs to "${duplicatePhone.name}".`
                      : `चेतावनी: यह फोन नंबर पहले से "${duplicatePhone.name}" के नाम पर है।`}
                  </p>
                )}
              </div>
            </div>
          )}

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              className="flex-1 min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors"
            >
              {language === 'en' ? 'Save Customer' : 'ग्राहक सेव करें'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              {language === 'en' ? 'Cancel' : 'रद्द करें'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
