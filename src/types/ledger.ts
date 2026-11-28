import { z } from 'zod';

export type LanguageCode = 'hi' | 'en' | 'mr' | 'gu' | 'ta';

export type PaymentMode = 'cash' | 'upi' | 'other';
export type TransactionType = 'credit' | 'payment';
export type TransactionStatus = 'active' | 'reversed';

export const LanguageCodeSchema = z.enum(['hi', 'en', 'mr', 'gu', 'ta']);
export const PaymentModeSchema = z.enum(['cash', 'upi', 'other']);
export const TransactionTypeSchema = z.enum(['credit', 'payment']);
export const TransactionStatusSchema = z.enum(['active', 'reversed']);

export const CustomerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  phone: z.string().max(20).default(''),
  aliases: z.array(z.string()).default([]),
  creditLimit: z.number().nonnegative().default(5000),
  preferredLanguage: LanguageCodeSchema.default('hi'),
  archived: z.boolean().default(false),
  lastReminderAt: z.string().nullable().default(null),
  createdAt: z.string().min(1),
});

export type Customer = z.infer<typeof CustomerSchema>;

export const TransactionSchema = z.object({
  id: z.string().min(1),
  customerId: z.string().min(1),
  type: TransactionTypeSchema,
  amount: z.number().positive(),
  timestamp: z.string().min(1), // ISO UTC
  createdAt: z.string().min(1), // ISO UTC
  mode: PaymentModeSchema.default('other'),
  description: z.string().max(240).default(''),
  promiseDate: z.string().nullable().default(null), // YYYY-MM-DD IST or ISO UTC
  status: TransactionStatusSchema.default('active'),
  isReversal: z.boolean().default(false),
  reversalOf: z.string().nullable().default(null),
  reversalReason: z.string().max(240).nullable().default(null),
});

export type Transaction = z.infer<typeof TransactionSchema>;

export const AppSettingsSchema = z.object({
  language: LanguageCodeSchema.default('hi'),
  micMode: z.enum(['tap', 'hold']).default('tap'),
  enableLlmFallback: z.boolean().default(false),
  ttsEnabled: z.boolean().default(true),
  shopName: z.string().max(80).default('Apni Kirana Dukaan'),
  lastBackupAt: z.string().nullable().default(null),
  pinHash: z.string().nullable().default(null),
  pinSalt: z.string().nullable().default(null),
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const BackupDataSchema = z.object({
  version: z.number().int().positive(),
  exportedAt: z.string().min(1),
  customers: z.array(CustomerSchema),
  transactions: z.array(TransactionSchema),
  settings: AppSettingsSchema.optional(),
});

export type BackupData = z.infer<typeof BackupDataSchema>;

export type VoiceIntent =
  | 'add_credit'
  | 'add_payment'
  | 'check_balance'
  | 'daily_summary'
  | 'transaction_history'
  | 'list_overdue'
  | 'unknown';

export interface MatchCandidate {
  customer: Customer;
  score: number;
  matchedOn: string;
}

export interface CustomerMatchResult {
  status: 'matched' | 'ambiguous' | 'not_found';
  bestMatch: Customer | null;
  candidates: MatchCandidate[];
  queryName: string;
}

export interface ParsedVoiceItem {
  id: string;
  rawSegment: string;
  normalizedSegment: string;
  intent: VoiceIntent;
  amount: number | null;
  customerQuery: string;
  match: CustomerMatchResult;
  mode: PaymentMode;
  description: string;
  timestampIso: string; // ISO UTC
  promiseDate: string | null; // YYYY-MM-DD IST
  responseTextHi: string;
  responseTextEn: string;
  warnings: string[];
  requiresExtraConfirm: boolean;
  confidence: number;
  source: 'local' | 'llm';
}

export interface VoicePipelineOutput {
  rawTranscript: string;
  normalizedTranscript: string;
  items: ParsedVoiceItem[];
  lowConfidence: boolean;
  confidence: number;
}

export const LLMVoiceItemSchema = z.object({
  intent: z.enum([
    'add_credit',
    'add_payment',
    'check_balance',
    'daily_summary',
    'transaction_history',
    'list_overdue',
    'unknown',
  ]),
  customerName: z.string().default(''),
  amount: z.number().positive().nullable().default(null),
  mode: PaymentModeSchema.default('other'),
  description: z.string().default(''),
  dateOffsetDays: z.number().int().min(-365).max(365).default(0),
  promiseOffsetDays: z.number().int().min(0).max(365).nullable().default(null),
});

export const LLMParseResultSchema = z.object({
  items: z.array(LLMVoiceItemSchema).min(1),
});

export type LLMParseResult = z.infer<typeof LLMParseResultSchema>;

export interface AgeingBuckets {
  '0-30': number;
  '31-60': number;
  '61-90': number;
  '90+': number;
}

export interface CustomerMetrics {
  customer: Customer;
  balance: number; // active credits - active payments (negative = advance)
  totalCredit: number;
  totalPayment: number;
  lastTransactionAt: string | null;
  ageing: AgeingBuckets;
  overdueAmount: number; // > 30 days unpaid credit
  oldestUnpaidDays: number;
  latestPromiseDate: string | null;
  creditLimitExceeded: boolean;
  transactionCount: number;
}

export interface DashboardMetrics {
  totalOutstanding: number;
  totalAdvance: number;
  todayCredit: number;
  todayPayment: number;
  activeDebtorsCount: number;
  overdueCount: number;
  total90Plus: number;
  topOverdue: CustomerMetrics[];
  latestTransactions: Transaction[];
}

export interface PeriodicReport {
  period: 'weekly' | 'monthly';
  startDateIst: string;
  endDateIst: string;
  totalCredit: number;
  totalPayment: number;
  netChange: number;
  transactionCount: number;
  modeBreakdown: Record<PaymentMode, number>;
  topCustomers: Array<{
    customerId: string;
    name: string;
    credit: number;
    payment: number;
    currentBalance: number;
  }>;
}
