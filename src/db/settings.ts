import type { SQLiteDatabase } from 'expo-sqlite';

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
