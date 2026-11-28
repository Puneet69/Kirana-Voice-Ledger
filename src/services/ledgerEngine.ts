import type {
  AgeingBuckets,
  Customer,
  CustomerMetrics,
  DashboardMetrics,
  PaymentMode,
  PeriodicReport,
  Transaction,
} from '../types/ledger';
import { diffISTDays, isSameISTDay, istDayKeyWithOffset } from '../utils/istTime';

/**
 * Pure ledger balance:
 * sum(active non-reversal credits) - sum(active non-reversal payments)
 * Positive = customer owes shopkeeper (Udhaar).
 * Negative = customer has advance credit with shopkeeper (Advance Jama).
 */
export function computeCustomerBalance(customerId: string, transactions: Transaction[]): number {
  let credits = 0;
  let payments = 0;
  for (const tx of transactions) {
    if (tx.customerId !== customerId) continue;
    if (tx.status !== 'active' || tx.isReversal) continue;
    if (tx.type === 'credit') credits += tx.amount;
    else if (tx.type === 'payment') payments += tx.amount;
  }
  return Math.round((credits - payments) * 100) / 100;
}

/**
 * FIFO Ageing Buckets:
 * Allocates total active payments against oldest active credits first (FIFO).
 * Remaining unpaid credit portions are bucketed by calendar IST days elapsed:
 * 0-30, 31-60, 61-90, 90+ days.
 */
export function computeCustomerMetrics(
  customer: Customer,
  transactions: Transaction[],
  now: Date = new Date(),
): CustomerMetrics {
  const customerTxs = transactions
    .filter((tx) => tx.customerId === customer.id)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const activeCredits: Transaction[] = [];
  let totalCredit = 0;
  let totalPayment = 0;
  let lastTransactionAt: string | null = null;
  let latestPromiseDate: string | null = null;

  for (const tx of customerTxs) {
    if (!lastTransactionAt || new Date(tx.timestamp).getTime() > new Date(lastTransactionAt).getTime()) {
      lastTransactionAt = tx.timestamp;
    }
    if (tx.status !== 'active' || tx.isReversal) continue;
    if (tx.promiseDate) {
      latestPromiseDate = tx.promiseDate;
    }
    if (tx.type === 'credit') {
      totalCredit += tx.amount;
      activeCredits.push(tx);
    } else {
      totalPayment += tx.amount;
    }
  }

  const balance = Math.round((totalCredit - totalPayment) * 100) / 100;
  const ageing: AgeingBuckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };

  let remainingPaymentToAllocate = totalPayment;
  let oldestUnpaidDays = 0;

  for (const credit of activeCredits) {
    let unpaid = credit.amount;
    if (remainingPaymentToAllocate > 0) {
      const absorbed = Math.min(unpaid, remainingPaymentToAllocate);
      unpaid -= absorbed;
      remainingPaymentToAllocate -= absorbed;
    }
    if (unpaid > 0.009) {
      const days = diffISTDays(credit.timestamp, now);
      if (days > oldestUnpaidDays) oldestUnpaidDays = days;
      if (days <= 30) ageing['0-30'] += unpaid;
      else if (days <= 60) ageing['31-60'] += unpaid;
      else if (days <= 90) ageing['61-90'] += unpaid;
      else ageing['90+'] += unpaid;
    }
  }

  ageing['0-30'] = Math.round(ageing['0-30'] * 100) / 100;
  ageing['31-60'] = Math.round(ageing['31-60'] * 100) / 100;
  ageing['61-90'] = Math.round(ageing['61-90'] * 100) / 100;
  ageing['90+'] = Math.round(ageing['90+'] * 100) / 100;

  const overdueAmount = Math.round((ageing['31-60'] + ageing['61-90'] + ageing['90+']) * 100) / 100;

  return {
    customer,
    balance,
    totalCredit: Math.round(totalCredit * 100) / 100,
    totalPayment: Math.round(totalPayment * 100) / 100,
    lastTransactionAt,
    ageing,
    overdueAmount,
    oldestUnpaidDays,
    latestPromiseDate,
    creditLimitExceeded: customer.creditLimit > 0 && balance > customer.creditLimit,
    transactionCount: customerTxs.length,
  };
}

/**
 * Marks target active transaction as 'reversed' and appends an immutable linked reversal record.
 */
export function reverseTransaction(
  transactions: Transaction[],
  targetTxId: string,
  reason = 'Correction / Undo',
  now: Date = new Date(),
): { updated: Transaction[]; reversalRecord: Transaction | null; error?: string } {
  const target = transactions.find((t) => t.id === targetTxId);
  if (!target) {
    return { updated: transactions, reversalRecord: null, error: 'Transaction not found.' };
  }
  if (target.isReversal) {
    return { updated: transactions, reversalRecord: null, error: 'Cannot reverse a reversal record.' };
  }
  if (target.status === 'reversed') {
    return { updated: transactions, reversalRecord: null, error: 'Transaction is already reversed.' };
  }

  const nowIso = now.toISOString();
  const reversalRecord: Transaction = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    customerId: target.customerId,
    type: target.type === 'credit' ? 'payment' : 'credit',
    amount: target.amount,
    timestamp: nowIso,
    createdAt: nowIso,
    mode: target.mode,
    description: `Reversal of ${target.type} (${target.description || 'entry'}): ${reason}`,
    promiseDate: null,
    status: 'active',
    isReversal: true,
    reversalOf: target.id,
    reversalReason: reason,
  };

  const updated = transactions.map((tx) =>
    tx.id === target.id ? { ...tx, status: 'reversed' as const } : tx,
  );
  updated.push(reversalRecord);

  return { updated, reversalRecord };
}

export function undoLatestActiveTransaction(
  transactions: Transaction[],
  now: Date = new Date(),
): { updated: Transaction[]; reversedTarget: Transaction | null; error?: string } {
  const candidates = transactions
    .filter((t) => t.status === 'active' && !t.isReversal)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (candidates.length === 0) {
    return { updated: transactions, reversedTarget: null, error: 'No active transaction to undo.' };
  }

  const target = candidates[0];
  const res = reverseTransaction(transactions, target.id, 'Undo latest entry', now);
  return {
    updated: res.updated,
    reversedTarget: res.reversalRecord ? target : null,
    error: res.error,
  };
}

export function computeDashboardMetrics(
  customers: Customer[],
  transactions: Transaction[],
  now: Date = new Date(),
): DashboardMetrics {
  let totalOutstanding = 0;
  let totalAdvance = 0;
  let activeDebtorsCount = 0;
  let total90Plus = 0;

  const metricsList: CustomerMetrics[] = [];

  for (const c of customers) {
    if (c.archived) continue;
    const m = computeCustomerMetrics(c, transactions, now);
    metricsList.push(m);
    if (m.balance > 0) {
      totalOutstanding += m.balance;
      activeDebtorsCount++;
    } else if (m.balance < 0) {
      totalAdvance += Math.abs(m.balance);
    }
    total90Plus += m.ageing['90+'];
  }

  let todayCredit = 0;
  let todayPayment = 0;

  for (const tx of transactions) {
    if (tx.status !== 'active' || tx.isReversal) continue;
    if (isSameISTDay(tx.timestamp, now)) {
      if (tx.type === 'credit') todayCredit += tx.amount;
      else todayPayment += tx.amount;
    }
  }

  const overdueCustomers = metricsList
    .filter((m) => m.balance > 0 && m.overdueAmount > 0)
    .sort((a, b) => b.overdueAmount - a.overdueAmount || b.oldestUnpaidDays - a.oldestUnpaidDays);

  const latestTransactions = [...transactions]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 5);

  return {
    totalOutstanding: Math.round(totalOutstanding * 100) / 100,
    totalAdvance: Math.round(totalAdvance * 100) / 100,
    todayCredit: Math.round(todayCredit * 100) / 100,
    todayPayment: Math.round(todayPayment * 100) / 100,
    activeDebtorsCount,
    overdueCount: overdueCustomers.length,
    total90Plus: Math.round(total90Plus * 100) / 100,
    topOverdue: overdueCustomers.slice(0, 5),
    latestTransactions,
  };
}

export function computePeriodicReport(
  customers: Customer[],
  transactions: Transaction[],
  period: 'weekly' | 'monthly',
  now: Date = new Date(),
): PeriodicReport {
  const daysBack = period === 'weekly' ? 6 : 29;
  const startDateIst = istDayKeyWithOffset(-daysBack, now);
  const endDateIst = istDayKeyWithOffset(0, now);

  let totalCredit = 0;
  let totalPayment = 0;
  let transactionCount = 0;
  const modeBreakdown: Record<PaymentMode, number> = { cash: 0, upi: 0, other: 0 };
  const perCustomer = new Map<string, { credit: number; payment: number }>();

  for (const tx of transactions) {
    if (tx.status !== 'active' || tx.isReversal) continue;
    const age = diffISTDays(tx.timestamp, now);
    if (age > daysBack) continue;

    transactionCount++;
    const entry = perCustomer.get(tx.customerId) ?? { credit: 0, payment: 0 };
    if (tx.type === 'credit') {
      totalCredit += tx.amount;
      entry.credit += tx.amount;
    } else {
      totalPayment += tx.amount;
      entry.payment += tx.amount;
      modeBreakdown[tx.mode] += tx.amount;
    }
    perCustomer.set(tx.customerId, entry);
  }

  const topCustomers = Array.from(perCustomer.entries())
    .map(([customerId, sums]) => {
      const cust = customers.find((c) => c.id === customerId);
      return {
        customerId,
        name: cust?.name ?? 'Unknown',
        credit: Math.round(sums.credit * 100) / 100,
        payment: Math.round(sums.payment * 100) / 100,
        currentBalance: computeCustomerBalance(customerId, transactions),
      };
    })
    .sort((a, b) => b.credit + b.payment - (a.credit + a.payment))
    .slice(0, 10);

  return {
    period,
    startDateIst,
    endDateIst,
    totalCredit: Math.round(totalCredit * 100) / 100,
    totalPayment: Math.round(totalPayment * 100) / 100,
    netChange: Math.round((totalCredit - totalPayment) * 100) / 100,
    transactionCount,
    modeBreakdown,
    topCustomers,
  };
}
