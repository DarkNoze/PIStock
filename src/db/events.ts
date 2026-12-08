import type { SQLiteDatabase } from 'expo-sqlite';

import { AD_HOC_EVENT_ID } from './schema';

export { AD_HOC_EVENT_ID, AD_HOC_EVENT_NAME } from './schema';

export interface EventRow {
  ID: number;
  EventName: string;
  EventDate: string;
  TotalSales: number;
  /** Number of completed customer sales for the event. */
  SaleCount: number;
}

const SELECT_EVENT = `
  SELECT e.ID, e.EventName, e.EventDate, e.TotalSales,
         (SELECT COUNT(*) FROM CustomerSales c WHERE c.EventId = e.ID AND c.Completed = 1) AS SaleCount
  FROM Events e`;

/** All events: the Ad-Hoc event first, then newest first. */
export function listEvents(db: SQLiteDatabase) {
  return db.getAllAsync<EventRow>(
    `${SELECT_EVENT} ORDER BY (e.ID = ?) DESC, e.EventDate DESC, e.ID DESC`,
    AD_HOC_EVENT_ID,
  );
}

export function getEvent(db: SQLiteDatabase, id: number) {
  return db.getFirstAsync<EventRow>(`${SELECT_EVENT} WHERE e.ID = ?`, id);
}

export async function insertEvent(db: SQLiteDatabase, event: { name: string; date: string }) {
  const result = await db.runAsync(
    'INSERT INTO Events (EventName, EventDate, TotalSales) VALUES (?, ?, 0)',
    event.name,
    event.date,
  );
  return result.lastInsertRowId;
}

export async function updateEvent(db: SQLiteDatabase, id: number, event: { name: string; date: string }) {
  await db.runAsync('UPDATE Events SET EventName = ?, EventDate = ? WHERE ID = ?', event.name, event.date, id);
}

/** Counts every customer sale for the event, including one still in progress. */
export async function countCustomerSalesForEvent(db: SQLiteDatabase, id: number) {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM CustomerSales WHERE EventId = ?', id);
  return row?.n ?? 0;
}

export async function deleteEvent(db: SQLiteDatabase, id: number) {
  if (id === AD_HOC_EVENT_ID) throw new Error('The Ad-Hoc sale event cannot be deleted.');
  if ((await countCustomerSalesForEvent(db, id)) > 0) {
    throw new Error('This event has sales and cannot be deleted.');
  }
  await db.runAsync('DELETE FROM Events WHERE ID = ?', id);
}

/** Sets the event's TotalSales to the sum of its completed customer sales. */
export async function recalcEventTotal(db: SQLiteDatabase, id: number) {
  await db.runAsync(
    `UPDATE Events SET TotalSales =
       (SELECT ROUND(COALESCE(SUM(TotalValue), 0), 2) FROM CustomerSales WHERE EventId = ? AND Completed = 1)
     WHERE ID = ?`,
    id,
    id,
  );
}
