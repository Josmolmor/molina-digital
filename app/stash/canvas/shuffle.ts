/*
 * The shuffle: every card travels from its old place to its new one.
 * Nothing re-renders; cards only ever move.
 */
import { cubicBezier } from 'motion/react';

export type Point = { x: number; y: number };
export type Move = { from: Point; to: Point };
export type Flight = Point & { delay: number };

const EASE = [0.65, 0, 0.25, 1] as const;
const ease = cubicBezier(...EASE);

/* ms */
const TRAVEL = 800;
const STAGGER = 160;

export const add = (a: Point, b: Point): Point => ({
  x: a.x + b.x,
  y: a.y + b.y,
});

/* Starts as an offset from the destination. Leaving at odd times keeps it loose */
export const depart = ({ from, to }: Move): Flight => ({
  x: from.x - to.x,
  y: from.y - to.y,
  delay: Math.random() * STAGGER,
});

/* Offset from the destination at `t`; null once it has landed */
export function sample({ x, y, delay }: Flight, t: number): Point | null {
  const p = (t - delay) / TRAVEL;
  if (p >= 1) return null;
  const left = 1 - ease(Math.max(0, p));
  return { x: x * left, y: y * left };
}

/* Reduced motion: no cards flying, just a soft cut */
export const fade = (el: HTMLElement) =>
  el.animate({ opacity: [0, 1] }, { duration: 150, easing: 'ease-out' });

/*
 * Moves DOM cards. Panning owns each card's `translate`; this animates only
 * `transform`, so it runs on the compositor and adds to a pan.
 */
export function createDealer(onSettled: () => void) {
  const flights = new Map<
    HTMLElement,
    { flight: Flight; animation: Animation }
  >();

  const stop = () => {
    flights.forEach(({ animation }) => animation.cancel());
    flights.clear();
  };

  return {
    flying: (el: HTMLElement) => flights.has(el),
    /* Offset from its place right now, so a second shuffle picks up mid-air */
    offset(el: HTMLElement) {
      const entry = flights.get(el);
      if (!entry) return null;
      return sample(entry.flight, Number(entry.animation.currentTime ?? 0));
    },
    /* `scale` is the card's own CSS scale, which offsets have to undo */
    deal(moves: (Move & { el: HTMLElement; scale?: number })[]) {
      stop();
      let last: { end: number; animation: Animation } | undefined;
      for (const { el, scale = 1, ...move } of moves) {
        const flight = depart(move);
        const start = `translate(${flight.x / scale}px, ${flight.y / scale}px)`;
        const animation = el.animate(
          { transform: [start, 'translate(0px, 0px)'] },
          {
            delay: flight.delay,
            duration: TRAVEL,
            easing: `cubic-bezier(${EASE})`,
            fill: 'backwards',
          },
        );
        flights.set(el, { flight, animation });
        if (!last || flight.delay > last.end)
          last = { end: flight.delay, animation };
      }
      if (!last) return;
      last.animation.onfinish = () => {
        flights.clear();
        onSettled();
      };
    },
    stop,
  };
}
