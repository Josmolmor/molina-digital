'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';

import {
  SelectionFrame,
  SelectionKnob,
  SelectionLabel,
} from '@/components/jose/selection';
import type { Point } from '@/components/jose/shared';
import { cn } from '@/lib/utils';

import {
  ASPECT,
  DEFAULT_SIZE,
  GRID,
  MAX_SIZE,
  MIN_SIZE,
  REST_CSS,
  sizeFor,
  snapSize,
  type Mode,
  type NameLayer as Layer,
  type Side,
} from './use-name-layer';

const DRAG_THRESHOLD = 4;

/* Grab areas grow under a finger: pointer-coarse */

/* A curved double arrow, turned to hug each corner */
const rotateCursor = (turn: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(${turn} 12 12)"><path id="a" d="M5 17A12 12 0 0 1 17 5M13 3l4 2-2 4M3 13l2 4 4-2" stroke="white" stroke-width="4"/><path d="M5 17A12 12 0 0 1 17 5M13 3l4 2-2 4M3 13l2 4 4-2" stroke="black" stroke-width="1.75"/></g></svg>`,
  )}") 12 12, grab`;

const CORNERS = [
  {
    hx: -1,
    hy: -1,
    at: '-top-4 -left-4 pointer-coarse:-top-5.5 pointer-coarse:-left-5.5',
    out: '-top-9 -left-9 pointer-coarse:-top-14 pointer-coarse:-left-14',
    turn: 0,
    cursor: 'cursor-nwse-resize',
  },
  {
    hx: 1,
    hy: -1,
    at: '-top-4 -right-4 pointer-coarse:-top-5.5 pointer-coarse:-right-5.5',
    out: '-top-9 -right-9 pointer-coarse:-top-14 pointer-coarse:-right-14',
    turn: 90,
    cursor: 'cursor-nesw-resize',
  },
  {
    hx: -1,
    hy: 1,
    at: '-bottom-4 -left-4 pointer-coarse:-bottom-5.5 pointer-coarse:-left-5.5',
    out: '-bottom-9 -left-9 pointer-coarse:-bottom-14 pointer-coarse:-left-14',
    turn: 270,
    cursor: 'cursor-nesw-resize',
  },
  {
    hx: 1,
    hy: 1,
    at: '-right-4 -bottom-4 pointer-coarse:-right-5.5 pointer-coarse:-bottom-5.5',
    out: '-right-9 -bottom-9 pointer-coarse:-right-14 pointer-coarse:-bottom-14',
    turn: 180,
    cursor: 'cursor-nwse-resize',
  },
].map((corner) => ({ ...corner, rotate: rotateCursor(corner.turn) }));

const EDGES = [
  {
    hx: 0,
    hy: -1,
    at: 'inset-x-3 -top-1.5 h-3 pointer-coarse:-top-3 pointer-coarse:h-6 cursor-ns-resize',
  },
  {
    hx: 0,
    hy: 1,
    at: 'inset-x-3 -bottom-1.5 h-3 pointer-coarse:-bottom-3 pointer-coarse:h-6 cursor-ns-resize',
  },
  {
    hx: -1,
    hy: 0,
    at: 'inset-y-3 -left-1.5 w-3 pointer-coarse:-left-3 pointer-coarse:w-6 cursor-ew-resize',
  },
  {
    hx: 1,
    hy: 0,
    at: 'inset-y-3 -right-1.5 w-3 pointer-coarse:-right-3 pointer-coarse:w-6 cursor-ew-resize',
  },
];

/*
 * The name as a layer in a design tool: hover outlines it, a click selects it.
 * Selected, corners resize, just outside them rotates, edges stretch (and
 * flip, dragged through), and the rest moves. Click anywhere else to let go.
 */
export function NameLayer({
  layer,
  onGrab,
  onRelease,
  children,
}: {
  layer: Layer;
  onGrab: () => void;
  onRelease: () => void;
  /* Positioned over the name, in its slot */
  children: ReactNode;
}) {
  const [value, setValue] = useState(DEFAULT_SIZE);
  const [selected, setSelected] = useState(false);

  /* Part of the layer, or the reset next to it: neither lets go of it */
  const ours = (node: EventTarget | null) =>
    node instanceof Node &&
    !!(layer.els.box?.contains(node) || layer.els.reset?.contains(node));

  useEffect(() => {
    if (!selected) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!ours(e.target)) setSelected(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSelected(false);
      if (ours(document.activeElement))
        (document.activeElement as HTMLElement).blur();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  });

  const fingers = useRef(new Map<number, Point>());
  const callOff = useRef<(() => void) | undefined>(undefined);

  const finish = () => {
    setValue(Math.round(layer.pose().size));
    onRelease();
  };

  const drag = (
    e: PointerEvent<HTMLElement>,
    mode: Mode,
    side: Side = { hx: 0, hy: 0 },
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const id = e.pointerId;
    const at = { x: e.clientX, y: e.clientY };
    let move: ReturnType<Layer['grab']> | null = null;

    const begin = () => {
      onGrab();
      el.setPointerCapture(id);
      move = layer.grab(mode, side, at);
    };
    // A press on the name is nothing until it travels
    if (mode !== 'move') begin();

    const onMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      const to = { x: ev.clientX, y: ev.clientY };
      if (!move) {
        if (Math.hypot(to.x - at.x, to.y - at.y) < DRAG_THRESHOLD) return;
        begin();
      }
      move?.(to, ev.shiftKey);
    };
    const off = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    const onUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      off();
      if (!move) return;
      layer.release();
      finish();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return off;
  };

  /* Two fingers on the name: pinch to resize, twist to rotate, slide to move */
  const pinch = () => {
    const ids = [...fingers.current.keys()];
    const at = () =>
      ids.map((id) => fingers.current.get(id)!) as [Point, Point];
    onGrab();
    const update = layer.pinch(...at());

    const onMove = (e: globalThis.PointerEvent) => {
      if (!ids.includes(e.pointerId)) return;
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      update(...at());
    };
    const onUp = (e: globalThis.PointerEvent) => {
      if (!ids.includes(e.pointerId)) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      layer.release();
      finish();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onNameDown = (e: PointerEvent<HTMLElement>) => {
    // Like Figma: pressing selects it, and you can drag straight away
    setSelected(true);
    if (e.pointerType === 'mouse') {
      drag(e, 'move');
      return;
    }
    const id = e.pointerId;
    if (fingers.current.size === 2) return;
    fingers.current.set(id, { x: e.clientX, y: e.clientY });

    const lift = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointerup', lift);
      window.removeEventListener('pointercancel', lift);
      fingers.current.delete(id);
    };
    if (fingers.current.size === 2) {
      callOff.current?.();
      pinch();
    } else callOff.current = drag(e, 'move');
    // After the gesture's own listeners, which still need this finger
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const { size, angle, sx, sy } = layer.pose();
    const step = sizeFor(GRID);
    const change = {
      ArrowUp: { size: snapSize(size) + step },
      ArrowDown: { size: snapSize(size) - step },
      ArrowLeft: { angle: angle - 15 },
      ArrowRight: { angle: angle + 15 },
      h: { sx: -sx },
      v: { sy: -sy },
    }[e.key];
    if (!change) return;
    e.preventDefault();
    onGrab();
    layer.set(change);
    finish();
  };

  const reset = () => {
    onGrab();
    layer.reset();
    finish();
  };

  return (
    <div
      ref={(el) => {
        layer.els.slot = el;
      }}
      className="group/slot relative z-10"
      style={{ height: REST_CSS }}
    >
      {/* The mark it leaves when it's moved: where it belongs, at the size it should be */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 opacity-0 transition-opacity duration-200 ease-out select-none group-data-moved/slot:opacity-100"
        style={{ width: `calc(${ASPECT} * ${REST_CSS})`, height: REST_CSS }}
      >
        <NameText className="fill-none stroke-muted-foreground/70 stroke-[1.25] [stroke-dasharray:4_6] *:[vector-effect:non-scaling-stroke]" />
      </div>
      <div
        ref={(el) => {
          layer.els.box = el;
        }}
        data-drawn={selected ? '' : undefined}
        // Selecting is something you do a lot: it's just there
        data-instant
        className="selection group/box absolute top-0 left-0"
        style={{ width: `calc(${ASPECT} * ${REST_CSS})`, height: REST_CSS }}
      >
        <h1
          onPointerDown={onNameDown}
          className={cn(
            'size-full touch-none select-none',
            selected && 'cursor-grab active:cursor-grabbing',
          )}
        >
          <span className="sr-only">Jose Molina</span>
          <NameText
            ref={(el) => {
              layer.els.name = el;
            }}
            className="fill-current"
          />
        </h1>

        {/* What a click would select */}
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-px hidden border border-primary group-hover/box:block group-data-drawn/box:hidden"
        />
        <SelectionFrame />
        {CORNERS.map(({ hx, hy, out, rotate }) => (
          <button
            key={out}
            // Not for keyboards; buttons so touch doesn't snap to the handle instead
            type="button"
            tabIndex={-1}
            aria-hidden
            onPointerDown={(e) => drag(e, 'rotate', { hx, hy })}
            className={cn(
              'selection-grip absolute transform-none! size-9 pointer-coarse:size-14 touch-none',
              out,
            )}
            style={{ cursor: rotate }}
          />
        ))}
        {EDGES.map(({ hx, hy, at }) => (
          <button
            key={at}
            // Not for keyboards; buttons so touch doesn't snap to the handle instead
            type="button"
            tabIndex={-1}
            aria-hidden
            onPointerDown={(e) => drag(e, 'edge', { hx, hy })}
            className={cn(
              'selection-grip absolute transform-none! touch-none',
              at,
            )}
          />
        ))}
        {CORNERS.map(({ hx, hy, at, cursor }, i) => {
          const main = hx > 0 && hy > 0;
          return (
            <button
              key={at}
              type="button"
              style={{ '--i': i } as CSSProperties}
              onPointerDown={(e) => drag(e, 'corner', { hx, hy })}
              onDoubleClick={reset}
              className={cn(
                'selection-knob group absolute grid size-8 pointer-coarse:size-11 touch-none place-items-center transform-none! focus-visible:outline-none',
                at,
                cursor,
              )}
              // One corner is enough for the keyboard
              {...(main
                ? {
                    role: 'slider',
                    'aria-label':
                      'Resize the name. Left and right rotate it, H and V flip it',
                    'aria-orientation': 'vertical' as const,
                    'aria-valuemin': MIN_SIZE,
                    'aria-valuemax': MAX_SIZE,
                    'aria-valuenow': value,
                    'aria-valuetext': `${value} pixels`,
                    onKeyDown,
                    // Always in the tab order: reaching it selects the name
                    onFocus: () => setSelected(true),
                    onBlur: (e: FocusEvent) => {
                      if (!ours(e.relatedTarget)) setSelected(false);
                    },
                  }
                : { tabIndex: -1, 'aria-hidden': true })}
            >
              <SelectionKnob />
            </button>
          );
        })}
        <SelectionLabel>
          <span
            ref={(el) => {
              layer.els.label = el;
            }}
          />
        </SelectionLabel>
      </div>
      {children}
    </div>
  );
}

/*
 * textLength has the browser itself space the letters to fill the box: any
 * font, no measuring, nothing to flicker.
 */
function NameText({
  ref,
  className,
}: {
  ref?: Ref<SVGSVGElement>;
  className: string;
}) {
  return (
    <svg
      ref={ref}
      aria-hidden
      viewBox="0 0 320 80"
      preserveAspectRatio="none"
      className={cn(
        'block size-full overflow-visible font-serif font-medium',
        className,
      )}
    >
      <text
        x={3.2}
        y={62}
        fontSize={64}
        textLength={313.6}
        lengthAdjust="spacing"
      >
        Jose Molina
      </text>
    </svg>
  );
}
