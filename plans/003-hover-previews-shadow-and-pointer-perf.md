# 003 — Remove per-frame filter shadow and matchMedia allocation in HoverPreviews

- **Commit:** `05d2685`
- **Severity:** MEDIUM
- **Category:** Performance
- **Estimated scope:** 1 file (`components/hover-previews.tsx`), ~20 lines

## Problem

`components/hover-previews.tsx` has three avoidable per-frame costs during 60–120Hz pointer tracking (`AUDIT.md` Category 5):
1. Line 138 applies `drop-shadow-lg` (`filter: drop-shadow(...)`) to an opaque rounded rectangle (`bg-card rounded-xl overflow-hidden`). CSS `filter: drop-shadow` requires offscreen alpha-channel rasterization on every transformed frame, whereas `shadow-lg` (`box-shadow`) produces the same rectangular shadow without filter overhead.
2. Line 138 applies `will-change-transform` unconditionally rather than only for an observed 1px CPU/GPU handoff shift (`AUDIT.md` Category 5: "`will-change` is a fix for observed jank, not a default. Don't sprinkle it.").
3. Line 85 calls `window.matchMedia(FINE_HOVER_QUERY).matches` on every single `pointermove` event (allocating a new `MediaQueryList` at pointer refresh rate), and line 89 calls `setArmed(true)` unconditionally on every `pointermove`.

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `components/hover-previews.tsx` | 48–49 | `armed` state without a guard ref |
| `components/hover-previews.tsx` | 82–90 | `track()` calling `window.matchMedia` and `setArmed(true)` on every `pointermove` |
| `components/hover-previews.tsx` | 138 | Inner card classes containing `drop-shadow-lg` and `will-change-transform` |

### Current code

```tsx
// components/hover-previews.tsx:47-50
  const [active, setActive] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const activeRef = useRef<string | null>(null);
  const reducedMotion = useReducedMotion();
```

```tsx
// components/hover-previews.tsx:82-90
  function track(event: React.PointerEvent<HTMLDivElement>) {
    if (
      event.pointerType !== 'mouse' ||
      !window.matchMedia(FINE_HOVER_QUERY).matches
    ) {
      return;
    }
    setArmed(true);
```

```tsx
// components/hover-previews.tsx:137-138
            <motion.div
              className="relative h-45 w-72 overflow-hidden rounded-xl bg-card ring-6 ring-card drop-shadow-lg will-change-transform"
```

## Target

Cache the `MediaQueryList` in a ref (lazily initialized once on the client), guard `setArmed(true)` behind a ref, swap `drop-shadow-lg` for `shadow-lg`, and remove speculative `will-change-transform`:

```tsx
// Beside activeRef:
const armedRef = useRef(false);
const fineHoverQueryRef = useRef<MediaQueryList | null>(null);
```

```tsx
// Inside track(event):
  function track(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    fineHoverQueryRef.current ??= window.matchMedia(FINE_HOVER_QUERY);
    if (!fineHoverQueryRef.current.matches) return;

    if (!armedRef.current) {
      armedRef.current = true;
      setArmed(true);
    }
```

```tsx
// On the inner motion.div:
<motion.div
  className="relative h-45 w-72 overflow-hidden rounded-xl bg-card ring-6 ring-card shadow-lg"
```

**Why these values:**
- `shadow-lg` maps directly to `--shadow-lg` in `app/globals.css:61–62, 157–158`, matching the site's light/dark elevation tokens (`components/ui/hover-blob.tsx:463` already uses `shadow-lg` on its floating pill!).
- Lazily caching `MediaQueryList` via `??=` reads the live `.matches` boolean on every check (so dynamic pointer/display changes still reflect immediately) without allocating a `MediaQueryList` object 60–120 times per second.
- Guarding `setArmed(true)` with `armedRef` avoids invoking React's state setter on every mouse pixel movement.

## Conventions to follow

- Elevation tokens `--shadow-lg` live in `app/globals.css:61–62` (light) and `157–158` (dark).
- `components/ui/hover-blob.tsx:463` uses `shadow-lg` for floating hover surfaces.

## Steps

1. Add `armedRef` and `fineHoverQueryRef` refs in `HoverPreviews`.
2. Update the pointer check and `setArmed(true)` call at the top of `track()` to use `fineHoverQueryRef` and `armedRef`.
3. On the inner `motion.div`, replace `drop-shadow-lg will-change-transform` with `shadow-lg`.

## Out of scope

- Do not touch `components/ui/hover-blob.tsx` or `app/(home)/intro.tsx`'s `osborn.webp` image.
- Do not change the reveal animation curve, `clipPath`, or `PreviewImages` in this plan.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Hovering with a mouse still opens the preview and preloads images on first hover (`armed` becomes `true` once).
- [ ] Emulating a touch device in DevTools (`pointer: coarse`, `hover: none`) keeps the preview closed on tap/pointer events.
- [ ] Confirm in DevTools Rendering → "Paint flashing" that moving the cursor across rows does not trigger full-layer filter repaint regressions.

**Feel**
- [ ] Compare light and dark mode shadow depth visually against `--shadow-lg`; confirm there is no 1px jump at the start or end of the reveal (if a 1px shift IS observed in Safari/Chrome on the inner card, re-add `will-change-transform` only to the element that shifts).

## Notes

`shadow-lg` in `app/globals.css:61–62` is intentionally softer than Tailwind's default `drop-shadow-lg` (`0 10px 8px rgb(0 0 0 / 0.04), 0 4px 3px rgb(0 0 0 / 0.1)`). If the preview card needs stronger separation from the page background during visual feel-check, step up to `shadow-xl` (`app/globals.css:63–64, 159–160`) rather than reverting to `drop-shadow-lg`.
