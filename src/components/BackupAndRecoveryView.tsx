import { useMemo, useState, type ChangeEvent } from 'react';
import {
  ArchiveRestore,
  Download,
  History,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  parsePortableBackupJson,
  serializePortableBackupJson,
  type BackupSnapshot,
  type BackupVaultState,
  type PortableJsonBackup,
} from '../utils/backupVault';
import { formatBaht, formatPhoneDisplay } from '../utils/ledger';

interface BackupAndRecoveryViewProps {
  vault: BackupVaultState;
  customers: CustomerAccount[];
  payments: PaymentEntry[];
  activeDateKey: string;
  activeDateLabel: string;
  onCreateManualSnapshot: (label: string) => void;
  onRestoreSnapshot: (snapshotId: string) => Promise<void>;
  onDeleteSnapshot: (snapshotId: string) => void;
  onRestoreDeletedCustomer: (trashId: string) => Promise<void>;
  onPurgeDeletedCustomer: (trashId: string) => void;
  onRestoreDeletedPayment: (trashId: string) => Promise<void>;
  onPurgeDeletedPayment: (trashId: string) => void;
  onImportPortableBackup: (backup: PortableJsonBackup) => Promise<void>;
}

function formatThaiTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function reasonLabel(reason: BackupSnapshot['reason']): string {
  switch (reason) {
    case 'manual':
      return 'สำรองด้วยตนเอง';
    case 'auto_before_delete':
      return 'อัตโนมัติก่อนลบบัญชี';
    case 'auto_before_import':
      return 'อัตโนมัติก่อนนำเข้า CSV';
    case 'auto_before_reset':
      return 'อัตโนมัติก่อนรีเซ็ตข้อมูล';
    case 'auto_before_restore':
      return 'อัตโนมัติก่อนย้อนคืนข้อมูล';
    default:
      return 'จุดสำรองอัตโนมัติ';
  }
}

function downloadJsonFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function BackupAndRecoveryView({
  vault,
  customers,
  payments,
  activeDateKey,
  activeDateLabel,
  onCreateManualSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onRestoreDeletedCustomer,
  onPurgeDeletedCustomer,
  onRestoreDeletedPayment,
  onPurgeDeletedPayment,
  onImportPortableBackup,
}: BackupAndRecoveryViewProps) {
  const [snapshotNote, setSnapshotNote] = useState('');
  const [trashTab, setTrashTab] = useState<'customers' | 'payments'>('customers');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingJsonBackup, setPendingJsonBackup] = useState<PortableJsonBackup | null>(null);
  const [jsonFileName, setJsonFileName] = useState('');

  const totalTrashCount = useMemo(
    () => vault.deletedCustomers.length + vault.deletedPayments.length,
    [vault.deletedCustomers.length, vault.deletedPayments.length],
  );

  const handleCreateSnapshot = () => {
    setErrorMsg('');
    const label = snapshotNote.trim() || `สำรองข้อมูล (${customers.length} ราย)`;
    onCreateManualSnapshot(label);
    setSnapshotNote('');
    setNotice(`สร้างจุดสำรอง "${label}" เรียบร้อยแล้ว`);
  };

  const handleJsonFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setNotice('');
    try {
      const text = await file.text();
      const parsed = parsePortableBackupJson(text);
      setJsonFileName(file.name);
      setPendingJsonBackup(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์สำรองได้');
      setPendingJsonBackup(null);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-50 tracking-[0.01em]">
            ศูนย์สำรองข้อมูลและกู้คืน (ถังขยะ)
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            ระบบสำรองข้อมูลอัตโนมัติก่อนการลบทุกครั้ง สามารถกู้คืนรายชื่อลูกค้า รายการส่งรายวัน หรือย้อนกลับจุดสำรองได้ทันที
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-400 font-mono-num shrink-0">
          <span>จุดสำรอง {vault.snapshots.length} รายการ</span>
          <span aria-hidden="true">·</span>
          <span>ถังขยะ {totalTrashCount} รายการ</span>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 text-sm text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 rounded-xl">
          {notice}
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 text-sm text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-xl">
          {errorMsg}
        </div>
      )}

      {/* Section 1: Quick Backup & Portable File Controls */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-emerald-950/80 border border-emerald-800/60 rounded-lg text-emerald-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                สร้างจุดสำรองและดาวน์โหลดไฟล์เก็บไว้
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                ข้อมูลปัจจุบัน: {customers.length} บัญชีลูกค้า · {payments.length} รายการส่งรายวัน (วันที่ใช้งาน {activeDateLabel})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const json = serializePortableBackupJson({
                  activeDateKey,
                  activeDateLabel,
                  customers,
                  payments,
                });
                const dateStamp = new Date().toISOString().slice(0, 10);
                downloadJsonFile(`ledger-backup-${dateStamp}.json`, json);
                setNotice('ดาวน์โหลดไฟล์สำรองข้อมูล (.json) เรียบร้อยแล้ว');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลดไฟล์สำรอง (.json)
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              กู้คืนจากไฟล์ .json
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonFilePick}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Instant Manual Snapshot Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={snapshotNote}
            onChange={(e) => setSnapshotNote(e.target.value)}
            placeholder="ระบุชื่อจุดสำรอง (เช่น ปิดยอดวันที่ 8 ธ.ค. หรือ ก่อนแก้ไขสัญญา)"
            aria-label="ชื่อจุดสำรองข้อมูล"
            className="flex-1 px-3.5 py-2 text-sm bg-[#0B111E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="button"
            onClick={handleCreateSnapshot}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-4 h-4" />
            สร้างจุดสำรองข้อมูลตอนนี้
          </button>
        </div>

        {pendingJsonBackup && (
          <div className="p-4 bg-[#0B111E] border border-emerald-800/70 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-slate-100">
                พบไฟล์สำรอง: {jsonFileName}
              </div>
              <div className="text-slate-400 font-mono-num">
                บันทึกเมื่อ {formatThaiTimestamp(pendingJsonBackup.exportedAt)} ·{' '}
                {pendingJsonBackup.customers.length} บัญชีลูกค้า ·{' '}
                {pendingJsonBackup.payments.length} รายการส่งรายวัน
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingJsonBackup(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={busyId === 'import_json'}
                onClick={async () => {
                  setBusyId('import_json');
                  setErrorMsg('');
                  try {
                    await onImportPortableBackup(pendingJsonBackup);
                    setNotice(
                      `กู้คืนข้อมูลจากไฟล์ ${jsonFileName} สำเร็จ (${pendingJsonBackup.customers.length} บัญชี)`,
                    );
                    setPendingJsonBackup(null);
                  } catch (err) {
                    setErrorMsg(
                      err instanceof Error ? err.message : 'ไม่สามารถกู้คืนจากไฟล์สำรองได้',
                    );
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
              >
                {busyId === 'import_json' ? 'กำลังกู้คืน...' : 'ยืนยันกู้คืนไฟล์นี้'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Main 2-Column Split: Trash Bin & Restore Points */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Section 2: Trash Bin (Recently Deleted Customers & Payments) */}
        <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-100">ถังขยะกู้คืนข้อมูลที่เผลอลบ</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                รายชื่อลูกค้าหรือรายการส่งที่ลบไปจะถูกเก็บสำรองไว้ที่นี่ สามารถกดกู้คืนได้ทันที
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B111E] border border-slate-800 rounded-lg shrink-0 self-start">
              <button
                type="button"
                onClick={() => setTrashTab('customers')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  trashTab === 'customers'
                    ? 'bg-slate-800 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                รายชื่อลูกค้า ({vault.deletedCustomers.length})
              </button>
              <button
                type="button"
                onClick={() => setTrashTab('payments')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  trashTab === 'payments'
                    ? 'bg-slate-800 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                รายการส่ง ({vault.deletedPayments.length})
              </button>
            </div>
          </div>

          {trashTab === 'customers' ? (
            vault.deletedCustomers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                ไม่มีรายชื่อลูกค้าในถังขยะ หากมีการลบบัญชีลูกค้า ข้อมูลจะมาอยู่ที่นี่อัตโนมัติ
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-[480px] overflow-y-auto">
                {vault.deletedCustomers.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-100">{item.customer.name}</span>
                          <span className="text-xs text-slate-400 font-mono-num">
                            {formatPhoneDisplay(item.customer.phone)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num">
                          กู้ ฿{formatBaht(item.customer.principal)} · ค้าง ฿
                          {formatBaht(item.customer.remainingBalance)} · ประวัติส่ง{' '}
                          {item.payments.length} วัน · ลบเมื่อ {formatThaiTimestamp(item.deletedAt)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(item.id);
                            setErrorMsg('');
                            try {
                              await onRestoreDeletedCustomer(item.id);
                              setNotice(
                                `กู้คืนรายชื่อ "${item.customer.name}" พร้อมประวัติส่ง ${item.payments.length} รายการเรียบร้อยแล้ว`,
                              );
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'ไม่สามารถกู้คืนรายชื่อได้',
                              );
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-800/70 rounded-lg hover:bg-emerald-900/60 disabled:opacity-50 whitespace-nowrap"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          {isBusy ? 'กำลังกู้คืน...' : 'กู้คืนรายชื่อ'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onPurgeDeletedCustomer(item.id)}
                          aria-label={`ลบถาวร ${item.customer.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg hover:bg-rose-950/80 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          ลบถาวร
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : vault.deletedPayments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              ไม่มีรายการส่งรายวันที่ถูกลบในถังขยะ
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[480px] overflow-y-auto">
              {vault.deletedPayments.map((item) => {
                const isBusy = busyId === item.id;
                const ownerExists = customers.some((c) => c.id === item.payment.customerId);
                return (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-100">{item.customerName}</span>
                        <span className="text-xs text-emerald-400 font-mono-num">
                          วันที่ {item.payment.dateLabel} · ฿{formatBaht(item.payment.amount)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        ลบเมื่อ {formatThaiTimestamp(item.deletedAt)}
                        {!ownerExists && ' · (ต้องกู้คืนชื่อลูกค้าก่อน)'}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy || !ownerExists}
                        onClick={async () => {
                          setBusyId(item.id);
                          setErrorMsg('');
                          try {
                            await onRestoreDeletedPayment(item.id);
                            setNotice(
                              `กู้คืนยอดส่งวันที่ ${item.payment.dateLabel} ของ "${item.customerName}" เรียบร้อยแล้ว`,
                            );
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'ไม่สามารถกู้คืนรายการส่งได้',
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-800/70 rounded-lg hover:bg-emerald-900/60 disabled:opacity-40 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        กู้คืนยอดส่ง
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onPurgeDeletedPayment(item.id)}
                        aria-label={`ลบถาวรรายการส่ง ${item.customerName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-rose-950/40 border border-rose-900/60 rounded-lg hover:bg-rose-950/80 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        ลบถาวร
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Full Workspace Snapshots */}
        <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="text-base font-bold text-slate-100">
              จุดสำรองข้อมูลทั้งหมด ({vault.snapshots.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              กด &ldquo;ย้อนคืนจุดนี้&rdquo; เพื่อนำข้อมูลทั้งระบบกลับไปตามช่วงเวลาที่สำรองไว้ (ระบบจะสำรองชุดปัจจุบันให้ก่อนย้อนคืนเสมอ)
            </p>
          </div>

          {vault.snapshots.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400 space-y-2">
              <p>ยังไม่มีจุดสำรองข้อมูล</p>
              <p className="text-xs text-slate-500">
                กดปุ่ม &ldquo;สร้างจุดสำรองข้อมูลตอนนี้&rdquo; ด้านบน หรือระบบจะบันทึกอัตโนมัติก่อนลบข้อมูล
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[480px] overflow-y-auto">
              {vault.snapshots.map((snap) => {
                const isConfirming = confirmRestoreId === snap.id;
                const isBusy = busyId === snap.id;
                return (
                  <div key={snap.id} className="p-4 space-y-2.5 hover:bg-slate-800/35 transition-colors">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-100 truncate">
                          {snap.label}
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                          {formatThaiTimestamp(snap.createdAt)} · {reasonLabel(snap.reason)} ·{' '}
                          {snap.customersCount} บัญชี · {snap.paymentsCount} รายการ
                        </div>
                      </div>

                      {!isConfirming && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(snap.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            ย้อนคืนจุดนี้
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSnapshot(snap.id)}
                            aria-label={`ลบจุดสำรอง ${snap.label}`}
                            className="p-1.5 text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {isConfirming && (
                      <div className="p-3 bg-[#0B111E] border border-amber-800/60 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <span className="text-xs text-amber-300">
                          ยืนยันย้อนข้อมูลทั้งระบบกลับไปที่ &ldquo;{snap.label}&rdquo; ({snap.customersCount} ราย)?
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRestoreId(null)}
                            className="px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(snap.id);
                              setErrorMsg('');
                              try {
                                await onRestoreSnapshot(snap.id);
                                setNotice(`ย้อนคืนข้อมูลไปยัง "${snap.label}" เรียบร้อยแล้ว`);
                                setConfirmRestoreId(null);
                              } catch (err) {
                                setErrorMsg(
                                  err instanceof Error ? err.message : 'ไม่สามารถย้อนคืนจุดสำรองได้',
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-3 py-1 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy ? 'กำลังย้อนคืน...' : 'ยืนยันย้อนคืน'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
