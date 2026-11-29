import { formatINR } from './currency';
import { formatISTDate } from './istTime';

export type ReminderTone = 'polite' | 'firm' | 'promise_followup';
export type ReminderScript = 'hi' | 'hinglish' | 'en';

export interface PhoneValidationResult {
  valid: boolean;
  normalized10: string;
  e164WithoutPlus: string; // 91XXXXXXXXXX
  error?: string;
}

/**
 * Validates and normalizes Indian mobile numbers to 10 digits (starting 6-9)
 * and `91XXXXXXXXXX` for wa.me links.
 */
export function validateIndianPhone(raw: string): PhoneValidationResult {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 24 || !/^[\d\s+\-()]+$/.test(trimmed)) {
    return {
      valid: false,
      normalized10: '',
      e164WithoutPlus: '',
      error: 'Valid 10-digit Indian mobile number required (starts with 6–9).',
    };
  }
  const digits = trimmed.replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(ten)) {
    return {
      valid: false,
      normalized10: '',
      e164WithoutPlus: '',
      error: 'Valid 10-digit Indian mobile number required (starts with 6–9).',
    };
  }
  return {
    valid: true,
    normalized10: ten,
    e164WithoutPlus: `91${ten}`,
  };
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const checked = validateIndianPhone(phone);
  if (!checked.valid) return null;
  return `https://wa.me/${checked.e164WithoutPlus}?text=${encodeURIComponent(message)}`;
}

export function wasRemindedWithinDays(
  lastReminderAt: string | null,
  days = 3,
  now: Date = new Date(),
): boolean {
  if (!lastReminderAt) return false;
  const last = new Date(lastReminderAt);
  if (Number.isNaN(last.getTime())) return false;
  const diffMs = now.getTime() - last.getTime();
  return diffMs >= 0 && diffMs < days * 86400000;
}

export interface ReminderTemplateInput {
  customerName: string;
  balance: number;
  shopName: string;
  tone: ReminderTone;
  script: ReminderScript;
  promiseDate?: string | null;
  oldestUnpaidDays?: number;
}

export function generateWhatsAppReminderMessage(input: ReminderTemplateInput): string {
  const amountStr = formatINR(Math.max(0, input.balance));
  const shop = input.shopName || 'Kirana Dukaan';
  const promiseStr = input.promiseDate ? formatISTDate(input.promiseDate, input.script === 'en' ? 'en' : 'hi') : '';

  if (input.script === 'hi') {
    if (input.tone === 'promise_followup' && promiseStr) {
      return `नमस्ते ${input.customerName} जी, ${shop} से याद दिला रहे हैं। आपके खाते में ${amountStr} बकाया हैं (वादा तारीख: ${promiseStr})। कृपया सुविधा अनुसार भुगतान करें। धन्यवाद।`;
    }
    if (input.tone === 'firm') {
      const daysNote = input.oldestUnpaidDays && input.oldestUnpaidDays > 0 ? ` (${input.oldestUnpaidDays} दिन से बकाया)` : '';
      return `नमस्ते ${input.customerName} जी, ${shop} में आपका ${amountStr} उधार बकाया है${daysNote}। कृपया जल्द से जल्द भुगतान करें ताकि आगे का हिसाब जारी रह सके। धन्यवाद।`;
    }
    return `नमस्ते ${input.customerName} जी, ${shop} से विनम्र अनुरोध है कि आपके खाते का बकाया ${amountStr} सुविधा अनुसार जमा कर दें। धन्यवाद!`;
  }

  if (input.script === 'hinglish') {
    if (input.tone === 'promise_followup' && promiseStr) {
      return `Namaste ${input.customerName} ji, ${shop} se reminder hai. Aapka ${amountStr} udhaar baaki hai (promise date: ${promiseStr}). Kripya payment kar dein. Dhanyavaad.`;
    }
    if (input.tone === 'firm') {
      const daysNote = input.oldestUnpaidDays && input.oldestUnpaidDays > 0 ? ` (${input.oldestUnpaidDays} din se pending)` : '';
      return `Namaste ${input.customerName} ji, ${shop} par aapka ${amountStr} udhaar pending hai${daysNote}. Kripya jald se jald payment clear kar dein. Dhanyavaad.`;
    }
    return `Namaste ${input.customerName} ji, ${shop} se polite reminder hai ki aapka ${amountStr} baaki hai. Suvidha anusaar payment kar dein. Shukriya!`;
  }

  // English
  if (input.tone === 'promise_followup' && promiseStr) {
    return `Hello ${input.customerName}, gentle follow-up from ${shop} regarding your pending balance of ${amountStr} (promised date: ${promiseStr}). Kindly clear at your earliest convenience. Thank you.`;
  }
  if (input.tone === 'firm') {
    const daysNote = input.oldestUnpaidDays && input.oldestUnpaidDays > 0 ? ` (overdue ${input.oldestUnpaidDays} days)` : '';
    return `Hello ${input.customerName}, your account at ${shop} has an overdue balance of ${amountStr}${daysNote}. Please arrange payment at the earliest. Thank you.`;
  }
  return `Hello ${input.customerName}, friendly reminder from ${shop} that your ledger balance is ${amountStr}. Please pay when convenient. Thank you!`;
}
