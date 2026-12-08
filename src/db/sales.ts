import type { SQLiteDatabase } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { recalcEventTotal } from '@/db/events';
import { toCsv } from '@/lib/csv';
import { fileTimestamp, likePattern, roundMoney, toSqlDateTime } from '@/lib/format';

/** A customer's sale: a group of sale rows, belonging to an event. */
export interface CustomerSale {
  ID: number;
  TotalValue: number;
  SaleDate: string;
  EventId: number;
  EventName: string;
  Completed: number;
}

/** One stock item row within a customer sale. */
export interface SaleLine {
  SaleId: number;
  StockCode: string;
  StockDescription: string | null;
  PriceEach: number;
  Quantity: number;
}

/** A sale row with its customer sale and event, for listing and export. */
export interface SaleRow extends SaleLine {
  SaleDate: string;
  CustomerSaleId: number;
  EventId: number;
  EventName: string;
}

const SELECT_CUSTOMER_SALE = `
  SELECT c.ID, c.TotalValue, c.SaleDate, c.EventId, e.EventName, c.Completed
  FROM CustomerSales c JOIN Events e ON e.ID = c.EventId`;

/** The customer sale currently being entered, if any (resumed after a restart). */
export function getOpenCustomerSale(db: SQLiteDatabase) {
  return db.getFirstAsync<CustomerSale>(`${SELECT_CUSTOMER_SALE} WHERE c.Completed = 0 ORDER BY c.ID DESC`);
}

export async function startCustomerSale(db: SQLiteDatabase, eventId: number) {
  const result = await db.runAsync(
    'INSERT INTO CustomerSales (TotalValue, SaleDate, EventId, Completed) VALUES (0, ?, ?, 0)',
    toSqlDateTime(),
    eventId,
  );
  const sale = await db.getFirstAsync<CustomerSale>(`${SELECT_CUSTOMER_SALE} WHERE c.ID = ?`, result.lastInsertRowId);
  if (!sale) throw new Error('Could not start a new sale.');
  return sale;
}

export function listSaleLines(db: SQLiteDatabase, customerSaleId: number) {
  return db.getAllAsync<SaleLine>(
    `SELECT s.SaleId, s.StockCode, i.StockDescription, s.PriceEach, s.Quantity
     FROM Sales s LEFT JOIN StockItems i ON i.StockCode = s.StockCode
     WHERE s.CustomerSaleId = ?
     ORDER BY s.SaleId`,
    customerSaleId,
  );
}

/** Recalculates a customer sale's TotalValue from its rows and returns it. */
async function recalcCustomerSaleTotal(db: SQLiteDatabase, customerSaleId: number) {
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(ROUND(PriceEach * Quantity, 2)), 0) AS total FROM Sales WHERE CustomerSaleId = ?',
    customerSaleId,
  );
  const total = roundMoney(row?.total ?? 0);
  await db.runAsync('UPDATE CustomerSales SET TotalValue = ? WHERE ID = ?', total, customerSaleId);
  return total;
}

export async function addSaleLine(
  db: SQLiteDatabase,
  customerSaleId: number,
  line: { stockCode: string; priceEach: number; quantity: number },
) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO Sales (StockCode, SaleDate, PriceEach, Quantity, CustomerSaleId) VALUES (?, ?, ?, ?, ?)',
      line.stockCode,
      toSqlDateTime(),
      roundMoney(line.priceEach),
      line.quantity,
      customerSaleId,
    );
    await recalcCustomerSaleTotal(db, customerSaleId);
  });
}

/**
 * Removes one sale row and keeps the totals in step. If it was the last row
 * of a completed customer sale, that customer sale is removed too.
 */
export async function removeSaleLine(db: SQLiteDatabase, saleId: number) {
  await db.withTransactionAsync(async () => {
    const owner = await db.getFirstAsync<{ CustomerSaleId: number | null; EventId: number | null; Completed: number }>(
      `SELECT s.CustomerSaleId, c.EventId, c.Completed
       FROM Sales s LEFT JOIN CustomerSales c ON c.ID = s.CustomerSaleId
       WHERE s.SaleId = ?`,
      saleId,
    );
    await db.runAsync('DELETE FROM Sales WHERE SaleId = ?', saleId);
    if (!owner?.CustomerSaleId) return;

    await recalcCustomerSaleTotal(db, owner.CustomerSaleId);
    if (owner.Completed) {
      const remaining = await db.getFirstAsync<{ n: number }>(
        'SELECT COUNT(*) AS n FROM Sales WHERE CustomerSaleId = ?',
        owner.CustomerSaleId,
      );
      if (!remaining?.n) await db.runAsync('DELETE FROM CustomerSales WHERE ID = ?', owner.CustomerSaleId);
      if (owner.EventId != null) await recalcEventTotal(db, owner.EventId);
    }
  });
}

/** Closes the sale: stamps the completion time and adds its total to the event. */
export async function completeCustomerSale(db: SQLiteDatabase, customerSaleId: number) {
  let total = 0;
  await db.withTransactionAsync(async () => {
    const sale = await db.getFirstAsync<{ EventId: number }>(
      'SELECT EventId FROM CustomerSales WHERE ID = ? AND Completed = 0',
      customerSaleId,
    );
    if (!sale) throw new Error('This sale is no longer open.');
    total = await recalcCustomerSaleTotal(db, customerSaleId);
    await db.runAsync(
      'UPDATE CustomerSales SET Completed = 1, SaleDate = ? WHERE ID = ?',
      toSqlDateTime(),
      customerSaleId,
    );
    await recalcEventTotal(db, sale.EventId);
  });
  return total;
}

/** Discards an open sale and all its rows. */
export async function cancelCustomerSale(db: SQLiteDatabase, customerSaleId: number) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM Sales WHERE CustomerSaleId = ?', customerSaleId);
    await db.runAsync('DELETE FROM CustomerSales WHERE ID = ? AND Completed = 0', customerSaleId);
  });
}

/** Lists rows of completed sales (newest first) whose stock code or description contains `filter`. */
export function searchSales(db: SQLiteDatabase, filter: string) {
  const select = `
    SELECT s.SaleId, s.StockCode, i.StockDescription, s.SaleDate, s.PriceEach, s.Quantity,
           s.CustomerSaleId, c.EventId, e.EventName
    FROM Sales s
    JOIN CustomerSales c ON c.ID = s.CustomerSaleId
    JOIN Events e ON e.ID = c.EventId
    LEFT JOIN StockItems i ON i.StockCode = s.StockCode
    WHERE c.Completed = 1`;
  const order = 'ORDER BY s.SaleDate DESC, s.SaleId DESC';
  const text = filter.trim();
  if (!text) return db.getAllAsync<SaleRow>(`${select} ${order}`);
  const pattern = likePattern(text);
  return db.getAllAsync<SaleRow>(
    `${select}
       AND (s.StockCode LIKE ? ESCAPE '\\' OR i.StockDescription LIKE ? ESCAPE '\\')
     ${order}`,
    pattern,
    pattern,
  );
}

/** Writes the given sale rows to a CSV file and opens the system share sheet. */
export async function exportSalesCsv(rows: SaleRow[]) {
  const csv = toCsv([
    [
      'SaleId',
      'CustomerSaleId',
      'EventId',
      'EventName',
      'StockCode',
      'StockDescription',
      'SaleDate',
      'PriceEach',
      'Quantity',
      'LineTotal',
    ],
    ...rows.map((r) => [
      r.SaleId,
      r.CustomerSaleId,
      r.EventId,
      r.EventName,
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
