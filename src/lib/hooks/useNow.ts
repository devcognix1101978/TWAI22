"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

/** Current time, re-rendered every `intervalMs`. Returns null until mounted (avoids SSR mismatch). */
export function useNow(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const noop = () => () => {};
/** True after hydration — gate anything that reads localStorage-persisted state. */
export function useMounted(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
