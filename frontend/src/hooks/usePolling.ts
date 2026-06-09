import { useEffect, useRef } from 'react';

const DEFAULT_MS = 30_000;

/** Re-run `fetchFn` on mount and every `intervalMs` (default 30s). */
export function usePolling(fetchFn: () => void | Promise<void>, intervalMs = DEFAULT_MS) {
  const saved = useRef(fetchFn);
  saved.current = fetchFn;

  useEffect(() => {
    let cancelled = false;

    const run = () => {
      if (!cancelled) saved.current();
    };

    run();
    const id = window.setInterval(run, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [intervalMs]);
}
