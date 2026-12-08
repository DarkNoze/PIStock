export const CURRENCY_SYMBOL = '£';

export const MAX_STOCK_CODE_LENGTH = 50;
export const MAX_DESCRIPTION_LENGTH = 255;

/** Rounds to 2 decimal places, avoiding most binary floating point artefacts. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatPrice(value: number): string {
  return `${CURRENCY_SYMBOL}${roundMoney(value).toFixed(2)}`;
}

/**
 * Parses a user- or CSV-supplied price such as "1.99", "£1,234.50" or " 3 ".
 * Returns null if the value is not a valid non-negative amount.
 */
export function parsePrice(input: string): number | null {
  const cleaned = input.trim().replace(/[£$€\s]/g, '').replace(/,/g, '');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? roundMoney(value) : null;
}

/** Parses a positive quantity. Decimals are allowed (e.g. items sold by weight). */
export function parseQuantity(input: string): number | null {
  const cleaned = input.trim();
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 1000) / 1000;
}

export function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local date/time in SQLite's canonical "YYYY-MM-DD HH:MM:SS" format. */
export function toSqlDateTime(date: Date = new Date()): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** Parses "YYYY-MM-DD HH:MM[:SS]" (local time). Returns the current time if invalid. */
export function fromSqlDateTime(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value);
  if (!m) return new Date();
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
}

/** "YYYY-MM-DD HH:MM" for display. */
export function formatDateTime(value: string): string {
  return value.slice(0, 16);
}

/** Timestamp suitable for a file name, e.g. "20261207-153012". */
export function fileTimestamp(date: Date = new Date()): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

/** Escapes LIKE wildcards so user text is matched literally. Use with ESCAPE '\'. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
