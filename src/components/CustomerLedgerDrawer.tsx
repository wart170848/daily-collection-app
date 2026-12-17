import { useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, RefreshCw, Scissors, Trash2, X } from 'lucide-react';
import type { CustomerAccount, CustomerStatus, PaymentEntry } from '../types/ledger';
import { formatBaht, formatPhoneDisplay, parseIsoDateToThai } from '../utils/ledger';

type DrawerTab = 'entry' | 'round' | 'edit';

interface CustomerLedgerDrawerProps {
  customer: CustomerAccount | null;
  payments: PaymentEntry[];
  activeDateKey: string;
  activeDateLabel: string;
  onClose: () => void;
  onAddPayment: (
    customerId: string,
    dateKey: string,
    dateLabel: string,
    amount: number,
    note: string,
    isRoundCut?: boolean,
  ) => Promise<void>;
  onUpdatePayment: (
    customerId: string,
    paymentId: string,
    dateKey: string,
    dateLabel: string,
    amount: number,
    note: string,
  ) => Promise<void>;
  onDeletePayment: (customerId: string, paymentId: string) => Promise<void>;
  onUpdateContract: (customer: CustomerAccount) => Promise<void>;
  onCutRound: (customerId: string, dateKey: string, dateLabel: string, note: string) => Promise<void>;
  onChangeStatus: (customerId: string, status: CustomerStatus, notes: string) => Promise<void>;
  onRollover: (customer: CustomerAccount) => void;
  onQuickEditProfile?: (customer: CustomerAccount) => void;
  onDeleteCustomer: (customerId: string) => Promise<void>;
}

export function CustomerLedgerDrawer({
  customer,
  payments,
  activeDateKey,
  activeDateLabel,
  onClose,
  onAddPayment,
  onUpdatePayment,
  onDeletePayment,
  onUpdateContract,
  onCutRound,
  onChangeStatus,
  onRollover,
  onQuickEditProfile,
  onDeleteCustomer,
}: CustomerLedgerDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('entry');

  // Entry form state
  const [entryDateKey, setEntryDateKey] = useState(activeDateKey);
  const [entryDateLabel, setEntryDateLabel] = useState(activeDateLabel);
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNote, setEntryNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Inline payment editing
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPayAmount, setEditPayAmount] = useState('');
  const [editPayLabel, setEditPayLabel] = useState('');
  const [editPayKey, setEditPayKey] = useState('');

  // Contract editing
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editGName, setEditGName] = useState('');
  const [editGPhone, setEditGPhone] = useState('');
  const [editPrincipal, setEditPrincipal] = useState('');
  const [editDaily, setEditDaily] = useState('');
  const [editReturn, setEditReturn] = useState('');
  const [editNet, setEditNet] = useState('');
  const [editOpening, setEditOpening] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Confirmations
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setTab('entry');
    setEntryDateKey(activeDateKey);
    setEntryDateLabel(activeDateLabel);
    setEntryAmount(String(customer.dailyInstallment || 0));
    setEntryNote('');
    setEditingPaymentId(null);
    setConfirmClose(false);
    setConfirmDeleteCustomer(false);

    setEditName(customer.name);
    setEditPhone(customer.phone);
    setEditGName(customer.guarantorName);
    setEditGPhone(customer.guarantorPhone);
    setEditPrincipal(String(customer.principal));
    setEditDaily(String(customer.dailyInstallment));
    setEditReturn(String(customer.totalReturn));
    setEditNet(String(customer.netDisbursed));
    setEditOpening(String(customer.openingPaid));
    setEditNotes(customer.notes);
  }, [customer, activeDateKey, activeDateLabel]);

  useEffect(() => {
    if (!customer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customer, onClose]);

  if (!customer) return null;

  const isClosed = customer.status === 'closed';
  const progressPct =
    customer.totalReturn > 0
      ? Math.min(100, Math.round((customer.totalPaid / customer.totalReturn) * 100))
      : 0;

  const sortedPayments = [...payments].sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return a.seqOrder - b.seqOrder;
  });

  const handleAddEntrySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(entryAmount);
    if (!Number.isFinite(amt) || amt < 0 || !entryDateLabel.trim()) return;
    setBusy(true);
    try {
      await onAddPayment(
        customer.id,
        entryDateKey || entryDateLabel.trim(),
        entryDateLabel.trim(),
        amt,
        entryNote.trim(),
      );
      setEntryNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContract = async (e: FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setBusy(true);
    try {
      await onUpdateContract({
        ...customer,
        name: editName.trim(),
        phone: editPhone.trim(),
        guarantorName: editGName.trim(),
        guarantorPhone: editGPhone.trim(),
        principal: Math.max(0, Number(editPrincipal) || 0),
        dailyInstallment: Math.max(0, Number(editDaily) || 0),
        totalReturn: Math.max(0, Number(editReturn) || 0),
        netDisbursed: Math.max(0, Number(editNet) || 0),
        openingPaid: Math.max(0, Number(editOpening) || 0),
        notes: editNotes.trim(),
      });
      setTab('entry');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-customer-name"
    >
      <div className="bg-[#111827] w-full max-w-2xl h-full overflow-y-auto border-l border-slate-800 shadow-2xl flex flex-col">
        {/* Drawer Header */}
        <div className="sticky top-0 z-10 bg-[#151E2E] border-b border-slate-800 px-6 py-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 id="drawer-customer-name" className="text-xl font-bold text-slate-50">
                {customer.name}
              </h2>
              {onQuickEditProfile && (
                <button
                  type="button"
                  onClick={() => onQuickEditProfile(customer)}
                  aria-label={`แก้ไขรายชื่อ ${customer.name}`}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 transition-colors"
                >
                  <Pencil className="w-3 h-3" />
                  แก้ไขชื่อ
                </button>
              )}
              <span
                className={`text-xs font-semibold ${
                  isClosed
                    ? 'text-slate-400'
                    : customer.status === 'paused'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                · {isClosed ? 'ปิดบัญชีแล้ว' : customer.status === 'paused' ? 'พักชำระ' : 'กำลังผ่อน'} · รอบ {customer.currentRound}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-400 font-mono-num">
              โทร: {formatPhoneDisplay(customer.phone)}
              {customer.guarantorName ? ` · ผู้ค้ำ: ${customer.guarantorName}` : ''}
              {customer.guarantorPhone ? ` (${formatPhoneDisplay(customer.guarantorPhone)})` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดสมุดบัญชีลูกค้า"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Contract Summary Strip */}
          <div className="bg-[#0B111E] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-400">ยอดกู้ / ลูกค้าได้</div>
                <div className="font-mono-num font-semibold text-slate-100 mt-0.5">
                  {formatBaht(customer.principal)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({formatBaht(customer.netDisbursed)})
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">ส่ง/วัน · ต้องคืน</div>
                <div className="font-mono-num font-semibold text-slate-100 mt-0.5">
                  {formatBaht(customer.dailyInstallment)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {formatBaht(customer.totalReturn)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">ส่งแล้ว ({customer.paidDays} วัน)</div>
                <div className="font-mono-num font-semibold text-emerald-400 mt-0.5">
                  ฿{formatBaht(customer.totalPaid)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">ยอดค้าง · ตัด</div>
                <div className="font-mono-num font-semibold text-slate-50 mt-0.5">
                  ฿{formatBaht(customer.remainingBalance)}{' '}
                  <span
                    className={`text-xs font-medium ${
                      customer.cutAmount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    ({customer.cutAmount > 0 ? `+${formatBaht(customer.cutAmount)}` : formatBaht(customer.cutAmount)})
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400 tabular-nums">
                <span>ความคืบหน้าการชำระคืน</span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Operation Tabs */}
          {!isClosed ? (
            <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0D1422]">
              <div className="flex items-center gap-1 p-1.5 bg-[#0B111E] border-b border-slate-800">
                <button
                  type="button"
                  onClick={() => setTab('entry')}
                  className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    tab === 'entry'
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  บันทึกยอดส่ง
                </button>
                <button
                  type="button"
                  onClick={() => setTab('round')}
                  className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    tab === 'round'
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ตัดรอบ / ปิดยอด / ต่อสัญญา
                </button>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    tab === 'edit'
                      ? 'bg-slate-800 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  แก้ไขชื่อ / สัญญา
                </button>
              </div>

              {tab === 'entry' && (
                <form onSubmit={handleAddEntrySubmit} className="p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="dl-date-label" className="block text-xs font-semibold text-slate-300 mb-1">
                        วันที่ (เช่น 8-ธ.ค.)
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          id="dl-date-label"
                          type="text"
                          value={entryDateLabel}
                          onChange={(e) => {
                            setEntryDateLabel(e.target.value);
                            setEntryDateKey(e.target.value);
                          }}
                          className="w-full px-3 py-1.5 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const d = parseIsoDateToThai(new Date().toISOString().slice(0, 10));
                            setEntryDateKey(d.dateKey);
                            setEntryDateLabel(d.dateLabel);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          วันนี้
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="dl-amount" className="block text-xs font-semibold text-slate-300 mb-1">
                        ยอดส่ง (บาท)
                      </label>
                      <input
                        id="dl-amount"
                        type="number"
                        min="0"
                        step="any"
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="dl-note" className="block text-xs font-semibold text-slate-300 mb-1">
                        หมายเหตุ
                      </label>
                      <input
                        id="dl-note"
                        type="text"
                        value={entryNote}
                        onChange={(e) => setEntryNote(e.target.value)}
                        placeholder="โอน/เงินสด"
                        className="w-full px-3 py-1.5 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEntryAmount(String(customer.dailyInstallment))}
                        className="px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/70 border border-emerald-800/70 rounded-md hover:bg-emerald-900/60"
                      >
                        ส่งเต็ม ({formatBaht(customer.dailyInstallment)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntryAmount('0')}
                        className="px-2.5 py-1 text-xs font-medium text-amber-300 bg-amber-950/60 border border-amber-800/60 rounded-md hover:bg-amber-900/50"
                      >
                        ไม่ส่ง (0 บาท)
                      </button>
                      {customer.remainingBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => setEntryAmount(String(customer.remainingBalance))}
                          className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700"
                        >
                          ปิดยอดทั้งหมด ({formatBaht(customer.remainingBalance)})
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      บันทึกรายการ
                    </button>
                  </div>
                </form>
              )}

              {tab === 'round' && (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-[#111827] border border-slate-800 rounded-lg space-y-2">
                      <div className="text-sm font-semibold text-slate-100">
                        ตัดรอบบัญชี (รอบปัจจุบัน: {customer.currentRound})
                      </div>
                      <p className="text-xs text-slate-400">
                        บันทึกจุดตัดรอบในตารางพร้อมสรุปวันที่ส่งได้ ยอดค้าง และยอดตัด ณ วันนี้ และเริ่มนับรอบที่ {customer.currentRound + 1}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onCutRound(
                              customer.id,
                              activeDateKey,
                              activeDateLabel,
                              `ตัดรอบ ${customer.currentRound}`,
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        บันทึกตัดรอบ (เป็นรอบ {customer.currentRound + 1})
                      </button>
                    </div>

                    <div className="p-3.5 bg-[#111827] border border-slate-800 rounded-lg space-y-2">
                      <div className="text-sm font-semibold text-slate-100">
                        ต่อสัญญาใหม่ (Rollover)
                      </div>
                      <p className="text-xs text-slate-400">
                        เปิดสัญญาใหม่โดยคัดลอกชื่อ เบอร์โทร ผู้ค้ำ และวงเงินจากลูกค้ารายนี้ (เช่น {customer.name}(2))
                      </p>
                      <button
                        type="button"
                        onClick={() => onRollover(customer)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        ต่อสัญญาใหม่
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void onChangeStatus(
                            customer.id,
                            customer.status === 'paused' ? 'active' : 'paused',
                            customer.notes,
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-950/60 border border-amber-800/60 rounded-lg hover:bg-amber-900/50"
                      >
                        {customer.status === 'paused' ? 'กลับมาสถานะกำลังผ่อน' : 'พักชำระชั่วคราว'}
                      </button>
                    </div>

                    {!confirmClose ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClose(true)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
                      >
                        ปิดบัญชีถาวร
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-400 font-medium">ยืนยันปิดบัญชี?</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onChangeStatus(customer.id, 'closed', customer.notes);
                              setConfirmClose(false);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-600"
                        >
                          ยืนยันปิดบัญชี
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClose(false)}
                          className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-100"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'edit' && (
                <form onSubmit={handleSaveContract} className="p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ed-name" className="block text-xs font-semibold text-slate-300 mb-1">
                        ชื่อลูกค้า
                      </label>
                      <input
                        id="ed-name"
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-phone" className="block text-xs font-semibold text-slate-300 mb-1">
                        เบอร์โทร
                      </label>
                      <input
                        id="ed-phone"
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-gname" className="block text-xs font-semibold text-slate-300 mb-1">
                        ผู้ค้ำ
                      </label>
                      <input
                        id="ed-gname"
                        type="text"
                        value={editGName}
                        onChange={(e) => setEditGName(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-gphone" className="block text-xs font-semibold text-slate-300 mb-1">
                        เบอร์ผู้ค้ำ
                      </label>
                      <input
                        id="ed-gphone"
                        type="text"
                        value={editGPhone}
                        onChange={(e) => setEditGPhone(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label htmlFor="ed-prin" className="block text-xs font-semibold text-slate-300 mb-1">
                        ยอดกู้
                      </label>
                      <input
                        id="ed-prin"
                        type="number"
                        value={editPrincipal}
                        onChange={(e) => setEditPrincipal(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-daily" className="block text-xs font-semibold text-slate-300 mb-1">
                        ส่ง/วัน
                      </label>
                      <input
                        id="ed-daily"
                        type="number"
                        value={editDaily}
                        onChange={(e) => setEditDaily(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-ret" className="block text-xs font-semibold text-slate-300 mb-1">
                        ต้องคืน
                      </label>
                      <input
                        id="ed-ret"
                        type="number"
                        value={editReturn}
                        onChange={(e) => setEditReturn(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-net" className="block text-xs font-semibold text-slate-300 mb-1">
                        ลูกค้าได้
                      </label>
                      <input
                        id="ed-net"
                        type="number"
                        value={editNet}
                        onChange={(e) => setEditNet(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="ed-open" className="block text-xs font-semibold text-slate-300 mb-1">
                        ยกยอดมา
                      </label>
                      <input
                        id="ed-open"
                        type="number"
                        value={editOpening}
                        onChange={(e) => setEditOpening(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ed-notes" className="block text-xs font-semibold text-slate-300 mb-1">
                      หมายเหตุ
                    </label>
                    <input
                      id="ed-notes"
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                    {!confirmDeleteCustomer ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCustomer(true)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-400 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        ลบบัญชีลูกค้านี้
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-400 font-semibold">
                          ยืนยันย้ายไปถังขยะ?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await onDeleteCustomer(customer.id);
                              onClose();
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-700 rounded-md"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomer(false)}
                          className="text-xs text-slate-400"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
                    >
                      บันทึกการแก้ไข
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="p-4 bg-[#0B111E] border border-slate-800 rounded-xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs text-slate-400">
                  บัญชีนี้ถูกปิดสถานะแล้ว (ข้อมูลถูกเก็บเป็นประวัติถาวร) หากลูกค้ากู้ใหม่ให้กดเปิดสัญญาใหม่
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRollover(customer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    เปิดสัญญาใหม่
                  </button>
                  {!confirmDeleteCustomer && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCustomer(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg hover:bg-rose-950/80 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      ลบบัญชีนี้
                    </button>
                  )}
                </div>
              </div>

              {confirmDeleteCustomer && (
                <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs text-rose-400 font-semibold">
                    ยืนยันลบบัญชีและย้ายข้อมูลของ {customer.name} ไปที่ถังขยะ?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCustomer(false)}
                      className="px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onDeleteCustomer(customer.id);
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1 text-xs font-semibold text-white bg-rose-700 rounded-md hover:bg-rose-600"
                    >
                      ยืนยันลบ
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Daily Payment Ledger History */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100">
                ตารางส่งยอดรายวัน ({sortedPayments.length} รายการ)
              </h3>
              {customer.openingPaid > 0 && (
                <span className="text-xs text-slate-400 font-mono-num">
                  มียอดยกมาก่อนหน้า: ฿{formatBaht(customer.openingPaid)}
                </span>
              )}
            </div>

            {sortedPayments.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl text-sm text-slate-400">
                ยังไม่มีประวัติการส่งรายวันในสัญญานี้
              </div>
            ) : (
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0B111E]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#0D1422] border-b border-slate-800 text-slate-400 font-semibold">
                      <th className="py-2.5 px-3">วัน</th>
                      <th className="py-2.5 px-2 text-right">ยอดส่ง</th>
                      <th className="py-2.5 px-2 text-right">วันที่ส่งได้</th>
                      <th className="py-2.5 px-2 text-right">ยอดค้าง</th>
                      <th className="py-2.5 px-2 text-right">ตัด</th>
                      <th className="py-2.5 px-2 text-center">รอบ</th>
                      {!isClosed && <th className="py-2.5 px-3 text-right">จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {sortedPayments.map((p) => {
                      const isEditing = editingPaymentId === p.id;
                      return (
                        <tr
                          key={p.id}
                          className={`${
                            p.isRoundCut
                              ? 'bg-emerald-950/35'
                              : p.amount === 0
                                ? 'bg-amber-950/20'
                                : 'hover:bg-slate-800/45'
                          }`}
                        >
                          <td className="py-2 px-3 font-medium text-slate-200">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editPayLabel}
                                onChange={(e) => {
                                  setEditPayLabel(e.target.value);
                                  setEditPayKey(e.target.value);
                                }}
                                aria-label="แก้ไขวันที่"
                                className="w-20 px-1.5 py-0.5 bg-[#111827] border border-slate-700 rounded text-xs text-slate-100"
                              />
                            ) : (
                              <div>
                                <span>{p.dateLabel}</span>
                                {p.note && (
                                  <span className="block text-[10px] text-slate-400">{p.note}</span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-2 px-2 text-right font-mono-num font-semibold">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={editPayAmount}
                                onChange={(e) => setEditPayAmount(e.target.value)}
                                aria-label="แก้ไขยอดส่ง"
                                className="w-20 px-1.5 py-0.5 text-right bg-[#111827] border border-slate-700 rounded text-xs text-slate-100"
                              />
                            ) : (
                              <span
                                className={
                                  p.amount > 0 ? 'text-emerald-400' : 'text-amber-400'
                                }
                              >
                                {formatBaht(p.amount)}
                              </span>
                            )}
                          </td>

                          <td className="py-2 px-2 text-right font-mono-num text-slate-300">
                            {p.paidDaysSnapshot}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num text-slate-100">
                            {formatBaht(p.remainingSnapshot)}
                          </td>
                          <td
                            className={`py-2 px-2 text-right font-mono-num ${
                              p.cutSnapshot >= 0 ? 'text-emerald-400' : 'text-slate-400'
                            }`}
                          >
                            {p.cutSnapshot > 0
                              ? `+${formatBaht(p.cutSnapshot)}`
                              : formatBaht(p.cutSnapshot)}
                          </td>
                          <td className="py-2 px-2 text-center font-mono-num text-slate-400">
                            {p.isRoundCut ? `รอบ ${p.roundNumber}` : p.roundNumber}
                          </td>

                          {!isClosed && (
                            <td className="py-2 px-3 text-right">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      const val = Number(editPayAmount);
                                      if (!Number.isFinite(val) || val < 0) return;
                                      setBusy(true);
                                      try {
                                        await onUpdatePayment(
                                          customer.id,
                                          p.id,
                                          editPayKey || p.dateKey,
                                          editPayLabel.trim() || p.dateLabel,
                                          val,
                                          p.note,
                                        );
                                        setEditingPaymentId(null);
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                    aria-label="บันทึกการแก้ไขรายการ"
                                    className="p-1 text-emerald-400 hover:bg-emerald-950 rounded"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPaymentId(null)}
                                    aria-label="ยกเลิกการแก้ไข"
                                    className="p-1 text-slate-400 hover:bg-slate-800 rounded"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPaymentId(p.id);
                                      setEditPayAmount(String(p.amount));
                                      setEditPayLabel(p.dateLabel);
                                      setEditPayKey(p.dateKey);
                                    }}
                                    aria-label={`แก้ไขรายการวันที่ ${p.dateLabel}`}
                                    className="p-1 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      setBusy(true);
                                      try {
                                        await onDeletePayment(customer.id, p.id);
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                    aria-label={`ลบรายการวันที่ ${p.dateLabel}`}
                                    className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-950/60 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
