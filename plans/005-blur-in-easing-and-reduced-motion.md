# 005 — Give BlurIn an explicit ease-out curve and opacity-only reduced-motion fallback

- **Commit:** `05d2685`
- **Severity:** LOW
- **Category:** Easing & duration (also addresses Accessibility)
- **Estimated scope:** 1 file (`components/es-time.tsx`), ~22 lines (shared by 3 consumer files)

## Problem

`BlurIn` (`components/es-time.tsx:14–40`), rendered inside `app/(home)/projects.tsx:88` when a repo's GitHub last-commit date streams in, uses `const timeTransition = { duration: 0.3 } as const;` with no explicit `ease`. Leaving `ease` unspecified lets Motion fall back to its built-in default easing curve rather than a strong `ease-out` cubic-bezier for an entering element (`AUDIT.md` Category 2).

In addition, `BlurIn` applies `REDUCED_MOTION_VISIBLE = 'motion-reduce:!opacity-100 motion-reduce:!blur-none motion-reduce:!scale-100'`, which snaps the element visible with zero transition under `prefers-reduced-motion: reduce` instead of keeping a gentle opacity-only fade without blur (`AUDIT.md` Category 6: "Reduced motion means gentler, not zero").

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `components/es-time.tsx` | 3 | `motion` import (needs `useReducedMotion`) |
| `components/es-time.tsx` | 14–20 | `REDUCED_MOTION_VISIBLE`, `textHidden`, `textVisible`, `timeTransition` |
| `components/es-time.tsx` | 23–40 | `BlurIn` component |

### Consumers verified (all are entering reveals)

| Consumer file | Lines | Usage & curve check |
| --- | --- | --- |
| `app/(home)/projects.tsx` | 88 | `RepoUpdated` streams in via `<Suspense>` → entering (`ease-out` is right) |
| `app/(home)/footer.tsx` | 17 | Footer copyright enters on mount → entering (`ease-out` is right) |
| `components/es-weather.tsx` | 66, 81 | `EsWeatherFallback` and `EsWeather` stream in via `<Suspense>` → entering (`ease-out` is right) |
| `components/es-time.tsx` | 63, 119, 149 | `EsFlag`, clock text, and status dot share `timeTransition` on mount → entering (`ease-out` is right) |

### Current code

```tsx
// components/es-time.tsx:3
import { motion } from 'motion/react';
```

```tsx
// components/es-time.tsx:14-40
const REDUCED_MOTION_VISIBLE =
  'motion-reduce:!opacity-100 motion-reduce:!blur-none motion-reduce:!scale-100';
const timeHidden = { opacity: 0, filter: 'blur(4px)', scale: 0.95 };
const timeVisible = { opacity: 1, filter: 'blur(0px)', scale: 1 };
const textHidden = { opacity: 0, filter: 'blur(4px)' };
const textVisible = { opacity: 1, filter: 'blur(0px)' };
const timeTransition = { duration: 0.3 } as const;

// Same blur-in reveal as the clock, for anything that should appear alongside it
export function BlurIn({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.span
      initial={textHidden}
      animate={textVisible}
      transition={timeTransition}
      className={cn(REDUCED_MOTION_VISIBLE, className)}
    >
      {children}
    </motion.span>
  );
}
```

## Target

Give `timeTransition` the repo's standard `--ease-out-quint` curve (`[0.23, 1, 0.32, 1]`), and branch `BlurIn` on `useReducedMotion()` so reduced motion runs a gentle `150ms` opacity-only fade with no blur:

```tsx
// components/es-time.tsx:3
import { motion, useReducedMotion } from 'motion/react';
```

```tsx
// components/es-time.tsx:16-46
const EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const;
const timeHidden = { opacity: 0, filter: 'blur(4px)', scale: 0.95 };
const timeVisible = { opacity: 1, filter: 'blur(0px)', scale: 1 };
const textHidden = { opacity: 0, filter: 'blur(4px)' };
const textVisible = { opacity: 1, filter: 'blur(0px)' };
const reducedHidden = { opacity: 0 };
const reducedVisible = { opacity: 1 };
const timeTransition = { duration: 0.3, ease: EASE_OUT_QUINT } as const;
const reducedTransition = { duration: 0.15, ease: EASE_OUT_QUINT } as const;

// Same blur-in reveal as the clock, for anything that should appear alongside it
export function BlurIn({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <motion.span
      initial={reducedMotion ? reducedHidden : textHidden}
      animate={reducedMotion ? reducedVisible : textVisible}
      transition={reducedMotion ? reducedTransition : timeTransition}
      className={className}
    >
      {children}
    </motion.span>
  );
}
```

**Why these values:**
- `[0.23, 1, 0.32, 1]` (`--ease-out-quint`, `app/globals.css:86, 959`): matches `--animate-stash-in: stash-in 0.3s cubic-bezier(0.23, 1, 0.32, 1)` (the exact same `0.3s` blur-in reveal pattern in `app/globals.css:943–959`).
- `duration: 0.15` opacity-only under `reducedMotion`: matches `--animate-stash-fade: stash-fade 0.15s cubic-bezier(0.23, 1, 0.32, 1)` (`app/globals.css:960`) so streamed-in metadata fades softly instead of popping abruptly.

## Conventions to follow

- `app/globals.css:943–960` (`stash-in` / `stash-fade`) is the repo exemplar for pairing a `300ms` blur-in (`cubic-bezier(0.23, 1, 0.32, 1)`) with a `150ms` opacity-only reduced-motion fallback.
- `components/hover-previews.tsx:50` and `components/ui/hover-blob.tsx:136` show the repo's `useReducedMotion()` usage pattern.

## Steps

1. Import `useReducedMotion` from `'motion/react'` in `components/es-time.tsx`.
2. Add `EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const`, `reducedHidden`, `reducedVisible`, and `reducedTransition`.
3. Update `timeTransition` to `{ duration: 0.3, ease: EASE_OUT_QUINT } as const`.
4. Update `BlurIn` to read `useReducedMotion()` and swap `initial`, `animate`, and `transition` to the opacity-only variants under reduced motion, removing `REDUCED_MOTION_VISIBLE` from `BlurIn`'s `className` (keep `REDUCED_MOTION_VISIBLE` defined for `EsFlag` and `EsTime` below so they stay untouched).

## Out of scope

- Do not alter `EsFlag`'s hover/tap spring or `EsTime`'s interval/status dot markup.
- Do not modify `app/(home)/projects.tsx`, `app/(home)/footer.tsx`, or `components/es-weather.tsx`.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Reload the home page and observe the "Last updated on" dates on KADO and Skills in `app/(home)/projects.tsx`, plus the footer weather/copyright: all blur in smoothly with a steep start and gentle settle.
- [ ] With `prefers-reduced-motion: reduce` emulated in DevTools, reload the home page: `BlurIn` fades `opacity` over `150ms` with no `blur(4px)` filter.

**Feel**
- [ ] Throttle network slightly in DevTools so `<Suspense>` streams `RepoUpdated` in noticeably after initial paint: confirm the date badge settles cleanly without feeling sluggish at the start.

## Notes

`useReducedMotion()` returns `null` during SSR before hydrating on the client; because `RepoUpdated` and `EsWeather` stream in via `<Suspense>`, verify during testing that there is no hydration warning or flash when reduced motion is enabled in DevTools.
