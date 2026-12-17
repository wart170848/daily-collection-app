import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDailyCollectionMetrics,
  computePortfolioMetrics,
  formatPhoneDisplay,
  normalizeDateToken,
  recalculateCustomerLedger,
  suggestLoanTerms,
} from './ledger';
import {
  parseThaiLedgerCsv,
  serializeToFlatSummaryCsv,
  serializeToOriginalBlockCsv,
} from './csvCodec';
import type { PaymentEntry } from '../types/ledger';

test('suggestLoanTerms calculates 5% daily, 120% return, 90% net disbursed', () => {
  assert.deepEqual(suggestLoanTerms(5000), {
    dailyInstallment: 250,
    totalReturn: 6000,
    netDisbursed: 4500,
  });
  assert.deepEqual(suggestLoanTerms(40000), {
    dailyInstallment: 2000,
    totalReturn: 48000,
    netDisbursed: 36000,
  });
});

test('normalizeDateToken inherits Thai month across subsequent numeric days', () => {
  const first = normalizeDateToken('25-ก.ย.', null);
  assert.equal(first.dateLabel, '25-ก.ย.');
  assert.equal(first.dateKey, '09-25');
  assert.equal(first.month, 'ก.ย.');

  const second = normalizeDateToken('26', first.month);
  assert.equal(second.dateLabel, '26-ก.ย.');
  assert.equal(second.dateKey, '09-26');
  assert.equal(second.month, 'ก.ย.');
});

test('recalculateCustomerLedger updates running balances, cutAmount, paidDays, and missedStreak', () => {
  const payments: PaymentEntry[] = [
    {
      id: 'p1',
      customerId: 'c1',
      dateKey: '12-04',
      dateLabel: '4-ธ.ค.',
      amount: 2000,
      paidDaysSnapshot: 0,
      remainingSnapshot: 0,
      cutSnapshot: 0,
      roundNumber: 1,
      isRoundCut: false,
      note: '',
      seqOrder: 1,
    },
    {
      id: 'p2',
      customerId: 'c1',
      dateKey: '12-05',
      dateLabel: '5-ธ.ค.',
      amount: 0,
      paidDaysSnapshot: 0,
      remainingSnapshot: 0,
      cutSnapshot: 0,
      roundNumber: 1,
      isRoundCut: false,
      note: '',
      seqOrder: 2,
    },
    {
      id: 'p3',
      customerId: 'c1',
      dateKey: '12-06',
      dateLabel: '6-ธ.ค.',
      amount: 0,
      paidDaysSnapshot: 0,
      remainingSnapshot: 0,
      cutSnapshot: 0,
      roundNumber: 1,
      isRoundCut: false,
      note: '',
      seqOrder: 3,
    },
  ];

  // Mirror วรรณา starting with 8 days prior (16,000)
  const result = recalculateCustomerLedger(
    {
      principal: 40000,
      dailyInstallment: 2000,
      totalReturn: 48000,
      netDisbursed: 36000,
      openingPaid: 16000,
      currentRound: 1,
      startDateLabel: '4-ธ.ค.',
      status: 'active',
    },
    payments,
  );

  assert.equal(result.totalPaid, 18000);
  assert.equal(result.remainingBalance, 30000);
  assert.equal(result.cutAmount, 6000);
  assert.equal(result.paidDays, 9);
  assert.equal(result.missedStreak, 2);
  assert.equal(result.payments[0].remainingSnapshot, 30000);
  assert.equal(result.payments[0].cutSnapshot, 6000);
});

test('parseThaiLedgerCsv accurately parses all 131 customers and math from the attached CSV', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/_______________AI_Studio_2256530a.csv',
  );
  const raw = fs.readFileSync(csvPath, 'utf8');
  const parsed = parseThaiLedgerCsv(raw);

  assert.equal(parsed.customers.length, 131);
  assert.equal(parsed.customers.filter((c) => c.status === 'active').length, 131);
  assert.equal(parsed.skippedTemplates, 2);

  const thippawan2 = parsed.customers.find((c) => c.name === 'ทิพวรรณ(2)');
  assert.ok(thippawan2);

  const sommai = parsed.customers.find((c) => c.name === 'สมหมาย');
  assert.ok(sommai);
  assert.equal(sommai.status, 'active');
  assert.equal(sommai.remainingBalance, 4500);

  const khnitta = parsed.customers.find((c) => c.name === 'ขนิษฐา');
  assert.ok(khnitta);
  assert.equal(khnitta.principal, 5000);
  assert.equal(khnitta.dailyInstallment, 250);
  assert.equal(khnitta.totalReturn, 6000);
  assert.equal(khnitta.netDisbursed, 4500);
  assert.equal(khnitta.totalPaid, 1850);
  assert.equal(khnitta.remainingBalance, 4150);
  assert.equal(khnitta.guarantorName, '');
  assert.equal(khnitta.guarantorPhone, '');

  const buawong = parsed.customers.find((c) => c.name === 'บัววงศ์');
  assert.ok(buawong);
  assert.equal(buawong.remainingBalance, 900);
  assert.equal(buawong.totalPaid, 11100);

  const wanna = parsed.customers.find((c) => c.name === 'วรรณา');
  assert.ok(wanna);
  assert.equal(wanna.openingPaid, 16000);
  assert.equal(wanna.totalPaid, 24000);
  assert.equal(wanna.remainingBalance, 24000);
  assert.equal(wanna.cutAmount, 12000);
  assert.equal(wanna.paidDays, 12);

  const ornuma = parsed.customers.find((c) => c.name === 'อรอุมา');
  assert.ok(ornuma);
  assert.equal(ornuma.remainingBalance, 15950);

  const portfolio = computePortfolioMetrics(parsed.customers);
  assert.equal(portfolio.totalAccounts, 131);
  assert.equal(portfolio.activeAccounts, 131);
  assert.ok(portfolio.totalPrincipal > 0);

  const dec7Metrics = computeDailyCollectionMetrics(
    parsed.customers,
    parsed.payments,
    '12-07',
    '7-ธ.ค.',
  );
  assert.ok(dec7Metrics.paidCount > 0);
  assert.ok(dec7Metrics.collectedAmount > 0);
});

test('CSV export roundtrip preserves customers and phone formatting adds leading 0', () => {
  assert.equal(formatPhoneDisplay('857721665'), '0857721665');
  assert.equal(formatPhoneDisplay('0981057854, 0631595594'), '0981057854, 0631595594');

  const sampleCustomer = {
    id: 'c1',
    name: 'ทดสอบ',
    phone: '0812345678',
    guarantorName: 'ค้ำประกัน',
    guarantorPhone: '0899999999',
    principal: 5000,
    dailyInstallment: 250,
    totalReturn: 6000,
    netDisbursed: 4500,
    openingPaid: 0,
    totalPaid: 250,
    remainingBalance: 5750,
    cutAmount: -1250,
    paidDays: 1,
    currentRound: 1,
    startDateLabel: '8-ธ.ค.',
    lastPaymentDate: '8-ธ.ค.',
    lastPaymentAmount: 250,
    missedStreak: 0,
    status: 'active' as const,
    notes: '',
    sortOrder: 1,
  };
  const map = new Map<string, PaymentEntry[]>();
  map.set('c1', [
    {
      id: 'p1',
      customerId: 'c1',
      dateKey: '12-08',
      dateLabel: '8-ธ.ค.',
      amount: 250,
      paidDaysSnapshot: 1,
      remainingSnapshot: 5750,
      cutSnapshot: -1250,
      roundNumber: 1,
      isRoundCut: false,
      note: '',
      seqOrder: 1,
    },
  ]);

  const blockCsv = serializeToOriginalBlockCsv([sampleCustomer], map);
  const reparsed = parseThaiLedgerCsv(blockCsv);
  assert.equal(reparsed.customers.length, 1);
  assert.equal(reparsed.customers[0].name, 'ทดสอบ');
  assert.equal(reparsed.customers[0].remainingBalance, 5750);

  const flatCsv = serializeToFlatSummaryCsv([sampleCustomer]);
  assert.ok(flatCsv.includes('ทดสอบ'));
  assert.ok(flatCsv.includes('กำลังผ่อน'));
});
