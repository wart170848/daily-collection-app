import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import { parseThaiLedgerCsv } from '../utils/csvCodec';
import { recalculateCustomerLedger } from '../utils/ledger';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const LOCAL_STORAGE_KEY = 'thai_daily_loan_ledger_v1';
export const LEDGER_SCHEMA_VERSION = 2;
export const DEFAULT_CSV_ASSET_URL = '/assets/aistudio/_______________AI_Studio_2256530a.csv';

export interface LocalLedgerSnapshot {
  schemaVersion?: number;
  activeDateKey: string;
  activeDateLabel: string;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNum(val: number | undefined | null, min: number, max: number): number {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function getWorkspaceIdForUid(uid: string): string {
  return sanitizeId(`ws_${uid}`);
}

export function loadLocalLedger(): LocalLedgerSnapshot | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalLedgerSnapshot;
    if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.payments)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalLedger(snapshot: LocalLedgerSnapshot): void {
  try {
    localStorage.setItem(
      LOCAL_STORAGE_KEY,
      JSON.stringify({
        ...snapshot,
        schemaVersion: snapshot.schemaVersion ?? LEDGER_SCHEMA_VERSION,
      }),
    );
  } catch (err) {
    console.error('Failed to save ledger to localStorage:', err);
  }
}

export async function fetchDefaultCsvSnapshot(): Promise<LocalLedgerSnapshot> {
  const res = await fetch(DEFAULT_CSV_ASSET_URL);
  if (!res.ok) {
    throw new Error(`ไม่สามารถโหลดไฟล์ CSV ตั้งต้นได้ (${res.status})`);
  }
  const csvText = await res.text();
  const parsed = parseThaiLedgerCsv(csvText);
  const latestDate = parsed.discoveredDates[parsed.discoveredDates.length - 1] ?? {
    dateKey: '12-07',
    dateLabel: '7-ธ.ค.',
  };
  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    activeDateKey: latestDate.dateKey,
    activeDateLabel: latestDate.dateLabel,
    customers: parsed.customers,
    payments: parsed.payments,
  };
}

function buildCustomerPayload(
  uid: string,
  workspaceId: string,
  c: CustomerAccount,
  includeCreatedAt: boolean,
) {
  const base: Record<string, unknown> = {
    ownerId: uid,
    workspaceId,
    name: clampStr(c.name, 120) || 'ไม่ระบุชื่อ',
    phone: clampStr(c.phone, 80),
    guarantorName: clampStr(c.guarantorName, 120),
    guarantorPhone: clampStr(c.guarantorPhone, 80),
    principal: clampNum(c.principal, 0, 100000000),
    dailyInstallment: clampNum(c.dailyInstallment, 0, 10000000),
    totalReturn: clampNum(c.totalReturn, 0, 200000000),
    netDisbursed: clampNum(c.netDisbursed, 0, 100000000),
    openingPaid: clampNum(c.openingPaid, 0, 200000000),
    totalPaid: clampNum(c.totalPaid, 0, 200000000),
    remainingBalance: clampNum(c.remainingBalance, 0, 200000000),
    cutAmount: clampNum(c.cutAmount, -200000000, 200000000),
    paidDays: clampNum(c.paidDays, 0, 10000),
    currentRound: clampNum(c.currentRound, 1, 1000),
    startDateLabel: clampStr(c.startDateLabel, 32),
    lastPaymentDate: clampStr(c.lastPaymentDate, 32),
    lastPaymentAmount: clampNum(c.lastPaymentAmount, 0, 100000000),
    missedStreak: clampNum(c.missedStreak, 0, 10000),
    status: c.status === 'closed' || c.status === 'paused' ? c.status : 'active',
    notes: clampStr(c.notes, 500),
    sortOrder: clampNum(c.sortOrder, 0, 100000),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildPaymentPayload(
  uid: string,
  workspaceId: string,
  p: PaymentEntry,
  includeCreatedAt: boolean,
) {
  const base: Record<string, unknown> = {
    ownerId: uid,
    workspaceId,
    customerId: sanitizeId(p.customerId),
    dateKey: clampStr(p.dateKey, 32) || '00-00',
    dateLabel: clampStr(p.dateLabel, 32) || '-',
    amount: clampNum(p.amount, 0, 100000000),
    paidDaysSnapshot: clampNum(p.paidDaysSnapshot, 0, 10000),
    remainingSnapshot: clampNum(p.remainingSnapshot, 0, 200000000),
    cutSnapshot: clampNum(p.cutSnapshot, -200000000, 200000000),
    roundNumber: clampNum(p.roundNumber, 1, 1000),
    isRoundCut: Boolean(p.isRoundCut),
    note: clampStr(p.note, 300),
    seqOrder: clampNum(p.seqOrder, 0, 100000),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

export async function ensureCloudWorkspace(
  uid: string,
  activeDateLabel = '7-ธ.ค.',
): Promise<string> {
  const workspaceId = getWorkspaceIdForUid(uid);
  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);
  try {
    const snap = await getDoc(wsRef);
    if (!snap.exists()) {
      await setDoc(wsRef, {
        ownerId: uid,
        name: 'สมุดคุมยอดส่งรายวัน',
        activeDateLabel: clampStr(activeDateLabel, 32) || '7-ธ.ค.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return workspaceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export async function fetchCloudLedger(uid: string): Promise<{
  workspaceId: string;
  activeDateLabel: string;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
}> {
  const workspaceId = await ensureCloudWorkspace(uid);
  const wsRef = doc(db, 'workspaces', workspaceId);
  let activeDateLabel = '7-ธ.ค.';

  try {
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      const data = wsSnap.data();
      if (typeof data.activeDateLabel === 'string' && data.activeDateLabel) {
        activeDateLabel = data.activeDateLabel;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `workspaces/${workspaceId}`);
  }

  const customersPath = `workspaces/${workspaceId}/customers`;
  let customers: CustomerAccount[] = [];
  try {
    const cq = query(
      collection(db, customersPath),
      where('ownerId', '==', uid),
      limit(300),
    );
    const cSnap = await getDocs(cq);
    customers = cSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        phone: String(data.phone ?? ''),
        guarantorName: String(data.guarantorName ?? ''),
        guarantorPhone: String(data.guarantorPhone ?? ''),
        principal: Number(data.principal ?? 0),
        dailyInstallment: Number(data.dailyInstallment ?? 0),
        totalReturn: Number(data.totalReturn ?? 0),
        netDisbursed: Number(data.netDisbursed ?? 0),
        openingPaid: Number(data.openingPaid ?? 0),
        totalPaid: Number(data.totalPaid ?? 0),
        remainingBalance: Number(data.remainingBalance ?? 0),
        cutAmount: Number(data.cutAmount ?? 0),
        paidDays: Number(data.paidDays ?? 0),
        currentRound: Number(data.currentRound ?? 1),
        startDateLabel: String(data.startDateLabel ?? '-'),
        lastPaymentDate: String(data.lastPaymentDate ?? '-'),
        lastPaymentAmount: Number(data.lastPaymentAmount ?? 0),
        missedStreak: Number(data.missedStreak ?? 0),
        status:
          data.status === 'closed' || data.status === 'paused' ? data.status : 'active',
        notes: String(data.notes ?? ''),
        sortOrder: Number(data.sortOrder ?? 0),
      };
    });
    customers.sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, customersPath);
  }

  const paymentsPath = `workspaces/${workspaceId}/payments`;
  const payments: PaymentEntry[] = [];
  try {
    const pq = query(
      collection(db, paymentsPath),
      where('ownerId', '==', uid),
      limit(2500),
    );
    const pSnap = await getDocs(pq);
    for (const d of pSnap.docs) {
      const data = d.data();
      payments.push({
        id: d.id,
        customerId: String(data.customerId ?? ''),
        dateKey: String(data.dateKey ?? ''),
        dateLabel: String(data.dateLabel ?? ''),
        amount: Number(data.amount ?? 0),
        paidDaysSnapshot: Number(data.paidDaysSnapshot ?? 0),
        remainingSnapshot: Number(data.remainingSnapshot ?? 0),
        cutSnapshot: Number(data.cutSnapshot ?? 0),
        roundNumber: Number(data.roundNumber ?? 1),
        isRoundCut: Boolean(data.isRoundCut),
        note: String(data.note ?? ''),
        seqOrder: Number(data.seqOrder ?? 0),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, paymentsPath);
  }

  return { workspaceId, activeDateLabel, customers, payments };
}

export async function cloudCreateCustomer(
  uid: string,
  customer: CustomerAccount,
  initialPayments: PaymentEntry[] = [],
): Promise<void> {
  const workspaceId = await ensureCloudWorkspace(uid);
  const customerId = sanitizeId(customer.id);
  const cPath = `workspaces/${workspaceId}/customers/${customerId}`;
  try {
    await setDoc(
      doc(db, 'workspaces', workspaceId, 'customers', customerId),
      buildCustomerPayload(uid, workspaceId, customer, true),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, cPath);
  }

  if (initialPayments.length > 0) {
    const batch = writeBatch(db);
    for (const p of initialPayments) {
      const pId = sanitizeId(p.id);
      batch.set(
        doc(db, 'workspaces', workspaceId, 'payments', pId),
        buildPaymentPayload(uid, workspaceId, { ...p, customerId }, true),
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/payments`);
    }
  }
}

export async function cloudUpdateCustomerContract(
  uid: string,
  customer: CustomerAccount,
): Promise<void> {
  const workspaceId = getWorkspaceIdForUid(uid);
  const customerId = sanitizeId(customer.id);
  const cPath = `workspaces/${workspaceId}/customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'customers', customerId), {
      name: clampStr(customer.name, 120) || 'ไม่ระบุชื่อ',
      phone: clampStr(customer.phone, 80),
      guarantorName: clampStr(customer.guarantorName, 120),
      guarantorPhone: clampStr(customer.guarantorPhone, 80),
      principal: clampNum(customer.principal, 0, 100000000),
      dailyInstallment: clampNum(customer.dailyInstallment, 0, 10000000),
      totalReturn: clampNum(customer.totalReturn, 0, 200000000),
      netDisbursed: clampNum(customer.netDisbursed, 0, 100000000),
      openingPaid: clampNum(customer.openingPaid, 0, 200000000),
      totalPaid: clampNum(customer.totalPaid, 0, 200000000),
      remainingBalance: clampNum(customer.remainingBalance, 0, 200000000),
      cutAmount: clampNum(customer.cutAmount, -200000000, 200000000),
      paidDays: clampNum(customer.paidDays, 0, 10000),
      startDateLabel: clampStr(customer.startDateLabel, 32),
      status: customer.status === 'closed' || customer.status === 'paused' ? customer.status : 'active',
      notes: clampStr(customer.notes, 500),
      sortOrder: clampNum(customer.sortOrder, 0, 100000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, cPath);
  }
}

export async function cloudSyncCustomerPayments(
  uid: string,
  customer: CustomerAccount,
  upsertedPayments: PaymentEntry[],
  deletedPaymentIds: string[] = [],
  existingPaymentIds: Set<string> = new Set(),
): Promise<void> {
  const workspaceId = getWorkspaceIdForUid(uid);
  const customerId = sanitizeId(customer.id);

  try {
    const batch = writeBatch(db);

    for (const p of upsertedPayments) {
      const pId = sanitizeId(p.id);
      const pRef = doc(db, 'workspaces', workspaceId, 'payments', pId);
      if (existingPaymentIds.has(pId)) {
        batch.update(pRef, {
          dateKey: clampStr(p.dateKey, 32) || '00-00',
          dateLabel: clampStr(p.dateLabel, 32) || '-',
          amount: clampNum(p.amount, 0, 100000000),
          paidDaysSnapshot: clampNum(p.paidDaysSnapshot, 0, 10000),
          remainingSnapshot: clampNum(p.remainingSnapshot, 0, 200000000),
          cutSnapshot: clampNum(p.cutSnapshot, -200000000, 200000000),
          roundNumber: clampNum(p.roundNumber, 1, 1000),
          isRoundCut: Boolean(p.isRoundCut),
          note: clampStr(p.note, 300),
          seqOrder: clampNum(p.seqOrder, 0, 100000),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(pRef, buildPaymentPayload(uid, workspaceId, { ...p, customerId }, true));
      }
    }

    for (const delId of deletedPaymentIds) {
      batch.delete(doc(db, 'workspaces', workspaceId, 'payments', sanitizeId(delId)));
    }

    batch.update(doc(db, 'workspaces', workspaceId, 'customers', customerId), {
      totalPaid: clampNum(customer.totalPaid, 0, 200000000),
      remainingBalance: clampNum(customer.remainingBalance, 0, 200000000),
      cutAmount: clampNum(customer.cutAmount, -200000000, 200000000),
      paidDays: clampNum(customer.paidDays, 0, 10000),
      currentRound: clampNum(customer.currentRound, 1, 1000),
      startDateLabel: clampStr(customer.startDateLabel, 32),
      lastPaymentDate: clampStr(customer.lastPaymentDate, 32),
      lastPaymentAmount: clampNum(customer.lastPaymentAmount, 0, 100000000),
      missedStreak: clampNum(customer.missedStreak, 0, 10000),
      status: customer.status === 'closed' || customer.status === 'paused' ? customer.status : 'active',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/customers/${customerId}`);
  }
}

export async function cloudCloseOrStatusCustomer(
  uid: string,
  customerId: string,
  status: CustomerAccount['status'],
  notes: string,
): Promise<void> {
  const workspaceId = getWorkspaceIdForUid(uid);
  const cId = sanitizeId(customerId);
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'customers', cId), {
      status,
      notes: clampStr(notes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/customers/${cId}`);
  }
}

export async function cloudDeleteCustomerAndPayments(
  uid: string,
  customerId: string,
  paymentIds: string[],
): Promise<void> {
  const workspaceId = getWorkspaceIdForUid(uid);
  const cId = sanitizeId(customerId);
  try {
    for (let i = 0; i < paymentIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const pId of paymentIds.slice(i, i + 400)) {
        batch.delete(doc(db, 'workspaces', workspaceId, 'payments', sanitizeId(pId)));
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'customers', cId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${workspaceId}/customers/${cId}`);
  }
}

export async function cloudImportSnapshot(
  uid: string,
  snapshot: LocalLedgerSnapshot,
  mode: 'replace' | 'merge',
  existingCustomerIds: Set<string>,
  existingPaymentIds: Set<string>,
): Promise<void> {
  const workspaceId = await ensureCloudWorkspace(uid, snapshot.activeDateLabel);

  try {
    if (mode === 'replace') {
      const oldPaymentIds = Array.from(existingPaymentIds);
      for (let i = 0; i < oldPaymentIds.length; i += 400) {
        const batch = writeBatch(db);
        for (const pId of oldPaymentIds.slice(i, i + 400)) {
          batch.delete(doc(db, 'workspaces', workspaceId, 'payments', sanitizeId(pId)));
        }
        await batch.commit();
      }
      const oldCustomerIds = Array.from(existingCustomerIds);
      for (let i = 0; i < oldCustomerIds.length; i += 400) {
        const batch = writeBatch(db);
        for (const cId of oldCustomerIds.slice(i, i + 400)) {
          batch.delete(doc(db, 'workspaces', workspaceId, 'customers', sanitizeId(cId)));
        }
        await batch.commit();
      }
    }

    const customersToWrite =
      mode === 'merge'
        ? snapshot.customers.filter((c) => !existingCustomerIds.has(sanitizeId(c.id)))
        : snapshot.customers;

    const writtenCustomerIds = new Set(customersToWrite.map((c) => sanitizeId(c.id)));

    // Batch 1: customers must exist before payments (Master Gate rule)
    for (let i = 0; i < customersToWrite.length; i += 400) {
      const batch = writeBatch(db);
      for (const c of customersToWrite.slice(i, i + 400)) {
        const cId = sanitizeId(c.id);
        batch.set(
          doc(db, 'workspaces', workspaceId, 'customers', cId),
          buildCustomerPayload(uid, workspaceId, c, true),
        );
      }
      await batch.commit();
    }

    // Batch 2: payments
    const paymentsToWrite = snapshot.payments.filter((p) =>
      writtenCustomerIds.has(sanitizeId(p.customerId)),
    );
    for (let i = 0; i < paymentsToWrite.length; i += 400) {
      const batch = writeBatch(db);
      for (const p of paymentsToWrite.slice(i, i + 400)) {
        const pId = sanitizeId(p.id);
        batch.set(
          doc(db, 'workspaces', workspaceId, 'payments', pId),
          buildPaymentPayload(uid, workspaceId, p, true),
        );
      }
      await batch.commit();
    }

    await updateDoc(doc(db, 'workspaces', workspaceId), {
      name: 'สมุดคุมยอดส่งรายวัน',
      activeDateLabel: clampStr(snapshot.activeDateLabel, 32) || '7-ธ.ค.',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export function isCloudAuthenticated(): boolean {
  return Boolean(auth.currentUser);
}

export function recomputeCustomerWithPayments(
  customer: CustomerAccount,
  payments: PaymentEntry[],
): { customer: CustomerAccount; payments: PaymentEntry[] } {
  const computed = recalculateCustomerLedger(customer, payments);
  return {
    customer: {
      ...customer,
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
    },
    payments: computed.payments,
  };
}
