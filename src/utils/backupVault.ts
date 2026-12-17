import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import { recalculateCustomerLedger } from './ledger';

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  reason: 'manual' | 'auto_before_delete' | 'auto_before_import' | 'auto_before_reset' | 'auto_before_restore';
  activeDateKey: string;
  activeDateLabel: string;
  customersCount: number;
  paymentsCount: number;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
}

export interface DeletedCustomerRecord {
  id: string;
  deletedAt: string;
  customer: CustomerAccount;
  payments: PaymentEntry[];
}

export interface DeletedPaymentRecord {
  id: string;
  deletedAt: string;
  customerName: string;
  payment: PaymentEntry;
}

export interface BackupVaultState {
  version: 1;
  snapshots: BackupSnapshot[];
  deletedCustomers: DeletedCustomerRecord[];
  deletedPayments: DeletedPaymentRecord[];
}

export const MAX_BACKUPS_DEFAULT = 8;
export const MAX_DELETED_CUSTOMERS = 40;
export const MAX_DELETED_PAYMENTS = 80;

export function createEmptyBackupVault(): BackupVaultState {
  return {
    version: 1,
    snapshots: [],
    deletedCustomers: [],
    deletedPayments: [],
  };
}

export function createBackupSnapshot(params: {
  label: string;
  reason: BackupSnapshot['reason'];
  activeDateKey: string;
  activeDateLabel: string;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  now?: Date;
}): BackupSnapshot {
  const now = params.now ?? new Date();
  const rand = Math.floor(Math.random() * 10000);
  return {
    id: `bak_${now.getTime()}_${rand}`,
    createdAt: now.toISOString(),
    label: params.label.trim() || 'จุดสำรองข้อมูล',
    reason: params.reason,
    activeDateKey: params.activeDateKey,
    activeDateLabel: params.activeDateLabel,
    customersCount: params.customers.length,
    paymentsCount: params.payments.length,
    customers: params.customers.map((c) => ({ ...c })),
    payments: params.payments.map((p) => ({ ...p })),
  };
}

export function addSnapshotToVault(
  vault: BackupVaultState,
  snapshot: BackupSnapshot,
  maxSnapshots = MAX_BACKUPS_DEFAULT,
): BackupVaultState {
  const next = [snapshot, ...vault.snapshots.filter((s) => s.id !== snapshot.id)];
  // Prefer keeping manual snapshots if trimming auto snapshots
  if (next.length > maxSnapshots) {
    const trimmed: BackupSnapshot[] = [];
    for (const item of next) {
      if (trimmed.length < maxSnapshots) {
        trimmed.push(item);
      }
    }
    return {
      ...vault,
      snapshots: trimmed,
    };
  }
  return {
    ...vault,
    snapshots: next,
  };
}

export function moveCustomerToTrash(
  vault: BackupVaultState,
  customer: CustomerAccount,
  customerPayments: PaymentEntry[],
  now = new Date(),
  customId?: string,
): { vault: BackupVaultState; record: DeletedCustomerRecord } {
  const record: DeletedCustomerRecord = {
    id: customId ?? `del_cust_${now.getTime()}_${Math.floor(Math.random() * 10000)}`,
    deletedAt: now.toISOString(),
    customer: { ...customer },
    payments: customerPayments.map((p) => ({ ...p })),
  };
  return {
    record,
    vault: {
      ...vault,
      deletedCustomers: [record, ...vault.deletedCustomers].slice(0, MAX_DELETED_CUSTOMERS),
    },
  };
}

export function movePaymentToTrash(
  vault: BackupVaultState,
  customerName: string,
  payment: PaymentEntry,
  now = new Date(),
  customId?: string,
): { vault: BackupVaultState; record: DeletedPaymentRecord } {
  const record: DeletedPaymentRecord = {
    id: customId ?? `del_pay_${now.getTime()}_${Math.floor(Math.random() * 10000)}`,
    deletedAt: now.toISOString(),
    customerName,
    payment: { ...payment },
  };
  return {
    record,
    vault: {
      ...vault,
      deletedPayments: [record, ...vault.deletedPayments].slice(0, MAX_DELETED_PAYMENTS),
    },
  };
}

export function restoreCustomerFromTrash(
  vault: BackupVaultState,
  trashId: string,
  currentCustomers: CustomerAccount[],
  currentPayments: PaymentEntry[],
): {
  vault: BackupVaultState;
  restoredCustomer: CustomerAccount;
  restoredPayments: PaymentEntry[];
  customers: CustomerAccount[];
  payments: PaymentEntry[];
} | null {
  const target = vault.deletedCustomers.find((item) => item.id === trashId);
  if (!target) return null;

  const existingIds = new Set(currentCustomers.map((c) => c.id));
  const safeCustomerId = existingIds.has(target.customer.id)
    ? `${target.customer.id}_restored_${Date.now()}`
    : target.customer.id;

  const existingPayIds = new Set(currentPayments.map((p) => p.id));
  const mappedPayments: PaymentEntry[] = target.payments.map((p, idx) => {
    const basePayId = existingPayIds.has(p.id) ? `${p.id}_r_${Date.now()}_${idx}` : p.id;
    return {
      ...p,
      id: basePayId,
      customerId: safeCustomerId,
    };
  });

  const candidateCustomer: CustomerAccount = { ...target.customer, id: safeCustomerId };
  const computed = recalculateCustomerLedger(candidateCustomer, mappedPayments);

  const restoredCustomer: CustomerAccount = {
    ...target.customer,
    id: safeCustomerId,
    totalPaid: computed.totalPaid,
    remainingBalance: computed.remainingBalance,
    cutAmount: computed.cutAmount,
    paidDays: computed.paidDays,
    currentRound: computed.currentRound,
    startDateLabel: computed.startDateLabel,
    lastPaymentDate: computed.lastPaymentDate,
    lastPaymentAmount: computed.lastPaymentAmount,
    missedStreak: computed.missedStreak,
    status: computed.status,
  };

  const nextCustomers = [...currentCustomers, restoredCustomer].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const nextPayments = [...currentPayments, ...computed.payments];

  return {
    vault: {
      ...vault,
      deletedCustomers: vault.deletedCustomers.filter((item) => item.id !== trashId),
    },
    restoredCustomer,
    restoredPayments: computed.payments,
    customers: nextCustomers,
    payments: nextPayments,
  };
}

export function restorePaymentFromTrash(
  vault: BackupVaultState,
  trashId: string,
  currentCustomers: CustomerAccount[],
  currentPayments: PaymentEntry[],
): {
  vault: BackupVaultState;
  updatedCustomer: CustomerAccount;
  customerPayments: PaymentEntry[];
  customers: CustomerAccount[];
  payments: PaymentEntry[];
} | null {
  const target = vault.deletedPayments.find((item) => item.id === trashId);
  if (!target) return null;

  const ownerCustomer = currentCustomers.find((c) => c.id === target.payment.customerId);
  if (!ownerCustomer) return null;

  const existingPayIds = new Set(currentPayments.map((p) => p.id));
  const safePayId = existingPayIds.has(target.payment.id)
    ? `${target.payment.id}_restored_${Date.now()}`
    : target.payment.id;

  const restoredEntry: PaymentEntry = {
    ...target.payment,
    id: safePayId,
  };

  const ownerPayments = [
    ...currentPayments.filter((p) => p.customerId === ownerCustomer.id),
    restoredEntry,
  ];
  const computed = recalculateCustomerLedger(ownerCustomer, ownerPayments);

  const updatedCustomer: CustomerAccount = {
    ...ownerCustomer,
    totalPaid: computed.totalPaid,
    remainingBalance: computed.remainingBalance,
    cutAmount: computed.cutAmount,
    paidDays: computed.paidDays,
    currentRound: computed.currentRound,
    startDateLabel: computed.startDateLabel,
    lastPaymentDate: computed.lastPaymentDate,
    lastPaymentAmount: computed.lastPaymentAmount,
    missedStreak: computed.missedStreak,
    status: computed.status,
  };

  return {
    vault: {
      ...vault,
      deletedPayments: vault.deletedPayments.filter((item) => item.id !== trashId),
    },
    updatedCustomer,
    customerPayments: computed.payments,
    customers: currentCustomers.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c)),
    payments: [
      ...currentPayments.filter((p) => p.customerId !== updatedCustomer.id),
      ...computed.payments,
    ],
  };
}

export interface PortableJsonBackup {
  app: 'thai-daily-loan-ledger';
  version: 1;
  exportedAt: string;
  activeDateKey: string;
  activeDateLabel: string;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
}

export function serializePortableBackupJson(params: {
  activeDateKey: string;
  activeDateLabel: string;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  now?: Date;
}): string {
  const payload: PortableJsonBackup = {
    app: 'thai-daily-loan-ledger',
    version: 1,
    exportedAt: (params.now ?? new Date()).toISOString(),
    activeDateKey: params.activeDateKey,
    activeDateLabel: params.activeDateLabel,
    customers: params.customers,
    payments: params.payments,
  };
  return JSON.stringify(payload, null, 2);
}

export function parsePortableBackupJson(rawText: string): PortableJsonBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ไฟล์สำรองไม่ถูกต้อง (ไม่สามารถอ่านรูปแบบ JSON ได้)');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('โครงสร้างไฟล์สำรองไม่ถูกต้อง');
  }

  const obj = parsed as Partial<PortableJsonBackup>;
  if (!Array.isArray(obj.customers) || !Array.isArray(obj.payments)) {
    throw new Error('ไม่พบข้อมูลลูกค้าหรือรายการส่งรายวันในไฟล์สำรองนี้');
  }

  const validCustomers = obj.customers.filter(
    (c): c is CustomerAccount =>
      Boolean(c && typeof c === 'object' && typeof c.id === 'string' && typeof c.name === 'string'),
  );
  if (validCustomers.length === 0 && obj.customers.length > 0) {
    throw new Error('ข้อมูลลูกค้าในไฟล์สำรองไม่ครบถ้วน');
  }

  const validPayments = obj.payments.filter(
    (p): p is PaymentEntry =>
      Boolean(
        p &&
          typeof p === 'object' &&
          typeof p.id === 'string' &&
          typeof p.customerId === 'string',
      ),
  );

  return {
    app: 'thai-daily-loan-ledger',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    activeDateKey: typeof obj.activeDateKey === 'string' && obj.activeDateKey ? obj.activeDateKey : '12-07',
    activeDateLabel:
      typeof obj.activeDateLabel === 'string' && obj.activeDateLabel ? obj.activeDateLabel : '7-ธ.ค.',
    customers: validCustomers,
    payments: validPayments,
  };
}
