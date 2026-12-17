import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArchiveRestore,
  ArrowLeft,
  Cloud,
  CloudOff,
  ExternalLink,
  FileSpreadsheet,
  History,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  UploadCloud,
  X,
} from 'lucide-react';
import { BackupAndRecoveryView } from './components/BackupAndRecoveryView';
import { CsvManagerView } from './components/CsvManagerView';
import { CustomerDirectoryView } from './components/CustomerDirectoryView';
import { CustomerLedgerDrawer } from './components/CustomerLedgerDrawer';
import { DailyCollectionView } from './components/DailyCollectionView';
import { DeleteCustomerModal } from './components/DeleteCustomerModal';
import { EditCustomerModal } from './components/EditCustomerModal';
import {
  GoogleSheetConfirmModal,
  type PendingSheetAction,
} from './components/GoogleSheetConfirmModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { HomeHubView } from './components/HomeHubView';
import { NewCustomerModal } from './components/NewCustomerModal';
import { SummaryAndRoundsView } from './components/SummaryAndRoundsView';
import { loadBackupVault, saveBackupVault } from './services/backupStorage';
import {
  clearCachedGoogleAccessToken,
  getCachedGoogleAccessToken,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  subscribeGoogleAuth,
} from './services/firebase';
import {
  SheetsApiError,
  clearSheetLinkConfig,
  createLedgerSpreadsheet,
  fetchSpreadsheetMetadata,
  formatSheetsErrorMessage,
  loadSheetLinkConfig,
  saveSheetLinkConfig,
  syncLedgerToSpreadsheet,
  type LinkedSheetConfig,
} from './services/googleSheets';
import {
  LEDGER_SCHEMA_VERSION,
  cloudCloseOrStatusCustomer,
  cloudCreateCustomer,
  cloudDeleteCustomerAndPayments,
  cloudImportSnapshot,
  cloudSyncCustomerPayments,
  cloudUpdateCustomerContract,
  fetchCloudLedger,
  fetchDefaultCsvSnapshot,
  loadLocalLedger,
  recomputeCustomerWithPayments,
  sanitizeId,
  saveLocalLedger,
} from './services/ledgerStore';
import type { CustomerAccount, CustomerStatus, PaymentEntry } from './types/ledger';
import {
  addSnapshotToVault,
  createBackupSnapshot,
  moveCustomerToTrash,
  movePaymentToTrash,
  restoreCustomerFromTrash,
  restorePaymentFromTrash,
  type BackupSnapshot,
  type BackupVaultState,
  type PortableJsonBackup,
} from './utils/backupVault';
import type { ParsedCsvWorkspace } from './utils/csvCodec';

type ActiveView = 'home' | 'daily' | 'customers' | 'summary' | 'backup' | 'csv';

type UndoActionNotice =
  | {
      kind: 'customer';
      trashId: string;
      message: string;
    }
  | {
      kind: 'payment';
      trashId: string;
      message: string;
    };

const VIEW_TITLES: Record<ActiveView, string> = {
  home: 'หน้าหลัก',
  daily: 'ลงยอดส่งรายวัน',
  customers: 'ทะเบียนลูกค้า',
  summary: 'สรุปและตัดรอบ',
  backup: 'สำรองและกู้คืน',
  csv: 'CSV / Google Sheets',
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('ledger_theme_mode') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Auth & storage state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');

  // Ledger state
  const [loading, setLoading] = useState(true);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [customers, setCustomers] = useState<CustomerAccount[]>([]);
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [activeDateKey, setActiveDateKey] = useState('12-07');
  const [activeDateLabel, setActiveDateLabel] = useState('7-ธ.ค.');

  // Backup Vault & Trash Recovery state
  const [backupVault, setBackupVault] = useState<BackupVaultState>(() => loadBackupVault());
  const [undoToast, setUndoToast] = useState<UndoActionNotice | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  // Drawers & modals
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<CustomerAccount | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerAccount | null>(null);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [rolloverTemplate, setRolloverTemplate] = useState<Partial<CustomerAccount> | null>(null);
  const [cloudNotice, setCloudNotice] = useState('');

  // Google Sheets real-time sync state (session write approval & token stay strictly in memory)
  const [sheetTokenReady, setSheetTokenReady] = useState(false);
  const [linkedSheet, setLinkedSheet] = useState<LinkedSheetConfig | null>(() =>
    loadSheetLinkConfig(),
  );
  const [sheetAutoSyncActive, setSheetAutoSyncActive] = useState(false);
  const [sheetSyncStatus, setSheetSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [sheetLastSyncedAt, setSheetLastSyncedAt] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState('');
  const [pendingSheetAction, setPendingSheetAction] = useState<PendingSheetAction | null>(null);
  const [sheetConfirmBusy, setSheetConfirmBusy] = useState(false);
  const [mutationSeq, setMutationSeq] = useState(0);
  const lastSyncedMutationRef = useRef(0);

  useEffect(() => {
    try {
      window.localStorage.setItem('ledger_theme_mode', themeMode);
      document.documentElement.style.colorScheme = themeMode;
    } catch {
      // ignore storage errors
    }
  }, [themeMode]);

  const updateBackupVault = useCallback(
    (updater: (prev: BackupVaultState) => BackupVaultState) => {
      setBackupVault((prev) => saveBackupVault(updater(prev)));
    },
    [],
  );

  const saveAutoSnapshot = useCallback(
    (label: string, reason: BackupSnapshot['reason']) => {
      if (customers.length === 0 && payments.length === 0) return;
      const snap = createBackupSnapshot({
        label,
        reason,
        activeDateKey,
        activeDateLabel,
        customers,
        payments,
      });
      updateBackupVault((prev) => addSnapshotToVault(prev, snap));
    },
    [customers, payments, activeDateKey, activeDateLabel, updateBackupVault],
  );

  // Auth listener
  useEffect(() => {
    const unsub = subscribeGoogleAuth((nextUser, accessToken) => {
      setUser(nextUser);
      setSheetTokenReady(Boolean(accessToken));
      if (!nextUser) {
        setSheetAutoSyncActive(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load initial ledger (Cloud when signed in, Local/CSV otherwise)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setAuthError('');
      try {
        if (user) {
          const cloudData = await fetchCloudLedger(user.uid);
          if (cancelled) return;
          if (cloudData.customers.length === 0) {
            const existingLocal = loadLocalLedger();
            const seedSnap =
              existingLocal &&
              existingLocal.schemaVersion === LEDGER_SCHEMA_VERSION &&
              existingLocal.customers.length > 0
                ? existingLocal
                : await fetchDefaultCsvSnapshot();
            if (cancelled) return;
            await cloudImportSnapshot(user.uid, seedSnap, 'replace', new Set(), new Set());
            if (cancelled) return;
            setCustomers(seedSnap.customers);
            setPayments(seedSnap.payments);
            setActiveDateKey(seedSnap.activeDateKey);
            setActiveDateLabel(seedSnap.activeDateLabel);
          } else {
            setCustomers(cloudData.customers);
            setPayments(cloudData.payments);
            if (cloudData.payments.length > 0) {
              const sortedDates = [...cloudData.payments]
                .filter((p) => p.dateKey && p.dateKey !== '00-00')
                .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
              const latest = sortedDates[sortedDates.length - 1];
              if (latest) {
                setActiveDateKey(latest.dateKey);
                setActiveDateLabel(latest.dateLabel);
              }
            } else if (cloudData.activeDateLabel) {
              setActiveDateLabel(cloudData.activeDateLabel);
            }
          }
        } else {
          const existingLocal = loadLocalLedger();
          if (
            existingLocal &&
            existingLocal.schemaVersion === LEDGER_SCHEMA_VERSION &&
            existingLocal.customers.length > 0
          ) {
            if (cancelled) return;
            setCustomers(existingLocal.customers);
            setPayments(existingLocal.payments);
            setActiveDateKey(existingLocal.activeDateKey);
            setActiveDateLabel(existingLocal.activeDateLabel);
          } else {
            const seeded = await fetchDefaultCsvSnapshot();
            if (cancelled) return;
            saveLocalLedger(seeded);
            setCustomers(seeded.customers);
            setPayments(seeded.payments);
            setActiveDateKey(seeded.activeDateKey);
            setActiveDateLabel(seeded.activeDateLabel);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Persist local mode automatically on state change
  useEffect(() => {
    if (!authReady || user || loading) return;
    if (customers.length === 0 && payments.length === 0) return;
    saveLocalLedger({
      schemaVersion: LEDGER_SCHEMA_VERSION,
      activeDateKey,
      activeDateLabel,
      customers,
      payments,
    });
  }, [authReady, user, loading, activeDateKey, activeDateLabel, customers, payments]);

  const availableDates = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of payments) {
      if (p.dateKey && p.dateKey !== '00-00' && !map.has(p.dateKey)) {
        map.set(p.dateKey, p.dateLabel);
      }
    }
    if (!map.has(activeDateKey)) {
      map.set(activeDateKey, activeDateLabel);
    }
    return Array.from(map.entries())
      .map(([dateKey, dateLabel]) => ({ dateKey, dateLabel }))
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [payments, activeDateKey, activeDateLabel]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );

  const selectedCustomerPayments = useMemo(
    () => payments.filter((p) => p.customerId === selectedCustomerId),
    [payments, selectedCustomerId],
  );

  // Keyboard shortcuts: 0-5 switch views, Esc closes open overlays
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedCustomerId(null);
        setEditingCustomer(null);
        setDeletingCustomer(null);
        setNewCustomerOpen(false);
        setPendingSheetAction(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      const viewMap: Record<string, ActiveView> = {
        '0': 'home',
        '1': 'daily',
        '2': 'customers',
        '3': 'summary',
        '4': 'backup',
        '5': 'csv',
      };
      if (viewMap[e.key]) {
        setActiveView(viewMap[e.key]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSignIn = async (): Promise<boolean> => {
    setAuthError('');
    setSheetError('');
    try {
      const result = await signInWithGoogleWorkspace();
      setUser(result.user);
      setSheetTokenReady(Boolean(result.accessToken));
      if (!result.accessToken) {
        setSheetError(
          'เข้าสู่ระบบแล้ว แต่ไม่ได้รับสิทธิ์เข้าถึง Google Sheets กรุณากดอนุญาตสิทธิ์อีกครั้ง',
        );
        return false;
      }
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบ Google ได้');
      return false;
    }
  };

  const handleSignOut = async () => {
    setAuthError('');
    setSheetError('');
    setSheetAutoSyncActive(false);
    setSheetTokenReady(false);
    await signOutGoogleWorkspace();
  };

  const handleSyncCsvToCloud = async () => {
    if (!user) return;
    setSyncingCloud(true);
    setCloudNotice('');
    try {
      saveAutoSnapshot('ก่อนซิงก์รายชื่อจาก CSV ขึ้นคลาวด์', 'auto_before_import');
      const existingLocal = loadLocalLedger();
      const localSnap =
        existingLocal &&
        existingLocal.schemaVersion === LEDGER_SCHEMA_VERSION &&
        existingLocal.customers.length > 0
          ? existingLocal
          : await fetchDefaultCsvSnapshot();
      const existingCIds = new Set(customers.map((c) => sanitizeId(c.id)));
      const existingPIds = new Set(payments.map((p) => sanitizeId(p.id)));
      await cloudImportSnapshot(user.uid, localSnap, 'replace', existingCIds, existingPIds);
      setCustomers(localSnap.customers);
      setPayments(localSnap.payments);
      setActiveDateKey(localSnap.activeDateKey);
      setActiveDateLabel(localSnap.activeDateLabel);
      setMutationSeq((s) => s + 1);
      setCloudNotice(`ซิงก์ข้อมูล ${localSnap.customers.length} บัญชีขึ้น Firebase เรียบร้อยแล้ว`);
    } finally {
      setSyncingCloud(false);
    }
  };

  // Real-time debounced sync to Google Sheets when explicitly authorized for this session
  useEffect(() => {
    if (!sheetAutoSyncActive || !linkedSheet) return;
    if (mutationSeq === 0 || mutationSeq <= lastSyncedMutationRef.current) return;

    const token = getCachedGoogleAccessToken();
    if (!token) {
      setSheetTokenReady(false);
      setSheetAutoSyncActive(false);
      setSheetSyncStatus('error');
      setSheetError('สิทธิ์เข้าถึง Google Sheets หมดอายุ กรุณากดเชื่อมต่อสิทธิ์ใหม่อีกครั้ง');
      return;
    }

    const targetSheetId = linkedSheet.spreadsheetId;
    const targetSeq = mutationSeq;
    setSheetSyncStatus('syncing');
    setSheetError('');

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await syncLedgerToSpreadsheet(targetSheetId, customers, payments, token);
          lastSyncedMutationRef.current = targetSeq;
          setSheetLastSyncedAt(res.syncedAt);
          setSheetSyncStatus('synced');
          const updatedConfig: LinkedSheetConfig = {
            spreadsheetId: res.metadata.spreadsheetId,
            spreadsheetTitle: res.metadata.title,
            spreadsheetUrl: res.metadata.spreadsheetUrl,
          };
          setLinkedSheet(updatedConfig);
          saveSheetLinkConfig(updatedConfig);
        } catch (err) {
          setSheetSyncStatus('error');
          if (err instanceof SheetsApiError && err.isAuthError) {
            clearCachedGoogleAccessToken();
            setSheetTokenReady(false);
            setSheetAutoSyncActive(false);
            setSheetError(
              'สิทธิ์เข้าถึง Google Sheets หมดอายุหรือไม่เพียงพอ กรุณากดเชื่อมต่อ Google Sheets ใหม่',
            );
          } else {
            setSheetError(formatSheetsErrorMessage(err));
          }
        }
      })();
    }, 800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [mutationSeq, sheetAutoSyncActive, linkedSheet, customers, payments]);

  const handleRequestCreateSheet = (title: string, enableAutoSync: boolean) => {
    setSheetError('');
    setPendingSheetAction({
      kind: 'create',
      title: title.trim() || 'สมุดคุมยอดส่งรายวัน — บัญชีสินเชื่อ',
      enableAutoSync,
    });
  };

  const handleRequestLinkExistingSheet = async (
    spreadsheetId: string,
    enableAutoSync: boolean,
  ) => {
    setSheetError('');
    let token = getCachedGoogleAccessToken();
    if (!token) {
      const ok = await handleSignIn();
      if (!ok) return;
      token = getCachedGoogleAccessToken();
    }
    if (!token) return;

    try {
      const meta = await fetchSpreadsheetMetadata(spreadsheetId, token);
      setPendingSheetAction({
        kind: 'sync_existing',
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.title,
        enableAutoSync,
      });
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        clearCachedGoogleAccessToken();
        setSheetTokenReady(false);
        setSheetError('สิทธิ์เข้าถึง Google Sheets หมดอายุ กรุณากดเชื่อมต่อสิทธิ์ใหม่');
      } else {
        setSheetError(formatSheetsErrorMessage(err));
      }
    }
  };

  const handleRequestManualSheetSync = async () => {
    if (!linkedSheet) {
      setActiveView('csv');
      return;
    }
    setSheetError('');
    if (!getCachedGoogleAccessToken()) {
      const ok = await handleSignIn();
      if (!ok) return;
    }
    setPendingSheetAction({
      kind: 'sync_existing',
      spreadsheetId: linkedSheet.spreadsheetId,
      spreadsheetTitle: linkedSheet.spreadsheetTitle,
      enableAutoSync: true,
    });
  };

  const handleConfirmSheetAction = async () => {
    if (!pendingSheetAction) return;
    let token = getCachedGoogleAccessToken();
    if (!token) {
      const ok = await handleSignIn();
      if (!ok) return;
      token = getCachedGoogleAccessToken();
    }
    if (!token) return;

    setSheetConfirmBusy(true);
    setSheetSyncStatus('syncing');
    setSheetError('');

    try {
      let targetId = '';
      if (pendingSheetAction.kind === 'create') {
        const created = await createLedgerSpreadsheet(pendingSheetAction.title, token);
        targetId = created.spreadsheetId;
      } else {
        targetId = pendingSheetAction.spreadsheetId;
      }

      const res = await syncLedgerToSpreadsheet(targetId, customers, payments, token);
      const nextConfig: LinkedSheetConfig = {
        spreadsheetId: res.metadata.spreadsheetId,
        spreadsheetTitle: res.metadata.title,
        spreadsheetUrl: res.metadata.spreadsheetUrl,
      };
      setLinkedSheet(nextConfig);
      saveSheetLinkConfig(nextConfig);
      lastSyncedMutationRef.current = mutationSeq;
      setSheetLastSyncedAt(res.syncedAt);
      setSheetSyncStatus('synced');
      setSheetAutoSyncActive(pendingSheetAction.enableAutoSync);
      setCloudNotice(
        pendingSheetAction.enableAutoSync
          ? `เชื่อมต่อและเปิดอัปเดตเรียลไทม์กับ "${nextConfig.spreadsheetTitle}" แล้ว`
          : `อัปเดตข้อมูลลง "${nextConfig.spreadsheetTitle}" เรียบร้อยแล้ว`,
      );
      setPendingSheetAction(null);
    } catch (err) {
      setSheetSyncStatus('error');
      if (err instanceof SheetsApiError && err.isAuthError) {
        clearCachedGoogleAccessToken();
        setSheetTokenReady(false);
        setSheetAutoSyncActive(false);
        setSheetError('สิทธิ์เข้าถึง Google Sheets หมดอายุ กรุณากดเชื่อมต่อ Google Sheets ใหม่');
      } else {
        setSheetError(formatSheetsErrorMessage(err));
      }
      setPendingSheetAction(null);
    } finally {
      setSheetConfirmBusy(false);
    }
  };

  // Upsert payment for a specific date from DailyCollectionView
  const handleRecordDailyPayment = useCallback(
    async (customerId: string, amount: number, note = '') => {
      const targetCustomer = customers.find((c) => c.id === customerId);
      if (!targetCustomer) return;

      const customerPayments = payments.filter((p) => p.customerId === customerId);
      const existingIds = new Set(customerPayments.map((p) => p.id));

      const existingEntry = customerPayments.find(
        (p) => p.dateKey === activeDateKey && !p.isRoundCut,
      );

      let nextCustomerPayments: PaymentEntry[];
      if (existingEntry) {
        nextCustomerPayments = customerPayments.map((p) =>
          p.id === existingEntry.id ? { ...p, amount, note: note || p.note } : p,
        );
      } else {
        const newEntry: PaymentEntry = {
          id: sanitizeId(`${customerId}_${activeDateKey}_${Date.now()}`),
          customerId,
          dateKey: activeDateKey,
          dateLabel: activeDateLabel,
          amount,
          paidDaysSnapshot: 0,
          remainingSnapshot: 0,
          cutSnapshot: 0,
          roundNumber: targetCustomer.currentRound || 1,
          isRoundCut: false,
          note,
          seqOrder: customerPayments.length + 1,
        };
        nextCustomerPayments = [...customerPayments, newEntry];
      }

      const recomputed = recomputeCustomerWithPayments(targetCustomer, nextCustomerPayments);

      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? recomputed.customer : c)),
      );
      setPayments((prev) => [
        ...prev.filter((p) => p.customerId !== customerId),
        ...recomputed.payments,
      ]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudSyncCustomerPayments(
          user.uid,
          recomputed.customer,
          recomputed.payments,
          [],
          existingIds,
        );
      }
    },
    [customers, payments, activeDateKey, activeDateLabel, user],
  );

  // Add new payment row from CustomerLedgerDrawer
  const handleAddCustomerPayment = useCallback(
    async (
      customerId: string,
      dateKey: string,
      dateLabel: string,
      amount: number,
      note: string,
      isRoundCut = false,
    ) => {
      const targetCustomer = customers.find((c) => c.id === customerId);
      if (!targetCustomer) return;

      const customerPayments = payments.filter((p) => p.customerId === customerId);
      const existingIds = new Set(customerPayments.map((p) => p.id));

      const newEntry: PaymentEntry = {
        id: sanitizeId(`${customerId}_${dateKey}_${Date.now()}`),
        customerId,
        dateKey,
        dateLabel,
        amount,
        paidDaysSnapshot: 0,
        remainingSnapshot: 0,
        cutSnapshot: 0,
        roundNumber: isRoundCut ? targetCustomer.currentRound + 1 : targetCustomer.currentRound,
        isRoundCut,
        note,
        seqOrder: customerPayments.length + 1,
      };

      const recomputed = recomputeCustomerWithPayments(targetCustomer, [
        ...customerPayments,
        newEntry,
      ]);

      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? recomputed.customer : c)),
      );
      setPayments((prev) => [
        ...prev.filter((p) => p.customerId !== customerId),
        ...recomputed.payments,
      ]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudSyncCustomerPayments(
          user.uid,
          recomputed.customer,
          recomputed.payments,
          [],
          existingIds,
        );
      }
    },
    [customers, payments, user],
  );

  const handleUpdatePayment = useCallback(
    async (
      customerId: string,
      paymentId: string,
      dateKey: string,
      dateLabel: string,
      amount: number,
      note: string,
    ) => {
      const targetCustomer = customers.find((c) => c.id === customerId);
      if (!targetCustomer) return;

      const customerPayments = payments.filter((p) => p.customerId === customerId);
      const existingIds = new Set(customerPayments.map((p) => p.id));

      const updatedList = customerPayments.map((p) =>
        p.id === paymentId ? { ...p, dateKey, dateLabel, amount, note } : p,
      );
      const recomputed = recomputeCustomerWithPayments(targetCustomer, updatedList);

      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? recomputed.customer : c)),
      );
      setPayments((prev) => [
        ...prev.filter((p) => p.customerId !== customerId),
        ...recomputed.payments,
      ]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudSyncCustomerPayments(
          user.uid,
          recomputed.customer,
          recomputed.payments,
          [],
          existingIds,
        );
      }
    },
    [customers, payments, user],
  );

  const handleDeletePayment = useCallback(
    async (customerId: string, paymentId: string) => {
      const targetCustomer = customers.find((c) => c.id === customerId);
      if (!targetCustomer) return;

      const customerPayments = payments.filter((p) => p.customerId === customerId);
      const deletedTarget = customerPayments.find((p) => p.id === paymentId);
      const existingIds = new Set(customerPayments.map((p) => p.id));
      const remaining = customerPayments.filter((p) => p.id !== paymentId);
      const recomputed = recomputeCustomerWithPayments(targetCustomer, remaining);

      if (deletedTarget) {
        const trashId = `del_pay_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        updateBackupVault((prev) =>
          movePaymentToTrash(prev, targetCustomer.name, deletedTarget, new Date(), trashId).vault,
        );
        setUndoToast({
          kind: 'payment',
          trashId,
          message: `ย้ายยอดส่งวันที่ ${deletedTarget.dateLabel} ของ "${targetCustomer.name}" ไปที่ถังขยะแล้ว`,
        });
      }

      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? recomputed.customer : c)),
      );
      setPayments((prev) => [
        ...prev.filter((p) => p.customerId !== customerId),
        ...recomputed.payments,
      ]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudSyncCustomerPayments(
          user.uid,
          recomputed.customer,
          recomputed.payments,
          [paymentId],
          existingIds,
        );
      }
    },
    [customers, payments, user, updateBackupVault],
  );

  const handleCutRound = useCallback(
    async (customerId: string, dateKey: string, dateLabel: string, note: string) => {
      await handleAddCustomerPayment(customerId, dateKey, dateLabel, 0, note, true);
    },
    [handleAddCustomerPayment],
  );

  const handleUpdateContract = useCallback(
    async (edited: CustomerAccount) => {
      const customerPayments = payments.filter((p) => p.customerId === edited.id);
      const existingIds = new Set(customerPayments.map((p) => p.id));
      const recomputed = recomputeCustomerWithPayments(edited, customerPayments);

      setCustomers((prev) =>
        prev.map((c) => (c.id === edited.id ? recomputed.customer : c)),
      );
      setPayments((prev) => [
        ...prev.filter((p) => p.customerId !== edited.id),
        ...recomputed.payments,
      ]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudUpdateCustomerContract(user.uid, recomputed.customer);
        if (recomputed.payments.length > 0) {
          await cloudSyncCustomerPayments(
            user.uid,
            recomputed.customer,
            recomputed.payments,
            [],
            existingIds,
          );
        }
      }
    },
    [payments, user],
  );

  const handleChangeStatus = useCallback(
    async (customerId: string, status: CustomerStatus, notes: string) => {
      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? { ...c, status, notes } : c)),
      );
      setMutationSeq((s) => s + 1);
      if (user) {
        await cloudCloseOrStatusCustomer(user.uid, customerId, status, notes);
      }
    },
    [user],
  );

  const handleDeleteCustomer = useCallback(
    async (customerId: string) => {
      const targetCustomer = customers.find((c) => c.id === customerId);
      const customerPayments = payments.filter((p) => p.customerId === customerId);
      const payIds = customerPayments.map((p) => p.id);

      if (targetCustomer) {
        const snap = createBackupSnapshot({
          label: `ก่อนลบบัญชี: ${targetCustomer.name}`,
          reason: 'auto_before_delete',
          activeDateKey,
          activeDateLabel,
          customers,
          payments,
        });
        const trashId = `del_cust_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        updateBackupVault((prev) => {
          const withSnap = addSnapshotToVault(prev, snap);
          return moveCustomerToTrash(
            withSnap,
            targetCustomer,
            customerPayments,
            new Date(),
            trashId,
          ).vault;
        });
        setUndoToast({
          kind: 'customer',
          trashId,
          message: `ลบรายชื่อ "${targetCustomer.name}" แล้ว (สำรองไว้ในถังขยะพร้อมประวัติ ${customerPayments.length} วัน)`,
        });
      }

      setCustomers((prev) => prev.filter((c) => c.id !== customerId));
      setPayments((prev) => prev.filter((p) => p.customerId !== customerId));
      if (selectedCustomerId === customerId) {
        setSelectedCustomerId(null);
      }
      setMutationSeq((s) => s + 1);
      if (user) {
        await cloudDeleteCustomerAndPayments(user.uid, customerId, payIds);
      }
    },
    [
      customers,
      payments,
      activeDateKey,
      activeDateLabel,
      selectedCustomerId,
      user,
      updateBackupVault,
    ],
  );

  const handleRestoreDeletedCustomer = useCallback(
    async (trashId: string) => {
      const result = restoreCustomerFromTrash(backupVault, trashId, customers, payments);
      if (!result) return;

      updateBackupVault(() => result.vault);
      setCustomers(result.customers);
      setPayments(result.payments);
      setMutationSeq((s) => s + 1);
      setUndoToast(null);

      if (user) {
        await cloudCreateCustomer(user.uid, result.restoredCustomer, result.restoredPayments);
      }
    },
    [backupVault, customers, payments, user, updateBackupVault],
  );

  const handleRestoreDeletedPayment = useCallback(
    async (trashId: string) => {
      const ownerPayment = backupVault.deletedPayments.find((d) => d.id === trashId);
      const existingOwnerPayIds = ownerPayment
        ? new Set(
            payments
              .filter((p) => p.customerId === ownerPayment.payment.customerId)
              .map((p) => p.id),
          )
        : new Set<string>();

      const result = restorePaymentFromTrash(backupVault, trashId, customers, payments);
      if (!result) return;

      updateBackupVault(() => result.vault);
      setCustomers(result.customers);
      setPayments(result.payments);
      setMutationSeq((s) => s + 1);
      setUndoToast(null);

      if (user) {
        await cloudSyncCustomerPayments(
          user.uid,
          result.updatedCustomer,
          result.customerPayments,
          [],
          existingOwnerPayIds,
        );
      }
    },
    [backupVault, customers, payments, user, updateBackupVault],
  );

  const handleRestoreSnapshot = useCallback(
    async (snapshotId: string) => {
      const targetSnap = backupVault.snapshots.find((s) => s.id === snapshotId);
      if (!targetSnap) return;

      saveAutoSnapshot(`ก่อนย้อนคืนไปที่: ${targetSnap.label}`, 'auto_before_restore');

      const nextCustomers = targetSnap.customers.map((c) => ({ ...c }));
      const nextPayments = targetSnap.payments.map((p) => ({ ...p }));

      setCustomers(nextCustomers);
      setPayments(nextPayments);
      setActiveDateKey(targetSnap.activeDateKey);
      setActiveDateLabel(targetSnap.activeDateLabel);
      setMutationSeq((s) => s + 1);

      if (user) {
        const oldCIds = new Set(customers.map((c) => sanitizeId(c.id)));
        const oldPIds = new Set(payments.map((p) => sanitizeId(p.id)));
        await cloudImportSnapshot(
          user.uid,
          {
            schemaVersion: LEDGER_SCHEMA_VERSION,
            activeDateKey: targetSnap.activeDateKey,
            activeDateLabel: targetSnap.activeDateLabel,
            customers: nextCustomers,
            payments: nextPayments,
          },
          'replace',
          oldCIds,
          oldPIds,
        );
      } else {
        saveLocalLedger({
          schemaVersion: LEDGER_SCHEMA_VERSION,
          activeDateKey: targetSnap.activeDateKey,
          activeDateLabel: targetSnap.activeDateLabel,
          customers: nextCustomers,
          payments: nextPayments,
        });
      }
    },
    [backupVault.snapshots, customers, payments, user, saveAutoSnapshot],
  );

  const handleImportPortableBackup = useCallback(
    async (backup: PortableJsonBackup) => {
      saveAutoSnapshot('ก่อนกู้คืนจากไฟล์สำรอง .json', 'auto_before_restore');
      setCustomers(backup.customers);
      setPayments(backup.payments);
      setActiveDateKey(backup.activeDateKey);
      setActiveDateLabel(backup.activeDateLabel);
      setMutationSeq((s) => s + 1);

      if (user) {
        const oldCIds = new Set(customers.map((c) => sanitizeId(c.id)));
        const oldPIds = new Set(payments.map((p) => sanitizeId(p.id)));
        await cloudImportSnapshot(
          user.uid,
          {
            schemaVersion: LEDGER_SCHEMA_VERSION,
            activeDateKey: backup.activeDateKey,
            activeDateLabel: backup.activeDateLabel,
            customers: backup.customers,
            payments: backup.payments,
          },
          'replace',
          oldCIds,
          oldPIds,
        );
      } else {
        saveLocalLedger({
          schemaVersion: LEDGER_SCHEMA_VERSION,
          activeDateKey: backup.activeDateKey,
          activeDateLabel: backup.activeDateLabel,
          customers: backup.customers,
          payments: backup.payments,
        });
      }
    },
    [customers, payments, user, saveAutoSnapshot],
  );

  const handleCreateCustomer = useCallback(
    async (input: {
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
    }) => {
      const newId = sanitizeId(`cust_${Date.now()}_${Math.floor(Math.random() * 1000)}`);
      const maxSort = customers.reduce((m, c) => Math.max(m, c.sortOrder), 0);
      const baseAccount: CustomerAccount = {
        id: newId,
        name: input.name,
        phone: input.phone,
        guarantorName: input.guarantorName,
        guarantorPhone: input.guarantorPhone,
        principal: input.principal,
        dailyInstallment: input.dailyInstallment,
        totalReturn: input.totalReturn,
        netDisbursed: input.netDisbursed,
        openingPaid: input.openingPaid,
        totalPaid: input.openingPaid,
        remainingBalance: Math.max(0, input.totalReturn - input.openingPaid),
        cutAmount: input.netDisbursed - Math.max(0, input.totalReturn - input.openingPaid),
        paidDays:
          input.dailyInstallment > 0
            ? Math.round((input.openingPaid / input.dailyInstallment) * 100) / 100
            : 0,
        currentRound: 1,
        startDateLabel: input.startDateLabel,
        lastPaymentDate: input.startDateLabel,
        lastPaymentAmount: 0,
        missedStreak: 0,
        status: 'active',
        notes: input.notes,
        sortOrder: maxSort + 1,
      };

      setCustomers((prev) => [baseAccount, ...prev]);
      setMutationSeq((s) => s + 1);

      if (user) {
        await cloudCreateCustomer(user.uid, baseAccount, []);
      }
      setRolloverTemplate(null);
    },
    [customers, user],
  );

  const handleImportParsed = useCallback(
    async (parsed: ParsedCsvWorkspace, mode: 'replace' | 'merge') => {
      saveAutoSnapshot('ก่อนนำเข้าไฟล์ CSV', 'auto_before_import');
      const latest = parsed.discoveredDates[parsed.discoveredDates.length - 1];
      if (mode === 'replace') {
        setCustomers(parsed.customers);
        setPayments(parsed.payments);
        if (latest) {
          setActiveDateKey(latest.dateKey);
          setActiveDateLabel(latest.dateLabel);
        }
        setMutationSeq((s) => s + 1);
        if (user) {
          const oldCIds = new Set(customers.map((c) => sanitizeId(c.id)));
          const oldPIds = new Set(payments.map((p) => sanitizeId(p.id)));
          await cloudImportSnapshot(
            user.uid,
            {
              activeDateKey: latest?.dateKey ?? activeDateKey,
              activeDateLabel: latest?.dateLabel ?? activeDateLabel,
              customers: parsed.customers,
              payments: parsed.payments,
            },
            'replace',
            oldCIds,
            oldPIds,
          );
        }
      } else {
        const existingCIds = new Set(customers.map((c) => c.id));
        const newCustomers = parsed.customers.filter((c) => !existingCIds.has(c.id));
        const newCustomerIdSet = new Set(newCustomers.map((c) => c.id));
        const newPayments = parsed.payments.filter((p) => newCustomerIdSet.has(p.customerId));

        setCustomers((prev) => [...prev, ...newCustomers]);
        setPayments((prev) => [...prev, ...newPayments]);
        setMutationSeq((s) => s + 1);

        if (user) {
          await cloudImportSnapshot(
            user.uid,
            {
              activeDateKey: latest?.dateKey ?? activeDateKey,
              activeDateLabel: latest?.dateLabel ?? activeDateLabel,
              customers: newCustomers,
              payments: newPayments,
            },
            'merge',
            new Set(customers.map((c) => sanitizeId(c.id))),
            new Set(payments.map((p) => sanitizeId(p.id))),
          );
        }
      }
    },
    [customers, payments, activeDateKey, activeDateLabel, user, saveAutoSnapshot],
  );

  const handleResetDefaultCsv = useCallback(async () => {
    saveAutoSnapshot('ก่อนรีเซ็ตข้อมูลจากไฟล์ตั้งต้น', 'auto_before_reset');
    const snap = await fetchDefaultCsvSnapshot();
    setCustomers(snap.customers);
    setPayments(snap.payments);
    setActiveDateKey(snap.activeDateKey);
    setActiveDateLabel(snap.activeDateLabel);
    setMutationSeq((s) => s + 1);
    if (user) {
      const oldCIds = new Set(customers.map((c) => sanitizeId(c.id)));
      const oldPIds = new Set(payments.map((p) => sanitizeId(p.id)));
      await cloudImportSnapshot(user.uid, snap, 'replace', oldCIds, oldPIds);
    } else {
      saveLocalLedger(snap);
    }
  }, [customers, payments, user, saveAutoSnapshot]);

  const trashCount = backupVault.deletedCustomers.length + backupVault.deletedPayments.length;
  const isLight = themeMode === 'light';

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#090E17] text-slate-100'
      }`}
    >
      {/* Top Bar: Clean minimal header */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-sm border-b ${
          isLight
            ? 'bg-white/95 border-slate-200 text-slate-900'
            : 'bg-[#0D1422]/95 border-slate-800 text-slate-100'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-left hover:text-emerald-400 transition-colors"
          >
            บัญชีส่งรายวัน
          </button>

          {/* Right: Theme toggle only */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setThemeMode((m) => (m === 'dark' ? 'light' : 'dark'))}
              title={isLight ? 'สลับเป็นโหมดมืด' : 'สลับเป็นโหมดสว่าง'}
              aria-label="สลับโหมดสว่างหรือมืด"
              className={`p-2 rounded-lg border transition-colors ${
                isLight
                  ? 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                  : 'bg-slate-800/80 border-slate-700 text-amber-300 hover:bg-slate-700'
              }`}
            >
              {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Back Button Bar (shown on every sub-page) */}
        {activeView !== 'home' && (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveView('home')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-xl border transition-all active:scale-95 ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                  : 'bg-[#111827] border-slate-700 text-slate-100 hover:border-emerald-500/60 hover:text-emerald-300'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ย้อนกลับหน้าหลัก</span>
            </button>
            <span
              className={`text-sm font-medium ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}
            >
              {VIEW_TITLES[activeView]}
            </span>
          </div>
        )}

        {/* Workspace Storage, Backup, Cloud & Google Sheets Toolbar */}
        <div
          className={`border rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
            isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-[#111827] border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              {user ? (
                <>
                  <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    ซิงก์คลาวด์ · <strong className="text-slate-100">{user.email}</strong> ·{' '}
                    {customers.length} ราย
                  </span>
                </>
              ) : (
                <>
                  <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>บันทึกในเครื่อง · {customers.length} บัญชีลูกค้า</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 border-l border-slate-800 pl-3 font-mono-num">
              <span>จุดสำรอง {backupVault.snapshots.length} รายการ</span>
              {trashCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setActiveView('backup')}
                    className="text-amber-400 hover:underline font-sans font-medium"
                  >
                    ถังขยะ {trashCount} รายการ
                  </button>
                </>
              )}
            </div>

            {linkedSheet && (
              <div className="flex items-center gap-2 border-l border-slate-800 pl-3">
                <FileSpreadsheet
                  className={`w-4 h-4 shrink-0 ${
                    sheetAutoSyncActive ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                />
                <span className="truncate max-w-[200px]">
                  ชีต: <strong className="text-slate-100">{linkedSheet.spreadsheetTitle}</strong>
                </span>
                <span className="font-mono-num text-slate-400">
                  {sheetSyncStatus === 'syncing'
                    ? 'กำลังซิงก์...'
                    : sheetAutoSyncActive
                      ? 'เรียลไทม์เปิดอยู่'
                      : 'รอเปิดซิงก์'}
                </span>
                <a
                  href={linkedSheet.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-400 font-semibold hover:underline"
                >
                  เปิดชีต
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                saveAutoSnapshot(`สำรองด่วน (${customers.length} ราย)`, 'manual');
                setCloudNotice(`สร้างจุดสำรองข้อมูล (${customers.length} บัญชี) เรียบร้อยแล้ว`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-emerald-400" />
              สำรองข้อมูลทันที
            </button>

            {linkedSheet ? (
              <button
                type="button"
                disabled={sheetSyncStatus === 'syncing'}
                onClick={() => void handleRequestManualSheetSync()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-800/70 rounded-lg hover:bg-emerald-900/60 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${sheetSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                {sheetAutoSyncActive ? 'ซิงก์ชีตทันที' : 'เปิดซิงก์ชีตเรียลไทม์'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-800/70 rounded-lg hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                เชื่อมต่อ Google Sheets
              </button>
            )}

            {user ? (
              <>
                {!sheetTokenReady && (
                  <GoogleSignInButton
                    onClick={() => void handleSignIn()}
                    label="เชื่อมต่อสิทธิ์ Sheets"
                  />
                )}
                {customers.length < 131 && (
                  <button
                    type="button"
                    disabled={syncingCloud}
                    onClick={() => void handleSyncCsvToCloud()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    {syncingCloud ? 'กำลังดึงรายชื่อ...' : 'ดึงรายชื่อครบ 131 รายจาก CSV'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  ออกจากระบบ
                </button>
              </>
            ) : (
              <GoogleSignInButton
                onClick={() => void handleSignIn()}
                label="Sign in with Google"
              />
            )}
          </div>
        </div>

        {/* Instant Undo Banner When Deleting a Customer or Payment */}
        {undoToast && (
          <div className="animate-float-in p-3.5 bg-amber-950/65 border border-amber-700/80 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm text-amber-200">{undoToast.message}</div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={undoBusy}
                onClick={async () => {
                  setUndoBusy(true);
                  try {
                    if (undoToast.kind === 'customer') {
                      await handleRestoreDeletedCustomer(undoToast.trashId);
                    } else {
                      await handleRestoreDeletedPayment(undoToast.trashId);
                    }
                    setCloudNotice('กู้คืนข้อมูลที่ลบกลับเข้าสู่ระบบเรียบร้อยแล้ว');
                  } finally {
                    setUndoBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
              >
                <ArchiveRestore className="w-3.5 h-3.5" />
                {undoBusy ? 'กำลังกู้คืน...' : 'กู้คืนทันที'}
              </button>
              <button
                type="button"
                onClick={() => setActiveView('backup')}
                className="px-3 py-1.5 text-xs font-medium text-amber-200 bg-slate-900/70 border border-amber-800/60 rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                เปิดถังขยะ
              </button>
              <button
                type="button"
                onClick={() => setUndoToast(null)}
                aria-label="ปิดการแจ้งเตือน"
                className="p-1 text-amber-300/80 hover:text-amber-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {(authError || sheetError) && (
          <div className="p-3.5 text-sm text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-xl space-y-1">
            {authError && (
              <div>
                {(() => {
                  try {
                    const parsed = JSON.parse(authError) as { error?: string; path?: string };
                    if (parsed?.error) {
                      return `เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล (${parsed.path ?? ''}): ${parsed.error}`;
                    }
                  } catch {
                    // plain error string
                  }
                  return authError;
                })()}
              </div>
            )}
            {sheetError && <div>Google Sheets: {sheetError}</div>}
          </div>
        )}

        {cloudNotice && (
          <div className="animate-float-in p-3.5 text-sm text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 rounded-xl flex items-center justify-between gap-2">
            <span>{cloudNotice}</span>
            <button
              type="button"
              onClick={() => setCloudNotice('')}
              aria-label="ปิดข้อความแจ้งเตือน"
              className="p-1 text-emerald-400/80 hover:text-emerald-200 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="h-6 w-64 bg-slate-800 rounded animate-pulse" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-20 bg-slate-800/70 rounded-lg animate-pulse" />
              ))}
            </div>
            <div className="space-y-2.5 pt-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-11 bg-slate-800/70 rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {activeView === 'home' && (
              <HomeHubView
                customers={customers}
                payments={payments}
                activeDateKey={activeDateKey}
                activeDateLabel={activeDateLabel}
                snapshotsCount={backupVault.snapshots.length}
                trashCount={trashCount}
                onNavigate={(view) => setActiveView(view)}
                onOpenNewCustomer={() => {
                  setRolloverTemplate(null);
                  setNewCustomerOpen(true);
                }}
              />
            )}

            {activeView === 'daily' && (
              <DailyCollectionView
                customers={customers}
                payments={payments}
                activeDateKey={activeDateKey}
                activeDateLabel={activeDateLabel}
                availableDates={availableDates}
                onChangeDate={(dateKey, dateLabel) => {
                  setActiveDateKey(dateKey);
                  setActiveDateLabel(dateLabel);
                }}
                onRecordPayment={handleRecordDailyPayment}
                onSelectCustomer={(id) => setSelectedCustomerId(id)}
                onOpenNewCustomer={() => {
                  setRolloverTemplate(null);
                  setNewCustomerOpen(true);
                }}
              />
            )}

            {activeView === 'customers' && (
              <CustomerDirectoryView
                customers={customers}
                onSelectCustomer={(id) => setSelectedCustomerId(id)}
                onEditCustomer={(cust) => setEditingCustomer(cust)}
                onRequestDeleteCustomer={(cust) => setDeletingCustomer(cust)}
                onOpenNewCustomer={() => {
                  setRolloverTemplate(null);
                  setNewCustomerOpen(true);
                }}
              />
            )}

            {activeView === 'summary' && (
              <SummaryAndRoundsView
                customers={customers}
                payments={payments}
                onSelectCustomer={(id) => setSelectedCustomerId(id)}
                onJumpToDate={(dateKey, dateLabel) => {
                  setActiveDateKey(dateKey);
                  setActiveDateLabel(dateLabel);
                  setActiveView('daily');
                }}
              />
            )}

            {activeView === 'backup' && (
              <BackupAndRecoveryView
                vault={backupVault}
                customers={customers}
                payments={payments}
                activeDateKey={activeDateKey}
                activeDateLabel={activeDateLabel}
                onCreateManualSnapshot={(label) => saveAutoSnapshot(label, 'manual')}
                onRestoreSnapshot={handleRestoreSnapshot}
                onDeleteSnapshot={(snapshotId) => {
                  updateBackupVault((prev) => ({
                    ...prev,
                    snapshots: prev.snapshots.filter((s) => s.id !== snapshotId),
                  }));
                }}
                onRestoreDeletedCustomer={handleRestoreDeletedCustomer}
                onPurgeDeletedCustomer={(trashId) => {
                  updateBackupVault((prev) => ({
                    ...prev,
                    deletedCustomers: prev.deletedCustomers.filter((d) => d.id !== trashId),
                  }));
                }}
                onRestoreDeletedPayment={handleRestoreDeletedPayment}
                onPurgeDeletedPayment={(trashId) => {
                  updateBackupVault((prev) => ({
                    ...prev,
                    deletedPayments: prev.deletedPayments.filter((d) => d.id !== trashId),
                  }));
                }}
                onImportPortableBackup={handleImportPortableBackup}
              />
            )}

            {activeView === 'csv' && (
              <CsvManagerView
                customers={customers}
                payments={payments}
                onImportParsed={handleImportParsed}
                onResetDefaultCsv={handleResetDefaultCsv}
                user={user}
                sheetTokenReady={sheetTokenReady}
                linkedSheet={linkedSheet}
                sheetAutoSyncActive={sheetAutoSyncActive}
                sheetSyncStatus={sheetSyncStatus}
                sheetLastSyncedAt={sheetLastSyncedAt}
                sheetError={sheetError}
                onGoogleConnect={handleSignIn}
                onRequestCreateSheet={handleRequestCreateSheet}
                onRequestLinkExistingSheet={handleRequestLinkExistingSheet}
                onRequestManualSheetSync={() => void handleRequestManualSheetSync()}
                onPauseSheetAutoSync={() => setSheetAutoSyncActive(false)}
                onUnlinkSheet={() => {
                  setSheetAutoSyncActive(false);
                  setLinkedSheet(null);
                  clearSheetLinkConfig();
                  setSheetLastSyncedAt(null);
                  setSheetSyncStatus('idle');
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Customer Detail & Operations Drawer */}
      <CustomerLedgerDrawer
        customer={selectedCustomer}
        payments={selectedCustomerPayments}
        activeDateKey={activeDateKey}
        activeDateLabel={activeDateLabel}
        onClose={() => setSelectedCustomerId(null)}
        onAddPayment={handleAddCustomerPayment}
        onUpdatePayment={handleUpdatePayment}
        onDeletePayment={handleDeletePayment}
        onUpdateContract={handleUpdateContract}
        onCutRound={handleCutRound}
        onChangeStatus={handleChangeStatus}
        onRollover={(c) => {
          setSelectedCustomerId(null);
          setRolloverTemplate({
            name: `${c.name}(2)`,
            phone: c.phone,
            guarantorName: c.guarantorName,
            guarantorPhone: c.guarantorPhone,
            principal: c.principal,
            dailyInstallment: c.dailyInstallment,
            totalReturn: c.totalReturn,
            netDisbursed: c.netDisbursed,
            notes: `ต่อสัญญาจาก ${c.name}`,
          });
          setNewCustomerOpen(true);
        }}
        onQuickEditProfile={(c) => setEditingCustomer(c)}
        onDeleteCustomer={handleDeleteCustomer}
      />

      {/* Quick Customer Name / Profile Editor */}
      {editingCustomer && (
        <EditCustomerModal
          customer={editingCustomer}
          onClose={() => setEditingCustomer(null)}
          onSave={handleUpdateContract}
        />
      )}

      {/* Explicit Confirmation Before Moving a Customer to Trash */}
      {deletingCustomer && (
        <DeleteCustomerModal
          customer={deletingCustomer}
          paymentsCount={payments.filter((p) => p.customerId === deletingCustomer.id).length}
          onClose={() => setDeletingCustomer(null)}
          onConfirmDelete={handleDeleteCustomer}
        />
      )}

      {/* New Customer / Rollover Modal */}
      {newCustomerOpen && (
        <NewCustomerModal
          isOpen={newCustomerOpen}
          defaultDateLabel={activeDateLabel}
          initialTemplate={rolloverTemplate}
          onClose={() => {
            setNewCustomerOpen(false);
            setRolloverTemplate(null);
          }}
          onCreate={handleCreateCustomer}
        />
      )}

      {/* Mandatory Explicit Confirmation Before Mutating/Overwriting Google Sheets */}
      {pendingSheetAction && (
        <GoogleSheetConfirmModal
          action={pendingSheetAction}
          customersCount={customers.length}
          paymentsCount={payments.length}
          busy={sheetConfirmBusy}
          onCancel={() => setPendingSheetAction(null)}
          onConfirm={() => void handleConfirmSheetAction()}
        />
      )}
    </div>
  );
}