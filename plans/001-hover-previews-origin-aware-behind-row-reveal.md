# 001 — Origin-aware top-placed 3D arc reveal using Motion's native arc() for HoverPreviews

- **Commit:** `05d2685`
- **Severity:** HIGH
- **Category:** Physicality & origin (also addresses Easing & duration, Cohesion, and compositing stability)
- **Estimated scope:** 1 file (`components/hover-previews.tsx`), ~100 lines

## Problem

1. The previous version faked a curved path by decoupling `x` and `y` easing curves instead of using Motion's native `arc()` path helper (`import { arc } from 'motion/react'`, verified available in installed `motion@12.43.0`, documented at `https://motion.dev/docs/arc`). Native `arc({ strength, peak, direction, rotate })` bends the actual `(x, y)` path along a true parametric arc, adds tangent-following `pathRotation` that clears cleanly on interrupt/complete, and handles mid-flight interruption using live `(x, y)` continuity.
2. On rapid hover-in/hover-out, `{armed && !active && (...)}` tore down and remounted 7 eager `<Image>` nodes on every `active` toggle while the `fixed z-50` 3D layer mounted/unmounted without stacking isolation (`isolate`). Keeping the preloader mounted once (`{armed && ...}`) and adding `isolate` on the outer `fixed` wrapper avoids DOM churn and isolates the 3D stacking context from sibling project rows.

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `components/hover-previews.tsx` | 4–14 | `motion/react` and `react` imports (add `arc` and `useMemo`) |
| `components/hover-previews.tsx` | 24–33 | Old decoupled `EASE_ARC_*` constants |
| `components/hover-previews.tsx` | 160–332 | `enterArc`/`exitArc` memoized paths, `isolate` outer wrapper, inner `motion.div` with `transition.path` |
| `components/hover-previews.tsx` | 333–344 | `{armed && !active && ...}` preloader toggling on every enter/leave |

## Target

Use `arc()` from `'motion/react'` with memoized `enterArc` and `exitArc` paths whose `direction` (`'cw'` vs `'ccw'`) flips cleanly across all 4 `(hDir, vDir)` quadrants so both enter and exit trace the exact same outward-bulging curve around the row edge, paired with `transformPerspective: 750`, `z`, `rotateX`, and `rotateY` for the 3D behind-the-row swing:

```tsx
// Imports at top of components/hover-previews.tsx
import {
  AnimatePresence,
  arc,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
```

```tsx
// Constants at top of components/hover-previews.tsx
const PERSPECTIVE = 750;
const EASE_OUT_EXPO = [0.19, 1, 0.22, 1] as const; // --ease-out-expo
const EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const; // --ease-out-quint
const ENTER_DURATION = 0.44;
const EXIT_DURATION = 0.28;
const ENTER_DELAY = 0.05; // Long enough that sweeping across the list doesn't flash
const REDUCED_DURATION = 0.15;
const ARC_STRENGTH = 0.85;
const ARC_PEAK = 0.45;
const ARC_ROTATE = 0.45;
```

```tsx
// Before return inside HoverPreviews:
const vDir = placement === 'top' ? 1 : -1;
const hDir = arcX;
// Verified across all 4 (hDir, vDir) quadrants so enter and exit retrace the
// same outward-bulging screen-space curve away from the row center.
const enterArcDirection = hDir * vDir > 0 ? 'cw' : 'ccw';
const exitArcDirection = hDir * vDir > 0 ? 'ccw' : 'cw';
const enterArc = useMemo(
  () =>
    arc({
      strength: ARC_STRENGTH,
      peak: ARC_PEAK,
      direction: enterArcDirection,
      rotate: ARC_ROTATE,
    }),
  [enterArcDirection],
);
const exitArc = useMemo(
  () =>
    arc({
      strength: ARC_STRENGTH,
      peak: ARC_PEAK,
      direction: exitArcDirection,
      rotate: ARC_ROTATE,
    }),
  [exitArcDirection],
);
```

```tsx
// Inside AnimatePresence:
        {active && (
          <motion.div
            aria-hidden
            className="pointer-events-none fixed top-0 left-0 z-50 isolate"
            style={{
              x,
              y,
              rotate: reducedMotion ? 0 : rotate,
              originY: placement === 'top' ? 1 : 0,
            }}
          >
            <motion.div
              className="relative h-45 w-72 overflow-hidden rounded-xl bg-card ring-6 ring-card shadow-lg"
              style={
                reducedMotion
                  ? undefined
                  : {
                      transformPerspective: PERSPECTIVE,
                      originX: anchorX,
                      originY: placement === 'top' ? 1 : 0,
                    }
              }
              initial={
                reducedMotion
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      scale: 0.78,
                      x: -64 * hDir,
                      y: 104 * vDir,
                      z: -180,
                      rotateX: 54 * vDir,
                      rotateY: -24 * hDir,
                      rotateZ: -8 * hDir * vDir,
                    }
              }
              animate={
                reducedMotion
                  ? {
                      opacity: 1,
                      transition: {
                        duration: REDUCED_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: ENTER_DELAY,
                      },
                    }
                  : {
                      opacity: 1,
                      scale: 1,
                      x: 0,
                      y: 0,
                      z: 0,
                      rotateX: 0,
                      rotateY: 0,
                      rotateZ: 0,
                      transition: {
                        duration: ENTER_DURATION,
                        ease: EASE_OUT_EXPO,
                        delay: ENTER_DELAY,
                        path: enterArc,
                        opacity: {
                          duration: 0.18,
                          ease: EASE_OUT_QUINT,
                          delay: ENTER_DELAY,
                        },
                      },
                    }
              }
              exit={
                reducedMotion
                  ? {
                      opacity: 0,
                      transition: {
                        duration: REDUCED_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: 0,
                      },
                    }
                  : {
                      opacity: 0,
                      scale: 0.8,
                      x: -56 * hDir,
                      y: 92 * vDir,
                      z: -160,
                      rotateX: 48 * vDir,
                      rotateY: -22 * hDir,
                      rotateZ: -7 * hDir * vDir,
                      transition: {
                        duration: EXIT_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: 0,
                        path: exitArc,
                        opacity: {
                          duration: 0.18,
                          ease: EASE_OUT_QUINT,
                          delay: 0.08,
                        },
                      },
                    }
              }
            >
              <PreviewImages images={images} active={active} />
            </motion.div>
          </motion.div>
        )}
```

```tsx
// Preloader: keep mounted once armed instead of thrashing 7 <img> nodes on every active toggle
      {armed && (
        <div
          aria-hidden
          className="pointer-events-none fixed size-0 overflow-hidden"
        >
          <div className="relative h-45 w-72">
            <PreviewImages images={images} active={null} />
          </div>
        </div>
      )}
```

**Why these values:**
- `arc({ strength: 0.85, peak: 0.45, direction, rotate: 0.45 })`: drives a true curved `(x, y)` arc with a generous outward bow (`~79px` lateral apex from `(-64, 104)` → `(0, 0)`), front-loaded apex (`peak: 0.45`), and native tangent-following rotation (`rotate: 0.45`) that automatically clears on complete/cancel.
- `enterArcDirection = hDir * vDir > 0 ? 'cw' : 'ccw'` and `exitArcDirection` inverted: verified numerically across all 4 quadrants so enter and exit retrace the same outward screen-space curve away from the row center.
- `ENTER_DURATION = 0.44` with `--ease-out-expo` (`[0.19, 1, 0.22, 1]`) and `EXIT_DURATION = 0.28` with `--ease-out-quint` (`[0.23, 1, 0.32, 1]`, `delay: 0`): unified timing across all 3D axes (`x`/`y` arc, `z`, `rotateX`, `rotateY`, `rotateZ`, `scale`) with early enter opacity (`0.18s`) and `0.08s`-delayed exit opacity (`0.18s`) so the 3D arc reads at full clarity.
- `isolate` on the outer `fixed` wrapper + `{armed && ...}` preloader: avoids 7-image DOM mount/unmount churn on rapid hover-in/hover-out and keeps the 3D preview stacking context isolated from sibling rows.

## Out of scope

- Preserve all Plan `002`, `003`, and `006` behavior (`isMountedRef` + `onExitComplete`, `shadow-lg`, `fineHoverQueryRef`, `armedRef`, directional `PreviewImages`, `reducedMotion`).
- Do not touch `app/(home)/projects.tsx`, `components/es-time.tsx`, or `components/ui/hover-blob.tsx`.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Hovering the left half of a row swings the preview outward to the left along Motion's `arc()` curve (`cw`) and up above the cursor with 3D pitch (`rotateX: 54 → 0`, `z: -180 → 0`).
- [ ] Hovering the right half mirrors the arc (`ccw`, bulging outward to the right).
- [ ] Leaving the list retraces the same outward curve back down behind the row (`exitArcDirection`, `delay: 0`).
- [ ] Hovering near the top viewport edge flips below the cursor and mirrors all arc directions and pendulum tilt cleanly.
- [ ] Rapidly hovering in and out keeps the preloader mounted once (`{armed && ...}`) with no 7-image mount/unmount churn.
- [ ] With `prefers-reduced-motion: reduce`, `arc()` and 3D transforms do not run; opacity fades over `150ms`.
