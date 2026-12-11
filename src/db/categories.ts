import type { SQLiteDatabase } from 'expo-sqlite';

import { likePattern } from '@/lib/format';

export { UNCATEGORISED_CATEGORY_ID, UNCATEGORISED_CATEGORY_NAME } from './schema';

export interface StockCategory {
  ID: number;
  Description: string;
  /** Number of stock items in the category. */
  ItemCount: number;
}

const SELECT_CATEGORY = `
  SELECT c.ID, c.Description,
         (SELECT COUNT(*) FROM StockItems i WHERE i.CategoryId = c.ID) AS ItemCount
  FROM StockCategories c`;

/** Lists categories whose description contains `filter` (case-insensitive), alphabetically. */
export function searchCategories(db: SQLiteDatabase, filter: string) {
  const text = filter.trim();
  if (!text) {
    return db.getAllAsync<StockCategory>(`${SELECT_CATEGORY} ORDER BY c.Description COLLATE NOCASE`);
  }
  return db.getAllAsync<StockCategory>(
    `${SELECT_CATEGORY} WHERE c.Description LIKE ? ESCAPE '\\' ORDER BY c.Description COLLATE NOCASE`,
    likePattern(text),
  );
}

export function getCategory(db: SQLiteDatabase, id: number) {
  return db.getFirstAsync<StockCategory>(`${SELECT_CATEGORY} WHERE c.ID = ?`, id);
}

/** Finds a category by description, ignoring case and surrounding spaces. */
export function findCategoryByDescription(db: SQLiteDatabase, description: string) {
  return db.getFirstAsync<{ ID: number; Description: string }>(
    'SELECT ID, Description FROM StockCategories WHERE Description = ? COLLATE NOCASE',
    description.trim(),
  );
}

export async function insertCategory(db: SQLiteDatabase, description: string) {
  const result = await db.runAsync('INSERT INTO StockCategories (Description) VALUES (?)', description.trim());
  return result.lastInsertRowId;
}

export async function updateCategory(db: SQLiteDatabase, id: number, description: string) {
  await db.runAsync('UPDATE StockCategories SET Description = ? WHERE ID = ?', description.trim(), id);
}
