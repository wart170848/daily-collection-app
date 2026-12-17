import {
  createEmptyBackupVault,
  type BackupVaultState,
} from '../utils/backupVault';

const BACKUP_STORAGE_KEY = 'thai_daily_loan_backups_v1';

export function loadBackupVault(): BackupVaultState {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return createEmptyBackupVault();
    const parsed = JSON.parse(raw) as Partial<BackupVaultState>;
    return {
      version: 1,
      snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
      deletedCustomers: Array.isArray(parsed.deletedCustomers) ? parsed.deletedCustomers : [],
      deletedPayments: Array.isArray(parsed.deletedPayments) ? parsed.deletedPayments : [],
    };
  } catch {
    return createEmptyBackupVault();
  }
}

export function saveBackupVault(vault: BackupVaultState): BackupVaultState {
  let working: BackupVaultState = {
    version: 1,
    snapshots: [...vault.snapshots],
    deletedCustomers: [...vault.deletedCustomers],
    deletedPayments: [...vault.deletedPayments],
  };

  // Try saving; if localStorage quota is full, trim oldest snapshots progressively
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(working));
      return working;
    } catch {
      if (working.snapshots.length > 1) {
        working = {
          ...working,
          snapshots: working.snapshots.slice(0, working.snapshots.length - 1),
        };
      } else if (working.deletedCustomers.length > 5) {
        working = {
          ...working,
          deletedCustomers: working.deletedCustomers.slice(0, 5),
        };
      } else {
        break;
      }
    }
  }
  return working;
}
