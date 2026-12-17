import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import { normalizeDateToken, recalculateCustomerLedger, suggestLoanTerms } from './ledger';

export interface ParsedCsvWorkspace {
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  skippedTemplates: number;
  discoveredDates: Array<{ dateKey: string; dateLabel: string }>;
}

function parseCsvLine(line: string): string[] {
  const res: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      res.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  res.push(cur.trim());
  return res;
}

function parseNumber(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

const CSV_HEADER_KEYWORDS = new Set([
  'ยอด',
  'เบอร์',
  'ยอดที่ต้องส่ง',
  'ยอด ที่ต้องคืน',
  'ยอดที่ต้องคืน',
  'ค้ำ',
  'ยอดค้าง',
  'เงินที่ลูกค้าได้',
  'ส่งมา',
]);

function findValueAfterKeyword(cells: string[], keywords: string[], startIdx = 0): string {
  for (let i = startIdx; i < cells.length; i++) {
    const cell = cells[i].replace(/\s+/g, ' ').trim();
    if (keywords.some((kw) => cell === kw || cell.endsWith(` ${kw}`))) {
      for (let j = i + 1; j < Math.min(i + 4, cells.length); j++) {
        const candidate = cells[j]?.replace(/\s+/g, ' ').trim() ?? '';
        if (!candidate) continue;
        if (CSV_HEADER_KEYWORDS.has(candidate) || candidate.startsWith('ยอดค้าง')) {
          return '';
        }
        return cells[j];
      }
      return '';
    }
  }
  return '';
}

function makeSlugId(prefix: string, index: number): string {
  return `${prefix}_${String(index + 1).padStart(4, '0')}`;
}

export function parseThaiLedgerCsv(csvText: string): ParsedCsvWorkspace {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/);

  const customers: CustomerAccount[] = [];
  const allPayments: PaymentEntry[] = [];
  const dateMap = new Map<string, string>();
  let skippedTemplates = 0;

  let i = 0;
  let customerSeq = 0;

  while (i < lines.length) {
    const row1Raw = lines[i];
    if (!row1Raw || !row1Raw.includes('ชื่อ,')) {
      i++;
      continue;
    }

    const r1 = parseCsvLine(row1Raw);
    const labelPrefix = r1[0].replace(/\s*ชื่อ$/, '').trim();
    const r2 = i + 1 < lines.length ? parseCsvLine(lines[i + 1]) : [];
    const r3 = i + 2 < lines.length ? parseCsvLine(lines[i + 2]) : [];

    // Extract name (first non-empty value after col 0, before ยอด)
    const yodIdx = r1.findIndex((c) => c === 'ยอด');
    let name = '';
    for (let k = 1; k < (yodIdx > 0 ? yodIdx : 4); k++) {
      if (r1[k]) {
        name = r1[k];
        break;
      }
    }
    if (!name) {
      name = labelPrefix;
    } else if (labelPrefix && labelPrefix.startsWith(name) && labelPrefix.length > name.length) {
      name = labelPrefix;
    }

    const principal = parseNumber(findValueAfterKeyword(r1, ['ยอด'], 1)) ?? 0;
    const phone = findValueAfterKeyword(r1, ['เบอร์'], 1);
    const dailyRaw = parseNumber(findValueAfterKeyword(r1, ['ยอดที่ต้องส่ง'], 1));
    const returnRaw = parseNumber(
      findValueAfterKeyword(r1, ['ยอด ที่ต้องคืน', 'ยอดที่ต้องคืน'], 1),
    );

    const defaults = suggestLoanTerms(principal);
    const dailyInstallment = dailyRaw ?? defaults.dailyInstallment;
    const totalReturn = returnRaw ?? defaults.totalReturn;

    // Row 2: ค้ำ, เบอร์, ยอดค้าง, เงินที่ลูกค้าได้, ส่งมา
    const guarantorPhoneIdx = r2.findIndex((c) => c === 'เบอร์');
    let guarantorName = '';
    for (let k = 1; k < (guarantorPhoneIdx > 0 ? guarantorPhoneIdx : 4); k++) {
      if (r2[k]) {
        guarantorName = r2[k];
        break;
      }
    }
    const guarantorPhone =
      guarantorPhoneIdx >= 0 ? findValueAfterKeyword(r2, ['เบอร์'], guarantorPhoneIdx) : '';
    const manualRemaining = parseNumber(findValueAfterKeyword(r2, ['ยอดค้าง']));
    const netDisbursed =
      parseNumber(findValueAfterKeyword(r2, ['เงินที่ลูกค้าได้'])) ?? defaults.netDisbursed;
    const manualPaid = parseNumber(findValueAfterKeyword(r2, ['ส่งมา']));

    // Advance past header rows (r1, r2, r3)
    const hasHeaderRow3 = r3[0]?.includes('วัน') && r3[1]?.includes('ยอด');
    let cursor = hasHeaderRow3 ? i + 3 : i + 2;

    const rawRows: Array<{
      rawDate: string;
      amount: number;
      explicitDaysPaid: number | null;
      explicitRemaining: number | null;
      explicitCut: number | null;
      explicitRound: number | null;
    }> = [];

    while (cursor < lines.length) {
      const line = lines[cursor];
      if (!line) {
        cursor++;
        break;
      }
      if (line.includes('ชื่อ,')) {
        break;
      }
      const cols = parseCsvLine(line);
      const hasAnyContent = cols.some((c) => c !== '');
      if (!hasAnyContent) {
        cursor++;
        break;
      }

      const rawDate = cols[0] ?? '';
      const amount = parseNumber(cols[1]);
      if (rawDate || amount !== null) {
        rawRows.push({
          rawDate,
          amount: amount ?? 0,
          explicitDaysPaid: parseNumber(cols[2]),
          explicitRemaining: parseNumber(cols[3]),
          explicitCut: parseNumber(cols[4]),
          explicitRound: parseNumber(cols[5]),
        });
      }
      cursor++;
    }

    i = cursor;

    // Skip empty template blocks (like "ต้นฉบับ" and "1")
    const isEmptyTemplate =
      (labelPrefix === 'ต้นฉบับ' || labelPrefix === '1') &&
      principal === 0 &&
      rawRows.length === 0;
    if (isEmptyTemplate || (!name && principal === 0 && rawRows.length === 0)) {
      skippedTemplates++;
      continue;
    }

    const customerId = makeSlugId('cust', customerSeq);
    customerSeq++;

    let inheritedMonth: string | null = null;
    const rawPayments: PaymentEntry[] = rawRows.map((row, rowIdx) => {
      const normalized = normalizeDateToken(row.rawDate, inheritedMonth);
      if (normalized.month) inheritedMonth = normalized.month;
      if (normalized.dateKey !== '00-00' && !dateMap.has(normalized.dateKey)) {
        dateMap.set(normalized.dateKey, normalized.dateLabel);
      }
      return {
        id: `${customerId}_p_${String(rowIdx + 1).padStart(3, '0')}`,
        customerId,
        dateKey: normalized.dateKey,
        dateLabel: normalized.dateLabel,
        amount: row.amount,
        paidDaysSnapshot: row.explicitDaysPaid ?? 0,
        remainingSnapshot: row.explicitRemaining ?? 0,
        cutSnapshot: row.explicitCut ?? 0,
        roundNumber: row.explicitRound ?? 1,
        isRoundCut: (row.explicitRound ?? 0) > 0 && row.explicitDaysPaid !== null,
        note: '',
        seqOrder: rowIdx + 1,
      };
    });

    const sumPayments = rawPayments.reduce((acc, p) => acc + p.amount, 0);

    // Detect mid-block rollover reset (an earlier row had explicitRemaining < totalReturn,
    // then a later row resets explicitRemaining back to totalReturn)
    const firstPartialIdx = rawRows.findIndex(
      (r) => r.explicitRemaining !== null && totalReturn > 0 && r.explicitRemaining < totalReturn,
    );
    const hasMidBlockReset =
      firstPartialIdx >= 0 &&
      rawRows.some(
        (r, idx) =>
          idx > firstPartialIdx &&
          r.explicitRemaining !== null &&
          r.explicitRemaining >= totalReturn,
      );

    // Determine openingPaid when CSV reflects mid-cycle carryover (skip if block rolled over mid-sheet)
    let openingPaid = 0;
    if (!hasMidBlockReset) {
      if (manualRemaining !== null && totalReturn > 0) {
        openingPaid = Math.max(0, totalReturn - manualRemaining - sumPayments);
      } else if (manualPaid !== null && totalReturn > 0) {
        openingPaid = Math.max(0, manualPaid - sumPayments);
      } else if (
        rawRows.length > 0 &&
        rawRows[0].explicitDaysPaid !== null &&
        rawRows[0].explicitRemaining !== null &&
        totalReturn > 0
      ) {
        const impliedAtFirst = totalReturn - rawRows[0].explicitRemaining;
        if (impliedAtFirst > rawRows[0].amount) {
          openingPaid = Math.max(0, impliedAtFirst - rawRows[0].amount);
        }
      }
    }

    const startDateLabel = rawPayments[0]?.dateLabel ?? '-';
    const maxExplicitRound = rawPayments.reduce((m, p) => Math.max(m, p.roundNumber), 1);

    const computed = recalculateCustomerLedger(
      {
        principal,
        dailyInstallment,
        totalReturn,
        netDisbursed,
        openingPaid,
        currentRound: maxExplicitRound,
        startDateLabel,
        status: 'active',
      },
      rawPayments,
    );

    const account: CustomerAccount = {
      id: customerId,
      name,
      phone,
      guarantorName,
      guarantorPhone,
      principal,
      dailyInstallment,
      totalReturn,
      netDisbursed,
      openingPaid,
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
      notes: '',
      sortOrder: customerSeq,
    };

    customers.push(account);
    allPayments.push(...computed.payments);
  }

  const discoveredDates = Array.from(dateMap.entries())
    .map(([dateKey, dateLabel]) => ({ dateKey, dateLabel }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  return {
    customers,
    payments: allPayments,
    skippedTemplates,
    discoveredDates,
  };
}

function csvEscape(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeToOriginalBlockCsv(
  customers: CustomerAccount[],
  paymentsByCustomer: Map<string, PaymentEntry[]>,
): string {
  const lines: string[] = [];

  for (const c of customers) {
    lines.push(
      [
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
      ]
        .map(csvEscape)
        .join(','),
    );

    lines.push(
      [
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
      ]
        .map(csvEscape)
        .join(','),
    );

    lines.push(['วัน', 'ยอด', 'วันที่ส่งได้', 'ยอดค้าง', 'ตัด', 'รอบ'].join(','));

    const rows = (paymentsByCustomer.get(c.id) ?? []).slice().sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      return a.seqOrder - b.seqOrder;
    });

    for (const p of rows) {
      lines.push(
        [
          p.dateLabel,
          p.amount,
          p.paidDaysSnapshot,
          p.remainingSnapshot,
          p.cutSnapshot,
          p.isRoundCut ? p.roundNumber : '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }

    lines.push('');
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function serializeToFlatSummaryCsv(customers: CustomerAccount[]): string {
  const header = [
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
  ];

  const rows = customers.map((c, idx) =>
    [
      idx + 1,
      c.name,
      c.phone,
      c.guarantorName,
      c.guarantorPhone,
      c.principal,
      c.netDisbursed,
      c.dailyInstallment,
      c.totalReturn,
      c.totalPaid,
      c.paidDays,
      c.remainingBalance,
      c.cutAmount,
      c.currentRound,
      c.lastPaymentDate,
      c.status === 'closed' ? 'ปิดบัญชี' : c.status === 'paused' ? 'พักชำระ' : 'กำลังผ่อน',
    ]
      .map(csvEscape)
      .join(','),
  );

  return '\uFEFF' + [header.join(','), ...rows].join('\r\n');
}
