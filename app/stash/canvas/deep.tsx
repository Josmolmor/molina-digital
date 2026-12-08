'use client';

import { useEffect, useMemo, useRef } from 'react';

import { Drift } from './drift';
import { useUntabbableCopies, useViewport } from './hooks';
import { arrange, hash, wrap } from './masonry';
import { createPan, type PanState } from './pan';
import type { Card, ViewProps } from './types';

const LAYERS = 4;
const PERSPECTIVE = 1400;
const FAR = -1600;
const NEAR = 400; // under one GAP_Z: at rest nothing hangs in front
const RANGE = NEAR - FAR;
const GAP_Z = RANGE / LAYERS;
const CARD_W = 260;
const MAX_H = 400;

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/* A layer past the camera comes back at the far end; it's invisible at both */
function depth(layer: number, z: number) {
  const travelled = z - layer * GAP_Z - FAR;
  return FAR + (((travelled % RANGE) + RANGE) % RANGE);
}

export function Deep({ cards, reduced }: ViewProps) {
  if (reduced) return <Drift cards={cards} reduced />;
  return <Field cards={cards} />;
}

function Field({ cards }: { cards: Card[] }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const view = useViewport();

  // How much of the far plane the viewport sees
  const reach = (PERSPECTIVE - FAR) / PERSPECTIVE;
  const cellW = 580;
  const cellH = 540;
  const cols = view ? Math.ceil((view.w * reach) / cellW) + 2 : 0;
  const perLayer = cols
    ? Math.max(
        Math.ceil((view!.h * reach) / cellH) + 2,
        Math.ceil(cards.length / LAYERS / cols),
      ) * cols
    : 0;
  const rows = cols ? perLayer / cols : 0;

  // Dealt out one per layer, so every depth has something new in the middle
  const field = useMemo(
    () =>
      Array.from({ length: rows ? LAYERS : 0 }, (_, l) =>
        arrange(
          cols,
          rows,
          cards.length,
          cards.map((_, i) => i).filter((i) => i % LAYERS === l),
        ),
      ),
    [cols, rows, cards],
  );

  useUntabbableCopies(stageRef, perLayer);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !view || !perLayer) return;

    const layers = [...stage.children] as HTMLElement[];
    const slots = layers.map((layer, l) =>
      ([...layer.children] as HTMLElement[]).map((el, i) => {
        const seed = l * 1000 + i;
        return {
          el,
          x: ((i % cols) + (hash(seed) - 0.5) * 0.34 + l * 0.37) * cellW,
          y:
            (Math.floor(i / cols) +
              (hash(seed + 0.5) - 0.5) * 0.2 +
              l * 0.41 +
              (i % 2) * 0.3) *
            cellH,
          scale: 1,
          shown: false,
          live: false,
        };
      }),
    );
    const W = cols * cellW;
    const H = rows * cellH;

    // Tall cards shrink to fit their cell instead of covering neighbours
    const observer = new ResizeObserver(() => {
      slots.flat().forEach((s) => {
        s.scale = Math.min(1, MAX_H / (s.el.offsetHeight || 1));
      });
      pan.wake();
    });

    const pan = createPan(stage, {
      reduced: false,
      fly: true,
      snapZ: GAP_Z,
      frame(s: PanState) {
        layers.forEach((layer, l) => {
          const z = depth(l, s.z);
          const opacity = Math.min(
            clamp((z - FAR) / 1500),
            clamp((NEAR - z) / 260),
          );
          layer.style.transform = `translateZ(${z}px)`;
          layer.style.opacity = String(opacity);
          layer.style.zIndex = String(Math.round(z - FAR));
          const solid = z > -GAP_Z * 1.5 && opacity > 0.5;
          const scale = (PERSPECTIVE - z) / PERSPECTIVE;
          const limitX = (view.w * scale) / 2 + CARD_W / 2;
          const limitY = (view.h * scale) / 2 + MAX_H / 2;
          for (const slot of slots[l]) {
            const x = wrap(slot.x + s.x, W);
            const y = wrap(slot.y + s.y, H);
            const shown = Math.abs(x) < limitX && Math.abs(y) < limitY;
            if (shown !== slot.shown) {
              slot.shown = shown;
              slot.el.style.opacity = shown ? '1' : '0';
            }
            // The layer itself ignores the pointer, so cards opt back in
            const live = shown && solid;
            if (live !== slot.live) {
              slot.live = live;
              slot.el.style.pointerEvents = live ? 'auto' : 'none';
            }
            if (shown)
              slot.el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${slot.scale})`;
          }
        });
      },
    });
    slots.flat().forEach((s) => observer.observe(s.el));

    // Tabbing to a card flies to it
    const onFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (!target.matches(':focus-visible') || target.closest('dialog')) return;
      slots.forEach((list, l) => {
        const slot = list.find((s) => s.el.contains(target));
        if (!slot) return;
        const s = pan.state;
        pan.panBy(
          -wrap(slot.x + s.x, W),
          -wrap(slot.y + s.y, H),
          -depth(l, s.z),
        );
      });
    };
    stage.addEventListener('focusin', onFocus);

    return () => {
      pan.destroy();
      observer.disconnect();
      stage.removeEventListener('focusin', onFocus);
    };
  }, [view, field, perLayer, cols, rows]);

  return (
    <div
      ref={stageRef}
      className="stash-stage"
      style={{ perspective: PERSPECTIVE }}
    >
      {field.map((layer, l) => (
        <div key={l} className="pointer-events-none absolute inset-0">
          {layer.map(({ item, copy }, i) => (
            <div
              key={i}
              aria-hidden={copy}
              className="stash-slot"
              style={{ width: CARD_W, opacity: 0 }}
            >
              {cards[item].node}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
