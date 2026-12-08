import type { SQLiteDatabase } from 'expo-sqlite';

import { toSqlDateTime } from '@/lib/format';
import { INITIAL_PAYMENT_TYPE } from '@/lib/paymentTypes';

export const DATABASE_NAME = 'pistock.db';

/** The built-in event used for sales made outside any event. */
export const AD_HOC_EVENT_ID = 1;
export const AD_HOC_EVENT_NAME = 'Ad-Hoc sale';

/** AppSettings key holding the payment type each new sale starts with. */
export const DEFAULT_PAYMENT_TYPE_KEY = 'DefaultPaymentType';

const DATABASE_VERSION = 3;

/**
 * Creates or upgrades the schema. SQLite has no native currency or varchar
 * types: the declared types document intent, money is stored as REAL rounded
 * to 2 decimal places, and text lengths are enforced by the app.
 */
export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = result?.user_version ?? 0;
  if (version >= DATABASE_VERSION) return;

  if (version < 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS StockItems (
          StockCode        VARCHAR(50)    PRIMARY KEY NOT NULL,
          StockDescription VARCHAR(255)   NOT NULL DEFAULT '',
          Price            DECIMAL(10, 2) NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS Sales (
          SaleId     INTEGER        PRIMARY KEY AUTOINCREMENT,
          StockCode  VARCHAR(50)    NOT NULL REFERENCES StockItems (StockCode) ON UPDATE CASCADE,
          SaleDate   DATETIME       NOT NULL,
          PriceEach  DECIMAL(10, 2) NOT NULL,
          Quantity   NUMERIC        NOT NULL
        );

        CREATE INDEX IF NOT EXISTS IX_Sales_StockCode ON Sales (StockCode);
        CREATE INDEX IF NOT EXISTS IX_Sales_SaleDate ON Sales (SaleDate);
        PRAGMA user_version = 1;
      `);
    });
  }

  if (version < 2) {
    // Version 2: events, customer sales (groups of sale rows) and app settings.
    // Existing sale rows each become a completed customer sale under the
    // Ad-Hoc event, re-using the SaleId as the CustomerSales ID.
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE Events (
          ID         INTEGER        PRIMARY KEY AUTOINCREMENT,
          EventName  VARCHAR(255)   NOT NULL,
          EventDate  DATETIME       NOT NULL,
          TotalSales DECIMAL(10, 2) NOT NULL DEFAULT 0
        );

        CREATE TABLE CustomerSales (
          ID         INTEGER        PRIMARY KEY AUTOINCREMENT,
          TotalValue DECIMAL(10, 2) NOT NULL DEFAULT 0,
          SaleDate   DATETIME       NOT NULL,
          EventId    INTEGER        NOT NULL REFERENCES Events (ID),
          Completed  INTEGER        NOT NULL DEFAULT 0
        );
        CREATE INDEX IX_CustomerSales_EventId ON CustomerSales (EventId);

        ALTER TABLE Sales ADD COLUMN CustomerSaleId INTEGER REFERENCES CustomerSales (ID);
        CREATE INDEX IX_Sales_CustomerSaleId ON Sales (CustomerSaleId);

        CREATE TABLE AppSettings (
          Key   TEXT PRIMARY KEY NOT NULL,
          Value TEXT
        );
      `);
      await db.runAsync(
        'INSERT INTO Events (ID, EventName, EventDate, TotalSales) VALUES (?, ?, ?, 0)',
        AD_HOC_EVENT_ID,
        AD_HOC_EVENT_NAME,
        toSqlDateTime(),
      );
      await db.runAsync(
        `INSERT INTO CustomerSales (ID, TotalValue, SaleDate, EventId, Completed)
         SELECT SaleId, ROUND(PriceEach * Quantity, 2), SaleDate, ?, 1 FROM Sales`,
        AD_HOC_EVENT_ID,
      );
      await db.execAsync('UPDATE Sales SET CustomerSaleId = SaleId WHERE CustomerSaleId IS NULL');
      await db.runAsync(
        `UPDATE Events SET TotalSales =
           (SELECT ROUND(COALESCE(SUM(TotalValue), 0), 2) FROM CustomerSales WHERE EventId = ? AND Completed = 1)
         WHERE ID = ?`,
        AD_HOC_EVENT_ID,
        AD_HOC_EVENT_ID,
      );
      await db.execAsync('PRAGMA user_version = 2');
    });
  }

  if (version < 3) {
    // Version 3: payment type per customer sale, and a default payment type
    // setting that starts as Cash. Existing sales are recorded as Cash.
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `ALTER TABLE CustomerSales ADD COLUMN PaymentType VARCHAR(20) NOT NULL DEFAULT '${INITIAL_PAYMENT_TYPE}'`,
      );
      await db.runAsync(
        'INSERT OR IGNORE INTO AppSettings (Key, Value) VALUES (?, ?)',
        DEFAULT_PAYMENT_TYPE_KEY,
        INITIAL_PAYMENT_TYPE,
      );
      await db.execAsync('PRAGMA user_version = 3');
    });
  }
}
