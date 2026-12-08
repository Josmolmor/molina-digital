'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { useUntabbableCopies, useViewport } from './hooks';
import { arrange, masonry, wrap } from './masonry';
import { createPan, type PanState } from './pan';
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
export function Drift({ cards, reduced }: ViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const view = useViewport();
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

  useEffect(() => {
    const stage = stageRef.current;
    const planeEl = planeRef.current;
    if (!stage || !planeEl || !view || !total) return;

    const els = [...planeEl.children] as HTMLElement[];
    let wall: ReturnType<typeof masonry>;

    const measure = () => {
      const heights = els.map((el) => el.offsetHeight);
      wall = masonry(heights, cols, colW, GAP);
      // Too short to loop unseen: add rows
      if (wall.shortest < needH + Math.max(...heights) && rowCount < 40)
        setRows(rowCount + 2);
    };
    measure();

    const shown = new Map<HTMLElement, boolean>();
    const limitX = (view.w * spread) / 2 + colW / 2;
    const at = (i: number, s: PanState) => ({
      x: wrap(wall.slots[i].x + s.x, wall.width),
      y: wrap(wall.slots[i].y + s.y, wall.slots[i].period),
    });

    const pan = createPan(stage, {
      reduced,
      frame(s) {
        if (!reduced) planeEl.style.transform = plane(s);
        els.forEach((el, i) => {
          const { x, y } = at(i, s);
          const visible =
            Math.abs(x) < limitX &&
            Math.abs(y) < needH / 2 + wall.slots[i].h / 2;
          if (shown.get(el) !== visible) {
            shown.set(el, visible);
            // A tabbable card must stay focusable; opacity keeps it so
            el.style.opacity = visible ? '1' : '0';
            el.style.pointerEvents = visible ? '' : 'none';
            if (el.ariaHidden === 'true')
              el.style.visibility = visible ? 'visible' : 'hidden';
          }
          if (visible)
            el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
        });
      },
    });

    const observer = new ResizeObserver(() => {
      measure();
      pan.wake();
    });
    els.forEach((el) => observer.observe(el));

    // Tabbing to a card brings it to the middle
    const onFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (!target.matches(':focus-visible')) return;
      const i = els.findIndex((el) => el.contains(target));
      if (i < 0 || target.closest('dialog')) return;
      const { x, y } = at(i, pan.state);
      pan.panBy(-x, -y);
    };
    planeEl.addEventListener('focusin', onFocus);

    return () => {
      pan.destroy();
      observer.disconnect();
      planeEl.removeEventListener('focusin', onFocus);
    };
  }, [view, slots, total, cols, colW, needH, rowCount, spread, reduced]);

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
