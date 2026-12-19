'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  flash,
  holds,
  useOrder,
  useUntabbableCopies,
  watchTabbing,
  useViewport,
} from './hooks';
import { arrange, masonry, rearrange, wrap, type Slot } from './masonry';
import { createPan, type PanState } from './pan';
import { add, createDealer, fade, nudge, type Point } from './shuffle';
import type { ViewProps } from './types';

const GAP = 20;

/* How much more than the viewport is visible at full tilt */
const SPREAD = 1.75;
const MAX_TILT = 18;
const MAX_PULL = 320;

/* Flat at rest. At speed, the side you're heading for falls away and the plane backs off */
function plane({ mx, my }: PanState) {
  const tilt = (speed: number) => MAX_TILT * Math.tanh(speed / 2.2);
  const pull = MAX_PULL * Math.tanh(Math.hypot(mx, my) / 2.5);
  return `translateZ(${-pull}px) rotateX(${tilt(my)}deg) rotateY(${-tilt(mx)}deg)`;
}

/* Endless masonry. Also what the other views fall back to */
export function Drift({ cards, order, reduced, nav, onAway }: ViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const view = useViewport();
  const { dealt, redeal } = useOrder(order);
  const [rows, setRows] = useState(0);

  const spread = reduced ? 1.1 : SPREAD;
  const cardW = view && view.w < 640 ? 220 : 280;
  const colW = cardW + GAP;
  const cols = view ? Math.ceil((view.w * spread) / colW) + 2 : 0;
  const needH = view ? view.h * spread : 0;
  const rowCount = cols
    ? Math.max(rows, Math.ceil(needH / 260) + 2, Math.ceil(cards.length / cols))
    : 0;
  const total = cols * rowCount;

  const slots = useMemo(
    () => (total ? arrange(cols, rowCount, cards.length) : []),
    [total, cols, rowCount, cards.length],
  );

  useUntabbableCopies(planeRef, total);

  /*
   * Layout effect, and every layout change drawn at once: positions depend
   * on card heights, and a frame painted between a height change and the
   * new positions shows cards on top of each other (fonts and images
   * arriving on a slow load grow cards; adding rows reassigns them)
   */
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const planeEl = planeRef.current;
    if (!stage || !planeEl || !view || !total) return;

    const els = [...planeEl.children] as HTMLElement[];
    let heights: number[];
    let width: number;
    let places: Slot[]; // of each card
    let cardIn = rearrange(slots, cols, rowCount, dealt.current);

    const build = () => {
      const wall = masonry(
        cardIn.map((i) => heights[i]),
        cols,
        colW,
        GAP,
      );
      width = wall.width;
      places = [];
      cardIn.forEach((i, slot) => (places[i] = wall.slots[slot]));
    };

    const measure = () => {
      heights = els.map((el) => el.offsetHeight);
      build();
      // Too short to loop unseen: add rows
      const { shortest } = masonry(heights, cols, colW, GAP);
      if (shortest < needH + Math.max(...heights) && rowCount < 40)
        setRows(rowCount + 2);
    };
    measure();

    const shown = new Map<HTMLElement, boolean>();
    const limitX = (view.w * spread) / 2 + colW / 2;
    const at = (i: number, s: PanState) => ({
      x: wrap(places[i].x + s.x, width),
      y: wrap(places[i].y + s.y, places[i].period),
    });

    const dealer = createDealer(() => pan.wake());

    const pan = createPan(stage, {
      reduced,
      onAway,
      frame(s) {
        if (!reduced) planeEl.style.transform = plane(s);
        els.forEach((el, i) => {
          const { x, y } = at(i, s);
          const visible =
            dealer.flying(el) ||
            (Math.abs(x) < limitX && Math.abs(y) < needH / 2 + places[i].h / 2);
          if (shown.get(el) !== visible) {
            shown.set(el, visible);
            // A tabbable card must stay focusable; opacity keeps it so
            el.style.opacity = visible ? '1' : '0';
            el.style.pointerEvents = visible ? '' : 'none';
            if (el.ariaHidden === 'true')
              el.style.visibility = visible ? 'visible' : 'hidden';
          }
          if (visible)
            el.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
        });
      },
    });

    redeal.current = () => {
      const now = els.map((el, i) => {
        const offset = dealer.offset(el);
        const from = at(i, pan.state);
        return offset ? add(offset, from) : from;
      });
      const inAir = els.map(dealer.flying);
      cardIn = rearrange(slots, cols, rowCount, dealt.current, cardIn);
      build();
      if (!dealt.current) pan.home();

      if (reduced) fade(stage);
      else {
        // Only what's on screen before or after; the rest just moves
        const onScreen = (i: number, p: Point) =>
          Math.abs(p.x) < (view.w + cardW) / 2 &&
          Math.abs(p.y) < (view.h + places[i].h) / 2;
        dealer.deal(
          cardIn.flatMap((i) => {
            const to = at(i, pan.state);
            const seen = inAir[i] || onScreen(i, now[i]);
            if (!seen && !onScreen(i, to)) return [];
            return { el: els[i], from: now[i], to };
          }),
        );
        // Shuffled, not sent home: drift the camera too (see nudge)
        if (dealt.current) {
          const { x, y } = nudge();
          pan.driftBy(x, y);
        }
      }
      pan.draw();
      pan.wake();
    };

    // Runs after layout, before paint: placing cards here, not on the next
    // frame, means a card that just grew is never painted over its neighbor
    const observer = new ResizeObserver(() => {
      measure();
      pan.draw();
      pan.wake();
    });
    els.forEach((el) => observer.observe(el));
    // Place everything before this paint, not the next frame: on a re-run
    // (more rows, a resize) slots already hold other cards at old positions
    pan.draw();

    nav.current = {
      panTo(id) {
        const i = els.findIndex((el) => holds(el, id));
        if (i < 0) return;
        const { x, y } = at(i, pan.state);
        pan.panBy(-x, -y);
        flash(els[i]);
      },
      home: pan.returnHome,
    };

    // Tabbing to a card brings it to the middle; nothing else does
    const tabbing = watchTabbing();
    const onFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (!tabbing.tabbed(e) || !target.matches(':focus-visible')) return;
      const i = els.findIndex((el) => el.contains(target));
      if (i < 0 || target.closest('dialog')) return;
      const { x, y } = at(i, pan.state);
      pan.panBy(-x, -y);
    };
    planeEl.addEventListener('focusin', onFocus);

    return () => {
      redeal.current = null;
      nav.current = null;
      dealer.stop();
      pan.destroy();
      observer.disconnect();
      planeEl.removeEventListener('focusin', onFocus);
      tabbing.stop();
    };
  }, [
    view,
    slots,
    total,
    cols,
    cardW,
    colW,
    needH,
    rowCount,
    spread,
    reduced,
    dealt,
    redeal,
    nav,
    onAway,
  ]);

  return (
    <div
      ref={stageRef}
      className="stash-stage"
      style={
        view && !reduced
          ? { perspective: Math.max(1100, view.w * 0.9) }
          : undefined
      }
    >
      <div ref={planeRef} className="absolute inset-0">
        {slots.map(({ item, copy }, i) => (
          <div
            key={i}
            aria-hidden={copy}
            className="stash-slot"
            style={{ width: cardW, opacity: 0 }}
          >
            {cards[item].node}
          </div>
        ))}
      </div>
    </div>
  );
}
