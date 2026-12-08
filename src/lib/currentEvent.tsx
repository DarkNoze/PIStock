import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getEvent, type EventRow } from '@/db/events';
import { getSetting, setSetting } from '@/db/settings';

const CURRENT_EVENT_KEY = 'CurrentEventId';

interface CurrentEventValue {
  /** The selected event, or null if none is selected. */
  currentEvent: EventRow | null;
  loading: boolean;
  setCurrentEventId: (id: number | null) => Promise<void>;
  /** Reloads the event, e.g. after its details or totals change. */
  refreshCurrentEvent: () => Promise<void>;
}

/** Reads the saved current event, clearing the setting if that event was deleted. */
async function loadCurrentEvent(db: SQLiteDatabase): Promise<EventRow | null> {
  const stored = await getSetting(db, CURRENT_EVENT_KEY);
  if (!stored) return null;
  const event = await getEvent(db, Number(stored));
  if (!event) await setSetting(db, CURRENT_EVENT_KEY, null);
  return event;
}

const CurrentEventContext = createContext<CurrentEventValue | null>(null);

/** Keeps track of the current event and saves the choice in the database. */
export function CurrentEventProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [currentEvent, setCurrentEvent] = useState<EventRow | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshCurrentEvent = useCallback(async () => {
    setCurrentEvent(await loadCurrentEvent(db));
  }, [db]);

  const setCurrentEventId = useCallback(
    async (id: number | null) => {
      await setSetting(db, CURRENT_EVENT_KEY, id === null ? null : String(id));
      await refreshCurrentEvent();
    },
    [db, refreshCurrentEvent],
  );

  useEffect(() => {
    let cancelled = false;
    void loadCurrentEvent(db).then((event) => {
      if (cancelled) return;
      setCurrentEvent(event);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [db]);

  const value = useMemo(
    () => ({ currentEvent, loading, setCurrentEventId, refreshCurrentEvent }),
    [currentEvent, loading, setCurrentEventId, refreshCurrentEvent],
  );

  return <CurrentEventContext.Provider value={value}>{children}</CurrentEventContext.Provider>;
}

export function useCurrentEvent() {
  const value = useContext(CurrentEventContext);
  if (!value) throw new Error('useCurrentEvent must be used inside CurrentEventProvider');
  return value;
}
