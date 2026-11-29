import { describe, expect, it } from 'vitest';
import { matchCustomerByName, normalizeNameForMatching } from '../services/customerMatcher';
import { parseHindiAmount } from '../services/hindiNumbers';
import { runVoicePipeline } from '../services/voiceParser';
import type { Customer } from '../types/ledger';
import { getISTCalendarDayKey } from '../utils/istTime';

const FIXED_NOW = new Date('2026-06-15T10:30:00.000Z'); // 2026-06-15 16:00 IST

const TEST_CUSTOMERS: Customer[] = [
  {
    id: 'c-sharma',
    name: 'Ramesh Sharma',
    phone: '9876543210',
    aliases: ['Sharma', 'Sharma ji', 'शर्मा'],
    creditLimit: 5000,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'c-gupta',
    name: 'Sunita Gupta',
    phone: '9820112233',
    aliases: ['Gupta', 'Gupta ji', 'गुप्ता'],
    creditLimit: 3000,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'c-verma',
    name: 'Anil Verma',
    phone: '9911223344',
    aliases: ['Verma', 'Verma bhaiya', 'वर्मा'],
    creditLimit: 4000,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'c-patel',
    name: 'Meena Patel',
    phone: '9765432109',
    aliases: ['Meena', 'Meena didi', 'मीना'],
    creditLimit: 2500,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'c-kumar-1',
    name: 'Ajay Kumar',
    phone: '9800000001',
    aliases: ['Ajay'],
    creditLimit: 2000,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'c-kumar-2',
    name: 'Vijay Kumar',
    phone: '9800000002',
    aliases: ['Vijay'],
    creditLimit: 2000,
    preferredLanguage: 'hi',
    archived: false,
    lastReminderAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

describe('Hindi Number Parser', () => {
  it('parses standard, irregular, fractional, Devanagari, and mixed Hindi numbers', () => {
    expect(parseHindiAmount('paanch sau').amount).toBe(500);
    expect(parseHindiAmount('दो सौ').amount).toBe(200);
    expect(parseHindiAmount('५००').amount).toBe(500);
    expect(parseHindiAmount('dedh sau').amount).toBe(150);
    expect(parseHindiAmount('dedh hazaar').amount).toBe(1500);
    expect(parseHindiAmount('dhai sau').amount).toBe(250);
    expect(parseHindiAmount('dhai hazaar').amount).toBe(2500);
    expect(parseHindiAmount('saadhe teen sau').amount).toBe(350);
    expect(parseHindiAmount('साढ़े चार हज़ार').amount).toBe(4500);
    expect(parseHindiAmount('paune do sau').amount).toBe(175);
    expect(parseHindiAmount('paune sau').amount).toBe(75);
    expect(parseHindiAmount('sava sau').amount).toBe(125);
    expect(parseHindiAmount('unnees sau').amount).toBe(1900);
    expect(parseHindiAmount('pachaas rupaye').amount).toBe(50);
    expect(parseHindiAmount('ikyaavan').amount).toBe(51);
    expect(parseHindiAmount('2 hazaar paanch sau').amount).toBe(2500);
    expect(parseHindiAmount('ek lakh pachaas hazaar').amount).toBe(150000);
    expect(parseHindiAmount('1.5 lakh').amount).toBe(150000);
    expect(parseHindiAmount('5k').amount).toBe(5000);
  });
});

describe('Customer Matcher & Honorific Stripping', () => {
  it('strips honorifics while preserving matching accuracy', () => {
    expect(normalizeNameForMatching('Sharma ji')).toBe('sharma');
    expect(normalizeNameForMatching('Verma bhaiya')).toBe('verma');
    expect(normalizeNameForMatching('Meena didi')).toBe('meena');
    expect(normalizeNameForMatching('गुप्ता जी')).toBe('gupta');
    expect(normalizeNameForMatching('शर्मा साहब')).toBe('sharma');
  });

  it('matches Devanagari, phonetic variants, and flags ambiguity', () => {
    expect(matchCustomerByName('शर्मा जी', TEST_CUSTOMERS).bestMatch?.id).toBe('c-sharma');
    expect(matchCustomerByName('Sarma', TEST_CUSTOMERS).bestMatch?.id).toBe('c-sharma');
    const ambig = matchCustomerByName('Kumar', TEST_CUSTOMERS);
    expect(ambig.status).toBe('ambiguous');
    expect(ambig.candidates.length).toBeGreaterThanOrEqual(2);
    expect(matchCustomerByName('Bhattacharya', TEST_CUSTOMERS).status).toBe('not_found');
  });
});

describe('Voice NLP Pipeline — 28 Golden Phrase Tests', () => {
  const goldenCases: Array<{
    phrase: string;
    intent: string;
    customerId?: string;
    matchStatus?: 'matched' | 'ambiguous' | 'not_found';
    amount?: number | null;
    mode?: string;
    istDayKey?: string;
    promiseDate?: string | null;
    requiresExtraConfirm?: boolean;
  }> = [
    {
      phrase: 'Sharma ji ko paanch sau udhaar likho',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 500,
    },
    {
      phrase: 'गुप्ता जी से दो सौ रुपये आए',
      intent: 'add_payment',
      customerId: 'c-gupta',
      amount: 200,
    },
    {
      phrase: 'Verma bhaiya ko dedh hazaar udhaar likho',
      intent: 'add_credit',
      customerId: 'c-verma',
      amount: 1500,
    },
    {
      phrase: 'Meena didi ne 300 UPI se diya',
      intent: 'add_payment',
      customerId: 'c-patel',
      amount: 300,
      mode: 'upi',
    },
    {
      phrase: 'शर्मा जी को ५०० उधार लिखो',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 500,
    },
    {
      phrase: 'Gupta ji ne 450 cash jama kiya',
      intent: 'add_payment',
      customerId: 'c-gupta',
      amount: 450,
      mode: 'cash',
    },
    {
      phrase: 'Ramesh ko dhai sau rupaye udhaar atta chawal',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 250,
    },
    {
      phrase: 'Verma ji ko saadhe teen sau udhaar',
      intent: 'add_credit',
      customerId: 'c-verma',
      amount: 350,
    },
    {
      phrase: 'Meena aunty ko paune do sau udhaar',
      intent: 'add_credit',
      customerId: 'c-patel',
      amount: 175,
    },
    {
      phrase: 'Sharma sahab se 2 hazaar paanch sau rupaye mile',
      intent: 'add_payment',
      customerId: 'c-sharma',
      amount: 2500,
    },
    {
      phrase: 'Gupta ji ko ikyaavan rupaye udhaar',
      intent: 'add_credit',
      customerId: 'c-gupta',
      amount: 51,
    },
    {
      phrase: 'Anil bhaiya ko unnees sau udhaar',
      intent: 'add_credit',
      customerId: 'c-verma',
      amount: 1900,
    },
    {
      phrase: 'Sunita ji se pachaas rupaye GPay se aaye',
      intent: 'add_payment',
      customerId: 'c-gupta',
      amount: 50,
      mode: 'upi',
    },
    {
      phrase: 'kal Sharma ji ko 400 udhaar diya tha',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 400,
      istDayKey: '2026-06-14',
    },
    {
      phrase: 'parso Gupta ji se 600 aaye the',
      intent: 'add_payment',
      customerId: 'c-gupta',
      amount: 600,
      istDayKey: '2026-06-13',
    },
    {
      phrase: 'pichhle hafte Verma ji ko 800 udhaar',
      intent: 'add_credit',
      customerId: 'c-verma',
      amount: 800,
      istDayKey: '2026-06-08',
    },
    {
      phrase: 'Sharma ji ko 1000 udhaar kal dene ka wada',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 1000,
      promiseDate: '2026-06-16',
    },
    {
      phrase: 'Verma ji ko 55000 udhaar likho',
      intent: 'add_credit',
      customerId: 'c-verma',
      amount: 55000,
      requiresExtraConfirm: true,
    },
    {
      phrase: 'Sharma ji ko ek lakh udhaar likho',
      intent: 'add_credit',
      customerId: 'c-sharma',
      amount: 100000,
      requiresExtraConfirm: true,
    },
    {
      phrase: 'Kumar ji ko 500 udhaar',
      intent: 'add_credit',
      matchStatus: 'ambiguous',
      amount: 500,
    },
    {
      phrase: 'Chauhan ji ko 700 udhaar likho',
      intent: 'add_credit',
      matchStatus: 'not_found',
      amount: 700,
    },
    {
      phrase: 'Sharma ji ka hisab kitna hai batao',
      intent: 'check_balance',
      customerId: 'c-sharma',
    },
    {
      phrase: 'गुप्ता जी का बैलेंस बताओ',
      intent: 'check_balance',
      customerId: 'c-gupta',
    },
    {
      phrase: 'aaj ka hisab batao',
      intent: 'daily_summary',
    },
    {
      phrase: 'today summary bataiye',
      intent: 'daily_summary',
    },
    {
      phrase: 'Sharma ji ka purana hisab dikhao',
      intent: 'transaction_history',
      customerId: 'c-sharma',
    },
    {
      phrase: 'baki kiska hai overdue list dikhao',
      intent: 'list_overdue',
    },
    {
      phrase: 'Meena didi ko साढ़े तीन सौ उधार',
      intent: 'add_credit',
      customerId: 'c-patel',
      amount: 350,
    },
  ];

  it.each(goldenCases)('parses "$phrase" accurately', (tc) => {
    const out = runVoicePipeline(tc.phrase, TEST_CUSTOMERS, { now: FIXED_NOW });
    expect(out.items.length).toBeGreaterThanOrEqual(1);
    const item = out.items[0];
    expect(item.intent).toBe(tc.intent);
    if (tc.customerId) expect(item.match.bestMatch?.id).toBe(tc.customerId);
    if (tc.matchStatus) expect(item.match.status).toBe(tc.matchStatus);
    if (tc.amount !== undefined) expect(item.amount).toBe(tc.amount);
    if (tc.mode) expect(item.mode).toBe(tc.mode);
    if (tc.istDayKey) expect(getISTCalendarDayKey(new Date(item.timestampIso))).toBe(tc.istDayKey);
    if (tc.promiseDate !== undefined) expect(item.promiseDate).toBe(tc.promiseDate);
    if (tc.requiresExtraConfirm !== undefined) {
      expect(item.requiresExtraConfirm).toBe(tc.requiresExtraConfirm);
    }
  });

  it('splits multi-entry commands sequentially without dropping unconfirmed items', () => {
    const out = runVoicePipeline(
      'Sharma ji ko 500 udhaar aur Gupta ji se 200 jama',
      TEST_CUSTOMERS,
      { now: FIXED_NOW },
    );
    expect(out.items).toHaveLength(2);
    expect(out.items[0].intent).toBe('add_credit');
    expect(out.items[0].match.bestMatch?.id).toBe('c-sharma');
    expect(out.items[0].amount).toBe(500);
    expect(out.items[1].intent).toBe('add_payment');
    expect(out.items[1].match.bestMatch?.id).toBe('c-gupta');
    expect(out.items[1].amount).toBe(200);
  });

  it('flags low confidence transcripts', () => {
    const out = runVoicePipeline('Sharma ji ko 500 udhaar', TEST_CUSTOMERS, {
      now: FIXED_NOW,
      confidence: 0.35,
    });
    expect(out.lowConfidence).toBe(true);
    expect(out.items[0].warnings.length).toBeGreaterThan(0);
  });

  it('parses multilingual daily, yesterday, overdue, and all-stores voice report queries', () => {
    const q1 = runVoicePipeline('Aaj ki report batao', TEST_CUSTOMERS, { now: FIXED_NOW }).items[0];
    expect(q1.intent).toBe('daily_summary');
    expect(q1.reportDayOffset).toBe(0);

    const q2 = runVoicePipeline('aaj kitne udhaar diye', TEST_CUSTOMERS, { now: FIXED_NOW }).items[0];
    expect(q2.intent).toBe('daily_summary');
    expect(q2.reportDayOffset).toBe(0);

    const q3 = runVoicePipeline('Kal ka hisaab', TEST_CUSTOMERS, { now: FIXED_NOW }).items[0];
    expect(q3.intent).toBe('daily_summary');
    expect(q3.reportDayOffset).toBe(-1);

    const q4 = runVoicePipeline("today's report", TEST_CUSTOMERS, { now: FIXED_NOW }).items[0];
    expect(q4.intent).toBe('daily_summary');

    const q5 = runVoicePipeline('who owes me money', TEST_CUSTOMERS, { now: FIXED_NOW }).items[0];
    expect(q5.intent).toBe('list_overdue');

    const q6 = runVoicePipeline('all stores aaj ki report batao', TEST_CUSTOMERS, { now: FIXED_NOW })
      .items[0];
    expect(q6.intent).toBe('daily_summary');
    expect(q6.allStoresScope).toBe(true);
  });

  it('strips BiDi/zero-width control characters and enforces 1000-char transcript length cap', () => {
    const poisoned = 'Sharma\u200B ji \u202Eko 500\u0007 udhaar likho';
    const out = runVoicePipeline(poisoned, TEST_CUSTOMERS, { now: FIXED_NOW });
    expect(out.normalizedTranscript).not.toMatch(/[\u200B\u202E\u0007]/);
    expect(out.items[0].intent).toBe('add_credit');
    expect(out.items[0].match.bestMatch?.id).toBe('c-sharma');
    expect(out.items[0].amount).toBe(500);

    const longInput = 'Sharma ji ko 500 udhaar '.repeat(80);
    const capped = runVoicePipeline(longInput, TEST_CUSTOMERS, { now: FIXED_NOW });
    expect(capped.normalizedTranscript.length).toBeLessThanOrEqual(1000);
  });
});

