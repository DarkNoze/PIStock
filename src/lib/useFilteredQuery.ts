import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs `query(filter)` (debounced while typing) and again whenever the screen
 * regains focus, so lists reflect changes made on other screens.
 */
export function useFilteredQuery<T>(query: (filter: string) => Promise<T[]>, delayMs = 200) {
  const [filter, setFilter] = useState('');
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  const run = useCallback(
    async (text: string) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const result = await query(text);
        if (id === requestId.current) setRows(result); // ignore stale responses
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [query],
  );

  useEffect(() => {
    const timer = setTimeout(() => void run(filter), delayMs);
    return () => clearTimeout(timer);
  }, [filter, run, delayMs]);

  const filterRef = useRef(filter);
  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);
  useFocusEffect(
    useCallback(() => {
      void run(filterRef.current);
    }, [run]),
  );

  const refresh = useCallback(() => run(filterRef.current), [run]);

  return { filter, setFilter, rows, loading, refresh };
}
