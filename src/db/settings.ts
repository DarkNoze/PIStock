import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_PAYMENT_TYPE_KEY, DEFAULT_STOCK_CATEGORY_KEY, UNCATEGORISED_CATEGORY_ID } from '@/db/schema';
import { INITIAL_PAYMENT_TYPE, isPaymentType, type PaymentType } from '@/lib/paymentTypes';

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ Value: string | null }>('SELECT Value FROM AppSettings WHERE Key = ?', key);
  return row?.Value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string | null) {
  if (value === null) {
    await db.runAsync('DELETE FROM AppSettings WHERE Key = ?', key);
  } else {
    await db.runAsync(
      'INSERT INTO AppSettings (Key, Value) VALUES (?, ?) ON CONFLICT (Key) DO UPDATE SET Value = excluded.Value',
      key,
      value,
    );
  }
}

/** The payment type each new sale starts with (Cash until changed in Settings). */
export async function getDefaultPaymentType(db: SQLiteDatabase): Promise<PaymentType> {
  const value = await getSetting(db, DEFAULT_PAYMENT_TYPE_KEY);
  return isPaymentType(value) ? value : INITIAL_PAYMENT_TYPE;
}

export async function setDefaultPaymentType(db: SQLiteDatabase, paymentType: PaymentType) {
  await setSetting(db, DEFAULT_PAYMENT_TYPE_KEY, paymentType);
}

/**
 * The ID of the category new stock items are given (Uncategorised until
 * changed in Settings). Falls back to Uncategorised if the stored category
 * no longer exists.
 */
export async function getDefaultStockCategoryId(db: SQLiteDatabase): Promise<number> {
  const id = Number(await getSetting(db, DEFAULT_STOCK_CATEGORY_KEY));
  if (Number.isInteger(id) && id > 0) {
    const exists = await db.getFirstAsync('SELECT 1 FROM StockCategories WHERE ID = ?', id);
    if (exists) return id;
  }
  return UNCATEGORISED_CATEGORY_ID;
}

export async function setDefaultStockCategoryId(db: SQLiteDatabase, categoryId: number) {
  await setSetting(db, DEFAULT_STOCK_CATEGORY_KEY, String(categoryId));
}
