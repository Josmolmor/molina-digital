'use client';

import { animate, type AnimationPlaybackControls } from 'motion/react';
import { useLayoutEffect, useMemo, useRef } from 'react';

import type { Point } from '@/components/jose/shared';

/*
 * At rest the name's box is 4:1 on an 8px grid, whatever the font: 224 × 56,
 * with 44.8px type, or the largest step that fits the column.
 */
export const GRID = 8;
export const ASPECT = 4;
const REST_HEIGHT = 56;
const LINE_HEIGHT = 1.25;
const EM_WIDTH = ASPECT * LINE_HEIGHT;

export const sizeFor = (height: number) => height / LINE_HEIGHT;
export const DEFAULT_SIZE = sizeFor(REST_HEIGHT);
export const MIN_SIZE = sizeFor(32);
export const MAX_SIZE = sizeFor(160);
const MIN_EDGE = 16;
const MAX_STRETCHED_HEIGHT = 240;

/* The resting height, in CSS: right from the first paint, before any JS */
export const REST_CSS = `min(${REST_HEIGHT}px, round(down, (100vw - 5rem) / ${ASPECT}, ${GRID}px))`;

const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

/* Nearest font size whose box lands on the grid */
export const snapSize = (size: number, round = Math.round) =>
  sizeFor(round((size * LINE_HEIGHT) / GRID) * GRID);

/* What's been done to the name */
export type Pose = {
  /* Font px */
  size: number;
  /* Stretch per axis. Negative is flipped */
  sx: number;
  sy: number;
  /* Degrees, -180 to 180 */
  angle: number;
  /* Px from its centre to where its centre should be */
  cx: number;
  cy: number;
  /* Dragged off somewhere, as opposed to just resized off centre */
  moved: boolean;
};

/* Where that puts it on screen: the box before rotation, and the room it needs */
type View = Pick<Pose, 'sx' | 'sy' | 'angle'> & {
  x: number;
  y: number;
  w: number;
  h: number;
  slot: number;
};

export type Meddling =
  | 'rotated'
  | 'mirrored'
  | 'upsideDown'
  | 'moved'
  | 'stretched'
  | 'bigger'
  | 'smaller';

export type Mode = 'corner' | 'edge' | 'rotate' | 'move';
/* Which side is being dragged: -1, 0 or 1 per axis */
export type Side = { hx: number; hy: number };

const rotate = ({ x, y }: Point, degrees: number): Point => {
  const a = (degrees * Math.PI) / 180;
  return {
    x: x * Math.cos(a) - y * Math.sin(a),
    y: x * Math.sin(a) + y * Math.cos(a),
  };
};

const normalize = (degrees: number) => {
  const a = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return a === -180 ? 180 : a;
};

/* The upright box around it, however it's turned */
function bounds({ w, h, angle }: Pick<View, 'w' | 'h' | 'angle'>) {
  const a = (angle * Math.PI) / 180;
  return {
    w: Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)),
    h: Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)),
  };
}

/*
 * `home` is the height of its place in the page. Nothing but its pose decides
 * where the name goes: turned or stretched in place, the page makes room
 * below; once moved it floats, and the page just keeps its place.
 */
function layoutIn(pose: Pose, home: number): View {
  const w = pose.size * EM_WIDTH * Math.abs(pose.sx);
  const h = pose.size * LINE_HEIGHT * Math.abs(pose.sy);
  const x = (home * ASPECT) / 2 + pose.cx;
  const y = home / 2 + pose.cy;
  const bottom = y + bounds({ w, h, angle: pose.angle }).h / 2;
  return {
    x: x - w / 2,
    y: y - h / 2,
    w,
    h,
    slot: pose.moved ? home : Math.max(home, bottom),
    sx: pose.sx,
    sy: pose.sy,
    angle: pose.angle,
  };
}

/* Numbers glide, the rest comes from `a` */
function mix<T extends object>(a: T, b: T, t: number): T {
  return Object.fromEntries(
    Object.entries(a).map(([k, from]) => {
      const to = b[k as keyof T];
      return typeof from === 'number' && typeof to === 'number'
        ? [k, from + (to - from) * t]
        : [k, from];
    }),
  ) as T;
}

/* Px within which it finds its way back to normal */
const SNAP = 4;
/* Degrees, for a pinch */
const LEVEL = 5;
/* Px a pinch can wander and still count as in place */
const STRAY = 40;
/* Float dust off a stretch of exactly 1 */
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;

const RESET_GAP = 16;
const SCREEN_GAP = 8;

const SETTLE = { type: 'spring', duration: 0.35, bounce: 0.1 } as const;

/*
 * The name's geometry. Writes straight to the DOM: it changes every frame of
 * a drag. Call on the client only.
 */
function createNameLayer() {
  const els = {
    slot: null as HTMLElement | null,
    box: null as HTMLElement | null,
    name: null as SVGElement | null,
    label: null as HTMLElement | null,
    reset: null as HTMLElement | null,
  };
  let pose: Pose = {
    size: DEFAULT_SIZE,
    sx: 1,
    sy: 1,
    angle: 0,
    cx: 0,
    cy: 0,
    moved: false,
  };
  let view = layoutIn(pose, REST_HEIGHT);
  let running: AnimationPlaybackControls | null = null;

  const column = () => els.slot!.clientWidth;
  const maxSize = (sx = 1) =>
    Math.min(MAX_SIZE, column() / (EM_WIDTH * Math.abs(sx)));
  const homeSize = () =>
    Math.min(DEFAULT_SIZE, snapSize(maxSize(), Math.floor));
  const layout = (next: Pose) => layoutIn(next, homeSize() * LINE_HEIGHT);
  const homePose = (): Pose => ({
    size: homeSize(),
    sx: 1,
    sy: 1,
    angle: 0,
    cx: 0,
    cy: 0,
    moved: false,
  });

  /* Upright beside the name wherever it goes, on whichever side is on screen */
  const placeReset = () => {
    const { reset } = els;
    if (!reset || !els.slot) return;
    const around = bounds(view);
    const c = center();
    const { offsetWidth: w, offsetHeight: h } = reset;
    const origin = els.slot.getBoundingClientRect();
    const min = SCREEN_GAP - origin.left;
    const max = document.documentElement.clientWidth - SCREEN_GAP - origin.left;

    const right = c.x + around.w / 2 + RESET_GAP;
    const left = c.x - around.w / 2 - RESET_GAP - w;
    const fits = (x: number) => x >= min && x + w <= max;
    const beside = [right, left].find(fits);

    const x = beside ?? clamp(right, min, max - w);
    const y =
      beside === undefined ? c.y + around.h / 2 + RESET_GAP / 2 : c.y - h / 2;
    // Never above the top of the page, where it couldn't be scrolled to
    const top = SCREEN_GAP - origin.top - window.scrollY;
    reset.style.translate = `${x}px ${Math.max(top, y)}px`;
  };

  const render = (next: View) => {
    view = next;
    const { slot, box, name, label } = els;
    if (!slot || !box || !name || !label) return;
    slot.style.height = `${view.slot}px`;
    slot.toggleAttribute('data-moved', pose.moved);
    box.style.width = `${view.w}px`;
    box.style.height = `${view.h}px`;
    box.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.angle}deg)`;
    name.style.transform = `scale(${Math.sign(view.sx) || 1}, ${Math.sign(view.sy) || 1})`;
    const w = Math.round(view.w) * (view.sx < 0 ? -1 : 1);
    const h = Math.round(view.h) * (view.sy < 0 ? -1 : 1);
    const angle = Math.round(normalize(view.angle));
    label.textContent = `${w} × ${h}${angle ? ` · ${angle}°` : ''}`.replaceAll(
      '-',
      '−',
    );
    placeReset();
  };

  const stop = () => {
    running?.stop();
    running = null;
  };

  const settle = () => {
    stop();
    const from = view;
    const to = layout(pose);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      render(to);
      return;
    }
    running = animate(0, 1, {
      ...SETTLE,
      // Signs never change here, so nothing passes through zero
      onUpdate: (t) => render(mix(from, to, t)),
    });
  };

  const displaced = () => Math.hypot(pose.cx, pose.cy) >= 0.5;

  const center = (): Point => ({
    x: view.x + view.w / 2,
    y: view.y + view.h / 2,
  });

  return {
    els,
    placeReset,
    homeSize,
    stop,
    settle,
    center,
    pose: () => pose,

    /* Bottom right of the box, where Jose grabs it */
    corner(): Point {
      const c = center();
      const r = rotate({ x: view.w / 2, y: view.h / 2 }, view.angle);
      return { x: c.x + r.x, y: c.y + r.y };
    },

    start(kept: Pose | null) {
      pose = kept ? { ...kept } : homePose();
      pose.size = Math.min(pose.size, maxSize(pose.sx));
      render(layout(pose));
    },

    /* Keep it inside a narrower window */
    fit() {
      placeReset();
      const max = maxSize(pose.sx);
      if (pose.size <= max) return;
      stop();
      pose.size = Math.max(MIN_SIZE, snapSize(max, Math.floor));
      render(layout(pose));
    },

    /* What's wrong with it, or null */
    meddling(): Meddling | null {
      const off = pose.size - homeSize();
      if (pose.angle) return 'rotated';
      if (pose.sx < 0) return 'mirrored';
      if (pose.sy < 0) return 'upsideDown';
      if (pose.moved) return 'moved';
      if (pose.sx !== 1 || pose.sy !== 1) return 'stretched';
      if (Math.abs(off) < 0.5) return displaced() ? 'moved' : null;
      return off > 0 ? 'bigger' : 'smaller';
    },

    /* What there is to undo: its shape (size, turn, flips), its place, or both */
    toUndo() {
      const home = homePose();
      const shape = (['size', 'sx', 'sy', 'angle'] as const).some(
        (k) => Math.abs(pose[k] - home[k]) > 0.01,
      );
      // Resized off centre, undoing the resize puts that right too
      return { shape, place: pose.moved || (displaced() && !shape) };
    },

    /* Scrub one of those from how it is (0) to how it should be (1). Past 1 overshoots */
    wayHome(part: 'shape' | 'place') {
      stop();
      const from = pose;
      const home = homePose();
      const { cx, cy, moved } = from;
      const to = part === 'shape' && moved ? { ...home, cx, cy, moved } : home;
      const target = part === 'place' ? { ...from, cx: 0, cy: 0 } : to;
      return (t: number) => {
        pose = mix(from, target, t);
        if (t === 1 && part === 'place') pose.moved = false;
        render(layout(pose));
      };
    },

    /* Apply a whole change at once, e.g. from the keyboard */
    set(change: Partial<Pose>) {
      stop();
      pose = { ...pose, ...change };
      pose.angle = normalize(pose.angle);
      pose.size = clamp(pose.size, MIN_SIZE, maxSize(pose.sx));
      settle();
    },

    reset() {
      this.set(homePose());
    },

    /*
     * Begin a drag, as in any design tool: it turns about its centre, and
     * resizing leaves the opposite side where it is. What you see while
     * dragging is what you get, so anything that snaps has to snap here.
     */
    grab(mode: Mode, { hx, hy }: Side, at: Point) {
      stop();
      const p0 = pose;
      const v0 = { ...view, w: Math.max(view.w, 1), h: Math.max(view.h, 1) };
      const rect = els.slot!.getBoundingClientRect();
      const c0 = center();
      const bearing = (p: Point) =>
        (Math.atan2(p.y - rect.top - c0.y, p.x - rect.left - c0.x) * 180) /
        Math.PI;
      const a0 = bearing(at);

      /* Grow by these factors. Negative is dragged through, so flipped */
      const reshape = (kx: number, ky: number, change: Partial<Pose>) => {
        const shift = rotate(
          { x: (hx * v0.w * (kx - 1)) / 2, y: (hy * v0.h * (ky - 1)) / 2 },
          p0.angle,
        );
        pose = { ...p0, ...change, cx: p0.cx + shift.x, cy: p0.cy + shift.y };
        render(layout(pose));
      };

      /* Whole pixels, past zero without vanishing, and easy to get back to normal */
      const stretchTo = (length: number, natural: number, max: number) => {
        const sign = length < 0 ? -1 : 1;
        const px = Math.round(clamp(Math.abs(length), MIN_EDGE, max));
        return sign * (Math.abs(px - natural) < SNAP ? natural : px);
      };

      return (to: Point, constrain: boolean) => {
        const delta = { x: to.x - at.x, y: to.y - at.y };
        if (mode === 'move') {
          let cx = Math.round(p0.cx + delta.x);
          let cy = Math.round(p0.cy + delta.y);
          if (Math.hypot(cx, cy) < SNAP * 2) cx = cy = 0;
          pose = { ...p0, cx, cy, moved: cx !== 0 || cy !== 0 };
          // The page waits for you to let go before closing the gap
          render({ ...layout(pose), slot: v0.slot });
          return;
        }
        if (mode === 'rotate') {
          const step = constrain ? 15 : 1;
          const turned = p0.angle + bearing(to) - a0;
          const angle = normalize(Math.round(turned / step) * step);
          pose = { ...p0, angle };
          render(layout(pose));
          return;
        }
        const d = rotate(delta, -p0.angle);
        if (mode === 'corner') {
          // Projected on the diagonal, so either axis can drive it
          const w = v0.w + hx * d.x;
          const h = v0.h + hy * d.y;
          const k = (w * v0.w + h * v0.h) / (v0.w ** 2 + v0.h ** 2);
          const home = homeSize();
          let size = clamp(p0.size * k, MIN_SIZE, maxSize(p0.sx));
          size = Math.round(size * EM_WIDTH) / EM_WIDTH;
          if (Math.abs(size - home) * EM_WIDTH < SNAP) size = home;
          const scale = size / p0.size;
          reshape(scale, scale, { size });
        } else if (hx) {
          const natural = p0.size * EM_WIDTH;
          const w = stretchTo(v0.w + hx * d.x, natural, column());
          const k = w / v0.w;
          reshape(k, 1, { sx: tidy(p0.sx * k) });
        } else {
          const natural = p0.size * LINE_HEIGHT;
          const h = stretchTo(v0.h + hy * d.y, natural, MAX_STRETCHED_HEIGHT);
          const k = h / v0.h;
          reshape(1, k, { sy: tidy(p0.sy * k) });
        }
      };
    },

    /* Two fingers: whatever's under them stays under them */
    pinch(a: Point, b: Point) {
      stop();
      const p0 = pose;
      const slot = view.slot;
      const rect = els.slot!.getBoundingClientRect();
      const c0 = center();
      const read = (p: Point, q: Point) => ({
        x: (p.x + q.x) / 2 - rect.left,
        y: (p.y + q.y) / 2 - rect.top,
        spread: Math.max(Math.hypot(q.x - p.x, q.y - p.y), 1),
        angle: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI,
      });
      const start = read(a, b);

      return (p: Point, q: Point) => {
        const now = read(p, q);
        const size = clamp(
          (p0.size * now.spread) / start.spread,
          MIN_SIZE,
          maxSize(p0.sx),
        );
        let angle = normalize(Math.round(p0.angle + now.angle - start.angle));
        // Nobody's fingers are level
        if (Math.abs(angle) < LEVEL) angle = 0;
        const arm = rotate(
          { x: c0.x - start.x, y: c0.y - start.y },
          normalize(angle - p0.angle),
        );
        const scale = size / p0.size;
        const cx = Math.round(p0.cx + now.x + arm.x * scale - c0.x);
        const cy = Math.round(p0.cy + now.y + arm.y * scale - c0.y);
        pose = {
          ...p0,
          size: Math.round(size * EM_WIDTH) / EM_WIDTH,
          angle,
          cx,
          cy,
          // A pinch always slides a little: that alone isn't taking it somewhere
          moved: p0.moved || Math.hypot(cx - p0.cx, cy - p0.cy) > STRAY,
        };
        // The page moving would pull the name out from under the fingers
        render({ ...layout(pose), slot });
      };
    },

    /* End of a drag: the name stays exactly put, only the page adjusts */
    release() {
      // Caught mid-flip, it can be next to nothing
      const visible = (s: number, length: number) =>
        (s < 0 ? -1 : 1) * Math.max(Math.abs(s), MIN_EDGE / length);
      pose = {
        ...pose,
        sx: visible(pose.sx, pose.size * EM_WIDTH),
        sy: visible(pose.sy, pose.size * LINE_HEIGHT),
      };
      settle();
    },
  };
}

export type NameLayer = ReturnType<typeof createNameLayer>;

/* `kept` is read once, on mount */
export function useNameLayer(kept: () => Pose | null): NameLayer {
  const layer = useMemo(createNameLayer, []);
  const keptRef = useRef(kept);

  useLayoutEffect(() => {
    layer.start(keptRef.current());
    window.addEventListener('resize', layer.fit);
    return () => {
      layer.stop();
      window.removeEventListener('resize', layer.fit);
    };
  }, [layer]);

  return layer;
}
