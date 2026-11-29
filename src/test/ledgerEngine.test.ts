import { describe, expect, it } from 'vitest';
import {
  computeCustomerBalance,
  computeCustomerMetrics,
  computeDashboardMetrics,
  reverseTransaction,
  undoLatestActiveTransaction,
} from '../services/ledgerEngine';
import {
  exportBackupJson,
  findRecentDuplicateTransaction,
  loadLedgerState,
  parseAndValidateBackupJson,
  resetLedgerToEmpty,
} from '../services/storage';
import type { Customer, Transaction } from '../types/ledger';
import { buildSafeCsv } from '../utils/csv';
import { isoUtcWithISTDayOffset } from '../utils/istTime';
import {
  buildWhatsAppUrl,
  validateIndianPhone,
  wasRemindedWithinDays,
} from '../utils/whatsapp';

const NOW = new Date('2026-06-15T10:00:00.000Z');

const CUSTOMER: Customer = {
  id: 'c1',
  name: 'Ramesh Sharma',
  phone: '9876543210',
  aliases: ['Sharma ji'],
  creditLimit: 2000,
  preferredLanguage: 'hi',
  archived: false,
  lastReminderAt: null,
  createdAt: isoUtcWithISTDayOffset(-120, NOW),
};

describe('Ledger Engine: FIFO Ageing, Reversals, Overpayment, Credit Limit', () => {
  it('allocates payments FIFO against oldest credits first', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        customerId: 'c1',
        type: 'credit',
        amount: 1000,
        timestamp: isoUtcWithISTDayOffset(-100, NOW),
        createdAt: isoUtcWithISTDayOffset(-100, NOW),
        mode: 'other',
        description: 'Old 100d',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
      {
        id: 't2',
        customerId: 'c1',
        type: 'credit',
        amount: 800,
        timestamp: isoUtcWithISTDayOffset(-45, NOW),
        createdAt: isoUtcWithISTDayOffset(-45, NOW),
        mode: 'other',
        description: 'Mid 45d',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
      {
        id: 't3',
        customerId: 'c1',
        type: 'credit',
        amount: 500,
        timestamp: isoUtcWithISTDayOffset(-5, NOW),
        createdAt: isoUtcWithISTDayOffset(-5, NOW),
        mode: 'other',
        description: 'Recent 5d',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
      {
        id: 'p1',
        customerId: 'c1',
        type: 'payment',
        amount: 1200,
        timestamp: isoUtcWithISTDayOffset(-2, NOW),
        createdAt: isoUtcWithISTDayOffset(-2, NOW),
        mode: 'upi',
        description: 'Part payment',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
    ];

    const metrics = computeCustomerMetrics(CUSTOMER, txs, NOW);
    // 1000 (100d) fully paid + 200 of 800 (45d) paid -> 600 in 31-60, 500 in 0-30
    expect(metrics.balance).toBe(1100);
    expect(metrics.ageing['90+']).toBe(0);
    expect(metrics.ageing['31-60']).toBe(600);
    expect(metrics.ageing['0-30']).toBe(500);
    expect(metrics.overdueAmount).toBe(600);
    expect(metrics.creditLimitExceeded).toBe(false);
  });

  it('handles overpayment as negative advance balance and excludes reversed records', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        customerId: 'c1',
        type: 'credit',
        amount: 500,
        timestamp: isoUtcWithISTDayOffset(-3, NOW),
        createdAt: isoUtcWithISTDayOffset(-3, NOW),
        mode: 'other',
        description: 'Atta',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
      {
        id: 'p1',
        customerId: 'c1',
        type: 'payment',
        amount: 700,
        timestamp: isoUtcWithISTDayOffset(-1, NOW),
        createdAt: isoUtcWithISTDayOffset(-1, NOW),
        mode: 'cash',
        description: 'Advance',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
    ];

    expect(computeCustomerBalance('c1', txs)).toBe(-200);
    const rev = reverseTransaction(txs, 'p1', 'Wrong amount', NOW);
    expect(rev.reversalRecord?.isReversal).toBe(true);
    expect(rev.reversalRecord?.reversalOf).toBe('p1');
    expect(computeCustomerBalance('c1', rev.updated)).toBe(500);

    const undo = undoLatestActiveTransaction(rev.updated, NOW);
    expect(undo.reversedTarget?.id).toBe('t1');
    expect(computeCustomerBalance('c1', undo.updated)).toBe(0);
  });

  it('flags credit limit exceeded and computes IST dashboard totals', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        customerId: 'c1',
        type: 'credit',
        amount: 2500,
        timestamp: NOW.toISOString(),
        createdAt: NOW.toISOString(),
        mode: 'other',
        description: 'Big order',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
    ];
    const m = computeCustomerMetrics(CUSTOMER, txs, NOW);
    expect(m.creditLimitExceeded).toBe(true);
    const dash = computeDashboardMetrics([CUSTOMER], txs, NOW);
    expect(dash.totalOutstanding).toBe(2500);
    expect(dash.todayCredit).toBe(2500);
    expect(dash.todayPayment).toBe(0);
  });

  it('prevents floating-point arithmetic errors on decimal amounts like 0.1 + 0.2', () => {
    const floatTxs: Transaction[] = [
      {
        id: 'f1',
        customerId: 'c1',
        type: 'credit',
        amount: 0.1,
        timestamp: NOW.toISOString(),
        createdAt: NOW.toISOString(),
        mode: 'other',
        description: 'Candy',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
      {
        id: 'f2',
        customerId: 'c1',
        type: 'credit',
        amount: 0.2,
        timestamp: NOW.toISOString(),
        createdAt: NOW.toISOString(),
        mode: 'other',
        description: 'Matchbox',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
    ];
    // In raw JS, 0.1 + 0.2 = 0.30000000000000004; computeCustomerBalance must return exactly 0.3
    expect(computeCustomerBalance('c1', floatTxs)).toBe(0.3);
  });
});

describe('Persistence, Duplicate Guard, Backup/Restore, WhatsApp & CSV Safety', () => {
  it('seeds 5 customers on first launch, stays empty after reset, and recovers from corrupted storage', () => {
    const first = loadLedgerState();
    expect(first.customers.length).toBe(5);
    expect(first.corruptionRecovered).toBe(false);

    resetLedgerToEmpty();
    const afterReset = loadLedgerState();
    expect(afterReset.customers).toHaveLength(0);
    expect(afterReset.transactions).toHaveLength(0);

    window.localStorage.setItem('kvl_customers_v1', '{broken-json');
    const recovered = loadLedgerState();
    expect(recovered.corruptionRecovered).toBe(true);
    expect(recovered.customers).toHaveLength(0);
  });

  it('detects duplicate transactions within 15s window', () => {
    const txs: Transaction[] = [
      {
        id: 't1',
        customerId: 'c1',
        type: 'credit',
        amount: 500,
        timestamp: NOW.toISOString(),
        createdAt: NOW.toISOString(),
        mode: 'other',
        description: '',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
      },
    ];
    expect(
      findRecentDuplicateTransaction(txs, 'c1', 'credit', 500, new Date(NOW.getTime() + 5000)),
    ).not.toBeNull();
    expect(
      findRecentDuplicateTransaction(txs, 'c1', 'credit', 500, new Date(NOW.getTime() + 25000)),
    ).toBeNull();
  });

  it('validates Indian phone numbers, WhatsApp URLs, and 3-day cooldown', () => {
    expect(validateIndianPhone('+91 98765 43210').e164WithoutPlus).toBe('919876543210');
    expect(validateIndianPhone('12345').valid).toBe(false);
    expect(validateIndianPhone('98765abc43210').valid).toBe(false);
    const url = buildWhatsAppUrl('09876543210', 'Namaste ₹500');
    expect(url).toContain('https://wa.me/919876543210?text=');
    expect(wasRemindedWithinDays(isoUtcWithISTDayOffset(-1, NOW), 3, NOW)).toBe(true);
    expect(wasRemindedWithinDays(isoUtcWithISTDayOffset(-4, NOW), 3, NOW)).toBe(false);
  });

  it('validates JSON backup/restore, enforces 5MB size cap, and rejects orphan or unbounded records', () => {
    const json = exportBackupJson([CUSTOMER], [], {
      language: 'hi',
      micMode: 'tap',
      enableLlmFallback: false,
      ttsEnabled: true,
      shopName: 'Test Store',
      lastBackupAt: null,
      pinHash: null,
      pinSalt: null,
    });
    const okRes = parseAndValidateBackupJson(json);
    expect(okRes.ok).toBe(true);
    expect(okRes.data?.customers).toHaveLength(1);

    const badRes = parseAndValidateBackupJson(
      JSON.stringify({
        version: 1,
        exportedAt: NOW.toISOString(),
        customers: [],
        transactions: [
          {
            id: 'tx1',
            customerId: 'missing-cust',
            type: 'credit',
            amount: 100,
            timestamp: NOW.toISOString(),
            createdAt: NOW.toISOString(),
          },
        ],
      }),
    );
    expect(badRes.ok).toBe(false);

    const unboundedRes = parseAndValidateBackupJson(
      JSON.stringify({
        version: 1,
        exportedAt: NOW.toISOString(),
        customers: [
          {
            ...CUSTOMER,
            creditLimit: 999_999_999,
          },
        ],
        transactions: [],
      }),
    );
    expect(unboundedRes.ok).toBe(false);

    const hugePayload = 'x'.repeat(5 * 1024 * 1024 + 10);
    expect(parseAndValidateBackupJson(hugePayload).ok).toBe(false);
  });

  it('neutralizes CSV formula injection payloads including leading newlines and whitespace', () => {
    const csv = buildSafeCsv(
      ['Name', 'Note'],
      [
        ['=CMD()', '+SUM(A1:A2)'],
        ['@evil', '-1+1'],
        ['\n=CMD()', '  \t+1+1'],
      ],
    );
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain("'+SUM(A1:A2)");
    expect(csv).toContain("'@evil");
    expect(csv).toContain("'-1+1");
    expect(csv).toContain("'\n=CMD()");
    expect(csv).toContain("'  \t+1+1");
  });
});
