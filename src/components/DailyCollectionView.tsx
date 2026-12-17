import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  Flame,
  Phone,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  computeDailyCollectionMetrics,
  formatBaht,
  formatPhoneDisplay,
  parseIsoDateToThai,
} from '../utils/ledger';

type DailyFilter = 'all' | 'unrecorded' | 'paid' | 'zero' | 'risk';

interface DailyCollectionViewProps {
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  activeDateKey: string;
  activeDateLabel: string;
  availableDates: Array<{ dateKey: string; dateLabel: string }>;
  onChangeDate: (dateKey: string, dateLabel: string) => void;
  onRecordPayment: (customerId: string, amount: number, note?: string) => Promise<void>;
  onSelectCustomer: (customerId: string) => void;
  onOpenNewCustomer: () => void;
}

export function DailyCollectionView({
  customers,
  payments,
  activeDateKey,
  activeDateLabel,
  availableDates,
  onChangeDate,
  onRecordPayment,
  onSelectCustomer,
  onOpenNewCustomer,
}: DailyCollectionViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<DailyFilter>('all');
  const [draftAmounts, setDraftAmounts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [justSavedId, setJustSavedId] = useState<string | null>(null);
  const [customDateInput, setCustomDateInput] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const paymentsForActiveDate = useMemo(() => {
    const map = new Map<string, PaymentEntry>();
    for (const p of payments) {
      if (p.dateKey === activeDateKey) {
        const prev = map.get(p.customerId);
        if (!prev || p.seqOrder >= prev.seqOrder) {
          map.set(p.customerId, p);
        }
      }
    }
    return map;
  }, [payments, activeDateKey]);

  const metrics = useMemo(
    () =>
      computeDailyCollectionMetrics(
        customers,
        payments.filter((p) => p.dateKey === activeDateKey),
        activeDateKey,
        activeDateLabel,
      ),
    [customers, payments, activeDateKey, activeDateLabel],
  );

  const riskCount = useMemo(
    () => customers.filter((c) => c.status !== 'closed' && c.missedStreak >= 3).length,
    [customers],
  );

  const recentDates = useMemo(() => {
    const slice = availableDates.slice(-6);
    if (!slice.some((d) => d.dateKey === activeDateKey)) {
      return [...slice.slice(-5), { dateKey: activeDateKey, dateLabel: activeDateLabel }];
    }
    return slice;
  }, [availableDates, activeDateKey, activeDateLabel]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (c.status === 'closed') return false;
      if (q) {
        const matches =
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.guarantorName.toLowerCase().includes(q);
        if (!matches) return false;
      }
      const entry = paymentsForActiveDate.get(c.id);
      if (filterMode === 'unrecorded') return !entry;
      if (filterMode === 'paid') return Boolean(entry && entry.amount > 0);
      if (filterMode === 'zero') return Boolean(entry && entry.amount === 0);
      if (filterMode === 'risk') return c.missedStreak >= 3;
      return true;
    });
  }, [customers, searchQuery, filterMode, paymentsForActiveDate]);

  const handleQuickSave = async (customerId: string, amount: number) => {
    setSavingId(customerId);
    try {
      await onRecordPayment(customerId, amount);
      setDraftAmounts((prev) => {
        const next = { ...prev };
        delete next[customerId];
        return next;
      });
      setJustSavedId(customerId);
      setTimeout(() => {
        setJustSavedId((cur) => (cur === customerId ? null : cur));
      }, 1500);
    } finally {
      setSavingId(null);
    }
  };

  const handleApplyIsoDate = (isoVal: string) => {
    setCustomDateInput(isoVal);
    if (!isoVal) return;
    const { dateKey, dateLabel } = parseIsoDateToThai(isoVal);
    onChangeDate(dateKey, dateLabel);
  };

  const collectionRate =
    metrics.expectedTarget > 0
      ? Math.min(999, Math.round((metrics.collectedAmount / metrics.expectedTarget) * 100))
      : 0;

  const progressBarWidth = Math.min(100, collectionRate);
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (progressBarWidth / 100) * ringCircumference;
  const accentColor =
    collectionRate >= 90 ? '#10b981' : collectionRate >= 50 ? '#fbbf24' : '#f43f5e';

  const handleCopyLineSummary = async () => {
    const activeList = customers.filter((c) => c.status !== 'closed');
    const zeroList = activeList.filter((c) => {
      const e = paymentsForActiveDate.get(c.id);
      return e && e.amount === 0;
    });
    const unrecordedList = activeList.filter((c) => !paymentsForActiveDate.has(c.id));

    const lines = [
      `สรุปยอดเก็บรายวัน (${activeDateLabel})`,
      `━━━━━━━━━━━━━━`,
      `เป้าเก็บทั้งหมด: ฿${formatBaht(metrics.expectedTarget)}`,
      `เก็บได้จริง: ฿${formatBaht(metrics.collectedAmount)} (${collectionRate}%)`,
      `คงเหลือจากเป้า: ฿${formatBaht(Math.max(0, metrics.expectedTarget - metrics.collectedAmount))}`,
      `ส่งแล้ว: ${metrics.paidCount} | ไม่ส่ง(0): ${metrics.zeroCount} | รอลงยอด: ${metrics.unrecordedCount}`,
    ];

    if (zeroList.length > 0) {
      lines.push('', `ไม่ส่งวันนี้ (${zeroList.length} ราย):`);
      lines.push(...zeroList.map((c) => `- ${c.name} (ค้างรวม ${formatBaht(c.remainingBalance)})`));
    }
    if (unrecordedList.length > 0) {
      lines.push('', `ยังไม่ลงยอด (${unrecordedList.length} ราย):`);
      lines.push(
        ...unrecordedList
          .slice(0, 10)
          .map((c) => `- ${c.name} (${formatBaht(c.dailyInstallment)}/วัน)`),
      );
      if (unrecordedList.length > 10) {
        lines.push(`...และอีก ${unrecordedList.length - 10} ราย`);
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6 animate-float-in">
      {/* Section 1: Interactive Hero KPI Panel */}
      <section className="glass-card border border-slate-800/90 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-50 tracking-tight flex flex-wrap items-center gap-2.5">
              <span>ลงยอดส่งรายวัน · {activeDateLabel}</span>
              {collectionRate >= 100 && metrics.expectedTarget > 0 ? (
                <span className="animate-pop inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 rounded-full glow-emerald">
                  <Sparkles className="w-3.5 h-3.5" />
                  ครบเป้า 100% แล้ว!
                </span>
              ) : collectionRate >= 70 ? (
                <span className="animate-pop inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/40 rounded-full">
                  <Flame className="w-3.5 h-3.5" />
                  ใกล้ครบเป้าแล้ว
                </span>
              ) : null}
            </h1>
            <p className="text-sm text-slate-400">
              กดปุ่มลัดเพื่อบันทึกยอดได้ทันที ระบบคำนวณยอดค้าง วันส่ง และจุดตัดรอบให้อัตโนมัติ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => void handleCopyLineSummary()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                copiedSummary
                  ? 'bg-emerald-600 text-white border-emerald-400 glow-emerald'
                  : 'bg-gradient-to-r from-emerald-950/80 to-sky-950/70 text-emerald-200 border-emerald-700/60 hover:border-emerald-400'
              }`}
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSummary ? 'คัดลอกเข้า LINE แล้ว!' : 'สรุปยอดส่ง LINE'}
            </button>

            <div className="flex items-center gap-1 bg-[#0B111E] border border-slate-800 p-1 rounded-xl overflow-x-auto max-w-full">
              {recentDates.map((d) => {
                const isSelected = d.dateKey === activeDateKey;
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    onClick={() => onChangeDate(d.dateKey, d.dateLabel)}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-600'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d.dateLabel}
                  </button>
                );
              })}
            </div>

            <label className="relative inline-flex items-center">
              <span className="sr-only">เลือกวันที่ลงยอด</span>
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="date"
                aria-label="เลือกวันที่ลงยอด"
                value={customDateInput}
                onChange={(e) => handleApplyIsoDate(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B111E] border border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
          </div>
        </div>

        {/* 4-column interactive KPI cards with SVG Donut Ring */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="hover-lift p-4 rounded-xl bg-[#0B111E]/90 border border-slate-800/90 hover:border-slate-600">
            <div className="text-xs font-medium text-slate-400">เป้าเก็บวันนี้</div>
            <div className="mt-1.5 text-2xl font-bold text-slate-50 font-mono-num">
              ฿{formatBaht(metrics.expectedTarget)}
            </div>
            <div className="mt-1 text-xs text-slate-400 tabular-nums">
              บัญชีเปิดอยู่ {metrics.activeCount} ราย
            </div>
          </div>

          <div className="hover-lift glow-emerald p-4 rounded-xl bg-gradient-to-br from-emerald-950/70 to-[#0B111E] border border-emerald-700/60 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-emerald-300">เก็บได้จริงวันนี้</div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-400 font-mono-num">
                ฿{formatBaht(metrics.collectedAmount)}
              </div>
              <div className="mt-1 text-xs text-emerald-300/90 tabular-nums">
                เหลืออีก ฿{formatBaht(Math.max(0, metrics.expectedTarget - metrics.collectedAmount))}
              </div>
            </div>
            <div className="relative w-16 h-16 shrink-0 hidden sm:flex items-center justify-center">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(30,41,59,0.9)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <span className="absolute text-[11px] font-bold font-mono-num text-slate-100">
                {collectionRate}%
              </span>
            </div>
          </div>

          <div className="hover-lift p-4 rounded-xl bg-[#0B111E]/90 border border-slate-800/90 hover:border-sky-700/60">
            <div className="text-xs font-medium text-slate-400">ส่งแล้ว / รอลงยอด</div>
            <div className="mt-1.5 text-2xl font-bold text-slate-50 font-mono-num">
              {metrics.paidCount}{' '}
              <span className="text-sm font-normal text-slate-400">/ {metrics.unrecordedCount}</span>
            </div>
            <div className="mt-1 text-xs text-sky-400/90">
              {metrics.unrecordedCount === 0
                ? 'ลงครบทุกบัญชีแล้ว'
                : `เหลือต้องเก็บอีก ${metrics.unrecordedCount} ราย`}
            </div>
          </div>

          <div className="hover-lift p-4 rounded-xl bg-[#0B111E]/90 border border-slate-800/90 hover:border-amber-700/60">
            <div className="text-xs font-medium text-slate-400">ไม่ส่งวันนี้ (0 บาท)</div>
            <div className="mt-1.5 text-2xl font-bold text-amber-400 font-mono-num">
              {metrics.zeroCount}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              เสี่ยงขาด 3+ วัน: <span className="text-rose-400 font-semibold">{riskCount} ราย</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Filter, Search & High-Density Collection Table */}
      <section className="glass-card border border-slate-800/90 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-[#151E2E]/80 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B111E] border border-slate-800 rounded-xl">
            {(
              [
                ['all', `ทั้งหมด (${metrics.activeCount})`],
                ['unrecorded', `ยังไม่ลงยอด (${metrics.unrecordedCount})`],
                ['paid', `ส่งแล้ว (${metrics.paidCount})`],
                ['zero', `ไม่ส่ง 0 บาท (${metrics.zeroCount})`],
                ['risk', `ขาด 3+ วัน (${riskCount})`],
              ] as Array<[DailyFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1 active:scale-95 ${
                  filterMode === key
                    ? key === 'risk'
                      ? 'bg-rose-950/90 text-rose-200 ring-1 ring-rose-600/70'
                      : 'bg-slate-800 text-white ring-1 ring-slate-600'
                    : key === 'risk' && riskCount > 0
                      ? 'text-rose-400 hover:bg-rose-950/40'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {key === 'risk' && riskCount > 0 && <AlertTriangle className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อลูกค้า, เบอร์โทร, ผู้ค้ำ..."
              aria-label="ค้นหาลูกค้าในตารางลงยอดรายวัน"
              className="w-full pl-9 pr-8 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-xl text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Collection Table */}
        {customers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-base font-semibold text-slate-100">ยังไม่มีข้อมูลลูกค้าในระบบ</p>
            <p className="text-sm text-slate-400">
              เริ่มต้นด้วยการเพิ่มสัญญาใหม่ หรือไปที่เมนูจัดการ CSV / กู้คืนข้อมูล เพื่อนำเข้าข้อมูล
            </p>
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-xl hover:bg-emerald-500 transition-colors"
            >
              เพิ่มลูกค้าคนแรก
            </button>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">ไม่พบรายการที่ตรงกับตัวกรอง</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilterMode('all');
              }}
              className="text-xs font-medium text-emerald-400 hover:underline"
            >
              ล้างตัวกรองทั้งหมด
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0D1422] text-xs font-semibold text-slate-400">
                  <th className="py-3 px-4">ลูกค้า / เบอร์โทร</th>
                  <th className="py-3 px-3 text-right">ต้องส่ง/วัน</th>
                  <th className="py-3 px-3 text-right">ยอดค้าง / ความคืบหน้า</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">ตัด (ทุน/กำไร)</th>
                  <th className="py-3 px-3 text-center hidden sm:table-cell">สถานะ {activeDateLabel}</th>
                  <th className="py-3 px-4 text-right">บันทึกยอดส่ง ({activeDateLabel})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filteredCustomers.map((c) => {
                  const existingEntry = paymentsForActiveDate.get(c.id);
                  const draftVal =
                    draftAmounts[c.id] !== undefined
                      ? draftAmounts[c.id]
                      : existingEntry
                        ? String(existingEntry.amount)
                        : '';
                  const isSaving = savingId === c.id;
                  const isSavedFlash = justSavedId === c.id;

                  const parsedDraft = Number(draftVal);
                  const canSaveDraft =
                    draftVal.trim() !== '' && Number.isFinite(parsedDraft) && parsedDraft >= 0;

                  const contractPct =
                    c.totalReturn > 0
                      ? Math.min(100, Math.max(0, Math.round((c.totalPaid / c.totalReturn) * 100)))
                      : 0;

                  return (
                    <tr
                      key={c.id}
                      className={`transition-colors duration-300 ${
                        isSavedFlash
                          ? 'animate-saved-flash'
                          : existingEntry && existingEntry.amount > 0
                            ? 'bg-emerald-950/15 hover:bg-slate-800/50'
                            : existingEntry && existingEntry.amount === 0
                              ? 'bg-amber-950/15 hover:bg-slate-800/50'
                              : 'hover:bg-slate-800/45'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectCustomer(c.id)}
                            className="font-semibold text-slate-100 hover:text-emerald-400 text-left inline-flex items-center gap-1 group"
                            aria-label={`เปิดสมุดบัญชี ${c.name}`}
                          >
                            <span>{c.name}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 transition-transform group-hover:translate-x-0.5" />
                          </button>
                          {c.missedStreak >= 3 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded-md">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                              ขาด {c.missedStreak} วัน
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 font-mono-num flex items-center gap-2">
                          <a
                            href={`tel:${c.phone}`}
                            className="inline-flex items-center gap-1 hover:text-emerald-400 transition-colors"
                            title="กดเพื่อโทรออก"
                          >
                            <Phone className="w-3 h-3" />
                            {formatPhoneDisplay(c.phone)}
                          </a>
                          {contractPct >= 80 && (
                            <span className="text-[10px] text-sky-300 font-sans font-medium">
                              · ใกล้ปิดยอด ({contractPct}%)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono-num font-medium text-slate-100">
                        {formatBaht(c.dailyInstallment)}
                      </td>

                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-50">
                        <div>{formatBaht(c.remainingBalance)}</div>
                        <div className="text-[11px] font-normal text-slate-400">
                          ส่งแล้ว {c.paidDays} วัน · รอบ {c.currentRound}
                        </div>
                        <div className="mt-1.5 h-1.5 w-24 ml-auto bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              contractPct >= 80 ? 'bg-sky-400' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${contractPct}%` }}
                          />
                        </div>
                      </td>

                      <td
                        className={`py-3 px-3 text-right font-mono-num font-medium hidden md:table-cell ${
                          c.cutAmount >= 0 ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {c.cutAmount > 0 ? `+${formatBaht(c.cutAmount)}` : formatBaht(c.cutAmount)}
                      </td>

                      <td className="py-3 px-3 text-center hidden sm:table-cell">
                        {existingEntry ? (
                          existingEntry.amount > 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-xs font-medium text-emerald-300">
                              <Check className="w-3 h-3" />
                              {formatBaht(existingEntry.amount)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-xs font-medium text-amber-300">
                              <X className="w-3 h-3" />
                              ไม่ส่ง (0)
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-slate-500">รอลงยอด</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={draftVal}
                            onChange={(e) =>
                              setDraftAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && canSaveDraft && !isSaving) {
                                void handleQuickSave(c.id, parsedDraft);
                              }
                            }}
                            placeholder={String(c.dailyInstallment)}
                            aria-label={`กรอกยอดส่ง ${c.name} วันที่ ${activeDateLabel}`}
                            className="w-24 px-2.5 py-1.5 text-right text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />

                          <button
                            type="button"
                            disabled={!canSaveDraft || isSaving}
                            onClick={() => void handleQuickSave(c.id, parsedDraft)}
                            aria-label={`บันทึกยอด ${c.name}`}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-700 rounded-lg hover:bg-slate-600 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
                          >
                            บันทึก
                          </button>

                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleQuickSave(c.id, c.dailyInstallment)}
                            aria-label={`ส่งเต็ม ${c.dailyInstallment} ${c.name}`}
                            className="px-2.5 py-1.5 text-xs font-semibold text-emerald-200 bg-emerald-600/25 border border-emerald-500/50 rounded-lg hover:bg-emerald-600/40 active:scale-95 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
                          >
                            ส่งเต็ม
                          </button>

                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleQuickSave(c.id, 0)}
                            aria-label={`บันทึกไม่ส่ง 0 บาท ${c.name}`}
                            className="px-2.5 py-1.5 text-xs font-semibold text-amber-300 bg-amber-950/60 border border-amber-700/60 rounded-lg hover:bg-amber-900/50 active:scale-95 disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
                          >
                            0
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}