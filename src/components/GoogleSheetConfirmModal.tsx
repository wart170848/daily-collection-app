import { AlertTriangle, FileSpreadsheet, X } from 'lucide-react';
import { SHEETS_TAB_NAMES } from '../utils/sheetsFormat';

export type PendingSheetAction =
  | {
      kind: 'create';
      title: string;
      enableAutoSync: boolean;
    }
  | {
      kind: 'sync_existing';
      spreadsheetId: string;
      spreadsheetTitle: string;
      enableAutoSync: boolean;
    };

interface GoogleSheetConfirmModalProps {
  action: PendingSheetAction;
  customersCount: number;
  paymentsCount: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function GoogleSheetConfirmModal({
  action,
  customersCount,
  paymentsCount,
  busy,
  onCancel,
  onConfirm,
}: GoogleSheetConfirmModalProps) {
  const isCreate = action.kind === 'create';
  const targetTitle = isCreate ? action.title : action.spreadsheetTitle;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gsheet-confirm-title"
    >
      <div className="bg-[#111827] border border-slate-800 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-[#151E2E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-950/70 border border-emerald-800/60 text-emerald-400 rounded-lg">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h2 id="gsheet-confirm-title" className="text-base font-bold text-slate-100">
              {isCreate
                ? 'ยืนยันการสร้างและเขียนข้อมูลลง Google Sheets'
                : 'ยืนยันการอัปเดตข้อมูลทับลงใน Google Sheets'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="ปิดหน้าต่างยืนยัน"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm text-slate-300">
          <p>
            {isCreate
              ? `ระบบจะสร้างสเปรดชีตใหม่ชื่อ "${targetTitle}" ในบัญชี Google ของคุณ และเขียนข้อมูลทั้งหมดจากสมุดคุมยอดปัจจุบันลงไป`
              : `ระบบจะล้างข้อมูลเดิมเฉพาะใน 3 แท็บด้านล่างของไฟล์ "${targetTitle}" แล้วเขียนข้อมูลล่าสุดทับลงไป`}
          </p>

          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-3.5 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">ไฟล์ปลายทาง:</span>
              <span className="font-semibold text-slate-100 text-right">{targetTitle}</span>
            </div>
            {!isCreate && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">รหัสสเปรดชีต:</span>
                <span className="font-mono text-slate-300 truncate max-w-[260px]">
                  {action.spreadsheetId}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">แท็บที่จะอัปเดต:</span>
              <span className="font-medium text-slate-100 text-right">
                {SHEETS_TAB_NAMES.summary}, {SHEETS_TAB_NAMES.daily}, {SHEETS_TAB_NAMES.blocks}
              </span>
            </div>
            <div className="flex justify-between gap-2 font-mono-num">
              <span className="text-slate-400 font-sans">จำนวนข้อมูลที่จะเขียน:</span>
              <span className="font-semibold text-slate-100">
                {customersCount} บัญชีลูกค้า · {paymentsCount} รายการรายวัน
              </span>
            </div>
          </div>

          {action.enableAutoSync && (
            <div className="flex items-start gap-2.5 p-3 bg-amber-950/45 border border-amber-800/60 rounded-lg text-xs text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                เมื่อยืนยันแล้ว ระบบจะเปิด <strong>อัปเดตอัตโนมัติแบบเรียลไทม์</strong> สำหรับเซสชันนี้
                ทุกครั้งที่มีการลงยอด แก้ไขสัญญา หรือตัดรอบ ข้อมูลใน 3 แท็บนี้จะถูกอัปเดตตามทันที
              </span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-[#0B111E] border-t border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
          >
            {busy ? 'กำลังอัปเดต Google Sheets...' : 'ยืนยันอัปเดต Google Sheets'}
          </button>
        </div>
      </div>
    </div>
  );
}
