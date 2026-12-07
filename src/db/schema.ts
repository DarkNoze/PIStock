import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'pistock.db';

const DATABASE_VERSION = 1;

/**
 * Creates or upgrades the schema. SQLite has no native currency or varchar
 * types: the declared types document intent, money is stored as REAL rounded
 * to 2 decimal places, and text lengths are enforced by the app.
 */
export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = result?.user_version ?? 0;
  if (version >= DATABASE_VERSION) return;

  if (version === 0) {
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
    `);
    version = 1;
  }

  // Future migrations: if (version === 1) { ...; version = 2; }

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
