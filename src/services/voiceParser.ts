import type {
  Customer,
  LanguageCode,
  ParsedVoiceItem,
  PaymentMode,
  VoiceIntent,
  VoicePipelineOutput,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { parseISTDateReference } from '../utils/istTime';
import { matchCustomerByName, transliterateText } from './customerMatcher';
import { normalizeDevanagariDigits, parseHindiAmount } from './hindiNumbers';

export interface VoicePipelineOptions {
  now?: Date;
  language?: LanguageCode;
  confidence?: number;
}

const FILLER_WORDS = new Set([
  'arre', 'arey', 'are', 'suno', 'bhai', 'zara', 'jara', 'please', 'kripya',
  'ek', 'kaam', 'karo', 'note', 'likh', 'likho', 'likhna', 'likhdo', 'chadhado',
  'chadha', 'dal', 'daal', 'dalo', 'daalo', 'entry', 'kardo', 'karo', 'kar', 'do',
  'de', 'dena', 'ki', 'ka', 'ke', 'ko', 'se', 'ne', 'me', 'mein', 'par', 'pe',
  'rupay', 'rupaye', 'rupees', 'rs', 'rupaya', 'inr', 'udhaar', 'udhar', 'baki',
  'baaki', 'jama', 'aaye', 'aaya', 'diya', 'diye', 'liya', 'liye', 'mila', 'mile',
  'received', 'paid', 'credit', 'payment', 'hisab', 'hisaab', 'khata', 'balance',
  'batao', 'bataiye', 'dikhao', 'dikhaiye', 'kitna', 'hai', 'hain', 'tha', 'the',
  'aaj', 'kal', 'parso', 'pichhle', 'hafte', 'agle', 'today', 'yesterday', 'tomorrow',
  'cash', 'upi', 'gpay', 'phonepe', 'paytm', 'online', 'naqad', 'nakad', 'wada', 'promise',
  'dega', 'degi', 'denge', 'dene', 'liye', 'aur', 'h', 'hoon', 'ho', 'hota',
  'ji', 'jee', 'bhaiya', 'aunty', 'uncle', 'sahab', 'saheb', 'didi',
]);

const UNSAFE_UNICODE_RE = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;
const MAX_VOICE_TRANSCRIPT_LENGTH = 1000;

// Stage 1 & 2: Normalize transcript
export function normalizeTranscript(raw: string): string {
  const sanitized = raw
    .replace(UNSAFE_UNICODE_RE, ' ')
    .slice(0, MAX_VOICE_TRANSCRIPT_LENGTH);
  const digitsFixed = normalizeDevanagariDigits(sanitized)
    .replace(/₹/g, ' ₹ ')
    .replace(/\s+/g, ' ')
    .trim();
  return digitsFixed;
}

// Stage 3: Script normalization (Devanagari -> Roman transliteration while preserving numbers)
export function scriptNormalize(normalized: string): string {
  return transliterateText(normalized).toLowerCase().replace(/\s+/g, ' ').trim();
}

// Stage 4: Split multi-entry commands sequentially without dropping unconfirmed items
export function splitMultiEntrySegments(romanNormalized: string, originalNormalized: string): Array<{ roman: string; raw: string }> {
  // Split on " aur ", " and ", ";", " | ", or ", " when followed by another action/name
  const splitRegex = /\s*(?:;|\||\band\b|\baur\b|\btatha\b|,)\s+/i;
  const romanParts = romanNormalized.split(splitRegex).map((s) => s.trim()).filter(Boolean);
  const rawParts = originalNormalized.split(/\s*(?:;|\||\band\b|\baur\b|\bऔर\b|\btatha\b|,)\s+/i).map((s) => s.trim()).filter(Boolean);

  if (romanParts.length <= 1) {
    return [{ roman: romanNormalized, raw: originalNormalized }];
  }

  // Only keep split segments if at least 2 segments contain distinct amounts or intents
  const validSegments: Array<{ roman: string; raw: string }> = [];
  for (let i = 0; i < romanParts.length; i++) {
    const r = romanParts[i];
    const rawSeg = rawParts[i] ?? r;
    const hasAmount = parseHindiAmount(r).amount !== null;
    const hasIntentKeyword = /\b(udhaar|udhar|jama|aaye|aaya|diya|mila|paid|credit|hisab|balance|overdue|baki|baaki)\b/.test(r);
    if (hasAmount || hasIntentKeyword) {
      validSegments.push({ roman: r, raw: rawSeg });
    } else if (validSegments.length > 0) {
      // Merge trailing modifier back into previous segment (e.g. "Sharma ji ko 500 udhaar, kal dega")
      validSegments[validSegments.length - 1].roman += ` ${r}`;
      validSegments[validSegments.length - 1].raw += `, ${rawSeg}`;
    } else {
      validSegments.push({ roman: r, raw: rawSeg });
    }
  }

  return validSegments.length > 0 ? validSegments : [{ roman: romanNormalized, raw: originalNormalized }];
}

// Stage 5: Intent, mode, IST date, promise date, customer query, and item description extraction
export function detectIntent(roman: string): VoiceIntent {
  const t = roman.toLowerCase();

  // Daily / yesterday report queries (e.g. "Aaj ki report batao", "aaj kitne udhaar diye", "Kal ka hisaab", "today's report")
  const hasReportDateWord = /\b(aaj|today|today's|todays|daily|din bhar|kal|yesterday)\b/.test(t);
  const hasReportNoun = /\b(hisab|hisaab|summary|report|total|udhaar|udhar|jama|kitna|kitne|diya|diye|aaya|aaye|batao|bataiye|dikhao)\b/.test(t);
  const hasCustomerCueWithAmount = /\b(ko|se|ne)\b/.test(t) && parseHindiAmount(t).amount !== null;

  if (
    hasReportDateWord &&
    hasReportNoun &&
    !hasCustomerCueWithAmount &&
    parseHindiAmount(t).amount === null &&
    !/\b(ka hisab|ka balance|ka bailens|ka baki|ka baaki)\b/.test(t.replace(/\b(aaj|kal|today|today's|yesterday)\s+(ka|ki|ke)\s+(hisab|hisaab|report|summary)\b/g, ''))
  ) {
    return 'daily_summary';
  }

  if (
    /\b(overdue|defaulter|baki kiska|baaki kiska|kiska baki|kiska baaki|pending list|sabka baki|purana baki|list overdue|who owes|owes me|kis kis ka|kiska udhaar|kiska udhar)\b/.test(
      t,
    )
  ) {
    return 'list_overdue';
  }

  if (/\b(history|purana hisab|transactions|len den|lenden|khata dikhao|entries dikhao)\b/.test(t)) {
    return 'transaction_history';
  }

  if (
    /\b(kitna|balance|bailens|balens|hisab|hisaab|baaki|baki)\b/.test(t) &&
    /\b(batao|bataiye|check|dikhao|hai|kitna)\b/.test(t) &&
    parseHindiAmount(t).amount === null
  ) {
    return 'check_balance';
  }

  // Payment vs Credit signals
  const paymentScore =
    (/\b(jama|aaye|aaya|mile|mila|received|vasool|wapas|diya hai|diye hain|pay kiya|payment|paid|bheja|bheje|se\b.*\b(aaye|jama|mila|diya|aa gaye))\b/.test(t) ? 2 : 0) +
    (/\bse\b/.test(t) && !/\budhaar|udhar|baki|baaki\b/.test(t) ? 1 : 0);

  const creditScore =
    (/\b(udhaar|udhar|credit|baki likho|baaki likho|khata me|khate me|chadhado|chadha|liya|liye|le gaya|le gaye|udhari)\b/.test(t) ? 2 : 0) +
    (/\bko\b/.test(t) && !/\bjama|aaye|received|payment\b/.test(t) ? 1 : 0);

  if (paymentScore > creditScore && paymentScore > 0) return 'add_payment';
  if (creditScore > paymentScore && creditScore > 0) return 'add_credit';

  // Fallback if "ne <amount> diya" (e.g. "Meena ne 300 UPI se diya") -> payment
  if (/\bne\b.*\b(diya|diye|bheja|jama)\b/.test(t)) return 'add_payment';
  if (/\bko\b/.test(t) && parseHindiAmount(t).amount !== null) return 'add_credit';
  if (/\bse\b/.test(t) && parseHindiAmount(t).amount !== null) return 'add_payment';

  if (parseHindiAmount(t).amount !== null) return 'add_credit';
  return 'unknown';
}

export function detectPaymentMode(roman: string): PaymentMode {
  if (/\b(upi|gpay|google pay|phonepe|paytm|bhim|qr|online|netbanking)\b/.test(roman)) {
    return 'upi';
  }
  if (/\b(cash|naqad|nakad|rokda|haath|hath)\b/.test(roman)) {
    return 'cash';
  }
  return 'other';
}

function extractCustomerQueryAndDescription(
  roman: string,
  amountSpan: string,
  customers: Customer[],
): { customerQuery: string; description: string } {
  // 1. First look for direct preposition pattern: "<name> (ji/bhai/...) (ko|se|ka|ki|ke|ne)"
  const prepMatch = roman.match(/^(.+?)\s+(?:ko|se|ka|ki|ke|ne)\b/i);
  let candidateName = prepMatch ? prepMatch[1].trim() : '';

  // Remove leading greetings/verbs from candidateName
  candidateName = candidateName
    .replace(/^(arre|arey|suno|aaj|kal|parso|please|zara|note karo|likho)\s+/gi, '')
    .trim();

  // 2. Also check if any known customer name/alias appears anywhere in the phrase
  if (!candidateName || candidateName.split(/\s+/).length > 4) {
    for (const c of customers) {
      if (c.archived) continue;
      const names = [c.name, ...c.aliases].map((n) => transliterateText(n).toLowerCase());
      for (const n of names) {
        const parts = n.split(/\s+/).filter((p) => p.length >= 3);
        for (const part of parts) {
          if (new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(roman)) {
            candidateName = part;
            break;
          }
        }
        if (candidateName) break;
      }
      if (candidateName) break;
    }
  }

  // 3. Fallback: strip amountSpan and known filler/intent words
  if (!candidateName) {
    let cleaned = roman;
    if (amountSpan) {
      cleaned = cleaned.replace(amountSpan, ' ');
    }
    const tokens = cleaned
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t && !/^\d/.test(t) && !FILLER_WORDS.has(t));
    candidateName = tokens.slice(0, 2).join(' ');
  }

  // Extract description (e.g. kirana items like "atta chawal", "chai patti", "doodh bread")
  let descSource = roman;
  if (candidateName) {
    for (const tok of candidateName.split(/\s+/)) {
      if (tok.length >= 2) {
        descSource = descSource.replace(new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), ' ');
      }
    }
  }
  if (amountSpan) {
    descSource = descSource.replace(amountSpan, ' ');
  }
  const descTokens = descSource
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^\d+$/.test(t) && !FILLER_WORDS.has(t) && t.length >= 2);

  // Avoid keeping leftover "ke liye" / "ka saman" noise
  const description = descTokens.join(' ').trim();
  return { customerQuery: candidateName.trim(), description };
}

export function runVoicePipeline(
  rawTranscript: string,
  customers: Customer[],
  options: VoicePipelineOptions = {},
): VoicePipelineOutput {
  const now = options.now ?? new Date();
  const confidence = options.confidence ?? 0.92;
  const lowConfidence = confidence < 0.55;

  const normalizedTranscript = normalizeTranscript(rawTranscript);
  const romanFull = scriptNormalize(normalizedTranscript);
  const segments = splitMultiEntrySegments(romanFull, normalizedTranscript);

  const items: ParsedVoiceItem[] = segments.map((seg, idx) => {
    const intent = detectIntent(seg.roman);
    const { amount, matchedSpan } = parseHindiAmount(seg.roman);
    const mode = detectPaymentMode(seg.roman);

    // Date extraction: promise date vs transaction date
    const hasPromiseCue = /\b(wada|promise|dega|degi|denge|dene|bhejne|karega|karegi)\b/.test(seg.roman);
    let promiseDate: string | null = null;
    let timestampIso = now.toISOString();
    let reportDayOffset = 0;

    if (hasPromiseCue) {
      const promiseRef = parseISTDateReference(seg.roman, 'future', now);
      if (promiseRef.dayOffset > 0) {
        promiseDate = promiseRef.dayKeyIst;
      }
    } else if (intent === 'add_credit' || intent === 'add_payment' || intent === 'daily_summary') {
      const pastRef = parseISTDateReference(seg.roman, 'past', now);
      timestampIso = pastRef.isoUtc;
      reportDayOffset = pastRef.dayOffset;
    }

    const allStoresScope = /\b(all stores|all shops|sabhi dukaan|sabhi dukan|saari dukaan|saari dukan|sabhi stores|har dukaan|sab dukaan)\b/.test(
      seg.roman,
    );

    const needsCustomer =
      intent === 'add_credit' ||
      intent === 'add_payment' ||
      intent === 'check_balance' ||
      intent === 'transaction_history';

    const { customerQuery, description } = needsCustomer
      ? extractCustomerQueryAndDescription(seg.roman, matchedSpan, customers)
      : { customerQuery: '', description: '' };

    const match = needsCustomer
      ? matchCustomerByName(customerQuery, customers)
      : { status: 'matched' as const, bestMatch: null, candidates: [], queryName: '' };

    const warnings: string[] = [];
    const requiresExtraConfirm = amount !== null && amount >= 50000;
    if (requiresExtraConfirm) {
      warnings.push('₹50,000 या उससे बड़ी राशि — कृपया ध्यान से जांचें');
    }
    if (lowConfidence) {
      warnings.push('आवाज़ स्पष्ट नहीं थी — कृपया पुष्टि से पहले जांच लें');
    }

    const displayName = match.bestMatch?.name ?? (customerQuery || 'ग्राहक');
    const amtText = amount !== null ? formatINR(amount) : 'रकम?';

    let responseTextHi = '';
    let responseTextEn = '';

    if (intent === 'add_credit') {
      responseTextHi = `${displayName} के खाते में ${amtText} उधार लिखें?`;
      responseTextEn = `Add ${amtText} credit (Udhaar) for ${displayName}?`;
    } else if (intent === 'add_payment') {
      responseTextHi = `${displayName} से ${amtText} जमा दर्ज करें?`;
      responseTextEn = `Record ${amtText} payment (Jama) from ${displayName}?`;
    } else if (intent === 'check_balance') {
      responseTextHi = `${displayName} का बकाया हिसाब देखें।`;
      responseTextEn = `Check balance for ${displayName}.`;
    } else if (intent === 'daily_summary') {
      responseTextHi = reportDayOffset === -1 ? `कल का कुल उधार और जमा हिसाब।` : `आज का कुल उधार और जमा हिसाब।`;
      responseTextEn =
        reportDayOffset === -1
          ? `Yesterday's credit and payment summary.`
          : `Today's credit and payment summary.`;
    } else if (intent === 'transaction_history') {
      responseTextHi = `${displayName} का पूरा लेन-देन इतिहास।`;
      responseTextEn = `Transaction history for ${displayName}.`;
    } else if (intent === 'list_overdue') {
      responseTextHi = `सभी बकायादार ग्राहकों की सूची।`;
      responseTextEn = `List of overdue customers.`;
    } else {
      responseTextHi = `दोबारा बोलिए — समझ नहीं आया।`;
      responseTextEn = `Could not understand. Please try again.`;
    }

    return {
      id: `vitem-${idx + 1}-${Math.random().toString(36).slice(2, 7)}`,
      rawSegment: seg.raw,
      normalizedSegment: seg.roman,
      intent,
      amount,
      customerQuery,
      match,
      mode,
      description,
      timestampIso,
      promiseDate,
      reportDayOffset,
      allStoresScope,
      responseTextHi,
      responseTextEn,
      warnings,
      requiresExtraConfirm,
      confidence,
      source: 'local',
    };
  });

  return {
    rawTranscript,
    normalizedTranscript,
    items,
    lowConfidence,
    confidence,
  };
}
