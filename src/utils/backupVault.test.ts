import test from 'node:test';
import assert from 'node:assert/strict';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  addSnapshotToVault,
  createBackupSnapshot,
  createEmptyBackupVault,
  moveCustomerToTrash,
  movePaymentToTrash,
  parsePortableBackupJson,
  restoreCustomerFromTrash,
  restorePaymentFromTrash,
  serializePortableBackupJson,
} from './backupVault';

function makeCustomer(id: string, name: string): CustomerAccount {
  return {
    id,
    name,
    phone: '0812345678',
    guarantorName: '',
    guarantorPhone: '',
    principal: 5000,
    dailyInstallment: 250,
    totalReturn: 6000,
    netDisbursed: 4500,
    openingPaid: 0,
    totalPaid: 500,
    remainingBalance: 5500,
    cutAmount: -4000,
    paidDays: 2,
    currentRound: 1,
    startDateLabel: '1-ธ.ค.',
    lastPaymentDate: '2-ธ.ค.',
    lastPaymentAmount: 250,
    missedStreak: 0,
    status: 'active',
    notes: '',
    sortOrder: 1,
  };
}

function makePayment(id: string, customerId: string, amount: number, seqOrder: number): PaymentEntry {
  return {
    id,
    customerId,
    dateKey: `12-0${seqOrder}`,
    dateLabel: `${seqOrder}-ธ.ค.`,
    amount,
    paidDaysSnapshot: seqOrder,
    remainingSnapshot: 6000 - amount * seqOrder,
    cutSnapshot: 0,
    roundNumber: 1,
    isRoundCut: false,
    note: '',
    seqOrder,
  };
}

test('moveCustomerToTrash and restoreCustomerFromTrash recover customer and recalculate payments', () => {
  const cust = makeCustomer('c1', 'สมชาย');
  const pays = [makePayment('p1', 'c1', 250, 1), makePayment('p2', 'c1', 250, 2)];

  let vault = createEmptyBackupVault();
  const moved = moveCustomerToTrash(vault, cust, pays, new Date('2026-12-16T10:00:00Z'));
  vault = moved.vault;

  assert.equal(vault.deletedCustomers.length, 1);
  assert.equal(vault.deletedCustomers[0].payments.length, 2);

  // Restore into an empty list (after accidental deletion)
  const restored = restoreCustomerFromTrash(vault, moved.record.id, [], []);
  assert.ok(restored);
  assert.equal(restored.customers.length, 1);
  assert.equal(restored.payments.length, 2);
  assert.equal(restored.restoredCustomer.name, 'สมชาย');
  assert.equal(restored.restoredCustomer.totalPaid, 500);
  assert.equal(restored.restoredCustomer.remainingBalance, 5500);
  assert.equal(restored.vault.deletedCustomers.length, 0);
});

test('movePaymentToTrash and restorePaymentFromTrash recalculate customer balance', () => {
  const cust = makeCustomer('c1', 'สมชาย');
  const p1 = makePayment('p1', 'c1', 250, 1);
  const p2 = makePayment('p2', 'c1', 250, 2);

  let vault = createEmptyBackupVault();
  const moved = movePaymentToTrash(vault, cust.name, p2, new Date('2026-12-16T10:05:00Z'));
  vault = moved.vault;

  const restored = restorePaymentFromTrash(vault, moved.record.id, [cust], [p1]);
  assert.ok(restored);
  assert.equal(restored.payments.length, 2);
  assert.equal(restored.updatedCustomer.totalPaid, 500);
  assert.equal(restored.updatedCustomer.remainingBalance, 5500);
  assert.equal(restored.vault.deletedPayments.length, 0);
});

test('addSnapshotToVault enforces max capacity and portable JSON round-trips cleanly', () => {
  const cust = makeCustomer('c1', 'สมหมาย');
  const pay = makePayment('p1', 'c1', 250, 1);

  let vault = createEmptyBackupVault();
  for (let i = 1; i <= 5; i++) {
    const snap = createBackupSnapshot({
      label: `สำรองรอบที่ ${i}`,
      reason: 'manual',
      activeDateKey: '12-07',
      activeDateLabel: '7-ธ.ค.',
      customers: [cust],
      payments: [pay],
      now: new Date(1700000000000 + i * 1000),
    });
    vault = addSnapshotToVault(vault, snap, 3);
  }

  assert.equal(vault.snapshots.length, 3);
  assert.equal(vault.snapshots[0].label, 'สำรองรอบที่ 5');

  const json = serializePortableBackupJson({
    activeDateKey: '12-07',
    activeDateLabel: '7-ธ.ค.',
    customers: [cust],
    payments: [pay],
  });
  const parsed = parsePortableBackupJson(json);
  assert.equal(parsed.customers.length, 1);
  assert.equal(parsed.payments.length, 1);
  assert.equal(parsed.customers[0].name, 'สมหมาย');
});
