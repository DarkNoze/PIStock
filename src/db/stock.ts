import type { SQLiteDatabase } from 'expo-sqlite';

import { findCategoryByDescription, insertCategory } from '@/db/categories';
import { getDefaultStockCategoryId } from '@/db/settings';
import type { StockCsvRow } from '@/lib/csv';
import { likePattern, roundMoney } from '@/lib/format';

export interface StockItem {
  StockCode: string;
  StockDescription: string;
  Price: number;
  CategoryId: number | null;
}

/** A stock item with its category's description, for display. */
export interface StockListItem extends StockItem {
  CategoryDescription: string | null;
}

const SELECT_STOCK = `
  SELECT i.StockCode, i.StockDescription, i.Price, i.CategoryId, c.Description AS CategoryDescription
  FROM StockItems i LEFT JOIN StockCategories c ON c.ID = i.CategoryId`;

export function getStockItem(db: SQLiteDatabase, stockCode: string) {
  return db.getFirstAsync<StockListItem>(`${SELECT_STOCK} WHERE i.StockCode = ?`, stockCode);
}

/** Lists stock items whose code, description or category contains `filter` (case-insensitive). */
export function searchStock(db: SQLiteDatabase, filter: string) {
  const text = filter.trim();
  if (!text) {
    return db.getAllAsync<StockListItem>(`${SELECT_STOCK} ORDER BY i.StockDescription, i.StockCode`);
  }
  const pattern = likePattern(text);
  return db.getAllAsync<StockListItem>(
    `${SELECT_STOCK}
     WHERE i.StockCode LIKE ? ESCAPE '\\' OR i.StockDescription LIKE ? ESCAPE '\\' OR c.Description LIKE ? ESCAPE '\\'
     ORDER BY i.StockDescription, i.StockCode`,
    pattern,
    pattern,
    pattern,
  );
}

/** Adds a stock item. With no category given, it gets the default category from Settings. */
export async function insertStockItem(db: SQLiteDatabase, item: StockItem) {
  const categoryId = item.CategoryId ?? (await getDefaultStockCategoryId(db));
  await db.runAsync(
    'INSERT INTO StockItems (StockCode, StockDescription, Price, CategoryId) VALUES (?, ?, ?, ?)',
    item.StockCode,
    item.StockDescription,
    roundMoney(item.Price),
    categoryId,
  );
}

export async function updateStockItem(db: SQLiteDatabase, item: StockItem) {
  const categoryId = item.CategoryId ?? (await getDefaultStockCategoryId(db));
  await db.runAsync(
    'UPDATE StockItems SET StockDescription = ?, Price = ?, CategoryId = ? WHERE StockCode = ?',
    item.StockDescription,
    roundMoney(item.Price),
    categoryId,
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

/**
 * Imports stock rows in a single transaction: existing stock codes are
 * updated and new codes are added. Each row's category is matched by
 * description (ignoring case); a category that does not exist is created.
 * A row with no category puts a new item in the default category and leaves
 * an existing item's category unchanged.
 */
export async function importStockRows(db: SQLiteDatabase, rows: StockCsvRow[]) {
  let inserted = 0;
  let updated = 0;
  const createdCategories: string[] = [];
  await db.withTransactionAsync(async () => {
    const defaultCategoryId = await getDefaultStockCategoryId(db);
    // Category IDs by lower-case description, so each is looked up once.
    const categoryIds = new Map<string, number>();

    async function categoryIdFor(description: string) {
      const key = description.toLowerCase();
      let id = categoryIds.get(key);
      if (id === undefined) {
        const found = await findCategoryByDescription(db, description);
        if (found) {
          id = found.ID;
        } else {
          id = await insertCategory(db, description);
          createdCategories.push(description);
        }
        categoryIds.set(key, id);
      }
      return id;
    }

    for (const row of rows) {
      const categoryId = row.category ? await categoryIdFor(row.category) : null;
      const exists = await db.getFirstAsync('SELECT 1 FROM StockItems WHERE StockCode = ?', row.stockCode);
      if (exists) {
        await db.runAsync(
          'UPDATE StockItems SET StockDescription = ?, Price = ?, CategoryId = COALESCE(?, CategoryId) WHERE StockCode = ?',
          row.stockDescription,
          row.price,
          categoryId,
          row.stockCode,
        );
        updated++;
      } else {
        await db.runAsync(
          'INSERT INTO StockItems (StockCode, StockDescription, Price, CategoryId) VALUES (?, ?, ?, ?)',
          row.stockCode,
          row.stockDescription,
          row.price,
          categoryId ?? defaultCategoryId,
        );
        inserted++;
      }
    }
  });
  return { inserted, updated, createdCategories };
}
