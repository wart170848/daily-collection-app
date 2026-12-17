import { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck, Trash2, X } from 'lucide-react';
import type { CustomerAccount } from '../types/ledger';
import { formatBaht } from '../utils/ledger';

interface DeleteCustomerModalProps {
  customer: CustomerAccount;
  paymentsCount: number;
  onClose: () => void;
  onConfirmDelete: (customerId: string) => Promise<void>;
}

export function DeleteCustomerModal({
  customer,
  paymentsCount,
  onClose,
  onConfirmDelete,
}: DeleteCustomerModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleConfirm = async () => {
    setError('');
    setBusy(true);
    try {
      await onConfirmDelete(customer.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบบัญชีลูกค้าได้');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-customer-modal-title"
    >
      <div className="bg-[#111827] border border-slate-800 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-rose-950/70 border border-rose-800/60 text-rose-400 rounded-lg">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h2 id="delete-customer-modal-title" className="text-base font-bold text-slate-100">
              ยืนยันการลบรายชื่อลูกค้า
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่างยืนยันการลบ"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-sm text-slate-300">
          {error && (
            <div className="p-3 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg">
              {error}
            </div>
          )}

          <p>
            คุณต้องการลบรายชื่อ <strong className="text-slate-50">{customer.name}</strong>{' '}
            ออกจากรายการใช้งานใช่หรือไม่?
          </p>

          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-3.5 space-y-1.5 text-xs font-mono-num">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-sans">ยอดกู้ / ยอดค้างคงเหลือ:</span>
              <span className="font-semibold text-slate-100">
                ฿{formatBaht(customer.principal)} / ฿{formatBaht(customer.remainingBalance)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 font-sans">ประวัติการส่งที่จะย้ายไปถังขยะ:</span>
              <span className="font-semibold text-rose-400">{paymentsCount} รายการ</span>
            </div>
          </div>

          <div className="flex items-start gap-2 p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-lg text-xs text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              ระบบจะสำรองข้อมูลของลูกค้ารายนี้เก็บไว้ใน <strong>ถังขยะ</strong> และสร้างจุดสำรองให้อัตโนมัติ สามารถกู้คืนภายหลังได้หากเผลอลบ
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#0B111E] border-t border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-600 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {busy ? 'กำลังลบ...' : 'ยืนยันลบบัญชีนี้'}
          </button>
        </div>
      </div>
    </div>
  );
}
