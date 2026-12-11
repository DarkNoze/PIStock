import type { SQLiteDatabase } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { recalcEventTotal } from '@/db/events';
import { toCsv } from '@/lib/csv';
import { fileTimestamp, likePattern, roundMoney, toSqlDateTime } from '@/lib/format';
import type { PaymentType } from '@/lib/paymentTypes';

/** A customer's sale: a group of sale rows, belonging to an event. */
export interface CustomerSale {
  ID: number;
  TotalValue: number;
  SaleDate: string;
  EventId: number;
  EventName: string;
  Completed: number;
  PaymentType: PaymentType;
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
  PaymentType: PaymentType;
}

const SELECT_CUSTOMER_SALE = `
  SELECT c.ID, c.TotalValue, c.SaleDate, c.EventId, e.EventName, c.Completed, c.PaymentType
  FROM CustomerSales c JOIN Events e ON e.ID = c.EventId`;

/** The customer sale currently being entered, if any (resumed after a restart). */
export function getOpenCustomerSale(db: SQLiteDatabase) {
  return db.getFirstAsync<CustomerSale>(`${SELECT_CUSTOMER_SALE} WHERE c.Completed = 0 ORDER BY c.ID DESC`);
}

export async function startCustomerSale(db: SQLiteDatabase, eventId: number, paymentType: PaymentType) {
  const result = await db.runAsync(
    'INSERT INTO CustomerSales (TotalValue, SaleDate, EventId, Completed, PaymentType) VALUES (0, ?, ?, 0, ?)',
    toSqlDateTime(),
    eventId,
    paymentType,
  );
  const sale = await db.getFirstAsync<CustomerSale>(`${SELECT_CUSTOMER_SALE} WHERE c.ID = ?`, result.lastInsertRowId);
  if (!sale) throw new Error('Could not start a new sale.');
  return sale;
}

/** Changes the payment type of a sale that is still being entered. */
export async function setCustomerSalePaymentType(db: SQLiteDatabase, customerSaleId: number, paymentType: PaymentType) {
  await db.runAsync(
    'UPDATE CustomerSales SET PaymentType = ? WHERE ID = ? AND Completed = 0',
    paymentType,
    customerSaleId,
  );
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

/**
 * Adds items to a sale. A sale holds one row per stock code: if the code is
 * already in the sale, the quantity is added to that row (any duplicate rows
 * are folded into it) and the row takes the newly entered price.
 * Returns the row's new total quantity and its previous price, if it was
 * merged into an existing row.
 */
export async function addSaleLine(
  db: SQLiteDatabase,
  customerSaleId: number,
  line: { stockCode: string; priceEach: number; quantity: number },
) {
  const priceEach = roundMoney(line.priceEach);
  let quantity = line.quantity;
  let previousPrice: number | null = null;
  await db.withTransactionAsync(async () => {
    const existing = await db.getAllAsync<{ SaleId: number; PriceEach: number; Quantity: number }>(
      'SELECT SaleId, PriceEach, Quantity FROM Sales WHERE CustomerSaleId = ? AND StockCode = ? ORDER BY SaleId',
      customerSaleId,
      line.stockCode,
    );
    if (existing.length === 0) {
      await db.runAsync(
        'INSERT INTO Sales (StockCode, SaleDate, PriceEach, Quantity, CustomerSaleId) VALUES (?, ?, ?, ?, ?)',
        line.stockCode,
        toSqlDateTime(),
        priceEach,
        quantity,
        customerSaleId,
      );
    } else {
      const [first, ...duplicates] = existing;
      previousPrice = first.PriceEach;
      quantity = existing.reduce((sum, row) => sum + row.Quantity, quantity);
      await db.runAsync('UPDATE Sales SET Quantity = ?, PriceEach = ? WHERE SaleId = ?', quantity, priceEach, first.SaleId);
      for (const row of duplicates) {
        await db.runAsync('DELETE FROM Sales WHERE SaleId = ?', row.SaleId);
      }
    }
    await recalcCustomerSaleTotal(db, customerSaleId);
  });
  return { quantity, previousPrice: previousPrice as number | null };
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

/**
 * Closes the sale: stamps the completion time and adds its total to the event.
 * Returns the total, the number of items (sum of quantities) and the number
 * of different stock codes sold.
 */
export async function completeCustomerSale(db: SQLiteDatabase, customerSaleId: number) {
  let total = 0;
  let itemCount = 0;
  let stockCodeCount = 0;
  await db.withTransactionAsync(async () => {
    const sale = await db.getFirstAsync<{ EventId: number }>(
      'SELECT EventId FROM CustomerSales WHERE ID = ? AND Completed = 0',
      customerSaleId,
    );
    if (!sale) throw new Error('This sale is no longer open.');
    total = await recalcCustomerSaleTotal(db, customerSaleId);
    const counts = await db.getFirstAsync<{ items: number | null; codes: number }>(
      'SELECT SUM(Quantity) AS items, COUNT(DISTINCT StockCode) AS codes FROM Sales WHERE CustomerSaleId = ?',
      customerSaleId,
    );
    itemCount = counts?.items ?? 0;
    stockCodeCount = counts?.codes ?? 0;
    await db.runAsync(
      'UPDATE CustomerSales SET Completed = 1, SaleDate = ? WHERE ID = ?',
      toSqlDateTime(),
      customerSaleId,
    );
    await recalcEventTotal(db, sale.EventId);
  });
  return { total, itemCount, stockCodeCount };
}

/** Discards an open sale and all its rows. */
export async function cancelCustomerSale(db: SQLiteDatabase, customerSaleId: number) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM Sales WHERE CustomerSaleId = ?', customerSaleId);
    await db.runAsync('DELETE FROM CustomerSales WHERE ID = ? AND Completed = 0', customerSaleId);
  });
}

/** A completed customer sale with its item counts, for the sales list. */
export interface CustomerSaleSummary extends CustomerSale {
  /** Sum of quantities. */
  ItemCount: number;
  /** Number of sale rows (different stock codes). */
  LineCount: number;
}

export function getCustomerSale(db: SQLiteDatabase, customerSaleId: number) {
  return db.getFirstAsync<CustomerSale>(`${SELECT_CUSTOMER_SALE} WHERE c.ID = ?`, customerSaleId);
}

/**
 * Lists completed customer sales (newest first), optionally only for one
 * event. With a filter, lists sales containing an item whose stock code or
 * description contains it, or whose sale number is the filter.
 */
export function searchCustomerSales(db: SQLiteDatabase, filter: string, eventId: number | null = null) {
  const conditions = ['c.Completed = 1'];
  const params: (string | number)[] = [];
  if (eventId !== null) {
    conditions.push('c.EventId = ?');
    params.push(eventId);
  }
  const text = filter.trim().replace(/^#/, '');
  if (text) {
    const pattern = likePattern(text);
    conditions.push(`(CAST(c.ID AS TEXT) = ? OR EXISTS (
      SELECT 1 FROM Sales s LEFT JOIN StockItems i ON i.StockCode = s.StockCode
      WHERE s.CustomerSaleId = c.ID AND (s.StockCode LIKE ? ESCAPE '\\' OR i.StockDescription LIKE ? ESCAPE '\\')))`);
    params.push(text, pattern, pattern);
  }
  return db.getAllAsync<CustomerSaleSummary>(
    `SELECT c.ID, c.TotalValue, c.SaleDate, c.EventId, e.EventName, c.Completed, c.PaymentType,
            COALESCE((SELECT SUM(s.Quantity) FROM Sales s WHERE s.CustomerSaleId = c.ID), 0) AS ItemCount,
            (SELECT COUNT(*) FROM Sales s WHERE s.CustomerSaleId = c.ID) AS LineCount
     FROM CustomerSales c JOIN Events e ON e.ID = c.EventId
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.SaleDate DESC, c.ID DESC`,
    params,
  );
}

/**
 * Lists rows of completed sales (newest first) whose stock code or description
 * contains `filter`, optionally only for one event.
 */
export function searchSales(db: SQLiteDatabase, filter: string, eventId: number | null = null) {
  const conditions = ['c.Completed = 1'];
  const params: (string | number)[] = [];
  if (eventId !== null) {
    conditions.push('c.EventId = ?');
    params.push(eventId);
  }
  const text = filter.trim();
  if (text) {
    const pattern = likePattern(text);
    conditions.push("(s.StockCode LIKE ? ESCAPE '\\' OR i.StockDescription LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }
  return db.getAllAsync<SaleRow>(
    `SELECT s.SaleId, s.StockCode, i.StockDescription, s.SaleDate, s.PriceEach, s.Quantity,
            s.CustomerSaleId, c.EventId, e.EventName, c.PaymentType
     FROM Sales s
     JOIN CustomerSales c ON c.ID = s.CustomerSaleId
     JOIN Events e ON e.ID = c.EventId
     LEFT JOIN StockItems i ON i.StockCode = s.StockCode
     WHERE ${conditions.join(' AND ')}
     ORDER BY s.SaleDate DESC, s.SaleId DESC`,
    params,
  );
}

/**
 * Writes the given sale rows to a CSV file and opens the system share sheet.
 * `fileLabel` (e.g. an event name) is added to the file name.
 */
export async function exportSalesCsv(rows: SaleRow[], fileLabel?: string) {
  const csv = toCsv([
    [
      'SaleId',
      'CustomerSaleId',
      'EventId',
      'EventName',
      'PaymentType',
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
      r.PaymentType,
      r.StockCode,
      r.StockDescription ?? '',
      r.SaleDate,
      roundMoney(r.PriceEach).toFixed(2),
      r.Quantity,
      roundMoney(r.PriceEach * r.Quantity).toFixed(2),
    ]),
  ]);

  const label = fileLabel
    ?.replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const file = new File(Paths.cache, `sales-${label ? `${label}-` : ''}${fileTimestamp()}.csv`);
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
