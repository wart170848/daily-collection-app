import type { CustomerAccount, PaymentEntry } from '../types/ledger';
import {
  SHEETS_TAB_NAMES,
  buildBlockFormatSheetRows,
  buildDailyPaymentsSheetRows,
  buildSpreadsheetUrl,
  buildSummarySheetRows,
} from '../utils/sheetsFormat';
import { clearCachedGoogleAccessToken } from './firebase';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEET_LINK_STORAGE_KEY = 'thai_daily_loan_sheet_link_v1';

export interface LinkedSheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
  sheetIdsByTitle: Record<string, number>;
}

export class SheetsApiError extends Error {
  status: number;
  isAuthError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.isAuthError = status === 401 || status === 403;
  }
}

export function loadSheetLinkConfig(): LinkedSheetConfig | null {
  try {
    const raw = localStorage.getItem(SHEET_LINK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LinkedSheetConfig>;
    if (!parsed.spreadsheetId) return null;
    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetTitle: parsed.spreadsheetTitle || 'สมุดคุมยอดส่งรายวัน',
      spreadsheetUrl: parsed.spreadsheetUrl || buildSpreadsheetUrl(parsed.spreadsheetId),
    };
  } catch {
    return null;
  }
}

export function saveSheetLinkConfig(config: LinkedSheetConfig): void {
  try {
    localStorage.setItem(SHEET_LINK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSheetLinkConfig(): void {
  try {
    localStorage.removeItem(SHEET_LINK_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Google Sheets API error (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore non-JSON body
    }
    if (res.status === 401) {
      clearCachedGoogleAccessToken();
    }
    throw new SheetsApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export function formatSheetsErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (
    raw.includes('must not be an Office file') ||
    raw.includes('not supported for this document')
  ) {
    return 'ไฟล์นี้เป็นไฟล์ Excel (.xlsx) ที่อัปโหลดไว้ ยังไม่ใช่ Google Sheets แท้ๆ — กรุณากด "สร้างและอัปเดตชีตใหม่" หรือเปิดไฟล์เดิมใน Google Sheets แล้วกดเมนู ไฟล์ (File) → บันทึกเป็น Google ชีต (Save as Google Sheets) แล้วนำลิงก์ใหม่มาวางครับ';
  }
  if (raw.includes('Requested entity was not found')) {
    return 'ไม่พบสเปรดชีตนี้ กรุณาตรวจสอบลิงก์หรือรหัสไฟล์อีกครั้ง';
  }
  return raw || 'ไม่สามารถเชื่อมต่อ Google Sheets ได้';
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string,
): Promise<SpreadsheetMetadata> {
  const fields = encodeURIComponent(
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)',
  );
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=${fields}`, accessToken);

  const sheetTitles: string[] = [];
  const sheetIdsByTitle: Record<string, number> = {};
  for (const sheet of data.sheets ?? []) {
    const title = sheet.properties?.title;
    const sheetId = sheet.properties?.sheetId;
    if (title) {
      sheetTitles.push(title);
      if (typeof sheetId === 'number') {
        sheetIdsByTitle[title] = sheetId;
      }
    }
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'สมุดคุมยอดส่งรายวัน',
    spreadsheetUrl: data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId),
    sheetTitles,
    sheetIdsByTitle,
  };
}

export async function createLedgerSpreadsheet(
  title: string,
  accessToken: string,
): Promise<SpreadsheetMetadata> {
  const cleanTitle = title.trim() || 'สมุดคุมยอดส่งรายวัน — บัญชีสินเชื่อ';
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: cleanTitle,
        locale: 'th_TH',
      },
      sheets: [
        {
          properties: {
            title: SHEETS_TAB_NAMES.summary,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: SHEETS_TAB_NAMES.daily,
            gridProperties: { frozenRowCount: 1 },
          },
        },
        {
          properties: {
            title: SHEETS_TAB_NAMES.blocks,
          },
        },
      ],
    }),
  });

  const sheetTitles: string[] = [];
  const sheetIdsByTitle: Record<string, number> = {};
  for (const sheet of data.sheets ?? []) {
    const t = sheet.properties?.title;
    const sId = sheet.properties?.sheetId;
    if (t) {
      sheetTitles.push(t);
      if (typeof sId === 'number') {
        sheetIdsByTitle[t] = sId;
      }
    }
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || cleanTitle,
    spreadsheetUrl: data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId),
    sheetTitles,
    sheetIdsByTitle,
  };
}

async function ensureTargetTabs(
  metadata: SpreadsheetMetadata,
  accessToken: string,
): Promise<SpreadsheetMetadata> {
  const requiredTabs = [
    SHEETS_TAB_NAMES.summary,
    SHEETS_TAB_NAMES.daily,
    SHEETS_TAB_NAMES.blocks,
  ];
  const missingTabs = requiredTabs.filter((t) => !metadata.sheetTitles.includes(t));
  if (missingTabs.length === 0) {
    return metadata;
  }

  const requests = missingTabs.map((tabTitle) => ({
    addSheet: {
      properties: {
        title: tabTitle,
        gridProperties:
          tabTitle === SHEETS_TAB_NAMES.blocks ? undefined : { frozenRowCount: 1 },
      },
    },
  }));

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(metadata.spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    },
  );

  return fetchSpreadsheetMetadata(metadata.spreadsheetId, accessToken);
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export async function syncLedgerToSpreadsheet(
  spreadsheetId: string,
  customers: CustomerAccount[],
  payments: PaymentEntry[],
  accessToken: string,
): Promise<{
  metadata: SpreadsheetMetadata;
  syncedAt: string;
  updatedRows: number;
}> {
  const initialMeta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
  const metadata = await ensureTargetTabs(initialMeta, accessToken);

  const summaryRows = buildSummarySheetRows(customers);
  const dailyRows = buildDailyPaymentsSheetRows(customers, payments);
  const blockRows = buildBlockFormatSheetRows(customers, payments);

  // Clear previous tab ranges completely before writing so deleted rows never linger
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: [
          `${quoteSheetName(SHEETS_TAB_NAMES.summary)}!A:Z`,
          `${quoteSheetName(SHEETS_TAB_NAMES.daily)}!A:Z`,
          `${quoteSheetName(SHEETS_TAB_NAMES.blocks)}!A:Z`,
        ],
      }),
    },
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${quoteSheetName(SHEETS_TAB_NAMES.summary)}!A1`,
            majorDimension: 'ROWS',
            values: summaryRows,
          },
          {
            range: `${quoteSheetName(SHEETS_TAB_NAMES.daily)}!A1`,
            majorDimension: 'ROWS',
            values: dailyRows,
          },
          {
            range: `${quoteSheetName(SHEETS_TAB_NAMES.blocks)}!A1`,
            majorDimension: 'ROWS',
            values: blockRows,
          },
        ],
      }),
    },
  );

  return {
    metadata,
    syncedAt: new Date().toISOString(),
    updatedRows: summaryRows.length + dailyRows.length + blockRows.length,
  };
}
