import type { SQLiteDatabase } from 'expo-sqlite';

import type { StockCsvRow } from '@/lib/csv';
import { likePattern, roundMoney } from '@/lib/format';

export interface StockItem {
  StockCode: string;
  StockDescription: string;
  Price: number;
}

export function getStockItem(db: SQLiteDatabase, stockCode: string) {
  return db.getFirstAsync<StockItem>(
    'SELECT StockCode, StockDescription, Price FROM StockItems WHERE StockCode = ?',
    stockCode,
  );
}

/** Lists stock items whose code or description contains `filter` (case-insensitive). */
export function searchStock(db: SQLiteDatabase, filter: string) {
  const text = filter.trim();
  if (!text) {
    return db.getAllAsync<StockItem>(
      'SELECT StockCode, StockDescription, Price FROM StockItems ORDER BY StockDescription, StockCode',
    );
  }
  const pattern = likePattern(text);
  return db.getAllAsync<StockItem>(
    `SELECT StockCode, StockDescription, Price FROM StockItems
     WHERE StockCode LIKE ? ESCAPE '\\' OR StockDescription LIKE ? ESCAPE '\\'
     ORDER BY StockDescription, StockCode`,
    pattern,
    pattern,
  );
}

export async function insertStockItem(db: SQLiteDatabase, item: StockItem) {
  await db.runAsync(
    'INSERT INTO StockItems (StockCode, StockDescription, Price) VALUES (?, ?, ?)',
    item.StockCode,
    item.StockDescription,
    roundMoney(item.Price),
  );
}

export async function updateStockItem(db: SQLiteDatabase, item: StockItem) {
  await db.runAsync(
    'UPDATE StockItems SET StockDescription = ?, Price = ? WHERE StockCode = ?',
    item.StockDescription,
    roundMoney(item.Price),
    item.StockCode,
  );
}

export async function countSalesForStock(db: SQLiteDatabase, stockCode: string) {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM Sales WHERE StockCode = ?',
    stockCode,
  );
  return row?.n ?? 0;
}

export async function deleteStockItem(db: SQLiteDatabase, stockCode: string) {
  await db.runAsync('DELETE FROM StockItems WHERE StockCode = ?', stockCode);
}

/** Inserts new codes and updates existing ones, in a single transaction. */
export async function importStockRows(db: SQLiteDatabase, rows: StockCsvRow[]) {
  let inserted = 0;
  let updated = 0;
  await db.withTransactionAsync(async () => {
    for (const row of rows) {
      const exists = await db.getFirstAsync('SELECT 1 FROM StockItems WHERE StockCode = ?', row.stockCode);
      if (exists) {
        await db.runAsync(
          'UPDATE StockItems SET StockDescription = ?, Price = ? WHERE StockCode = ?',
          row.stockDescription,
          row.price,
          row.stockCode,
        );
        updated++;
      } else {
        await db.runAsync(
          'INSERT INTO StockItems (StockCode, StockDescription, Price) VALUES (?, ?, ?)',
          row.stockCode,
          row.stockDescription,
          row.price,
        );
        inserted++;
      }
    }
  });
  return { inserted, updated };
}
