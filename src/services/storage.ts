import { z } from 'zod';
import {
  AppSettingsSchema,
  BackupDataSchema,
  CustomerSchema,
  TransactionSchema,
  type AppSettings,
  type BackupData,
  type Customer,
  type Transaction,
  type TransactionType,
} from '../types/ledger';
import { isoUtcWithISTDayOffset, istDayKeyWithOffset } from '../utils/istTime';

const STORAGE_KEYS = {
  INITIALIZED: 'kvl_initialized_v1',
  CUSTOMERS: 'kvl_customers_v1',
  TRANSACTIONS: 'kvl_transactions_v1',
  SETTINGS: 'kvl_settings_v1',
  CORRUPTED_ARCHIVE: 'kvl_corrupted_snapshot_v1',
};

export interface LedgerStateSnapshot {
  customers: Customer[];
  transactions: Transaction[];
  settings: AppSettings;
  corruptionRecovered: boolean;
}

export function createSeedData(now: Date = new Date()): {
  customers: Customer[];
  transactions: Transaction[];
} {
  const daysAgoIso = (days: number) => isoUtcWithISTDayOffset(-days, now);

  const customers: Customer[] = [
    {
      id: 'cust-sharma',
      name: 'Ramesh Sharma',
      phone: '9876543210',
      aliases: ['Sharma', 'Sharma ji', 'Ramesh ji', 'शर्मा'],
      creditLimit: 5000,
      preferredLanguage: 'hi',
      archived: false,
      lastReminderAt: null,
      createdAt: daysAgoIso(110),
    },
    {
      id: 'cust-gupta',
      name: 'Sunita Gupta',
      phone: '9820112233',
      aliases: ['Gupta', 'Gupta ji', 'Sunita', 'गुप्ता'],
      creditLimit: 3000,
      preferredLanguage: 'hi',
      archived: false,
      lastReminderAt: daysAgoIso(5),
      createdAt: daysAgoIso(95),
    },
    {
      id: 'cust-verma',
      name: 'Anil Verma',
      phone: '9911223344',
      aliases: ['Verma', 'Verma bhaiya', 'Anil', 'वर्मा'],
      creditLimit: 4000,
      preferredLanguage: 'hi',
      archived: false,
      lastReminderAt: null,
      createdAt: daysAgoIso(75),
    },
    {
      id: 'cust-patel',
      name: 'Meena Patel',
      phone: '9765432109',
      aliases: ['Meena', 'Meena didi', 'Patel', 'मीना', 'पटेल'],
      creditLimit: 2500,
      preferredLanguage: 'hi',
      archived: false,
      lastReminderAt: null,
      createdAt: daysAgoIso(45),
    },
    {
      id: 'cust-yadav',
      name: 'Rajesh Yadav',
      phone: '9811998877',
      aliases: ['Yadav', 'Yadav ji', 'Rajesh', 'यादव'],
      creditLimit: 6000,
      preferredLanguage: 'hi',
      archived: false,
      lastReminderAt: daysAgoIso(1),
      createdAt: daysAgoIso(25),
    },
  ];

  const transactions: Transaction[] = [
    // Sharma: 95 days ago 2400, 40 days ago 1200, payment 1000 -> 1400 in 90+, 1200 in 31-60
    {
      id: 'tx-seed-1',
      customerId: 'cust-sharma',
      type: 'credit',
      amount: 2400,
      timestamp: daysAgoIso(95),
      createdAt: daysAgoIso(95),
      mode: 'other',
      description: 'Monthly ration — atta, dal, tel',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    {
      id: 'tx-seed-2',
      customerId: 'cust-sharma',
      type: 'payment',
      amount: 1000,
      timestamp: daysAgoIso(60),
      createdAt: daysAgoIso(60),
      mode: 'cash',
      description: 'Part cash jama',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    {
      id: 'tx-seed-3',
      customerId: 'cust-sharma',
      type: 'credit',
      amount: 1200,
      timestamp: daysAgoIso(40),
      createdAt: daysAgoIso(40),
      mode: 'other',
      description: 'Chawal 10kg, chini',
      promiseDate: istDayKeyWithOffset(1, now),
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    // Gupta: 20 days ago 850 credit, today 300 UPI payment -> 550 in 0-30
    {
      id: 'tx-seed-4',
      customerId: 'cust-gupta',
      type: 'credit',
      amount: 850,
      timestamp: daysAgoIso(20),
      createdAt: daysAgoIso(20),
      mode: 'other',
      description: 'Masale, chai patti, sabun',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    {
      id: 'tx-seed-5',
      customerId: 'cust-gupta',
      type: 'payment',
      amount: 300,
      timestamp: daysAgoIso(0),
      createdAt: daysAgoIso(0),
      mode: 'upi',
      description: 'UPI se jama',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    // Verma: 68 days ago 3200 credit -> overdue 61-90
    {
      id: 'tx-seed-6',
      customerId: 'cust-verma',
      type: 'credit',
      amount: 3200,
      timestamp: daysAgoIso(68),
      createdAt: daysAgoIso(68),
      mode: 'other',
      description: 'Dry fruits, ghee 2L',
      promiseDate: istDayKeyWithOffset(-3, now),
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    // Patel: 12 days ago 600 credit, 2 days ago 800 UPI -> Advance -200
    {
      id: 'tx-seed-7',
      customerId: 'cust-patel',
      type: 'credit',
      amount: 600,
      timestamp: daysAgoIso(12),
      createdAt: daysAgoIso(12),
      mode: 'other',
      description: 'Doodh, bread, biscuit',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    {
      id: 'tx-seed-8',
      customerId: 'cust-patel',
      type: 'payment',
      amount: 800,
      timestamp: daysAgoIso(2),
      createdAt: daysAgoIso(2),
      mode: 'upi',
      description: 'Advance UPI jama',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
    // Yadav: today 450 credit
    {
      id: 'tx-seed-9',
      customerId: 'cust-yadav',
      type: 'credit',
      amount: 450,
      timestamp: daysAgoIso(0),
      createdAt: daysAgoIso(0),
      mode: 'other',
      description: 'Sarso tel 2L, namak',
      promiseDate: istDayKeyWithOffset(2, now),
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    },
  ];

  return { customers, transactions };
}

export function getDefaultSettings(): AppSettings {
  return AppSettingsSchema.parse({});
}

export function loadLedgerState(storage: Storage = window.localStorage): LedgerStateSnapshot {
  const defaultSettings = getDefaultSettings();

  try {
    const initialized = storage.getItem(STORAGE_KEYS.INITIALIZED);

    if (!initialized) {
      const seeded = createSeedData();
      storage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      storage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(seeded.customers));
      storage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(seeded.transactions));
      storage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(defaultSettings));
      return {
        customers: seeded.customers,
        transactions: seeded.transactions,
        settings: defaultSettings,
        corruptionRecovered: false,
      };
    }

    const rawCustomers = storage.getItem(STORAGE_KEYS.CUSTOMERS);
    const rawTransactions = storage.getItem(STORAGE_KEYS.TRANSACTIONS);
    const rawSettings = storage.getItem(STORAGE_KEYS.SETTINGS);

    const parsedCustomers = z.array(CustomerSchema).safeParse(rawCustomers ? JSON.parse(rawCustomers) : []);
    const parsedTransactions = z.array(TransactionSchema).safeParse(rawTransactions ? JSON.parse(rawTransactions) : []);
    const parsedSettings = AppSettingsSchema.safeParse(rawSettings ? JSON.parse(rawSettings) : {});

    if (!parsedCustomers.success || !parsedTransactions.success) {
      // Preserve corrupted raw payload before resetting cleanly
      storage.setItem(
        STORAGE_KEYS.CORRUPTED_ARCHIVE,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          rawCustomers,
          rawTransactions,
        }),
      );
      storage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify([]));
      storage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify([]));
      return {
        customers: [],
        transactions: [],
        settings: parsedSettings.success ? parsedSettings.data : defaultSettings,
        corruptionRecovered: true,
      };
    }

    return {
      customers: parsedCustomers.data,
      transactions: parsedTransactions.data,
      settings: parsedSettings.success ? parsedSettings.data : defaultSettings,
      corruptionRecovered: false,
    };
  } catch {
    try {
      storage.setItem(
        STORAGE_KEYS.CORRUPTED_ARCHIVE,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          rawCustomers: storage.getItem(STORAGE_KEYS.CUSTOMERS),
          rawTransactions: storage.getItem(STORAGE_KEYS.TRANSACTIONS),
        }),
      );
      storage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      storage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify([]));
      storage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify([]));
    } catch {
      // Ignore quota errors
    }
    return {
      customers: [],
      transactions: [],
      settings: defaultSettings,
      corruptionRecovered: true,
    };
  }
}

export function saveCustomers(customers: Customer[], storage: Storage = window.localStorage): void {
  storage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
  storage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
}

export function saveTransactions(transactions: Transaction[], storage: Storage = window.localStorage): void {
  storage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
  storage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions));
}

export function saveSettings(settings: AppSettings, storage: Storage = window.localStorage): void {
  storage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

/**
 * Resets ledger to a true empty state (does NOT re-seed demo data on next reload).
 */
export function resetLedgerToEmpty(storage: Storage = window.localStorage): void {
  storage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
  storage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify([]));
  storage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify([]));
}

export function exportBackupJson(
  customers: Customer[],
  transactions: Transaction[],
  settings: AppSettings,
): string {
  const payload: BackupData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    customers,
    transactions,
    settings,
  };
  return JSON.stringify(payload, null, 2);
}

export const MAX_BACKUP_JSON_BYTES = 5 * 1024 * 1024;

export function parseAndValidateBackupJson(jsonText: string): {
  ok: boolean;
  data?: BackupData;
  error?: string;
} {
  if (jsonText.length > MAX_BACKUP_JSON_BYTES) {
    return {
      ok: false,
      error: 'Backup file exceeds the 5 MB safety limit.',
    };
  }
  try {
    const raw = JSON.parse(jsonText);
    const parsed = BackupDataSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: 'Backup file format is invalid or missing required ledger fields.',
      };
    }
    // Referential integrity check: every transaction customerId must exist in customers
    const ids = new Set(parsed.data.customers.map((c) => c.id));
    const orphanCount = parsed.data.transactions.filter((t) => !ids.has(t.customerId)).length;
    if (orphanCount > 0) {
      return {
        ok: false,
        error: `Backup contains ${orphanCount} transaction(s) referencing missing customers.`,
      };
    }
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, error: 'Invalid JSON file.' };
  }
}

/**
 * Duplicate / debounce guard: detects identical customerId + type + amount within windowMs (default 15s).
 */
export function findRecentDuplicateTransaction(
  transactions: Transaction[],
  customerId: string,
  type: TransactionType,
  amount: number,
  now: Date = new Date(),
  windowMs = 15000,
): Transaction | null {
  for (const tx of transactions) {
    if (tx.status !== 'active' || tx.isReversal) continue;
    if (tx.customerId !== customerId || tx.type !== type) continue;
    if (Math.abs(tx.amount - amount) > 0.01) continue;
    const ageMs = Math.abs(now.getTime() - new Date(tx.createdAt).getTime());
    if (ageMs <= windowMs) {
      return tx;
    }
  }
  return null;
}

export function isBackupDue(lastBackupAt: string | null, txCount: number, now: Date = new Date()): boolean {
  if (txCount < 3) return false;
  if (!lastBackupAt) return true;
  const last = new Date(lastBackupAt);
  if (Number.isNaN(last.getTime())) return true;
  return now.getTime() - last.getTime() > 7 * 86400000;
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
