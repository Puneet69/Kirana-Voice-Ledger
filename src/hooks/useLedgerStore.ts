import { useCallback, useEffect, useState } from 'react';
import { reverseTransaction, undoLatestActiveTransaction } from '../services/ledgerEngine';
import {
  createSeedData,
  exportBackupJson,
  getDefaultSettings,
  hashPin,
  loadLedgerState,
  parseAndValidateBackupJson,
  resetLedgerToEmpty,
  saveCustomers,
  saveSettings,
  saveTransactions,
} from '../services/storage';
import type {
  AppSettings,
  Customer,
  LanguageCode,
  PaymentMode,
  Transaction,
  TransactionType,
} from '../types/ledger';

export interface AddCustomerInput {
  name: string;
  phone: string;
  aliases: string[];
  creditLimit: number;
  preferredLanguage: LanguageCode;
}

export interface AddTransactionInput {
  customerId: string;
  type: TransactionType;
  amount: number;
  timestamp?: string;
  mode: PaymentMode;
  description: string;
  promiseDate?: string | null;
}

export function useLedgerStore() {
  const [initialState] = useState(() => loadLedgerState());
  const [customers, setCustomers] = useState<Customer[]>(initialState.customers);
  const [transactions, setTransactions] = useState<Transaction[]>(initialState.transactions);
  const [settings, setSettings] = useState<AppSettings>(initialState.settings);
  const [corruptionRecovered, setCorruptionRecovered] = useState<boolean>(
    initialState.corruptionRecovered,
  );
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => !initialState.settings.pinHash);

  useEffect(() => {
    saveCustomers(customers);
  }, [customers]);

  useEffect(() => {
    saveTransactions(transactions);
  }, [transactions]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const addCustomer = useCallback((input: AddCustomerInput): Customer => {
    const newCust: Customer = {
      id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      phone: input.phone.trim(),
      aliases: input.aliases.map((a) => a.trim()).filter(Boolean),
      creditLimit: Math.max(0, input.creditLimit),
      preferredLanguage: input.preferredLanguage,
      archived: false,
      lastReminderAt: null,
      createdAt: new Date().toISOString(),
    };
    setCustomers((prev) => [newCust, ...prev]);
    return newCust;
  }, []);

  const updateCustomer = useCallback((id: string, patch: Partial<AddCustomerInput>) => {
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
              ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
              ...(patch.aliases !== undefined
                ? { aliases: patch.aliases.map((a) => a.trim()).filter(Boolean) }
                : {}),
              ...(patch.creditLimit !== undefined
                ? { creditLimit: Math.max(0, patch.creditLimit) }
                : {}),
              ...(patch.preferredLanguage !== undefined
                ? { preferredLanguage: patch.preferredLanguage }
                : {}),
            }
          : c,
      ),
    );
  }, []);

  const archiveOrDeleteCustomer = useCallback(
    (
      id: string,
      balance: number,
      txCount: number,
    ): { action: 'deleted' | 'archived' | 'blocked'; message: string } => {
      if (Math.abs(balance) < 0.01 && txCount === 0) {
        setCustomers((prev) => prev.filter((c) => c.id !== id));
        return { action: 'deleted', message: 'Customer permanently deleted (zero balance & no history).' };
      }
      setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, archived: !c.archived } : c)));
      return {
        action: 'archived',
        message: 'Customer archived to preserve immutable ledger history.',
      };
    },
    [],
  );

  const markReminderOpened = useCallback((customerId: string) => {
    const nowIso = new Date().toISOString();
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? { ...c, lastReminderAt: nowIso } : c)),
    );
  }, []);

  const addTransaction = useCallback((input: AddTransactionInput): Transaction => {
    const nowIso = new Date().toISOString();
    const tx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      customerId: input.customerId,
      type: input.type,
      amount: Math.round(input.amount * 100) / 100,
      timestamp: input.timestamp ?? nowIso,
      createdAt: nowIso,
      mode: input.mode,
      description: input.description.trim(),
      promiseDate: input.promiseDate ?? null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    };
    setTransactions((prev) => [tx, ...prev]);
    return tx;
  }, []);

  const reverseTx = useCallback((txId: string, reason: string) => {
    let resultError: string | undefined;
    setTransactions((prev) => {
      const res = reverseTransaction(prev, txId, reason || 'Manual reversal');
      resultError = res.error;
      return res.updated;
    });
    return { error: resultError };
  }, []);

  const undoLatest = useCallback((): { undone: Transaction | null; error?: string } => {
    let undone: Transaction | null = null;
    let error: string | undefined;
    setTransactions((prev) => {
      const res = undoLatestActiveTransaction(prev);
      undone = res.reversedTarget;
      error = res.error;
      return res.updated;
    });
    return { undone, error };
  }, []);

  const getBackupJson = useCallback(() => {
    const nowIso = new Date().toISOString();
    setSettings((prev) => ({ ...prev, lastBackupAt: nowIso }));
    return exportBackupJson(customers, transactions, { ...settings, lastBackupAt: nowIso });
  }, [customers, transactions, settings]);

  const restoreFromBackupJson = useCallback((jsonText: string) => {
    const res = parseAndValidateBackupJson(jsonText);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'Invalid backup.' };
    }
    setCustomers(res.data.customers);
    setTransactions(res.data.transactions);
    if (res.data.settings) {
      setSettings(res.data.settings);
    }
    return { ok: true, count: res.data.customers.length };
  }, []);

  const resetToEmpty = useCallback(() => {
    resetLedgerToEmpty();
    setCustomers([]);
    setTransactions([]);
  }, []);

  const loadDemoSeed = useCallback(() => {
    const seeded = createSeedData();
    setCustomers(seeded.customers);
    setTransactions(seeded.transactions);
    setSettings((prev) => ({ ...getDefaultSettings(), language: prev.language }));
  }, []);

  const setPinLock = useCallback(async (pin: string | null) => {
    if (!pin) {
      setSettings((prev) => ({ ...prev, pinHash: null, pinSalt: null }));
      setIsUnlocked(true);
      return;
    }
    const salt = Math.random().toString(36).slice(2, 10);
    const hash = await hashPin(pin, salt);
    setSettings((prev) => ({ ...prev, pinHash: hash, pinSalt: salt }));
    setIsUnlocked(true);
  }, []);

  const verifyPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!settings.pinHash || !settings.pinSalt) {
        setIsUnlocked(true);
        return true;
      }
      const attempt = await hashPin(pin, settings.pinSalt);
      const ok = attempt === settings.pinHash;
      if (ok) setIsUnlocked(true);
      return ok;
    },
    [settings.pinHash, settings.pinSalt],
  );

  return {
    customers,
    transactions,
    settings,
    corruptionRecovered,
    dismissCorruptionNotice: () => setCorruptionRecovered(false),
    isUnlocked,
    lockApp: () => {
      if (settings.pinHash) setIsUnlocked(false);
    },
    setPinLock,
    verifyPin,
    updateSettings,
    addCustomer,
    updateCustomer,
    archiveOrDeleteCustomer,
    markReminderOpened,
    addTransaction,
    reverseTx,
    undoLatest,
    getBackupJson,
    restoreFromBackupJson,
    resetToEmpty,
    loadDemoSeed,
  };
}
