import { auth } from '../lib/firebase';
import {
  LLMParseResultSchema,
  type Customer,
  type LanguageCode,
  type ParsedVoiceItem,
  type VoicePipelineOutput,
} from '../types/ledger';
import { formatINR } from '../utils/currency';
import { isoUtcWithISTDayOffset, istDayKeyWithOffset } from '../utils/istTime';
import { matchCustomerByName } from './customerMatcher';
import { runVoicePipeline } from './voiceParser';

/**
 * Attempts optional server-side LLM voice parsing via /api/voice/parse ONLY when
 * enabled by user, authenticated, and browser is online. Validates output strictly with Zod.
 * Always falls back cleanly to the deterministic local parser.
 */
export async function parseVoiceWithOptionalLlm(
  transcript: string,
  customers: Customer[],
  options: {
    now?: Date;
    language?: LanguageCode;
    confidence?: number;
    enableLlmFallback: boolean;
  },
): Promise<VoicePipelineOutput> {
  const localResult = runVoicePipeline(transcript, customers, options);

  // If local parser already confidently resolved all items (not unknown & amounts present for credit/payment),
  // avoid unnecessary network roundtrip.
  const needsHelp = localResult.items.some(
    (it) =>
      it.intent === 'unknown' ||
      ((it.intent === 'add_credit' || it.intent === 'add_payment') && it.amount === null),
  );

  if (!options.enableLlmFallback || !needsHelp) {
    return localResult;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return localResult;
  }

  try {
    const idToken =
      auth.currentUser && typeof auth.currentUser.getIdToken === 'function'
        ? await auth.currentUser.getIdToken()
        : null;
    if (!idToken) {
      return localResult;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/voice/parse', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        transcript,
        language: options.language ?? 'hi',
        customerNames: customers.filter((c) => !c.archived).map((c) => c.name).slice(0, 60),
      }),
    });
    clearTimeout(timer);

    if (!res.ok) return localResult;
    const json = await res.json();
    const parsed = LLMParseResultSchema.safeParse(json);
    if (!parsed.success) return localResult;

    const now = options.now ?? new Date();
    const mappedItems: ParsedVoiceItem[] = parsed.data.items.map((item, idx) => {
      const needsCust =
        item.intent === 'add_credit' ||
        item.intent === 'add_payment' ||
        item.intent === 'check_balance' ||
        item.intent === 'transaction_history';

      const match = needsCust
        ? matchCustomerByName(item.customerName, customers)
        : { status: 'matched' as const, bestMatch: null, candidates: [], queryName: '' };

      const displayName = match.bestMatch?.name ?? (item.customerName || 'ग्राहक');
      const amtText = item.amount !== null ? formatINR(item.amount) : 'रकम?';
      const requiresExtraConfirm = item.amount !== null && item.amount >= 50000;

      return {
        id: `llm-item-${idx + 1}-${Math.random().toString(36).slice(2, 7)}`,
        rawSegment: transcript,
        normalizedSegment: transcript.toLowerCase(),
        intent: item.intent,
        amount: item.amount,
        customerQuery: item.customerName,
        match,
        mode: item.mode,
        description: item.description,
        timestampIso: isoUtcWithISTDayOffset(item.dateOffsetDays, now),
        promiseDate:
          item.promiseOffsetDays !== null && item.promiseOffsetDays > 0
            ? istDayKeyWithOffset(item.promiseOffsetDays, now)
            : null,
        responseTextHi:
          item.intent === 'add_credit'
            ? `${displayName} के खाते में ${amtText} उधार लिखें?`
            : item.intent === 'add_payment'
              ? `${displayName} से ${amtText} जमा दर्ज करें?`
              : `${displayName} का हिसाब देखें।`,
        responseTextEn:
          item.intent === 'add_credit'
            ? `Add ${amtText} credit for ${displayName}?`
            : item.intent === 'add_payment'
              ? `Record ${amtText} payment from ${displayName}?`
              : `View details for ${displayName}.`,
        warnings: requiresExtraConfirm
          ? ['₹50,000 या उससे बड़ी राशि — कृपया ध्यान से जांचें']
          : [],
        requiresExtraConfirm,
        confidence: options.confidence ?? 0.85,
        source: 'llm',
      };
    });

    return {
      rawTranscript: transcript,
      normalizedTranscript: localResult.normalizedTranscript,
      items: mappedItems,
      lowConfidence: localResult.lowConfidence,
      confidence: localResult.confidence,
    };
  } catch {
    return localResult;
  }
}
