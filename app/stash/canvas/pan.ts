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
  /*
   * Back to where it started, as if it had never moved: a drift from up to
   * a few screens away, a quick fade from further (a glide across dozens of
   * screens is just a smear), a jump without motion
   */
  returnHome: () => void;
  panBy: (x: number, y: number, z?: number) => void;
  /*
   * A long, eased glide the canvas makes on its own (a shuffle's drift).
   * `layers` also flies that many snapZ steps in depth, landing on one
   */
  driftBy: (x: number, y: number, layers?: number) => void;
  destroy: () => void;
};

const DRAG_THRESHOLD = 6;
const FRICTION_MS = 325;
const GLIDE_MS = 70;
const MOTION_MS = 130;
const KEY_STEP = 260;
/*
 * A drift is a critically damped spring: it gathers speed, then settles
 * without overshoot, done in about this long. Slower than GLIDE_MS, which
 * answers a hand and has to feel instant
 */
const DRIFT_MS = 1100;
const DRIFT_W = 6 / DRIFT_MS; // ~settled by DRIFT_MS
/*
 * Away from the start: past a screen on either axis, or a layer and a half
 * deep. Back within a quarter screen (and a layer) before it counts as home
 * again, so hovering around the line doesn't flicker whatever reads it
 */
const AWAY_SCREENS = 1;
const HOME_SCREENS = 0.25;
const AWAY_LAYERS = 1.5;
/* Further than this, going home fades instead of drifting */
const DRIFT_HOME_SCREENS = 3;
/*
 * Wheel events closer together than this are one gesture (a trackpad's
 * momentum tail arrives every frame), and a gesture keeps the owner it
 * started with. A carousel only gets one that starts on it while the
 * canvas is about still: faster than this, it's a pan passing over
 */
const WHEEL_GESTURE_GAP_MS = 150;
const SWIPE_MAX_PAN_SPEED = 0.25; // px/ms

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
    onAway,
  }: {
    /* Return true to keep the loop going while nothing pans */
    frame: (state: PanState) => boolean | void;
    reduced: boolean;
    /* Vertical wheel and pinch move through z instead */
    fly?: boolean;
    /* Once flying stops, settle on a multiple of this */
    snapZ?: number;
    /* Told when it moves far from the start, and when it comes back */
    onAway?: (away: boolean) => void;
  },
): Pan {
  const state: PanState = { x: 0, y: 0, z: 0, mx: 0, my: 0 };
  const queued = { x: 0, y: 0, z: 0 }; // distance still to glide
  const drift = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; // still to drift, and its speed
  const v = { x: 0, y: 0 }; // inertia, px/ms
  /* sx, sy: where it went down, kept while it might still be a swipe (see swipeOwner) */
  const pointers = new Map<
    number,
    { x: number; y: number; sx?: number; sy?: number }
  >();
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

    for (const [axis, speed] of [
      ['x', 'vx'],
      ['y', 'vy'],
      ['z', 'vz'],
    ] as const) {
      if (!drift[axis] && !drift[speed]) continue;
      drift[speed] +=
        (DRIFT_W * DRIFT_W * drift[axis] - 2 * DRIFT_W * drift[speed]) * dt;
      const step = drift[speed] * dt;
      state[axis] += step;
      drift[axis] -= step;
      if (Math.abs(drift[axis]) < 0.05 && Math.abs(drift[speed]) < 0.001)
        drift[axis] = drift[speed] = 0;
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
      drift.x ||
      drift.y ||
      drift.z ||
      v.x ||
      v.y ||
      Math.hypot(state.mx, state.my) > 0.002;
    if (!moving) state.mx = state.my = 0;

    checkAway();

    const busy = frame(state);
    raf = moving || busy ? requestAnimationFrame(tick) : 0;
  };

  let away = false;
  const checkAway = () => {
    if (!onAway) return;
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    const screens = Math.max(Math.abs(state.x) / w, Math.abs(state.y) / h);
    const layers = snapZ ? Math.abs(state.z) / snapZ : 0;
    const next = away
      ? screens > HOME_SCREENS || layers > 1
      : screens > AWAY_SCREENS || layers > AWAY_LAYERS;
    if (next === away) return;
    away = next;
    onAway(away);
  };

  const wake = () => {
    if (raf) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  };

  // A hand (or a jump to a card) takes over from a drift at once
  const stopDrift = () => {
    drift.x = drift.y = drift.z = drift.vx = drift.vy = drift.vz = 0;
  };

  const driftBy = (x: number, y: number, layers = 0) => {
    // Where depth would come to rest, then whole layers on from there
    const z = snapZ
      ? (Math.round((state.z + queued.z + drift.z) / snapZ) + layers) * snapZ -
        state.z -
        queued.z -
        drift.z
      : 0;
    if (reduced) return panBy(x, y, z);
    v.x = v.y = 0;
    drift.x += x;
    drift.y += y;
    drift.z += z;
    wake();
  };

  const panBy = (x: number, y: number, z = 0) => {
    stopDrift();
    v.x = v.y = 0;
    queued.x += x;
    queued.y += y;
    queued.z += z;
    wake();
  };

  const home = () => {
    stopDrift();
    v.x = v.y = 0;
    queued.x = queued.y = 0;
    state.x = state.y = px = py = 0;
    queued.z = snapZ ? -state.z : 0;
    wake();
  };

  const returnHome = () => {
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    const far =
      Math.max(Math.abs(state.x) / w, Math.abs(state.y) / h) >
      DRIFT_HOME_SCREENS;
    if (reduced || far) {
      home();
      // Depth too: a fade has no flight to show
      state.z += queued.z;
      queued.z = 0;
      if (!reduced)
        stage.animate(
          { opacity: [0, 1] },
          { duration: 200, easing: 'ease-out' },
        );
      return;
    }
    stopDrift();
    v.x = v.y = 0;
    queued.x = queued.y = queued.z = 0;
    drift.x = -state.x;
    drift.y = -state.y;
    drift.z = snapZ ? -state.z : 0;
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

  /*
   * Elements marked data-swipe-x (a card's photo carousel) take sideways
   * gestures for themselves: a drag that starts on one and leaves sideways,
   * and a mostly-sideways wheel gesture that starts on one while the canvas
   * is still. Anything else still pans
   */
  const swipeOwner = (target: EventTarget | null) =>
    !!(target as Element | null)?.closest?.('[data-swipe-x]');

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
    pointers.set(
      e.pointerId,
      swipeOwner(e.target)
        ? { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }
        : { x: e.clientX, y: e.clientY },
    );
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
      // Left sideways from a carousel: the carousel's swipe, not a pan
      if (p.sx !== undefined && pointers.size === 1) {
        if (Math.abs(e.clientX - p.sx) > Math.abs(e.clientY - p.sy!)) {
          pointers.delete(e.pointerId);
          travelled = 0;
          return;
        }
        delete p.sx;
      }
      dragging = true;
      stopDrift();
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

  /* Who the current wheel gesture belongs to: see WHEEL_GESTURE_GAP_MS */
  let wheelAt = -Infinity;
  let wheelToSwipe = false;

  const onWheel = (e: WheelEvent) => {
    if (blocked(e.target)) return;
    if (e.ctrlKey && !fly) return; // leave browser zoom alone
    if (e.timeStamp - wheelAt > WHEEL_GESTURE_GAP_MS)
      wheelToSwipe =
        swipeOwner(e.target) &&
        Math.hypot(state.mx, state.my) < SWIPE_MAX_PAN_SPEED;
    wheelAt = e.timeStamp;
    // A gesture that started on a carousel, sideways: its own native scroll.
    // A pan that slides one under the pointer keeps panning
    if (
      wheelToSwipe &&
      swipeOwner(e.target) &&
      Math.abs(e.deltaX) > Math.abs(e.deltaY)
    )
      return;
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
    // defaultPrevented: something inside took the key (a card's carousel)
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      blocked(e.target)
    )
      return;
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
    returnHome,
    panBy,
    driftBy,
    destroy() {
      cancelAnimationFrame(raf);
      // A new view starts at home: whatever showed "away" can stand down
      if (away) onAway?.(false);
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
