'use client';

/*
 * When the results fit on one screen, the endless canvas has nothing to
 * explore, only copies of itself (one GIF, tiled a hundred times). So just
 * the real cards, in a masonry centered both ways: no copies, no panning.
 */
import { LayoutGroup, motion, MotionConfig } from 'motion/react';
import { useImperativeHandle, useRef, type RefObject } from 'react';

import { flash, useViewport } from './hooks';
import type { Card, Nav, Order } from './types';

const GAP = 20;
const EDGE = 48; // side padding, both sides
const cardWidth = (w: number) => (w < 640 ? 220 : 280);
/* How tall a row is assumed to be, and the room the controls take */
const ROW = 240;
const CHROME = 160;

/*
 * True when the results fit on one screen without repeating: as many
 * columns as the width holds, times as many rows as the height holds
 * under the controls. Null until the viewport is known, so the canvas
 * never flashes first.
 */
export function useFits(count: number) {
  const view = useViewport();
  if (!view) return null;
  const cols = Math.max(
    1,
    Math.floor((view.w - EDGE) / (cardWidth(view.w) + GAP)),
  );
  const rows = Math.max(1, Math.floor((view.h - CHROME) / ROW));
  return count <= cols * rows;
}

export function Few({
  cards,
  order,
  nav,
}: {
  cards: Card[];
  order: Order;
  nav: RefObject<Nav | null>;
}) {
  const view = useViewport();
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = order ? order.map((i) => cards[i]) : cards;
  const width = cardWidth(view?.w ?? 1280);
  // As many columns as fit, never more than there are cards; dealt left to right
  const cols = Math.max(
    1,
    Math.min(
      shown.length,
      Math.floor(((view?.w ?? 1280) - EDGE) / (width + GAP)),
    ),
  );
  const columns = Array.from({ length: cols }, (_, c) =>
    shown.filter((_, i) => i % cols === c),
  );

  // The timeline's Find on canvas: nothing to pan, so bring it into view and mark it
  useImperativeHandle(nav, () => ({
    panTo(id) {
      const el = rootRef.current?.querySelector<HTMLElement>(
        `[data-few="${id}"]`,
      );
      if (!el) return;
      el.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: 'smooth',
      });
      flash(el);
    },
    // Nothing pans here, so never away from the start
    home() {},
  }));

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <div
          ref={rootRef}
          className="stash-few absolute inset-0 overflow-auto overscroll-contain"
        >
          {/* Room above for the sentence, below for the toolbar */}
          <div className="flex min-h-full items-center justify-center px-6 pt-24 pb-32">
            <div
              className="flex items-start justify-center"
              style={{ gap: GAP }}
            >
              {columns.map((column, c) => (
                <div key={c} className="flex flex-col" style={{ gap: GAP }}>
                  {column.map((card) => (
                    // Shuffling moves each card to its new place instead of cutting
                    <motion.div
                      key={card.id}
                      layoutId={`few-${card.id}`}
                      layout="position"
                      transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
                      data-few={card.id}
                      style={{ width }}
                    >
                      {card.node}
                    </motion.div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
