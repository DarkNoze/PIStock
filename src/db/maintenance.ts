import type { SQLiteDatabase } from 'expo-sqlite';

import { migrateDbIfNeeded } from '@/db/schema';
import { toSqlDateTime } from '@/lib/format';

export type SalesAge = 'week' | 'month' | 'year' | 'all';

export const SALES_AGE_LABELS: Record<SalesAge, string> = {
  week: 'over 1 week old',
  month: 'over 1 month old',
  year: 'over 1 year old',
  all: 'all',
};

/** Moves `date` back by whole months, clamping the day (e.g. 31 Mar → 28/29 Feb). */
function monthsBefore(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - months);
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, daysInMonth));
  return d;
}

/** The cut-off date/time for an age, or null for "all sales". */
export function salesCutoff(age: SalesAge, now: Date = new Date()): string | null {
  switch (age) {
    case 'week': {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return toSqlDateTime(d);
    }
    case 'month':
      return toSqlDateTime(monthsBefore(now, 1));
    case 'year':
      return toSqlDateTime(monthsBefore(now, 12));
    case 'all':
      return null;
  }
}

// Completed customer sales completed before the cut-off (all of them if null).
// Dates are stored as "YYYY-MM-DD HH:MM:SS", so text comparison orders them correctly.
const MATCHING_SALES = `SELECT ID FROM CustomerSales WHERE Completed = 1 AND (?1 IS NULL OR SaleDate < ?1)`;

/** Counts completed sales (and their item rows) older than the cut-off. */
export async function countSalesBefore(db: SQLiteDatabase, cutoff: string | null) {
  const row = await db.getFirstAsync<{ sales: number; rows: number }>(
    `SELECT (SELECT COUNT(*) FROM (${MATCHING_SALES})) AS sales,
            (SELECT COUNT(*) FROM Sales WHERE CustomerSaleId IN (${MATCHING_SALES})) AS rows`,
    cutoff,
  );
  return { sales: row?.sales ?? 0, rows: row?.rows ?? 0 };
}

/**
 * Permanently deletes completed sales older than the cut-off, with their item
 * rows, and recalculates every event's TotalSales. A sale still being entered
 * is never deleted.
 */
export async function deleteSalesBefore(db: SQLiteDatabase, cutoff: string | null) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM Sales WHERE CustomerSaleId IN (${MATCHING_SALES})`, cutoff);
    await db.runAsync(`DELETE FROM CustomerSales WHERE ID IN (${MATCHING_SALES})`, cutoff);
    await db.execAsync(`
      UPDATE Events SET TotalSales =
        (SELECT ROUND(COALESCE(SUM(c.TotalValue), 0), 2)
         FROM CustomerSales c WHERE c.EventId = Events.ID AND c.Completed = 1);
    `);
  });
}

/**
 * Deletes everything (stock, events, sales and settings) and recreates the
 * schema, leaving only the Ad-Hoc sale event, the Uncategorised stock category
 * and the Cash default payment type.
 */
export async function resetDatabase(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    // Children before parents so foreign keys are never violated.
    await db.execAsync(`
      DROP TABLE IF EXISTS Sales;
      DROP TABLE IF EXISTS CustomerSales;
      DROP TABLE IF EXISTS Events;
      DROP TABLE IF EXISTS StockItems;
      DROP TABLE IF EXISTS StockCategories;
      DROP TABLE IF EXISTS AppSettings;
      PRAGMA user_version = 0;
    `);
  });
  await migrateDbIfNeeded(db);
}
