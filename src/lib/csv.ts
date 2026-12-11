import { MAX_DESCRIPTION_LENGTH, MAX_STOCK_CODE_LENGTH, parsePrice } from './format';

/**
 * Parses CSV text (RFC 4180 style): quoted fields, doubled quotes ("") inside
 * quotes, embedded commas/newlines, CRLF or LF line endings, and a leading BOM.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function escapeField(value: string | number): string {
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(escapeField).join(',')).join('\r\n') + '\r\n';
}

export interface StockCsvRow {
  stockCode: string;
  /** Category description; empty if the file gives none. */
  category: string;
  stockDescription: string;
  price: number;
}

export interface StockCsvResult {
  rows: StockCsvRow[];
  errors: { line: number; message: string }[];
}

/** Column order of a stock import file. */
export const STOCK_CSV_COLUMNS = ['Stock Code', 'Stock Category', 'Item Description', 'Price'] as const;

/**
 * Parses a stock CSV with columns Stock Code, Stock Category, Item Description,
 * Price. A header row is detected and skipped if its first cell looks like
 * "Stock Code". If a stock code appears more than once, the last occurrence wins.
 */
export function parseStockCsv(text: string): StockCsvResult {
  const records = parseCsv(text);
  const errors: StockCsvResult['errors'] = [];
  const byCode = new Map<string, StockCsvRow>();

  records.forEach((record, index) => {
    const line = index + 1;
    if (record.every((f) => f.trim() === '')) return; // blank line

    if (index === 0 && /^\s*stock\s*_?code\s*$/i.test(record[0] ?? '')) return; // header

    if (record.length < 4) {
      errors.push({ line, message: `Expected 4 columns, found ${record.length}` });
      return;
    }
    const stockCode = record[0].trim();
    const category = record[1].trim();
    const stockDescription = record[2].trim();
    const price = parsePrice(record[3]);

    if (!stockCode) {
      errors.push({ line, message: 'Stock code is empty' });
    } else if (stockCode.length > MAX_STOCK_CODE_LENGTH) {
      errors.push({ line, message: `Stock code longer than ${MAX_STOCK_CODE_LENGTH} characters` });
    } else if (category.length > MAX_DESCRIPTION_LENGTH) {
      errors.push({ line, message: `Category longer than ${MAX_DESCRIPTION_LENGTH} characters` });
    } else if (stockDescription.length > MAX_DESCRIPTION_LENGTH) {
      errors.push({ line, message: `Description longer than ${MAX_DESCRIPTION_LENGTH} characters` });
    } else if (price === null) {
      errors.push({ line, message: `Invalid price "${record[3]}"` });
    } else {
      byCode.set(stockCode, { stockCode, category, stockDescription, price });
    }
  });

  return { rows: [...byCode.values()], errors };
}
