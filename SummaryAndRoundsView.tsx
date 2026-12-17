import { useMemo } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import { computePortfolioMetrics, formatBaht, formatPhoneDisplay } from '../utils/ledger';

interface SummaryAndRoundsViewProps {
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  onSelectCustomer: (customerId: string) => void;
  onJumpToDate: (dateKey: string, dateLabel: string) => void;
}

export function SummaryAndRoundsView({
  customers,
  payments,
  onSelectCustomer,
  onJumpToDate,
}: SummaryAndRoundsViewProps) {
  const portfolio = useMemo(() => computePortfolioMetrics(customers), [customers]);

  const dailyReport = useMemo(() => {
    const byDate = new Map<
      string,
      { dateKey: string; dateLabel: string; total: number; paidCount: number; zeroCount: number }
    >();
    for (const p of payments) {
      if (!p.dateKey || p.dateKey === '00-00') continue;
      const cur = byDate.get(p.dateKey) ?? {
        dateKey: p.dateKey,
        dateLabel: p.dateLabel,
        total: 0,
        paidCount: 0,
        zeroCount: 0,
      };
      cur.total += p.amount;
      if (p.amount > 0) cur.paidCount += 1;
      else if (!p.isRoundCut) cur.zeroCount += 1;
      byDate.set(p.dateKey, cur);
    }
    return Array.from(byDate.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 20);
  }, [payments]);

  const missedWatchlist = useMemo(
    () =>
      customers
        .filter((c) => c.status === 'active' && c.missedStreak >= 3)
        .sort((a, b) => b.missedStreak - a.missedStreak),
    [customers],
  );

  const nearPayoff = useMemo(
    () =>
      customers
        .filter(
          (c) =>
            c.status === 'active' &&
            c.remainingBalance > 0 &&
            c.dailyInstallment > 0 &&
            c.remainingBalance <= c.dailyInstallment * 4,
        )
        .sort((a, b) => a.remainingBalance - b.remainingBalance),
    [customers],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-50 tracking-[0.01em]">
          สรุปภาพรวมบัญชีและรายงานรายวัน
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          สรุปยอดปล่อยกู้ ยอดเก็บได้จริง ยอดค้างรับคงเหลือ และติดตามลูกค้าขาดส่งต่อเนื่อง
        </p>
      </div>

      {/* 4 Portfolio KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">ยอดปล่อยกู้รวม (ต้นสัญญา)</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-50 font-mono-num">
            ฿{formatBaht(portfolio.totalPrincipal)}
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono-num">
            จ่ายจริงสุทธิ ฿{formatBaht(portfolio.totalNetDisbursed)} · {portfolio.totalAccounts} สัญญา
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">ยอดต้องคืนรวมทั้งหมด</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-50 font-mono-num">
            ฿{formatBaht(portfolio.totalExpectedReturn)}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            กำลังผ่อน {portfolio.activeAccounts} · ปิดแล้ว {portfolio.closedAccounts}
          </div>
        </div>

        <div className="bg-emerald-950/35 border border-emerald-800/60 rounded-xl p-4">
          <div className="text-xs font-medium text-emerald-300">ยอดเก็บได้สะสม</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-400 font-mono-num">
            ฿{formatBaht(portfolio.totalCollected)}
          </div>
          <div className="mt-1 text-xs text-emerald-300/80 font-mono-num">
            คิดเป็น{' '}
            {portfolio.totalExpectedReturn > 0
              ? Math.round((portfolio.totalCollected / portfolio.totalExpectedReturn) * 100)
              : 0}
            % ของยอดต้องคืน
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-400">ยอดค้างรับคงเหลือ</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-50 font-mono-num">
            ฿{formatBaht(portfolio.totalRemaining)}
          </div>
          <div
            className={`mt-1 text-xs font-mono-num font-medium ${
              portfolio.totalCutNet >= 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            ตัดสุทธิรวม:{' '}
            {portfolio.totalCutNet > 0
              ? `+${formatBaht(portfolio.totalCutNet)}`
              : formatBaht(portfolio.totalCutNet)}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Daily Collection Breakdown */}
        <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E]">
            <h2 className="text-base font-bold text-slate-100">สรุปยอดเก็บแยกตามวัน</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#0D1422] border-b border-slate-800 text-xs font-semibold text-slate-400">
                  <th className="py-2.5 px-4">วันที่</th>
                  <th className="py-2.5 px-3 text-right">ยอดเก็บได้จริง</th>
                  <th className="py-2.5 px-3 text-right">ส่ง (ราย)</th>
                  <th className="py-2.5 px-3 text-right">ไม่ส่ง (ราย)</th>
                  <th className="py-2.5 px-4 text-right">ดูรายการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {dailyReport.map((row) => (
                  <tr key={row.dateKey} className="hover:bg-slate-800/45 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-slate-100">{row.dateLabel}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-emerald-400">
                      ฿{formatBaht(row.total)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300">
                      {row.paidCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-amber-400">
                      {row.zeroCount}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onJumpToDate(row.dateKey, row.dateLabel)}
                        className="text-xs font-medium text-emerald-400 hover:underline whitespace-nowrap"
                      >
                        เปิดลงยอดวันนั้น
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Watchlists */}
        <div className="space-y-6">
          <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-100">
                ติดตามเร่งด่วน — ขาดส่งต่อเนื่อง ({missedWatchlist.length} ราย)
              </h2>
            </div>
            {missedWatchlist.length === 0 ? (
              <div className="p-6 text-sm text-slate-400 text-center">
                ไม่มีลูกค้าที่ขาดส่งต่อเนื่อง 3 วันขึ้นไป
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                {missedWatchlist.slice(0, 15).map((c) => (
                  <div
                    key={c.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/45 transition-colors"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.id)}
                        className="text-sm font-semibold text-slate-100 hover:text-emerald-400"
                      >
                        {c.name}
                      </button>
                      <div className="text-xs text-slate-400 font-mono-num">
                        {formatPhoneDisplay(c.phone)} · ค้าง ฿{formatBaht(c.remainingBalance)}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-rose-400 whitespace-nowrap">
                      ขาดส่ง {c.missedStreak} วันติด
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-100">
                ใกล้ปิดยอด / พร้อมต่อสัญญา ({nearPayoff.length} ราย)
              </h2>
            </div>
            {nearPayoff.length === 0 ? (
              <div className="p-6 text-sm text-slate-400 text-center">
                ยังไม่มีบัญชีที่ค้างน้อยกว่า 4 งวด
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                {nearPayoff.map((c) => (
                  <div
                    key={c.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/45 transition-colors"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(c.id)}
                        className="text-sm font-semibold text-slate-100 hover:text-emerald-400"
                      >
                        {c.name}
                      </button>
                      <div className="text-xs text-slate-400 font-mono-num">
                        ส่งวันละ ฿{formatBaht(c.dailyInstallment)} · ตัด {formatBaht(c.cutAmount)}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-emerald-400 font-mono-num whitespace-nowrap">
                      เหลือ ฿{formatBaht(c.remainingBalance)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
