import assert from 'node:assert/strict';
import test from 'node:test';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  buildBlockFormatSheetRows,
  buildDailyPaymentsSheetRows,
  buildSummarySheetRows,
  parseSpreadsheetId,
} from './sheetsFormat';

const sampleCustomer: CustomerAccount = {
  id: 'cust_0001',
  name: 'สมชาย ใจดี',
  phone: '0812345678',
  guarantorName: 'สมหญิง',
  guarantorPhone: '0898765432',
  principal: 5000,
  dailyInstallment: 250,
  totalReturn: 6000,
  netDisbursed: 4500,
  openingPaid: 0,
  totalPaid: 750,
  remainingBalance: 5250,
  cutAmount: -750,
  paidDays: 3,
  currentRound: 1,
  startDateLabel: '5-ธ.ค.',
  lastPaymentDate: '7-ธ.ค.',
  lastPaymentAmount: 250,
  missedStreak: 0,
  status: 'active',
  notes: 'ส่งตรงเวลา',
  sortOrder: 1,
};

const samplePayments: PaymentEntry[] = [
  {
    id: 'p_1',
    customerId: 'cust_0001',
    dateKey: '12-05',
    dateLabel: '5-ธ.ค.',
    amount: 250,
    paidDaysSnapshot: 1,
    remainingSnapshot: 5750,
    cutSnapshot: -1250,
    roundNumber: 1,
    isRoundCut: false,
    note: '',
    seqOrder: 1,
  },
  {
    id: 'p_2',
    customerId: 'cust_0001',
    dateKey: '12-07',
    dateLabel: '7-ธ.ค.',
    amount: 500,
    paidDaysSnapshot: 3,
    remainingSnapshot: 5250,
    cutSnapshot: -750,
    roundNumber: 1,
    isRoundCut: false,
    note: 'ส่งทบ',
    seqOrder: 2,
  },
];

test('parseSpreadsheetId extracts ID from URLs and accepts raw IDs', () => {
  assert.equal(
    parseSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0',
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
  );
  assert.equal(
    parseSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
  );
  assert.equal(parseSpreadsheetId('not-a-valid-id'), null);
});

test('buildSummarySheetRows maps customer summary columns accurately', () => {
  const rows = buildSummarySheetRows([sampleCustomer]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][1], 'ชื่อลูกค้า');
  assert.equal(rows[1][1], 'สมชาย ใจดี');
  assert.equal(rows[1][11], 5250);
  assert.equal(rows[1][15], 'กำลังผ่อน');
});

test('buildDailyPaymentsSheetRows sorts newest first and maps labels', () => {
  const rows = buildDailyPaymentsSheetRows([sampleCustomer], samplePayments);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][1], '7-ธ.ค.');
  assert.equal(rows[1][3], 500);
  assert.equal(rows[2][1], '5-ธ.ค.');
});

test('buildBlockFormatSheetRows produces original ledger block rows', () => {
  const rows = buildBlockFormatSheetRows([sampleCustomer], samplePayments);
  assert.equal(rows[0][0], 'สมชาย ใจดี ชื่อ');
  assert.equal(rows[1][0], 'ค้ำ');
  assert.equal(rows[2][0], 'วัน');
  assert.equal(rows[3][0], '5-ธ.ค.');
  assert.equal(rows[4][0], '7-ธ.ค.');
});
