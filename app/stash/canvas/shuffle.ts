/*
 * The shuffle: every card travels from its old place to its new one.
 * Nothing re-renders; cards only ever move.
 */
import { cubicBezier } from 'motion/react';

export type Point = { x: number; y: number };
export type Move = { from: Point; to: Point };
export type Flight = Point & { delay: number; airborne: boolean };

/* From rest: eases off the table, eases down */
const EASE = [0.65, 0, 0.25, 1] as const;
/*
 * Already in the air (shuffled again mid-flight): leaves at once, at speed,
 * and only eases down. Restarting from rest, with a fresh wait, is what made
 * fast clicks freeze the cards mid-air.
 */
const CRUISE = [0.23, 1, 0.32, 1] as const;
const curve = { rest: cubicBezier(...EASE), air: cubicBezier(...CRUISE) };

/* ms */
const TRAVEL = 800;
const REROUTE = 600;
const STAGGER = 160;
/*
 * Shuffling again this soon after the last one is the same burst: every card
 * keeps going, even one that already landed, instead of being dealt afresh
 */
const BURST = 500;
export const inBurst = (lastDealtAt: number) =>
  performance.now() - lastDealtAt < BURST;

const timing = (airborne: boolean) =>
  airborne
    ? { duration: REROUTE, ease: curve.air, css: `cubic-bezier(${CRUISE})` }
    : { duration: TRAVEL, ease: curve.rest, css: `cubic-bezier(${EASE})` };

export const add = (a: Point, b: Point): Point => ({
  x: a.x + b.x,
  y: a.y + b.y,
});

/*
 * Starts as an offset from the destination. Leaving at odd times keeps it
 * loose; a card already flying just turns, with no wait
 */
export const depart = ({ from, to }: Move, airborne = false): Flight => ({
  x: from.x - to.x,
  y: from.y - to.y,
  delay: airborne ? 0 : Math.random() * STAGGER,
  airborne,
});

/* Offset from the destination at `t`; null once it has landed */
export function sample(
  { x, y, delay, airborne }: Flight,
  t: number,
): Point | null {
  const { duration, ease } = timing(airborne);
  const p = (t - delay) / duration;
  if (p >= 1) return null;
  const left = 1 - ease(Math.max(0, p));
  return { x: x * left, y: y * left };
}

/*
 * A shuffle also nudges the camera, as if you'd scrolled a little: a fresh
 * patch of the wall, not just the same spot rearranged. Any direction, a
 * screen or so (0.9 to 1.3 of the shorter side), eased by the pan's drift.
 */
export function nudge(): Point {
  const angle = Math.random() * Math.PI * 2;
  const side = Math.min(innerWidth, innerHeight);
  const distance = side * (0.9 + Math.random() * 0.4);
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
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

  let dealtAt = -Infinity;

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
      const airborne = new Set(flights.keys());
      const burst = inBurst(dealtAt);
      dealtAt = performance.now();
      stop();
      let last: { end: number; animation: Animation } | undefined;
      for (const { el, scale = 1, ...move } of moves) {
        const flight = depart(move, burst || airborne.has(el));
        const { duration, css } = timing(flight.airborne);
        const start = `translate(${flight.x / scale}px, ${flight.y / scale}px)`;
        const animation = el.animate(
          { transform: [start, 'translate(0px, 0px)'] },
          {
            delay: flight.delay,
            duration,
            easing: css,
            fill: 'backwards',
          },
        );
        flights.set(el, { flight, animation });
        const end = flight.delay + duration;
        if (!last || end > last.end) last = { end, animation };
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
