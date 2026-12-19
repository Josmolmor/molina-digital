'use client';

import { useRef, useState, type ReactNode } from 'react';

import type { PreviewMedia } from '@/lib/stash';
import { cn } from '@/lib/utils';

import { cardImage } from './image-url';

/* Past this, a drag is a swipe (pan.ts hands it over at the same distance) */
const DRAG_THRESHOLD = 6;
/* px/ms at release: faster than this flicks to the next photo however far it went */
const FLICK_SPEED = 0.3;
/* The box's aspect stays between a 4:5 portrait and a link card's 1.91:1 */
const MIN_ASPECT = 4 / 5;
const MAX_ASPECT = 1200 / 630;

const BUTTON =
  'absolute top-1/2 z-1 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-[opacity,scale] duration-150 ease-out outline-none focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-none';

/*
 * A post's photos, one at a time. The track is a native scroll-snap
 * strip, so a trackpad swipes it (pan.ts leaves sideways wheels over
 * data-swipe-x alone); the stage blocks native touch scrolling, so
 * drags, mouse or finger, move it by hand and snap on release.
 *
 * The box is sized from the first photo before any of them load, so the
 * card never changes height under the canvas's layout.
 *
 * Keyboard: with focus anywhere inside, ← → (and Home, End) change photo.
 * The dots are one tab stop between them (roving tabindex), and focus
 * follows the photo onto its dot. pan.ts skips keys handled here.
 */
export function MediaCarousel({
  itemId,
  media,
  overlay,
}: {
  itemId: number;
  media: PreviewMedia[];
  /* Positioned over the photos (e.g. tag chips) */
  overlay?: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);
  const [index, setIndex] = useState(0);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    from: number;
    active: boolean;
    lastX: number;
    lastT: number;
    v: number;
  } | null>(null);

  const first = media[0];
  const aspect = Math.min(
    MAX_ASPECT,
    Math.max(MIN_ASPECT, first.width / first.height),
  );
  const last = media.length - 1;

  const goTo = (next: number) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(last, next));
    // Focus would be left on a button that's about to hide (the first or
    // last photo's prev/next), or on the old dot: it moves to the new dot
    const focused = document.activeElement;
    if (
      focused instanceof HTMLButtonElement &&
      el.parentElement?.contains(focused) &&
      (dots.current.includes(focused) || target === 0 || target === last)
    )
      dots.current[target]?.focus({ preventScroll: true });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      left: target * el.clientWidth,
      behavior: reduced ? 'instant' : 'smooth',
    });
    // Snapping stays off until the glide lands, or it fights it in Safari
    const restore = () => {
      el.style.scrollSnapType = '';
    };
    if ('onscrollend' in el)
      el.addEventListener('scrollend', restore, { once: true });
    else setTimeout(restore, 400);
  };

  /* A drag cut short: settle on the nearest photo */
  const endDrag = (el: HTMLElement) => {
    const d = drag.current;
    drag.current = null;
    delete el.dataset.swiping;
    if (d?.active) goTo(Math.round(el.scrollLeft / el.clientWidth));
  };

  const keys: Record<string, () => number> = {
    ArrowLeft: () => index - 1,
    ArrowRight: () => index + 1,
    Home: () => 0,
    End: () => last,
  };

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={`${media.length} photos`}
      className="group/carousel relative z-1 bg-muted"
      style={{ aspectRatio: aspect }}
      onKeyDown={(e) => {
        const to = keys[e.key];
        if (!to || e.metaKey || e.ctrlKey || e.altKey) return;
        // Also tells pan.ts to leave it: the canvas doesn't move
        e.preventDefault();
        goTo(to());
      }}
    >
      <div
        ref={track}
        data-swipe-x
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const el = e.currentTarget;
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            left: el.scrollLeft,
            from: Math.round(el.scrollLeft / el.clientWidth),
            active: false,
            lastX: e.clientX,
            lastT: e.timeStamp,
            v: 0,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          // No button held: its pointerup went missing (released outside the window)
          if (e.buttons === 0) {
            endDrag(e.currentTarget);
            return;
          }
          const dx = e.clientX - d.x;
          if (!d.active) {
            const dy = e.clientY - d.y;
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            // Up or down: the canvas pans, this lets go
            if (Math.abs(dx) <= Math.abs(dy)) {
              drag.current = null;
              return;
            }
            d.active = true;
            e.currentTarget.dataset.swiping = '';
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.style.scrollSnapType = 'none';
          }
          const dt = Math.max(e.timeStamp - d.lastT, 1);
          d.v = d.v * 0.6 + ((e.clientX - d.lastX) / dt) * 0.4;
          d.lastX = e.clientX;
          d.lastT = e.timeStamp;
          e.currentTarget.scrollLeft = d.left - dx;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d?.active || d.id !== e.pointerId) return;
          const el = e.currentTarget;
          delete el.dataset.swiping;
          const held = e.timeStamp - d.lastT > 80;
          const flick = held
            ? 0
            : Math.sign(d.v) * +(Math.abs(d.v) > FLICK_SPEED);
          // One photo per swipe, however hard: the nearest, or the next one along a flick
          const nearest = Math.round(el.scrollLeft / el.clientWidth);
          const next = flick
            ? d.from - flick
            : Math.max(d.from - 1, Math.min(d.from + 1, nearest));
          goTo(next);
        }}
        onPointerCancel={(e) => endDrag(e.currentTarget)}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) endDrag(e.currentTarget);
        }}
        // grabbing while swiping: the stage only switches its own cursor for its own drags
        className="flex size-full cursor-grab snap-x data-swiping:cursor-grabbing snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {media.map((photo, i) => (
          <Slide
            key={photo.url}
            src={`/api/stash/preview/${itemId}/${i}`}
            label={`${i + 1} of ${media.length}`}
          />
        ))}
      </div>

      <button
        type="button"
        aria-label="Previous photo"
        onClick={() => goTo(index - 1)}
        className={cn(
          BUTTON,
          'left-2 opacity-0 group-hover/carousel:opacity-100',
          index === 0 && 'pointer-events-none opacity-0! scale-90',
        )}
        tabIndex={index === 0 ? -1 : 0}
      >
        <Chevron className="-scale-x-100" />
      </button>
      <button
        type="button"
        aria-label="Next photo"
        onClick={() => goTo(index + 1)}
        className={cn(
          BUTTON,
          'right-2 opacity-0 group-hover/carousel:opacity-100',
          index === last && 'pointer-events-none opacity-0! scale-90',
        )}
        tabIndex={index === last ? -1 : 0}
      >
        <Chevron />
      </button>

      {/* Fixed dark pill: it sits on arbitrary photos, so it can't follow the theme */}
      {/* Each dot's button is taller than the dot and meets the next one: no dead gaps between targets */}
      <div className="absolute bottom-3 left-1/2 z-1 flex -translate-x-1/2 items-center rounded-full bg-black/50 px-1 backdrop-blur-sm">
        {media.map((photo, i) => (
          <button
            key={photo.url}
            ref={(el) => {
              dots.current[i] = el;
            }}
            type="button"
            aria-label={`Photo ${i + 1} of ${media.length}`}
            aria-current={i === index ? 'true' : undefined}
            tabIndex={i === index ? 0 : -1}
            onClick={() => goTo(i)}
            className="group/dot grid h-4 cursor-pointer place-items-center rounded-full px-0.5 outline-none"
          >
            <span
              className={cn(
                'h-1.5 rounded-full bg-white transition-[width,opacity] duration-200 ease-out group-hover/dot:opacity-100 group-focus-visible/dot:outline-2 group-focus-visible/dot:outline-offset-2 group-focus-visible/dot:outline-white motion-reduce:transition-none',
                i === index ? 'w-3 opacity-100' : 'w-1.5 opacity-50',
              )}
            />
          </button>
        ))}
      </div>

      {overlay}
    </div>
  );
}

function Slide({ src, label }: { src: string; label: string }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={label}
      className="size-full shrink-0 snap-center"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- sized by cardImage */}
      <img
        {...cardImage(src)}
        ref={(img) => {
          if (img?.complete && img.naturalWidth > 0) setLoaded(true);
        }}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        className={cn(
          'size-full object-cover transition-opacity duration-200 ease-out select-none motion-reduce:transition-none',
          loaded ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className={cn('size-3.5', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}
