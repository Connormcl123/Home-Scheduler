import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A list that reloads on a timer. `data` is null until the first answer, so a
 * screen can tell loading and failed apart from empty; after that a failed
 * reload keeps what is already showing.
 */
export function useFeed<T>(load: () => Promise<T>, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const loader = useRef(load);
  loader.current = load;
  const reload = useCallback(() => {
    loader.current().then((next) => { setData(next); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    reload();
    const timer = window.setInterval(reload, everyMs);
    return () => window.clearInterval(timer);
  }, [reload, everyMs]);
  return { data, failed, setData };
}
