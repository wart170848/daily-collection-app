import type { CustomerAccount, PaymentEntry } from '../types/ledger';

export const SHEETS_TAB_NAMES = {
  summary: 'สรุปยอดลูกค้า',
  daily: 'รายการส่งรายวัน',
  blocks: 'รูปแบบบัญชีเดิม',
} as const;

export function parseSpreadsheetId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
}

export function buildSummarySheetRows(customers: CustomerAccount[]): (string | number)[][] {
  const header: (string | number)[] = [
    'ลำดับ',
    'ชื่อลูกค้า',
    'เบอร์โทร',
    'ผู้ค้ำ',
    'เบอร์ผู้ค้ำ',
    'ยอดกู้',
    'เงินที่ลูกค้าได้',
    'ยอดที่ต้องส่ง/วัน',
    'ยอดที่ต้องคืน',
    'ส่งแล้วรวม',
    'วันที่ส่งได้',
    'ยอดค้าง',
    'ตัด',
    'รอบ',
    'วันส่งล่าสุด',
    'สถานะ',
    'หมายเหตุ',
  ];

  const rows = customers.map((c, idx) => [
    idx + 1,
    c.name,
    c.phone || '-',
    c.guarantorName || '-',
    c.guarantorPhone || '-',
    c.principal,
    c.netDisbursed,
    c.dailyInstallment,
    c.totalReturn,
    c.totalPaid,
    c.paidDays,
    c.remainingBalance,
    c.cutAmount,
    c.currentRound,
    c.lastPaymentDate || '-',
    c.status === 'closed' ? 'ปิดบัญชี' : c.status === 'paused' ? 'พักชำระ' : 'กำลังผ่อน',
    c.notes || '',
  ]);

  return [header, ...rows];
}

export function buildDailyPaymentsSheetRows(
  customers: CustomerAccount[],
  payments: PaymentEntry[],
): (string | number)[][] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const header: (string | number)[] = [
    'รหัสวันที่',
    'วันที่',
    'ชื่อลูกค้า',
    'ยอดส่ง',
    'วันที่ส่งได้',
    'ยอดค้างหลังส่ง',
    'ตัด',
    'รอบ',
    'ประเภท',
    'หมายเหตุ',
  ];

  const sorted = [...payments].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    const cA = customerMap.get(a.customerId)?.sortOrder ?? 0;
    const cB = customerMap.get(b.customerId)?.sortOrder ?? 0;
    if (cA !== cB) return cA - cB;
    return b.seqOrder - a.seqOrder;
  });

  const rows = sorted.map((p) => {
    const cust = customerMap.get(p.customerId);
    return [
      p.dateKey,
      p.dateLabel,
      cust?.name ?? p.customerId,
      p.amount,
      p.paidDaysSnapshot,
      p.remainingSnapshot,
      p.cutSnapshot,
      p.roundNumber,
      p.isRoundCut ? 'ตัดรอบ' : p.amount === 0 ? 'ไม่ส่ง' : 'ส่งปกติ',
      p.note || '',
    ];
  });

  return [header, ...rows];
}

export function buildBlockFormatSheetRows(
  customers: CustomerAccount[],
  payments: PaymentEntry[],
): (string | number)[][] {
  const byCustomer = new Map<string, PaymentEntry[]>();
  for (const p of payments) {
    const list = byCustomer.get(p.customerId) ?? [];
    list.push(p);
    byCustomer.set(p.customerId, list);
  }

  const rows: (string | number)[][] = [];
  for (const c of customers) {
    rows.push([
      `${c.name} ชื่อ`,
      '',
      c.name,
      '',
      'ยอด',
      c.principal,
      '',
      'เบอร์',
      c.phone,
      '',
      'ยอดที่ต้องส่ง',
      c.dailyInstallment,
      'ยอด ที่ต้องคืน',
      c.totalReturn,
    ]);
    rows.push([
      'ค้ำ',
      c.guarantorName,
      '',
      '',
      'เบอร์',
      c.guarantorPhone,
      '',
      'ยอดค้าง',
      c.remainingBalance,
      '',
      'เงินที่ลูกค้าได้',
      c.netDisbursed,
      'ส่งมา',
      c.totalPaid,
    ]);
    rows.push(['วัน', 'ยอด', 'วันที่ส่งได้', 'ยอดค้าง', 'ตัด', 'รอบ']);

    const custPayments = (byCustomer.get(c.id) ?? []).slice().sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.seqOrder - b.seqOrder;
    });

    for (const p of custPayments) {
      rows.push([
        p.dateLabel,
        p.amount,
        p.paidDaysSnapshot,
        p.remainingSnapshot,
        p.cutSnapshot,
        p.isRoundCut ? p.roundNumber : '',
      ]);
    }
    rows.push(['']);
  }

  return rows;
}
