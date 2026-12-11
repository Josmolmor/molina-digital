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
    // By value: an identical order rebuilt by a re-render is not a new deal
    if (sameOrder(dealt.current, order)) return;
    dealt.current = order;
    redeal.current?.();
  }, [order]);
  return { dealt, redeal };
}

const sameOrder = (a: Order, b: Order) =>
  a === b ||
  (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));

/*
 * Only Tab moves the canvas to a focused card. Focus lands on cards for other
 * reasons too, like a lightbox handing it back on Escape, and the canvas must
 * never move by itself for those.
 */
export function watchTabbing() {
  let at = -Infinity;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') at = e.timeStamp;
  };
  window.addEventListener('keydown', onKey, true);
  return {
    // The focus a Tab press causes follows it within the same task
    tabbed: (e: Event) => e.timeStamp - at < 250,
    stop: () => window.removeEventListener('keydown', onKey, true),
  };
}

/* The card a slot holds, by its id (see StashCard) */
export const holds = (slot: Element, id: number) =>
  slot.getAttribute('aria-hidden') !== 'true' &&
  !!slot.querySelector(`[data-stash-id="${id}"]`);

/* A beat of emphasis on the card a pan landed on, so the eye finds it */
export function flash(slot: Element) {
  const card = slot.querySelector<HTMLElement>('[data-stash-id]');
  if (!card) return;
  card.removeAttribute('data-flash');
  void card.offsetWidth; // restart the animation
  card.setAttribute('data-flash', '');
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
