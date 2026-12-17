import { useMemo, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Unlink,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LinkedSheetConfig } from '../services/googleSheets';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  parseThaiLedgerCsv,
  serializeToFlatSummaryCsv,
  serializeToOriginalBlockCsv,
  type ParsedCsvWorkspace,
} from '../utils/csvCodec';
import { parseSpreadsheetId, SHEETS_TAB_NAMES } from '../utils/sheetsFormat';
import { GoogleSignInButton } from './GoogleSignInButton';

interface CsvManagerViewProps {
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  onImportParsed: (parsed: ParsedCsvWorkspace, mode: 'replace' | 'merge') => Promise<void>;
  onResetDefaultCsv: () => Promise<void>;
  user: User | null;
  sheetTokenReady: boolean;
  linkedSheet: LinkedSheetConfig | null;
  sheetAutoSyncActive: boolean;
  sheetSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  sheetLastSyncedAt: string | null;
  sheetError: string;
  onGoogleConnect: () => Promise<boolean>;
  onRequestCreateSheet: (title: string, enableAutoSync: boolean) => void;
  onRequestLinkExistingSheet: (spreadsheetId: string, enableAutoSync: boolean) => Promise<void>;
  onRequestManualSheetSync: () => void;
  onPauseSheetAutoSync: () => void;
  onUnlinkSheet: () => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function CsvManagerView({
  customers,
  payments,
  onImportParsed,
  onResetDefaultCsv,
  user,
  sheetTokenReady,
  linkedSheet,
  sheetAutoSyncActive,
  sheetSyncStatus,
  sheetLastSyncedAt,
  sheetError,
  onGoogleConnect,
  onRequestCreateSheet,
  onRequestLinkExistingSheet,
  onRequestManualSheetSync,
  onPauseSheetAutoSync,
  onUnlinkSheet,
}: CsvManagerViewProps) {
  const [preview, setPreview] = useState<ParsedCsvWorkspace | null>(null);
  const [fileName, setFileName] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const [newSheetTitle, setNewSheetTitle] = useState('สมุดคุมยอดส่งรายวัน — บัญชีสินเชื่อ');
  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [enableAutoSyncChoice, setEnableAutoSyncChoice] = useState(true);
  const [checkingSheet, setCheckingSheet] = useState(false);
  const [localSheetFormError, setLocalSheetFormError] = useState('');

  const paymentsByCustomer = useMemo(() => {
    const map = new Map<string, PaymentEntry[]>();
    for (const p of payments) {
      const list = map.get(p.customerId) ?? [];
      list.push(p);
      map.set(p.customerId, list);
    }
    return map;
  }, [payments]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage('');
    const text = await file.text();
    const parsed = parseThaiLedgerCsv(text);
    setFileName(file.name);
    setPreview(parsed);
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    setBusy(true);
    setStatusMessage('');
    try {
      await onImportParsed(preview, importMode);
      setStatusMessage(
        `นำเข้าสำเร็จ: ${preview.customers.length} บัญชีลูกค้า และ ${preview.payments.length} รายการส่งรายวัน (สร้างจุดสำรองชุดเดิมไว้ให้แล้ว)`,
      );
      setPreview(null);
      setFileName('');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkExistingSubmit = async () => {
    setLocalSheetFormError('');
    const parsedId = parseSpreadsheetId(existingSheetInput);
    if (!parsedId) {
      setLocalSheetFormError(
        'กรุณาวางลิงก์ Google Sheets หรือรหัสสเปรดชีตให้ถูกต้อง (เช่น https://docs.google.com/spreadsheets/d/...)',
      );
      return;
    }
    setCheckingSheet(true);
    try {
      await onRequestLinkExistingSheet(parsedId, enableAutoSyncChoice);
      setExistingSheetInput('');
    } finally {
      setCheckingSheet(false);
    }
  };

  const formattedLastSync = useMemo(() => {
    if (!sheetLastSyncedAt) return null;
    try {
      return new Intl.DateTimeFormat('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(sheetLastSyncedAt));
    } catch {
      return sheetLastSyncedAt;
    }
  }, [sheetLastSyncedAt]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-50 tracking-[0.01em]">
          ซิงก์ Google Sheets แบบเรียลไทม์ และจัดการไฟล์ CSV
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          เชื่อมต่อ Google Sheets เพื่ออัปเดตยอดส่งรายวันและยอดคงเหลือแบบเรียลไทม์ หรือส่งออก/นำเข้าไฟล์ CSV
        </p>
      </div>

      {statusMessage && (
        <div className="p-3.5 text-sm font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 rounded-xl">
          {statusMessage}
        </div>
      )}

      {/* Google Sheets Live Sync Section */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-950/70 border border-emerald-800/60 rounded-lg text-emerald-400 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                ซิงก์ Google Sheets แบบเรียลไทม์
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                อัปเดตข้อมูล 3 แท็บอัตโนมัติ ({SHEETS_TAB_NAMES.summary}, {SHEETS_TAB_NAMES.daily},{' '}
                {SHEETS_TAB_NAMES.blocks}) ทุกครั้งที่มีการบันทึกยอดหรือแก้ไขสัญญา
              </p>
            </div>
          </div>
        </div>

        {sheetError && (
          <div className="p-3 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span>{sheetError}</span>
            {!sheetTokenReady && (
              <GoogleSignInButton
                onClick={() => void onGoogleConnect()}
                label="เชื่อมต่อ Google Sheets ใหม่"
              />
            )}
          </div>
        )}

        {localSheetFormError && (
          <div className="p-3 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-lg">
            {localSheetFormError}
          </div>
        )}

        {!sheetTokenReady ? (
          <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-400">
              <p className="font-semibold text-slate-100 text-sm">
                {user
                  ? `เข้าสู่ระบบแล้ว (${user.email}) — กดเชื่อมต่อสิทธิ์ Google Sheets เพื่อเริ่มซิงก์`
                  : 'เข้าสู่ระบบ Google เพื่อสร้างหรือเชื่อมต่อ Google Sheets ของคุณ'}
              </p>
              <p>
                {linkedSheet
                  ? `ไฟล์ที่เคยเชื่อมไว้: "${linkedSheet.spreadsheetTitle}" (ต้องเชื่อมต่อสิทธิ์และยืนยันก่อนอัปเดตในรอบนี้)`
                  : 'ระบบจะขออนุญาตเข้าถึง Google Sheets และถามยืนยันก่อนเขียนข้อมูลทุกครั้ง'}
              </p>
            </div>
            <GoogleSignInButton
              onClick={() => void onGoogleConnect()}
              label={user ? 'เชื่อมต่อสิทธิ์ Google Sheets' : 'Sign in with Google'}
              size="md"
            />
          </div>
        ) : (
          <div className="space-y-4">
            {linkedSheet && (
              <div className="p-4 bg-[#0B111E] border border-slate-800 rounded-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-100">
                      {linkedSheet.spreadsheetTitle}
                    </span>
                    {sheetAutoSyncActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        ซิงก์เรียลไทม์เปิดอยู่
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
                        <PauseCircle className="w-3.5 h-3.5" />
                        พักการซิงก์อัตโนมัติ (รอการยืนยันเริ่มซิงก์)
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num">
                    <span className="font-sans">
                      สถานะ:{' '}
                      {sheetSyncStatus === 'syncing'
                        ? 'กำลังอัปเดต Google Sheets...'
                        : formattedLastSync
                          ? `อัปเดตล่าสุด ${formattedLastSync}`
                          : 'พร้อมซิงก์'}
                    </span>
                    <a
                      href={linkedSheet.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-sans font-semibold text-emerald-400 hover:underline"
                    >
                      เปิดใน Google Sheets
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={sheetSyncStatus === 'syncing'}
                    onClick={onRequestManualSheetSync}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${sheetSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                    />
                    {sheetAutoSyncActive
                      ? 'อัปเดตลงชีตทันที'
                      : 'ยืนยันและเปิดซิงก์เรียลไทม์'}
                  </button>

                  {sheetAutoSyncActive && (
                    <button
                      type="button"
                      onClick={onPauseSheetAutoSync}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      พักการซิงก์อัตโนมัติ
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onUnlinkSheet}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg hover:bg-rose-950/80"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    ยกเลิกการเชื่อมไฟล์นี้
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="text-sm font-semibold text-slate-100">
                  สร้างไฟล์ Google Sheets ใหม่จากข้อมูลนี้
                </div>
                <p className="text-xs text-slate-400">
                  สร้างสเปรดชีตใหม่พร้อมแท็บ {SHEETS_TAB_NAMES.summary}, {SHEETS_TAB_NAMES.daily} และ{' '}
                  {SHEETS_TAB_NAMES.blocks}
                </p>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="ชื่อไฟล์ Google Sheets"
                  className="w-full px-3 py-2 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableAutoSyncChoice}
                      onChange={(e) => setEnableAutoSyncChoice(e.target.checked)}
                    />
                    <span>เปิดซิงก์เรียลไทม์อัตโนมัติ</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => onRequestCreateSheet(newSheetTitle, enableAutoSyncChoice)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    สร้างและอัปเดตชีตใหม่
                  </button>
                </div>
              </div>

              <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="text-sm font-semibold text-slate-100">
                  เชื่อมต่อ Google Sheets ที่มีอยู่แล้ว
                </div>
                <p className="text-xs text-slate-400">
                  วางลิงก์ URL ของ Google Sheets หรือรหัสสเปรดชีต เพื่อตรวจสอบชื่อไฟล์ก่อนเขียนข้อมูล
                </p>
                <input
                  type="text"
                  value={existingSheetInput}
                  onChange={(e) => setExistingSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full px-3 py-2 text-sm bg-[#111827] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-400">
                    แท็บอื่นในไฟล์ของคุณจะไม่ถูกลบ
                  </span>
                  <button
                    type="button"
                    disabled={checkingSheet}
                    onClick={() => void handleLinkExistingSubmit()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {checkingSheet ? 'กำลังตรวจสอบ...' : 'ตรวจสอบและเชื่อมต่อ'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Export Section */}
        <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-slate-800 rounded-lg text-slate-300">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">ส่งออกข้อมูลปัจจุบันเป็น CSV</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                ข้อมูลปัจจุบันมี {customers.length} บัญชีลูกค้า และ {payments.length} รายการส่งรายวัน
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                const csv = serializeToOriginalBlockCsv(customers, paymentsByCustomer);
                downloadTextFile('ledger_block_export.csv', csv);
              }}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-100 bg-[#0B111E] border border-slate-800 rounded-lg hover:bg-slate-800/80 transition-colors"
            >
              <span>ส่งออก CSV รูปแบบไฟล์เดิม (บล็อกรายคน + ประวัติทุกวัน)</span>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                const csv = serializeToFlatSummaryCsv(customers);
                downloadTextFile('ledger_summary_excel.csv', csv);
              }}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-100 bg-[#0B111E] border border-slate-800 rounded-lg hover:bg-slate-800/80 transition-colors"
            >
              <span>ส่งออกตารางสรุปยอดคงเหลือ (1 แถวต่อ 1 ลูกค้า)</span>
              <Download className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>
        </section>

        {/* Import Section */}
        <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-950/70 border border-emerald-800/60 rounded-lg text-emerald-400">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                นำเข้าไฟล์ CSV ใหม่ หรือโหลดไฟล์ตั้งต้น
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                เลือกไฟล์ .csv เพื่อตรวจสอบก่อนบันทึก (ระบบจะสำรองข้อมูลชุดเดิมให้อัตโนมัติ)
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="block">
              <span className="sr-only">เลือกไฟล์ CSV เพื่อนำเข้า</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="block w-full text-sm text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-700 file:text-xs file:font-semibold file:bg-slate-800 file:text-slate-100 hover:file:bg-slate-700 cursor-pointer"
              />
            </label>

            {preview && (
              <div className="p-4 bg-[#0B111E] border border-slate-800 rounded-lg space-y-3">
                <div className="text-xs font-semibold text-slate-100">
                  ตรวจสอบไฟล์: {fileName}
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                  <div>
                    <span className="text-slate-400 block font-sans">บัญชีลูกค้า</span>
                    <span className="font-bold text-slate-100">{preview.customers.length} ราย</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-sans">รายการรายวัน</span>
                    <span className="font-bold text-slate-100">{preview.payments.length} แถว</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-sans">ข้ามต้นฉบับ</span>
                    <span className="font-bold text-slate-100">
                      {preview.skippedTemplates} บล็อก
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-300">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                    />
                    <span>แทนที่ข้อมูลทั้งหมด</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                    />
                    <span>เพิ่มเฉพาะรหัสใหม่</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConfirmImport}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {busy ? 'กำลังนำเข้า...' : 'ยืนยันนำเข้าข้อมูล'}
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                ต้องการโหลดข้อมูลจากไฟล์ต้นฉบับที่แนบไว้กลับมาใหม่?
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setStatusMessage('');
                  try {
                    await onResetDefaultCsv();
                    setStatusMessage('โหลดข้อมูลจากไฟล์ CSV ต้นฉบับเรียบร้อยแล้ว (สำรองชุดเดิมไว้ให้แล้ว)');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                รีเซ็ตจากไฟล์ตั้งต้น
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
