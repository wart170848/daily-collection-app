export type CustomerStatus = 'active' | 'closed' | 'paused';

export interface PaymentEntry {
  id: string;
  customerId: string;
  dateKey: string;
  dateLabel: string;
  amount: number;
  paidDaysSnapshot: number;
  remainingSnapshot: number;
  cutSnapshot: number;
  roundNumber: number;
  isRoundCut: boolean;
  note: string;
  seqOrder: number;
}

export interface CustomerAccount {
  id: string;
  name: string;
  phone: string;
  guarantorName: string;
  guarantorPhone: string;
  principal: number;
  dailyInstallment: number;
  totalReturn: number;
  netDisbursed: number;
  openingPaid: number;
  totalPaid: number;
  remainingBalance: number;
  cutAmount: number;
  paidDays: number;
  currentRound: number;
  startDateLabel: string;
  lastPaymentDate: string;
  lastPaymentAmount: number;
  missedStreak: number;
  status: CustomerStatus;
  notes: string;
  sortOrder: number;
}

export interface LoanTermsSuggestion {
  dailyInstallment: number;
  totalReturn: number;
  netDisbursed: number;
}

export interface PortfolioMetrics {
  totalAccounts: number;
  activeAccounts: number;
  closedAccounts: number;
  totalPrincipal: number;
  totalNetDisbursed: number;
  totalExpectedReturn: number;
  totalCollected: number;
  totalRemaining: number;
  totalCutNet: number;
}

export interface DailyCollectionMetrics {
  dateKey: string;
  dateLabel: string;
  expectedTarget: number;
  collectedAmount: number;
  paidCount: number;
  zeroCount: number;
  unrecordedCount: number;
  activeCount: number;
}
