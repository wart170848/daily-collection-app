import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CustomerAccount } from '../types/ledger';
import { suggestLoanTerms } from '../utils/ledger';

interface NewCustomerModalProps {
  isOpen: boolean;
  defaultDateLabel: string;
  initialTemplate?: Partial<CustomerAccount> | null;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    phone: string;
    guarantorName: string;
    guarantorPhone: string;
    principal: number;
    dailyInstallment: number;
    totalReturn: number;
    netDisbursed: number;
    openingPaid: number;
    startDateLabel: string;
    notes: string;
  }) => Promise<void>;
}

const PRINCIPAL_PRESETS = [2000, 3000, 5000, 10000, 15000, 20000, 40000];

export function NewCustomerModal({
  isOpen,
  defaultDateLabel,
  initialTemplate,
  onClose,
  onCreate,
}: NewCustomerModalProps) {
  const initialPrincipal = initialTemplate?.principal ?? 5000;
  const initialSuggested = suggestLoanTerms(initialPrincipal);

  const [name, setName] = useState(initialTemplate?.name ?? '');
  const [phone, setPhone] = useState(initialTemplate?.phone ?? '');
  const [guarantorName, setGuarantorName] = useState(initialTemplate?.guarantorName ?? '');
  const [guarantorPhone, setGuarantorPhone] = useState(initialTemplate?.guarantorPhone ?? '');
  const [principal, setPrincipal] = useState(String(initialPrincipal));
  const [dailyInstallment, setDailyInstallment] = useState(
    String(initialTemplate?.dailyInstallment ?? initialSuggested.dailyInstallment),
  );
  const [totalReturn, setTotalReturn] = useState(
    String(initialTemplate?.totalReturn ?? initialSuggested.totalReturn),
  );
  const [netDisbursed, setNetDisbursed] = useState(
    String(initialTemplate?.netDisbursed ?? initialSuggested.netDisbursed),
  );
  const [openingPaid, setOpeningPaid] = useState('0');
  const [startDateLabel, setStartDateLabel] = useState(defaultDateLabel);
  const [notes, setNotes] = useState(initialTemplate?.notes ?? '');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const applyPrincipalPreset = (val: number) => {
    setPrincipal(String(val));
    const s = suggestLoanTerms(val);
    setDailyInstallment(String(s.dailyInstallment));
    setTotalReturn(String(s.totalReturn));
    setNetDisbursed(String(s.netDisbursed));
  };

  const handlePrincipalChange = (raw: string) => {
    setPrincipal(raw);
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      const s = suggestLoanTerms(num);
      setDailyInstallment(String(s.dailyInstallment));
      setTotalReturn(String(s.totalReturn));
      setNetDisbursed(String(s.netDisbursed));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('กรุณากรอกชื่อลูกค้า');
      return;
    }

    const pNum = Number(principal);
    const dNum = Number(dailyInstallment);
    const rNum = Number(totalReturn);
    const nNum = Number(netDisbursed);
    const oNum = Number(openingPaid || 0);

    if (!Number.isFinite(pNum) || pNum <= 0) {
      setErrorMsg('ยอดกู้ต้องมากกว่า 0 บาท');
      return;
    }
    if (!Number.isFinite(dNum) || dNum < 0 || !Number.isFinite(rNum) || rNum <= 0) {
      setErrorMsg('กรุณาตรวจสอบยอดที่ต้องส่งและยอดที่ต้องคืนให้ถูกต้อง');
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        name: cleanName,
        phone: phone.trim(),
        guarantorName: guarantorName.trim(),
        guarantorPhone: guarantorPhone.trim(),
        principal: pNum,
        dailyInstallment: dNum,
        totalReturn: rNum,
        netDisbursed: Number.isFinite(nNum) ? nNum : pNum * 0.9,
        openingPaid: Number.isFinite(oNum) && oNum >= 0 ? oNum : 0,
        startDateLabel: startDateLabel.trim() || defaultDateLabel,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-customer-title"
    >
      <div className="bg-[#111827] border border-slate-800 rounded-xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#151E2E]">
          <h2 id="new-customer-title" className="text-lg font-bold text-slate-100">
            {initialTemplate ? 'ต่อสัญญาใหม่ (Rollover)' : 'เพิ่มลูกค้า / เปิดสัญญาใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเพิ่มลูกค้า"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 text-sm text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nc-name" className="block text-xs font-semibold text-slate-300 mb-1">
                ชื่อลูกค้า *
              </label>
              <input
                id="nc-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น สมชาย หรือ ทิพวรรณ(2)"
                className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="nc-phone" className="block text-xs font-semibold text-slate-300 mb-1">
                เบอร์โทรลูกค้า
              </label>
              <input
                id="nc-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="เช่น 0857721665"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nc-gname" className="block text-xs font-semibold text-slate-300 mb-1">
                ผู้ค้ำประกัน
              </label>
              <input
                id="nc-gname"
                type="text"
                value={guarantorName}
                onChange={(e) => setGuarantorName(e.target.value)}
                placeholder="ชื่อผู้ค้ำ (ถ้ามี)"
                className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="nc-gphone" className="block text-xs font-semibold text-slate-300 mb-1">
                เบอร์โทรผู้ค้ำ
              </label>
              <input
                id="nc-gphone"
                type="text"
                value={guarantorPhone}
                onChange={(e) => setGuarantorPhone(e.target.value)}
                placeholder="เบอร์โทรผู้ค้ำ"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">เลือกยอดกู้ด่วน (คำนวณสัดส่วนอัตโนมัติ)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRINCIPAL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyPrincipalPreset(preset)}
                  className={`px-2.5 py-1 text-xs font-mono-num rounded-md border transition-colors ${
                    Number(principal) === preset
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-[#0B111E] text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {preset.toLocaleString('th-TH')}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="nc-principal" className="block text-xs font-semibold text-slate-300 mb-1">
                  ยอดกู้ *
                </label>
                <input
                  id="nc-principal"
                  type="number"
                  min="0"
                  value={principal}
                  onChange={(e) => handlePrincipalChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="nc-daily" className="block text-xs font-semibold text-slate-300 mb-1">
                  ส่ง/วัน (5%)
                </label>
                <input
                  id="nc-daily"
                  type="number"
                  min="0"
                  value={dailyInstallment}
                  onChange={(e) => setDailyInstallment(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="nc-return" className="block text-xs font-semibold text-slate-300 mb-1">
                  ต้องคืน (120%)
                </label>
                <input
                  id="nc-return"
                  type="number"
                  min="0"
                  value={totalReturn}
                  onChange={(e) => setTotalReturn(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="nc-net" className="block text-xs font-semibold text-slate-300 mb-1">
                  ลูกค้าได้ (90%)
                </label>
                <input
                  id="nc-net"
                  type="number"
                  min="0"
                  value={netDisbursed}
                  onChange={(e) => setNetDisbursed(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nc-start" className="block text-xs font-semibold text-slate-300 mb-1">
                วันเริ่มสัญญา
              </label>
              <input
                id="nc-start"
                type="text"
                value={startDateLabel}
                onChange={(e) => setStartDateLabel(e.target.value)}
                placeholder="เช่น 8-ธ.ค."
                className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label htmlFor="nc-opening" className="block text-xs font-semibold text-slate-300 mb-1">
                ยอดส่งมาแล้วก่อนหน้า (ยกยอด)
              </label>
              <input
                id="nc-opening"
                type="number"
                min="0"
                value={openingPaid}
                onChange={(e) => setOpeningPaid(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="nc-notes" className="block text-xs font-semibold text-slate-300 mb-1">
              หมายเหตุเพิ่มเติม
            </label>
            <input
              id="nc-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="รายละเอียดสถานที่เก็บเงิน หรือเงื่อนไขพิเศษ"
              className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกสัญญาใหม่'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
