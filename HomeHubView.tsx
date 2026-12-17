import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarCheck2,
  DatabaseBackup,
  FileSpreadsheet,
  Plus,
  Users,
} from 'lucide-react';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import { computeDailyCollectionMetrics, formatBaht } from '../utils/ledger';

type HubTargetView = 'daily' | 'customers' | 'summary' | 'backup' | 'csv';

interface HomeHubViewProps {
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  activeDateKey: string;
  activeDateLabel: string;
  snapshotsCount: number;
  trashCount: number;
  onNavigate: (view: HubTargetView) => void;
  onOpenNewCustomer: () => void;
}

export function HomeHubView({
  customers,
  payments,
  activeDateKey,
  activeDateLabel,
  snapshotsCount,
  trashCount,
  onNavigate,
  onOpenNewCustomer,
}: HomeHubViewProps) {
  const dailyMetrics = computeDailyCollectionMetrics(
    customers,
    payments.filter((p) => p.dateKey === activeDateKey),
    activeDateKey,
    activeDateLabel,
  );

  const activeCustomers = customers.filter((c) => c.status !== 'closed');
  const riskCount = activeCustomers.filter((c) => c.missedStreak >= 3).length;
  const totalRemaining = activeCustomers.reduce((sum, c) => sum + c.remainingBalance, 0);
  const collectionRate =
    dailyMetrics.expectedTarget > 0
      ? Math.min(999, Math.round((dailyMetrics.collectedAmount / dailyMetrics.expectedTarget) * 100))
      : 0;

  const cards: Array<{
    id: HubTargetView;
    title: string;
    subtitle: string;
    badge: string;
    icon: typeof CalendarCheck2;
    accent: string;
    borderHover: string;
  }> = [
    {
      id: 'daily',
      title: 'ลงยอดส่งรายวัน',
      subtitle: `บันทึกยอดประจำวัน ${activeDateLabel} พร้อมปุ่มส่งเต็ม/ไม่ส่ง และคัดลอกสรุปเข้า LINE`,
      badge: `รอลงยอด ${dailyMetrics.unrecordedCount} ราย`,
      icon: CalendarCheck2,
      accent: 'from-emerald-600/25 to-emerald-950/30 text-emerald-300 border-emerald-500/40',
      borderHover: 'hover:border-emerald-400/70',
    },
    {
      id: 'customers',
      title: 'ทะเบียนลูกค้า',
      subtitle: 'ค้นหา ดูรายละเอียดสัญญา แก้ไขข้อมูลลูกค้า และจัดการบัญชีทั้งหมด',
      badge: `เปิดอยู่ ${activeCustomers.length} บัญชี`,
      icon: Users,
      accent: 'from-sky-600/25 to-sky-950/30 text-sky-300 border-sky-500/40',
      borderHover: 'hover:border-sky-400/70',
    },
    {
      id: 'summary',
      title: 'สรุปและตัดรอบ',
      subtitle: 'ดูภาพรวมทุน-กำไร รายงานตามวันที่ และจัดการรอบการส่งของลูกค้า',
      badge: `ยอดค้างรวม ฿${formatBaht(totalRemaining)}`,
      icon: BarChart3,
      accent: 'from-violet-600/25 to-violet-950/30 text-violet-300 border-violet-500/40',
      borderHover: 'hover:border-violet-400/70',
    },
    {
      id: 'backup',
      title: 'สำรองและกู้คืน',
      subtitle: 'สร้างจุดสำรอง กู้คืนข้อมูลที่เผลอลบ และนำเข้า/ส่งออกไฟล์ .json',
      badge:
        trashCount > 0 ? `ถังขยะ ${trashCount} รายการ` : `จุดสำรอง ${snapshotsCount} รายการ`,
      icon: DatabaseBackup,
      accent: 'from-amber-600/25 to-amber-950/30 text-amber-300 border-amber-500/40',
      borderHover: 'hover:border-amber-400/70',
    },
    {
      id: 'csv',
      title: 'CSV / Google Sheets',
      subtitle: 'นำเข้า-ส่งออกไฟล์ CSV และเชื่อมต่อซิงก์เรียลไทม์กับ Google Sheets',
      badge: 'จัดการข้อมูลตาราง',
      icon: FileSpreadsheet,
      accent: 'from-teal-600/25 to-teal-950/30 text-teal-300 border-teal-500/40',
      borderHover: 'hover:border-teal-400/70',
    },
  ];

  return (
    <div className="space-y-6 animate-float-in">
      {/* Hero Banner */}
      <section className="glass-card border border-slate-800/90 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            หน้าหลักระบบบัญชีส่งรายวัน · {activeDateLabel}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-50 tracking-tight">
            เลือกงานที่ต้องการทำวันนี้
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            สรุปยอดเก็บวันนี้ได้แล้ว{' '}
            <span className="font-mono-num font-bold text-emerald-400">
              ฿{formatBaht(dailyMetrics.collectedAmount)}
            </span>{' '}
            จากเป้า{' '}
            <span className="font-mono-num font-semibold text-slate-200">
              ฿{formatBaht(dailyMetrics.expectedTarget)}
            </span>{' '}
            ({collectionRate}%)
            {riskCount > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 text-rose-400 font-medium">
                <AlertTriangle className="w-3.5 h-3.5" />
                มีลูกหนี้ขาดส่ง 3+ วัน จำนวน {riskCount} ราย
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('daily')}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-500 glow-emerald transition-all active:scale-95"
          >
            <CalendarCheck2 className="w-4 h-4" />
            เริ่มลงยอดวันนี้
          </button>
          <button
            type="button"
            onClick={onOpenNewCustomer}
            className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-100 bg-slate-800 border border-slate-700 rounded-xl hover:bg-slate-700 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            เพิ่มลูกค้าใหม่
          </button>
        </div>
      </section>

      {/* Main Navigation Cards Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`group hover-lift text-left glass-card border border-slate-800/90 ${card.borderHover} rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl bg-gradient-to-br border flex items-center justify-center ${card.accent}`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="px-2.5 py-1 text-[11px] font-semibold rounded-full bg-[#0B111E] border border-slate-700 text-slate-300 font-mono-num">
                    {card.badge}
                  </span>
                </div>

                <div>
                  <h2 className="text-lg font-bold text-slate-50 group-hover:text-emerald-300 transition-colors">
                    {card.title}
                  </h2>
                  <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                    {card.subtitle}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 pt-2 border-t border-slate-800/70">
                <span>กดเข้าไปใช้งาน</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}