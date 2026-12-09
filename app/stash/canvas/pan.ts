/*
 * Endless panning: drag, wheel/trackpad, touch and arrow keys, with inertia. Pure
 * DOM; `frame` writes transforms itself. The loop stops when nothing moves.
 */
export type PanState = {
  x: number;
  y: number;
  z: number;
  /* Smoothed speed, px/ms: what motion-driven perspective reads */
  mx: number;
  my: number;
};

export type Pan = {
  state: PanState;
  wake: () => void;
  /* Draws right now, without waiting for a frame */
  draw: () => void;
  /* Jumps back to the middle; flies back in z */
  home: () => void;
  panBy: (x: number, y: number, z?: number) => void;
  destroy: () => void;
};

const DRAG_THRESHOLD = 6;
const FRICTION_MS = 325;
const GLIDE_MS = 70;
const MOTION_MS = 130;
const KEY_STEP = 260;

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  ArrowLeft: [1, 0],
  ArrowDown: [0, -1],
  ArrowRight: [-1, 0],
};

export function createPan(
  stage: HTMLElement,
  {
    frame,
    reduced,
    fly = false,
    snapZ = 0,
  }: {
    /* Return true to keep the loop going while nothing pans */
    frame: (state: PanState) => boolean | void;
    reduced: boolean;
    /* Vertical wheel and pinch move through z instead */
    fly?: boolean;
    /* Once flying stops, settle on a multiple of this */
    snapZ?: number;
  },
): Pan {
  const state: PanState = { x: 0, y: 0, z: 0, mx: 0, my: 0 };
  const queued = { x: 0, y: 0, z: 0 }; // distance still to glide
  const v = { x: 0, y: 0 }; // inertia, px/ms
  const pointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let travelled = 0;
  let suppressClick = false;
  let lastMove = 0;
  let pinch = 0;
  let raf = 0;
  let last = 0;
  let px = 0;
  let py = 0;

  const tick = (now: number) => {
    const dt = last ? Math.min(now - last, 48) : 16;
    last = now;

    const glide = reduced ? 1 : 1 - Math.exp(-dt / GLIDE_MS);
    for (const axis of ['x', 'y', 'z'] as const) {
      const step = queued[axis] * glide;
      state[axis] += step;
      queued[axis] -= step;
      if (Math.abs(queued[axis]) < 0.05) queued[axis] = 0;
    }

    if (!dragging) {
      state.x += v.x * dt;
      state.y += v.y * dt;
      const decay = Math.exp(-dt / FRICTION_MS);
      v.x *= decay;
      v.y *= decay;
      if (Math.hypot(v.x, v.y) < 0.004) v.x = v.y = 0;
    }

    const follow = 1 - Math.exp(-dt / MOTION_MS);
    state.mx += ((state.x - px) / dt - state.mx) * follow;
    state.my += ((state.y - py) / dt - state.my) * follow;
    px = state.x;
    py = state.y;

    const moving =
      dragging ||
      queued.x ||
      queued.y ||
      queued.z ||
      v.x ||
      v.y ||
      Math.hypot(state.mx, state.my) > 0.002;
    if (!moving) state.mx = state.my = 0;

    const busy = frame(state);
    raf = moving || busy ? requestAnimationFrame(tick) : 0;
  };

  const wake = () => {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  };

  const panBy = (x: number, y: number, z = 0) => {
    v.x = v.y = 0;
    queued.x += x;
    queued.y += y;
    queued.z += z;
    wake();
  };

  const home = () => {
    v.x = v.y = 0;
    queued.x = queued.y = 0;
    state.x = state.y = px = py = 0;
    queued.z = snapZ ? -state.z : 0;
    wake();
  };

  let snapTimer = 0;
  const settle = () => {
    if (!snapZ) return;
    clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
      queued.z = Math.round((state.z + queued.z) / snapZ) * snapZ - state.z;
      wake();
    }, 160);
  };

  const blocked = (target: EventTarget | null) =>
    !!document.querySelector('dialog[open]') ||
    !!(target as Element | null)?.closest?.('dialog');

  const spread = () => {
    const [a, b] = [...pointers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || blocked(e.target)) return;
    if (pointers.size === 0) {
      travelled = 0;
      suppressClick = false;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = spread();
    v.x = v.y = 0;
    queued.x = queued.y = queued.z = 0;
    lastMove = e.timeStamp;
  };

  const onMove = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    // Two fingers: each carries half the pan
    const dx = (e.clientX - p.x) / pointers.size;
    const dy = (e.clientY - p.y) / pointers.size;
    p.x = e.clientX;
    p.y = e.clientY;
    travelled = Math.max(travelled, 0) + Math.hypot(dx, dy);

    if (!dragging) {
      if (travelled < DRAG_THRESHOLD) return;
      dragging = true;
      suppressClick = true;
      stage.dataset.dragging = 'true';
      stage.setPointerCapture(e.pointerId);
    }

    if (pointers.size === 2 && fly) {
      const next = spread();
      queued.z += (next - pinch) * 3;
      pinch = next;
    }

    const dt = Math.max(e.timeStamp - lastMove, 1);
    lastMove = e.timeStamp;
    state.x += dx;
    state.y += dy;
    v.x = v.x * 0.6 + (dx / dt) * 0.4;
    v.y = v.y * 0.6 + (dy / dt) * 0.4;
    wake();
  };

  const onUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    pinch = spread();
    if (pointers.size) return;
    settle();
    // Held still before letting go, or prefers no drift: stop dead
    if (reduced || e.timeStamp - lastMove > 80) v.x = v.y = 0;
    const speed = Math.hypot(v.x, v.y);
    if (speed > 5) {
      v.x *= 5 / speed;
      v.y *= 5 / speed;
    }
    dragging = false;
    delete stage.dataset.dragging;
  };

  const onClick = (e: MouseEvent) => {
    if (!suppressClick || e.detail === 0) return; // detail 0 = keyboard
    suppressClick = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const onWheel = (e: WheelEvent) => {
    if (blocked(e.target)) return;
    if (e.ctrlKey && !fly) return; // leave browser zoom alone
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1;
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
    if (fly) {
      panBy(-dx, 0, e.ctrlKey ? -dy * 8 : dy);
      settle();
    } else panBy(-dx, -dy);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || blocked(e.target)) return;
    const dir = KEYS[e.key];
    if (dir) panBy(dir[0] * KEY_STEP, dir[1] * KEY_STEP);
    else if (fly && e.key === 'PageDown') panBy(0, 0, snapZ);
    else if (fly && e.key === 'PageUp') panBy(0, 0, -snapZ);
    else return;
    e.preventDefault();
  };

  const stop = (e: Event) => e.preventDefault();

  stage.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  stage.addEventListener('click', onClick, true);
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('dragstart', stop);
  window.addEventListener('keydown', onKey);
  wake();

  return {
    state,
    wake,
    draw: () => void frame(state),
    home,
    panBy,
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(snapTimer);
      stage.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      stage.removeEventListener('click', onClick, true);
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('dragstart', stop);
      window.removeEventListener('keydown', onKey);
    },
  };
}
