import { useMemo, useState } from 'react';
import { ArrowUpDown, BookOpen, Pencil, Search, Trash2 } from 'lucide-react';
import type { CustomerAccount, CustomerStatus } from '../types/ledger';
import { formatBaht, formatPhoneDisplay } from '../utils/ledger';

type StatusFilter = 'all' | CustomerStatus;
type SortKey = 'sortOrder' | 'remainingDesc' | 'nameAsc' | 'missedDesc';

interface CustomerDirectoryViewProps {
  customers: CustomerAccount[];
  onSelectCustomer: (customerId: string) => void;
  onEditCustomer: (customer: CustomerAccount) => void;
  onRequestDeleteCustomer: (customer: CustomerAccount) => void;
  onOpenNewCustomer: () => void;
}

export function CustomerDirectoryView({
  customers,
  onSelectCustomer,
  onEditCustomer,
  onRequestDeleteCustomer,
  onOpenNewCustomer,
}: CustomerDirectoryViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('sortOrder');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    let active = 0;
    let closed = 0;
    let paused = 0;
    for (const c of customers) {
      if (c.status === 'closed') closed++;
      else if (c.status === 'paused') paused++;
      else active++;
    }
    return { all: customers.length, active, closed, paused };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.guarantorName.toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortKey === 'remainingDesc') return b.remainingBalance - a.remainingBalance;
      if (sortKey === 'nameAsc') return a.name.localeCompare(b.name, 'th');
      if (sortKey === 'missedDesc') return b.missedStreak - a.missedStreak;
      return a.sortOrder - b.sortOrder;
    });

    return list;
  }, [customers, statusFilter, sortKey, searchQuery]);

  const statusLabel = (status: CustomerStatus) => {
    if (status === 'closed') return { text: 'ปิดบัญชี', cls: 'text-slate-400' };
    if (status === 'paused') return { text: 'พักชำระ', cls: 'text-amber-400' };
    return { text: 'กำลังผ่อน', cls: 'text-emerald-400' };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-50 tracking-[0.01em]">ทะเบียนลูกค้าทั้งหมด</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            ตรวจสอบรายละเอียดสัญญา ยอดปล่อยกู้ ยอดที่ต้องคืน ยอดค้าง แก้ไขชื่อ หรือเปิดสมุดบัญชีรายบุคคล
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewCustomer}
          className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          + เพิ่มลูกค้าใหม่
        </button>
      </div>

      <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-[#151E2E] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B111E] border border-slate-800 rounded-lg">
            {(
              [
                ['active', `กำลังผ่อน (${counts.active})`],
                ['paused', `พักชำระ (${counts.paused})`],
                ['closed', `ปิดบัญชีแล้ว (${counts.closed})`],
                ['all', `ทั้งหมด (${counts.all})`],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === key
                    ? 'bg-slate-800 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ, เบอร์, ผู้ค้ำ..."
                aria-label="ค้นหาลูกค้าในทะเบียน"
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="relative inline-flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                aria-label="เรียงลำดับลูกค้า"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
                className="pl-8 pr-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="sortOrder">เรียงตามลำดับในไฟล์</option>
                <option value="remainingDesc">ยอดค้างมากไปน้อย</option>
                <option value="missedDesc">ขาดส่งต่อเนื่องมากสุด</option>
                <option value="nameAsc">ชื่อลูกค้า ก-ฮ</option>
              </select>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">ไม่พบข้อมูลลูกค้าในหมวดนี้</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="text-xs font-medium text-emerald-400 hover:underline"
            >
              แสดงลูกค้าทั้งหมด
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0D1422] text-xs font-semibold text-slate-400">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-3">ชื่อลูกค้า / เบอร์</th>
                  <th className="py-3 px-3 text-right">ยอดกู้</th>
                  <th className="py-3 px-3 text-right hidden md:table-cell">ลูกค้าได้</th>
                  <th className="py-3 px-3 text-right">ส่ง/วัน</th>
                  <th className="py-3 px-3 text-right hidden lg:table-cell">ต้องคืน</th>
                  <th className="py-3 px-3 text-right">ส่งแล้ว (วัน)</th>
                  <th className="py-3 px-3 text-right">ยอดค้าง</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">ตัด</th>
                  <th className="py-3 px-3 text-center">สถานะ</th>
                  <th className="py-3 px-4 text-right">สมุดบัญชี</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filtered.map((c, idx) => {
                  const st = statusLabel(c.status);
                  return (
                    <tr key={c.id} className="hover:bg-slate-800/45 transition-colors">
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono-num">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectCustomer(c.id)}
                          className="font-semibold text-slate-100 hover:text-emerald-400 text-left"
                        >
                          {c.name}
                        </button>
                        <div className="text-xs text-slate-400 font-mono-num">
                          {formatPhoneDisplay(c.phone)}
                          {c.guarantorName ? ` · ค้ำ: ${c.guarantorName}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-300">
                        {formatBaht(c.principal)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-400 hidden md:table-cell">
                        {formatBaht(c.netDisbursed)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-100 font-medium">
                        {formatBaht(c.dailyInstallment)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-300 hidden lg:table-cell">
                        {formatBaht(c.totalReturn)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-300">
                        {formatBaht(c.totalPaid)}
                        <div className="text-[11px] text-slate-400">{c.paidDays} วัน</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-50">
                        {formatBaht(c.remainingBalance)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono-num hidden sm:table-cell ${
                          c.cutAmount >= 0 ? 'text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {c.cutAmount > 0 ? `+${formatBaht(c.cutAmount)}` : formatBaht(c.cutAmount)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`text-xs font-medium ${st.cls} whitespace-nowrap`}>
                          {st.text} · รอบ {c.currentRound}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditCustomer(c)}
                            aria-label={`แก้ไขรายชื่อ ${c.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#0B111E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            แก้ไขชื่อ
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectCustomer(c.id)}
                            aria-label={`เปิดสมุดบัญชี ${c.name}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B111E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            จัดการ
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteCustomer(c)}
                            aria-label={`ลบรายชื่อ ${c.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg hover:bg-rose-950/80 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            ลบ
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
