import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import {
  addStoreTransaction,
  createFirestoreId,
  createStoreCustomer,
  deleteOrArchiveStoreCustomer,
  fetchAllOwnedStoresSummary,
  fetchOlderStoreTransactions,
  generateCustomerInvite,
  restoreBackupToStore,
  reverseStoreTransaction,
  subscribeStoreCustomers,
  subscribeStoreTransactions,
  syncLinkedCustomerUidOnTransactions,
  updateStoreCustomer,
  type StoreAggregateSummary,
} from '../services/firebaseLedgerService';
import { undoLatestActiveTransaction } from '../services/ledgerEngine';
import {
  createSeedData,
  exportBackupJson,
  getDefaultSettings,
  hashPin,
  parseAndValidateBackupJson,
} from '../services/storage';
import {
  AppSettingsSchema,
  CustomerSchema,
  TransactionSchema,
  type AppSettings,
  type Customer,
  type CustomerInvite,
  type LanguageCode,
  type PaymentMode,
  type Store,
  type Transaction,
  type TransactionType,
} from '../types/ledger';
import type { AddCustomerInput, AddTransactionInput } from './useLedgerStore';

function getStoreCacheKeys(ownerId: string, storeId: string) {
  return {
    customers: `kvl_store_cache_cust_v1_${ownerId}_${storeId}`,
    transactions: `kvl_store_cache_tx_v1_${ownerId}_${storeId}`,
    settings: `kvl_store_cache_set_v1_${ownerId}`,
  };
}

function readCachedArray<T>(key: string, schema: z.ZodType<T>): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = z.array(schema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function readCachedSettings(ownerId: string, storeLang?: LanguageCode): AppSettings {
  try {
    const raw = window.localStorage.getItem(getStoreCacheKeys(ownerId, 'global').settings);
    if (!raw) {
      return { ...getDefaultSettings(), language: storeLang ?? 'en' };
    }
    const parsed = AppSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : getDefaultSettings();
  } catch {
    return getDefaultSettings();
  }
}

export function useFirestoreStoreLedger(
  ownerId: string,
  activeStore: Store | null,
  stores: Store[],
  disableLiveSubscriptions = false,
) {
  const [customers, setCustomers] = useState<Customer[]>(() =>
    activeStore
      ? readCachedArray(getStoreCacheKeys(ownerId, activeStore.id).customers, CustomerSchema)
      : [],
  );
  const [liveTransactions, setLiveTransactions] = useState<Transaction[]>(() =>
    activeStore
      ? readCachedArray(getStoreCacheKeys(ownerId, activeStore.id).transactions, TransactionSchema)
      : [],
  );
  const [olderTransactions, setOlderTransactions] = useState<Transaction[]>([]);
  const [hasMoreTransactions, setHasMoreTransactions] = useState<boolean>(false);
  const [loadingMoreTransactions, setLoadingMoreTransactions] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(() =>
    readCachedSettings(ownerId, activeStore?.defaultLanguage),
  );
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => !settings.pinHash);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [allStoresSummaries, setAllStoresSummaries] = useState<StoreAggregateSummary[]>([]);

  const transactions = useMemo(() => {
    if (olderTransactions.length === 0) return liveTransactions;
    const seen = new Set(liveTransactions.map((t) => t.id));
    return [...liveTransactions, ...olderTransactions.filter((t) => !seen.has(t.id))];
  }, [liveTransactions, olderTransactions]);

  // Load cached data immediately when switching stores, then attach live Firestore listeners
  useEffect(() => {
    if (!activeStore || !ownerId) {
      setCustomers([]);
      setLiveTransactions([]);
      setOlderTransactions([]);
      setHasMoreTransactions(false);
      return;
    }

    const keys = getStoreCacheKeys(ownerId, activeStore.id);
    setCustomers(readCachedArray(keys.customers, CustomerSchema));
    setLiveTransactions(readCachedArray(keys.transactions, TransactionSchema));
    setOlderTransactions([]);
    setHasMoreTransactions(false);
    setSettings((prev) => ({
      ...prev,
      shopName: activeStore.name,
    }));

    if (disableLiveSubscriptions) return;

    const unsubCust = subscribeStoreCustomers(
      activeStore.id,
      ownerId,
      (liveCustomers) => {
        setCustomers(liveCustomers);
        setSyncError(null);
        try {
          window.localStorage.setItem(keys.customers, JSON.stringify(liveCustomers));
        } catch {
          // ignore quota error
        }
      },
      (err) => setSyncError(err.message),
    );

    const unsubTx = subscribeStoreTransactions(
      activeStore.id,
      ownerId,
      (liveTxs, hasMore) => {
        setLiveTransactions(liveTxs);
        setHasMoreTransactions(Boolean(hasMore));
        setSyncError(null);
        try {
          window.localStorage.setItem(keys.transactions, JSON.stringify(liveTxs));
        } catch {
          // ignore quota error
        }
      },
      (err) => setSyncError(err.message),
    );

    return () => {
      unsubCust();
      unsubTx();
    };
  }, [ownerId, activeStore?.id, activeStore?.name, disableLiveSubscriptions]);

  // Backfill linkedCustomerUid onto historical transactions when a customer links via invite code
  useEffect(() => {
    if (disableLiveSubscriptions || !activeStore || customers.length === 0 || liveTransactions.length === 0) return;
    const needsBackfill = liveTransactions.some((tx) => {
      const cust = customers.find((c) => c.id === tx.customerId);
      return cust?.linkedUserId && tx.linkedCustomerUid !== cust.linkedUserId;
    });
    if (needsBackfill) {
      void syncLinkedCustomerUidOnTransactions(activeStore.id, customers, liveTransactions).catch(
        () => undefined,
      );
    }
  }, [disableLiveSubscriptions, activeStore?.id, customers, liveTransactions]);

  const loadMoreTransactions = useCallback(async () => {
    if (disableLiveSubscriptions || !activeStore || !ownerId || loadingMoreTransactions) return;
    const allLoaded = transactions;
    const oldest = allLoaded[allLoaded.length - 1];
    if (!oldest) return;
    setLoadingMoreTransactions(true);
    try {
      const res = await fetchOlderStoreTransactions({
        storeId: activeStore.id,
        ownerId,
        beforeTimestamp: oldest.timestamp,
      });
      setOlderTransactions((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...res.transactions.filter((t) => !seen.has(t.id))];
      });
      setHasMoreTransactions(res.hasMore);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load older transactions.');
    } finally {
      setLoadingMoreTransactions(false);
    }
  }, [disableLiveSubscriptions, activeStore, ownerId, loadingMoreTransactions, transactions]);

  const refreshAllStoresSummary = useCallback(async () => {
    if (disableLiveSubscriptions || !ownerId || stores.length === 0) return [];
    const list = await fetchAllOwnedStoresSummary(ownerId, stores);
    setAllStoresSummaries(list);
    return list;
  }, [disableLiveSubscriptions, ownerId, stores]);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        try {
          window.localStorage.setItem(
            getStoreCacheKeys(ownerId, 'global').settings,
            JSON.stringify(next),
          );
        } catch {
          // ignore
        }
        return next;
      });
    },
    [ownerId],
  );

  const addCustomer = useCallback(
    (input: AddCustomerInput): Customer => {
      if (!activeStore) {
        throw new Error('Select or create a store first.');
      }
      const customerId = createFirestoreId('cust');
      const optimistic: Customer = {
        id: customerId,
        storeId: activeStore.id,
        ownerId,
        storeName: activeStore.name,
        name: input.name.trim(),
        phone: input.phone.trim(),
        aliases: input.aliases.map((a) => a.trim()).filter(Boolean),
        creditLimit: Math.max(0, input.creditLimit),
        preferredLanguage: input.preferredLanguage,
        archived: false,
        lastReminderAt: null,
        linkedUserId: null,
        inviteCode: null,
        consentAccepted: false,
        consentAt: null,
        cachedBalance: 0,
        cachedTotalCredit: 0,
        cachedTotalPayment: 0,
        createdAt: new Date().toISOString(),
      };
      setCustomers((prev) => [optimistic, ...prev]);

      void createStoreCustomer({
        id: customerId,
        storeId: activeStore.id,
        storeName: activeStore.name,
        ownerId,
        name: input.name,
        phone: input.phone,
        aliases: input.aliases,
        creditLimit: input.creditLimit,
        preferredLanguage: input.preferredLanguage,
      }).catch((err) => {
        setCustomers((prev) => prev.filter((c) => c.id !== customerId));
        setSyncError(err instanceof Error ? err.message : 'Failed to save customer.');
      });

      return optimistic;
    },
    [activeStore, ownerId],
  );

  const updateCustomer = useCallback(
    (id: string, patch: Partial<AddCustomerInput>) => {
      if (!activeStore) return;
      const previous = customers.find((c) => c.id === id);
      setCustomers((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      );
      void updateStoreCustomer(activeStore.id, id, patch).catch((err) => {
        if (previous) {
          setCustomers((prev) => prev.map((c) => (c.id === id ? previous : c)));
        }
        setSyncError(err instanceof Error ? err.message : 'Failed to update customer.');
      });
    },
    [activeStore, customers],
  );

  const archiveOrDeleteCustomer = useCallback(
    (
      id: string,
      balance: number,
      txCount: number,
    ): { action: 'deleted' | 'archived' | 'blocked'; message: string } => {
      if (!activeStore) return { action: 'blocked', message: 'No active store.' };
      const target = customers.find((c) => c.id === id);
      if (!target) return { action: 'blocked', message: 'Customer not found.' };

      const prevSnapshot = customers;
      const willDelete = Math.abs(balance) < 0.01 && txCount === 0;
      if (willDelete) {
        setCustomers((prev) => prev.filter((c) => c.id !== id));
      } else {
        setCustomers((prev) => prev.map((c) => (c.id === id ? { ...c, archived: !c.archived } : c)));
      }

      void deleteOrArchiveStoreCustomer(activeStore.id, target, balance, txCount).catch((err) => {
        setCustomers(prevSnapshot);
        setSyncError(err instanceof Error ? err.message : 'Failed to update customer.');
      });

      return willDelete
        ? { action: 'deleted', message: 'Customer permanently deleted (zero balance & no history).' }
        : {
            action: 'archived',
            message: 'Customer archived to preserve immutable ledger history.',
          };
    },
    [activeStore, customers],
  );

  const markReminderOpened = useCallback(
    (customerId: string) => {
      if (!activeStore) return;
      const nowIso = new Date().toISOString();
      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? { ...c, lastReminderAt: nowIso } : c)),
      );
      void updateStoreCustomer(activeStore.id, customerId, { lastReminderAt: nowIso }).catch(
        () => undefined,
      );
    },
    [activeStore],
  );

  const addTransaction = useCallback(
    (input: AddTransactionInput): Transaction => {
      if (!activeStore) throw new Error('No active store.');
      const cust = customers.find((c) => c.id === input.customerId);
      if (!cust) throw new Error('Customer not found.');
      if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 10_000_000) {
        throw new Error('Transaction amount must be between ₹0.01 and ₹1,00,00,000.');
      }

      const nowIso = new Date().toISOString();
      const optimisticTx: Transaction = {
        id: createFirestoreId('tx'),
        storeId: activeStore.id,
        ownerId,
        customerId: cust.id,
        linkedCustomerUid: cust.linkedUserId ?? null,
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
      setLiveTransactions((prev) => [optimisticTx, ...prev]);

      void addStoreTransaction({
        storeId: activeStore.id,
        ownerId,
        customer: cust,
        allStoreTransactions: transactions,
        type: input.type,
        amount: input.amount,
        timestamp: input.timestamp,
        mode: input.mode,
        description: input.description,
        promiseDate: input.promiseDate,
      }).catch((err) => {
        setLiveTransactions((prev) => prev.filter((t) => t.id !== optimisticTx.id));
        setSyncError(err instanceof Error ? err.message : 'Failed to record transaction.');
      });

      return optimisticTx;
    },
    [activeStore, customers, ownerId, transactions],
  );

  const reverseTx = useCallback(
    (txId: string, reason: string) => {
      if (!activeStore) return { error: 'No active store.' };
      const targetTx = transactions.find((t) => t.id === txId);
      if (!targetTx) return { error: 'Transaction not found.' };
      const customer = customers.find((c) => c.id === targetTx.customerId);

      void reverseStoreTransaction({
        storeId: activeStore.id,
        ownerId,
        targetTx,
        customer,
        allStoreTransactions: transactions,
        reason: reason || 'Manual reversal',
      }).catch((err) =>
        setSyncError(err instanceof Error ? err.message : 'Failed to reverse transaction.'),
      );

      return { error: undefined };
    },
    [activeStore, customers, ownerId, transactions],
  );

  const undoLatest = useCallback((): { undone: Transaction | null; error?: string } => {
    if (!activeStore) return { undone: null, error: 'No active store.' };
    const preview = undoLatestActiveTransaction(transactions);
    if (!preview.reversedTarget) {
      return { undone: null, error: preview.error };
    }
    const targetTx = preview.reversedTarget;
    const customer = customers.find((c) => c.id === targetTx.customerId);

    void reverseStoreTransaction({
      storeId: activeStore.id,
      ownerId,
      targetTx,
      customer,
      allStoreTransactions: transactions,
      reason: 'Undo latest entry',
    }).catch((err) => setSyncError(err instanceof Error ? err.message : 'Failed to undo latest entry.'));

    return { undone: targetTx };
  }, [activeStore, customers, ownerId, transactions]);

  const generateInviteForCustomer = useCallback(
    async (customer: Customer): Promise<CustomerInvite> => {
      if (!activeStore) throw new Error('No active store selected.');
      return generateCustomerInvite({
        store: activeStore,
        customer,
        ownerId,
      });
    },
    [activeStore, ownerId],
  );

  const getBackupJson = useCallback(() => {
    const nowIso = new Date().toISOString();
    updateSettings({ lastBackupAt: nowIso });
    return exportBackupJson(customers, transactions, { ...settings, lastBackupAt: nowIso });
  }, [customers, transactions, settings, updateSettings]);

  const restoreFromBackupJson = useCallback(
    (jsonText: string) => {
      if (!activeStore) {
        return { ok: false, error: 'No active store selected.' };
      }
      const res = parseAndValidateBackupJson(jsonText);
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error ?? 'Invalid backup.' };
      }
      void restoreBackupToStore({
        store: activeStore,
        ownerId,
        customers: res.data.customers,
        transactions: res.data.transactions,
      }).catch((err) =>
        setSyncError(err instanceof Error ? err.message : 'Failed to restore backup to Firestore.'),
      );
      return { ok: true, count: res.data.customers.length };
    },
    [activeStore, ownerId],
  );

  const loadDemoSeed = useCallback(() => {
    if (!activeStore) return;
    const seeded = createSeedData();
    void restoreBackupToStore({
      store: activeStore,
      ownerId,
      customers: seeded.customers,
      transactions: seeded.transactions,
    }).catch((err) =>
      setSyncError(err instanceof Error ? err.message : 'Failed to load demo data.'),
    );
  }, [activeStore, ownerId]);

  const resetToEmpty = useCallback(() => {
    // Cloud ledger history is immutable; clear only local cache or archive empty customers safely
    if (!activeStore) return;
    const keys = getStoreCacheKeys(ownerId, activeStore.id);
    try {
      window.localStorage.removeItem(keys.customers);
      window.localStorage.removeItem(keys.transactions);
    } catch {
      // ignore
    }
  }, [activeStore, ownerId]);

  const setPinLock = useCallback(
    async (pin: string | null) => {
      if (!pin) {
        updateSettings({ pinHash: null, pinSalt: null });
        setIsUnlocked(true);
        return;
      }
      const saltBytes = new Uint8Array(12);
      crypto.getRandomValues(saltBytes);
      const salt = Array.from(saltBytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const hash = await hashPin(pin, salt);
      updateSettings({ pinHash: hash, pinSalt: salt });
      setIsUnlocked(true);
    },
    [updateSettings],
  );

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
    hasMoreTransactions,
    loadingMoreTransactions,
    loadMoreTransactions,
    settings,
    syncError,
    dismissSyncError: () => setSyncError(null),
    allStoresSummaries,
    refreshAllStoresSummary,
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
    generateInviteForCustomer,
    getBackupJson,
    restoreFromBackupJson,
    resetToEmpty,
    loadDemoSeed,
  };
}
