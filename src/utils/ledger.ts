import type {
  CustomerAccount,
  CustomerStatus,
  DailyCollectionMetrics,
  LoanTermsSuggestion,
  PaymentEntry,
  PortfolioMetrics,
} from '../types/ledger';

export const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

const MONTH_INDEX_MAP: Record<string, number> = Object.fromEntries(
  THAI_MONTHS.map((m, idx) => [m, idx + 1]),
);

export function suggestLoanTerms(principal: number): LoanTermsSuggestion {
  const safePrincipal = Math.max(0, Math.round(principal));
  return {
    dailyInstallment: Math.round(safePrincipal * 0.05),
    totalReturn: Math.round(safePrincipal * 1.2),
    netDisbursed: Math.round(safePrincipal * 0.9),
  };
}

export function normalizeDateToken(
  rawToken: string,
  inheritedMonth: string | null,
): { dateLabel: string; dateKey: string; month: string | null } {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return { dateLabel: '-', dateKey: '00-00', month: inheritedMonth };
  }

  const parts = trimmed.split('-').map((p) => p.trim());
  if (parts.length >= 2) {
    const dayNum = parseInt(parts[0], 10);
    const monthStr = parts[1];
    const monthNum = MONTH_INDEX_MAP[monthStr];
    if (!Number.isNaN(dayNum) && monthNum) {
      const dateLabel = `${dayNum}-${monthStr}`;
      const dateKey = `${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return { dateLabel, dateKey, month: monthStr };
    }
    return { dateLabel: trimmed, dateKey: trimmed, month: inheritedMonth };
  }

  const dayOnly = parseInt(trimmed, 10);
  if (!Number.isNaN(dayOnly)) {
    if (inheritedMonth && MONTH_INDEX_MAP[inheritedMonth]) {
      const monthNum = MONTH_INDEX_MAP[inheritedMonth];
      return {
        dateLabel: `${dayOnly}-${inheritedMonth}`,
        dateKey: `${String(monthNum).padStart(2, '0')}-${String(dayOnly).padStart(2, '0')}`,
        month: inheritedMonth,
      };
    }
    return {
      dateLabel: String(dayOnly),
      dateKey: `00-${String(dayOnly).padStart(2, '0')}`,
      month: inheritedMonth,
    };
  }

  return { dateLabel: trimmed, dateKey: trimmed, month: inheritedMonth };
}

export function formatThaiShortDate(date: Date): { dateLabel: string; dateKey: string } {
  const day = date.getDate();
  const monthIdx = date.getMonth();
  const monthLabel = THAI_MONTHS[monthIdx] || 'ธ.ค.';
  return {
    dateLabel: `${day}-${monthLabel}`,
    dateKey: `${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function parseIsoDateToThai(isoDate: string): { dateLabel: string; dateKey: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return formatThaiShortDate(new Date());
  }
  const monthIdx = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const monthLabel = THAI_MONTHS[monthIdx] || 'ธ.ค.';
  return {
    dateLabel: `${day}-${monthLabel}`,
    dateKey: `${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function recalculateCustomerLedger(
  customer: Pick<
    CustomerAccount,
    | 'principal'
    | 'dailyInstallment'
    | 'totalReturn'
    | 'netDisbursed'
    | 'openingPaid'
    | 'currentRound'
    | 'startDateLabel'
    | 'status'
  >,
  rawPayments: PaymentEntry[],
): {
  payments: PaymentEntry[];
  totalPaid: number;
  remainingBalance: number;
  cutAmount: number;
  paidDays: number;
  currentRound: number;
  lastPaymentDate: string;
  lastPaymentAmount: number;
  missedStreak: number;
  startDateLabel: string;
  status: CustomerStatus;
} {
  const sorted = [...rawPayments].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.seqOrder - b.seqOrder;
  });

  let cumulativePaid = Math.max(0, customer.openingPaid || 0);
  let maxRound = Math.max(1, customer.currentRound || 1);

  const computedPayments: PaymentEntry[] = sorted.map((p, index) => {
    cumulativePaid += Math.max(0, p.amount);
    const paidDaysSnapshot =
      customer.dailyInstallment > 0
        ? Math.round((cumulativePaid / customer.dailyInstallment) * 100) / 100
        : 0;
    const remainingSnapshot = Math.max(0, customer.totalReturn - cumulativePaid);
    const cutSnapshot = customer.netDisbursed - remainingSnapshot;
    if (p.roundNumber > maxRound) {
      maxRound = p.roundNumber;
    }
    return {
      ...p,
      seqOrder: index + 1,
      paidDaysSnapshot,
      remainingSnapshot,
      cutSnapshot,
    };
  });

  const paidDays =
    customer.dailyInstallment > 0
      ? Math.round((cumulativePaid / customer.dailyInstallment) * 100) / 100
      : 0;
  const remainingBalance = Math.max(0, customer.totalReturn - cumulativePaid);
  const cutAmount = customer.netDisbursed - remainingBalance;

  let missedStreak = 0;
  for (let i = computedPayments.length - 1; i >= 0; i--) {
    if (computedPayments[i].amount === 0 && !computedPayments[i].isRoundCut) {
      missedStreak++;
    } else if (computedPayments[i].amount > 0) {
      break;
    }
  }

  const lastPayment = computedPayments[computedPayments.length - 1];
  const firstPayment = computedPayments[0];

  const derivedStatus: CustomerStatus = customer.status;

  return {
    payments: computedPayments,
    totalPaid: cumulativePaid,
    remainingBalance,
    cutAmount,
    paidDays,
    currentRound: maxRound,
    lastPaymentDate: lastPayment ? lastPayment.dateLabel : customer.startDateLabel || '-',
    lastPaymentAmount: lastPayment ? lastPayment.amount : 0,
    missedStreak,
    startDateLabel: customer.startDateLabel || (firstPayment ? firstPayment.dateLabel : '-'),
    status: derivedStatus,
  };
}

export function computePortfolioMetrics(customers: CustomerAccount[]): PortfolioMetrics {
  return customers.reduce<PortfolioMetrics>(
    (acc, c) => {
      acc.totalAccounts += 1;
      if (c.status === 'closed') {
        acc.closedAccounts += 1;
      } else {
        acc.activeAccounts += 1;
      }
      acc.totalPrincipal += c.principal;
      acc.totalNetDisbursed += c.netDisbursed;
      acc.totalExpectedReturn += c.totalReturn;
      acc.totalCollected += c.totalPaid;
      acc.totalRemaining += c.remainingBalance;
      acc.totalCutNet += c.cutAmount;
      return acc;
    },
    {
      totalAccounts: 0,
      activeAccounts: 0,
      closedAccounts: 0,
      totalPrincipal: 0,
      totalNetDisbursed: 0,
      totalExpectedReturn: 0,
      totalCollected: 0,
      totalRemaining: 0,
      totalCutNet: 0,
    },
  );
}

export function computeDailyCollectionMetrics(
  customers: CustomerAccount[],
  paymentsForDate: PaymentEntry[],
  dateKey: string,
  dateLabel: string,
): DailyCollectionMetrics {
  const activeCustomers = customers.filter((c) => c.status !== 'closed');
  const byCustomer = new Map<string, number>();
  for (const p of paymentsForDate) {
    if (p.dateKey === dateKey) {
      byCustomer.set(p.customerId, (byCustomer.get(p.customerId) ?? 0) + p.amount);
    }
  }

  let expectedTarget = 0;
  let collectedAmount = 0;
  let paidCount = 0;
  let zeroCount = 0;
  let unrecordedCount = 0;

  for (const c of activeCustomers) {
    expectedTarget += Math.min(c.dailyInstallment, c.remainingBalance || c.dailyInstallment);
    if (byCustomer.has(c.id)) {
      const amt = byCustomer.get(c.id) ?? 0;
      collectedAmount += amt;
      if (amt > 0) paidCount++;
      else zeroCount++;
    } else {
      unrecordedCount++;
    }
  }

  // Also include any payments recorded on that date for recently closed accounts
  for (const p of paymentsForDate) {
    if (p.dateKey === dateKey && !activeCustomers.some((c) => c.id === p.customerId)) {
      collectedAmount += p.amount;
      if (p.amount > 0) paidCount++;
    }
  }

  return {
    dateKey,
    dateLabel,
    expectedTarget,
    collectedAmount,
    paidCount,
    zeroCount,
    unrecordedCount,
    activeCount: activeCustomers.length,
  };
}

export function formatBaht(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    maximumFractionDigits: 2,
  }).format(Math.round(amount * 100) / 100);
}

export function formatPhoneDisplay(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return '—';
  return trimmed
    .split(',')
    .map((part) => {
      const digits = part.replace(/\s+/g, '');
      if (/^[689]\d{8}$/.test(digits)) {
        return `0${digits}`;
      }
      return part.trim();
    })
    .join(', ');
}
