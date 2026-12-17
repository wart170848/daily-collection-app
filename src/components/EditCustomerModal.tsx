import { useEffect, useState, type FormEvent } from 'react';
import { UserCog, X } from 'lucide-react';
import type { CustomerAccount } from '../types/ledger';

interface EditCustomerModalProps {
  customer: CustomerAccount;
  onClose: () => void;
  onSave: (updated: CustomerAccount) => Promise<void>;
}

export function EditCustomerModal({ customer, onClose, onSave }: EditCustomerModalProps) {
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [guarantorName, setGuarantorName] = useState(customer.guarantorName);
  const [guarantorPhone, setGuarantorPhone] = useState(customer.guarantorPhone);
  const [notes, setNotes] = useState(customer.notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('กรุณากรอกชื่อลูกค้า');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onSave({
        ...customer,
        name: cleanName,
        phone: phone.trim(),
        guarantorName: guarantorName.trim(),
        guarantorPhone: guarantorPhone.trim(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-customer-modal-title"
    >
      <div className="bg-[#111827] border border-slate-800 rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-950/70 border border-emerald-800/60 text-emerald-400 rounded-lg">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <h2 id="edit-customer-modal-title" className="text-base font-bold text-slate-100">
                แก้ไขรายชื่อและข้อมูลติดต่อ
              </h2>
              <p className="text-xs text-slate-400">อัปเดตชื่อ เบอร์โทร ผู้ค้ำ และหมายเหตุ</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่างแก้ไขรายชื่อ"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="quick-edit-name" className="block text-xs font-semibold text-slate-300 mb-1">
              ชื่อลูกค้า *
            </label>
            <input
              id="quick-edit-name"
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label htmlFor="quick-edit-phone" className="block text-xs font-semibold text-slate-300 mb-1">
              เบอร์โทรลูกค้า
            </label>
            <input
              id="quick-edit-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xxxxxxxx"
              className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="quick-edit-gname" className="block text-xs font-semibold text-slate-300 mb-1">
                ชื่อผู้ค้ำ
              </label>
              <input
                id="quick-edit-gname"
                type="text"
                value={guarantorName}
                onChange={(e) => setGuarantorName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="quick-edit-gphone" className="block text-xs font-semibold text-slate-300 mb-1">
                เบอร์ผู้ค้ำ
              </label>
              <input
                id="quick-edit-gphone"
                type="text"
                value={guarantorPhone}
                onChange={(e) => setGuarantorPhone(e.target.value)}
                placeholder="08xxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono-num bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="quick-edit-notes" className="block text-xs font-semibold text-slate-300 mb-1">
              หมายเหตุ
            </label>
            <input
              id="quick-edit-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
              className="w-full px-3 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
