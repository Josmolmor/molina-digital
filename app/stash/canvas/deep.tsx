'use client';

import { useEffect, useMemo, useRef } from 'react';

import { Drift } from './drift';
import {
  flash,
  holds,
  useOrder,
  useUntabbableCopies,
  watchTabbing,
  useViewport,
} from './hooks';
import { arrange, hash, keepInView, rearrange, wrap } from './masonry';
import { createPan, type PanState } from './pan';
import { add, createDealer, nudge, type Move } from './shuffle';
import type { Card, Order, ViewProps } from './types';

const LAYERS = 4;
/* Of the cards in view, how many stay in view through a shuffle */
const KEEP = 0.75;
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

export function Deep({ cards, order, reduced, nav, onAway }: ViewProps) {
  if (reduced)
    return (
      <Drift cards={cards} order={order} reduced nav={nav} onAway={onAway} />
    );
  return <Field cards={cards} order={order} nav={nav} onAway={onAway} />;
}

function Field({
  cards,
  order,
  nav,
  onAway,
}: {
  cards: Card[];
  order: Order;
  nav: ViewProps['nav'];
  onAway: ViewProps['onAway'];
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const view = useViewport();
  const { dealt, redeal } = useOrder(order);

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

    const spot = (l: number, i: number) => {
      const seed = l * 1000 + i;
      return {
        x: ((i % cols) + (hash(seed) - 0.5) * 0.34 + l * 0.37) * cellW,
        y:
          (Math.floor(i / cols) +
            (hash(seed + 0.5) - 0.5) * 0.2 +
            l * 0.41 +
            (i % 2) * 0.3) *
          cellH,
      };
    };

    const layers = [...stage.children] as HTMLElement[];
    const slots = layers.map((layer, l) =>
      ([...layer.children] as HTMLElement[]).map((el, i) => {
        return {
          el,
          ...spot(l, i),
          scale: 1,
          shown: false,
          live: false,
        };
      }),
    );
    const W = cols * cellW;
    const H = rows * cellH;

    // Each layer is its own deck: cards can't change layer without remounting.
    // Every deck starts elsewhere in the order, so their centres differ
    let current: number[][] = [];
    const decks = () => {
      current = field.map((layer, l) => {
        const order = dealt.current;
        const cut = Math.floor(((order?.length ?? 0) * l) / LAYERS);
        const cutOrder = order && [...order.slice(cut), ...order.slice(0, cut)];
        return rearrange(layer, cols, rows, cutOrder, current[l]);
      });
      return current;
    };
    const seat = (next: number[][]) =>
      next.forEach((deck, l) =>
        deck.forEach((card, i) => Object.assign(slots[l][card], spot(l, i))),
      );
    seat(decks());

    /* What the viewport sees of a layer at that depth */
    const viewAt = (z: number) => {
      const scale = (PERSPECTIVE - z) / PERSPECTIVE;
      const limitX = (view.w * scale) / 2 + CARD_W / 2;
      const limitY = (view.h * scale) / 2 + MAX_H / 2;
      return (p: { x: number; y: number }) =>
        Math.abs(p.x) < limitX && Math.abs(p.y) < limitY;
    };

    // Tall cards shrink to fit their cell instead of covering neighbours
    const observer = new ResizeObserver(() => {
      slots.flat().forEach((s) => {
        s.scale = Math.min(1, MAX_H / (s.el.offsetHeight || 1));
        s.el.style.scale = String(s.scale);
      });
      pan.wake();
    });

    const dealer = createDealer(() => pan.wake());

    const pan = createPan(stage, {
      reduced: false,
      fly: true,
      snapZ: GAP_Z,
      onAway,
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
          const inView = viewAt(z);
          for (const slot of slots[l]) {
            const x = wrap(slot.x + s.x, W);
            const y = wrap(slot.y + s.y, H);
            const shown = dealer.flying(slot.el) || inView({ x, y });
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
              slot.el.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
          }
        });
      },
    });
    slots.flat().forEach((s) => observer.observe(s.el));

    redeal.current = () => {
      const at = (slot: { x: number; y: number }) => ({
        x: wrap(slot.x + pan.state.x, W),
        y: wrap(slot.y + pan.state.y, H),
      });
      const before = new Map(
        slots.flat().map((slot) => {
          const offset = dealer.offset(slot.el);
          const from = at(slot);
          return [slot.el, offset ? add(offset, from) : from];
        }),
      );
      const previous = current;
      decks();
      if (dealt.current) {
        current = current.map((deck, l) => {
          const inView = viewAt(depth(l, pan.state.z));
          return keepInView(
            deck,
            previous[l],
            deck.map((_, i) => i).filter((i) => inView(at(spot(l, i)))),
            (card) => field[l][card].item,
            KEEP,
          );
        });
      } else pan.home();
      const next = current;
      seat(next);

      const moves: (Move & { el: HTMLElement; scale: number })[] = [];
      next.forEach((deck, l) => {
        const z = depth(l, pan.state.z);
        if (z >= NEAR - 1) return;
        const inView = viewAt(z);
        for (const card of deck) {
          const { el, scale, ...slot } = slots[l][card];
          const from = before.get(el)!;
          const to = at(slot);
          const seen = dealer.flying(el) || inView(from);
          if (seen || inView(to)) moves.push({ el, scale, from, to });
        }
      });
      dealer.deal(moves);
      // Shuffled, not sent home: drift the camera too (see nudge)
      if (dealt.current) {
        const { x, y } = nudge();
        // Deep may also fly through the stack: up to three layers either way,
        // or stay at this depth (-3 to 3, all as likely)
        const layers = Math.floor(Math.random() * 7) - 3;
        pan.driftBy(x, y, layers);
      }
      pan.draw();
      pan.wake();
    };

    // Tabbing to a card flies to it
    // Only Tab: focus handed back by a lightbox must not move the field
    const tabbing = watchTabbing();
    const onFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (!tabbing.tabbed(e)) return;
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

    nav.current = {
      panTo(id) {
        for (const [l, list] of slots.entries()) {
          const slot = list.find((s) => holds(s.el, id));
          if (!slot) continue;
          const s = pan.state;
          pan.panBy(
            -wrap(slot.x + s.x, W),
            -wrap(slot.y + s.y, H),
            -depth(l, s.z),
          );
          flash(slot.el);
          return;
        }
      },
      home: pan.returnHome,
    };

    return () => {
      redeal.current = null;
      nav.current = null;
      dealer.stop();
      pan.destroy();
      observer.disconnect();
      stage.removeEventListener('focusin', onFocus);
      tabbing.stop();
    };
  }, [view, field, perLayer, cols, rows, dealt, redeal, nav, onAway]);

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
