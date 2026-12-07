import type { SQLiteDatabase } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { toCsv } from '@/lib/csv';
import { fileTimestamp, likePattern, roundMoney, toSqlDateTime } from '@/lib/format';

export interface SaleRow {
  SaleId: number;
  StockCode: string;
  StockDescription: string | null;
  SaleDate: string;
  PriceEach: number;
  Quantity: number;
}

export async function recordSale(
  db: SQLiteDatabase,
  sale: { stockCode: string; priceEach: number; quantity: number; date?: Date },
) {
  await db.runAsync(
    'INSERT INTO Sales (StockCode, SaleDate, PriceEach, Quantity) VALUES (?, ?, ?, ?)',
    sale.stockCode,
    toSqlDateTime(sale.date),
    roundMoney(sale.priceEach),
    sale.quantity,
  );
}

/** Lists sales (newest first) whose stock code or description contains `filter`. */
export function searchSales(db: SQLiteDatabase, filter: string) {
  const select = `
    SELECT s.SaleId, s.StockCode, i.StockDescription, s.SaleDate, s.PriceEach, s.Quantity
    FROM Sales s LEFT JOIN StockItems i ON i.StockCode = s.StockCode`;
  const order = 'ORDER BY s.SaleDate DESC, s.SaleId DESC';
  const text = filter.trim();
  if (!text) return db.getAllAsync<SaleRow>(`${select} ${order}`);
  const pattern = likePattern(text);
  return db.getAllAsync<SaleRow>(
    `${select}
     WHERE s.StockCode LIKE ? ESCAPE '\\' OR i.StockDescription LIKE ? ESCAPE '\\'
     ${order}`,
    pattern,
    pattern,
  );
}

export async function deleteSale(db: SQLiteDatabase, saleId: number) {
  await db.runAsync('DELETE FROM Sales WHERE SaleId = ?', saleId);
}

/** Writes the given sales to a CSV file and opens the system share sheet. */
export async function exportSalesCsv(rows: SaleRow[]) {
  const csv = toCsv([
    ['StockCode', 'StockDescription', 'SaleDate', 'PriceEach', 'Quantity', 'LineTotal'],
    ...rows.map((r) => [
      r.StockCode,
      r.StockDescription ?? '',
      r.SaleDate,
      roundMoney(r.PriceEach).toFixed(2),
      r.Quantity,
      roundMoney(r.PriceEach * r.Quantity).toFixed(2),
    ]),
  ]);

  const file = new File(Paths.cache, `sales-${fileTimestamp()}.csv`);
  file.create({ overwrite: true });
  await file.write(csv);

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle: 'Export sales',
  });
}
