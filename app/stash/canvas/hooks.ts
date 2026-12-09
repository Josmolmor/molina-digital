import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';

import type { Order } from './types';

export function useViewport() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const update = () => setSize({ w: innerWidth, h: innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return reduced;
}

/*
 * Lets a view's effect move its cards when the order changes, without
 * re-running. `dealt` is the order to set up with; `redeal` the view fills in.
 */
export function useOrder(order: Order) {
  const dealt = useRef(order);
  const redeal = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    if (dealt.current === order) return;
    dealt.current = order;
    redeal.current?.();
  }, [order]);
  return { dealt, redeal };
}

/* Repeats of a card are scenery: clickable, but not tab stops */
export function useUntabbableCopies(
  root: RefObject<HTMLElement | null>,
  key: unknown,
) {
  useEffect(() => {
    root.current
      ?.querySelectorAll<HTMLElement>(
        '[aria-hidden="true"] :is(a, button, video)',
      )
      .forEach((el) => (el.tabIndex = -1));
  }, [root, key]);
}
