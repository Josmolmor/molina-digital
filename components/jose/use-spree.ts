import { useCallback, useRef } from 'react';

/*
 * True on the nth call within `ms`: fast enough that it's fidgeting, not
 * someone looking for the option they want. Starts over after each spree.
 */
export function useSpree(n: number, ms: number) {
  const times = useRef<number[]>([]);
  return useCallback(() => {
    const now = performance.now();
    times.current = [...times.current.filter((t) => now - t < ms), now];
    if (times.current.length < n) return false;
    times.current = [];
    return true;
  }, [n, ms]);
}
