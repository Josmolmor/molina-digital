# 002 — Preserve smooth spring retargeting on rapid HoverPreviews re-entry

- **Commit:** `05d2685`
- **Severity:** MEDIUM
- **Category:** Interruptibility & springs
- **Estimated scope:** 1 file (`components/hover-previews.tsx`), ~15 lines

## Problem

In `components/hover-previews.tsx:108–112`, pointer tracking calls `x.jump(left); y.jump(top)` whenever `activeRef.current === null`. Because `activeRef.current` becomes `null` immediately on `onPointerLeave` (or scroll) while `<AnimatePresence>` is still playing the exit transition, re-entering a project row during the `160ms` exit window teleports the still-visible preview card to the new cursor position mid-flight instead of smoothly retargeting its follow springs (`AUDIT.md` Category 4: transitions and springs should retarget from their current value mid-flight).

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `components/hover-previews.tsx` | 49 | `activeRef` used to infer whether the preview is mounted |
| `components/hover-previews.tsx` | 67–70 | `show(src)` helper |
| `components/hover-previews.tsx` | 108–114 | `x.jump`/`y.jump` guard using `activeRef.current === null` |
| `components/hover-previews.tsx` | 126 | `<AnimatePresence>` without `onExitComplete` |

### Current code

```tsx
// components/hover-previews.tsx:47-50
  const [active, setActive] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const activeRef = useRef<string | null>(null);
  const reducedMotion = useReducedMotion();
```

```tsx
// components/hover-previews.tsx:67-70
  function show(src: string | null) {
    activeRef.current = src;
    setActive(src);
  }
```

```tsx
// components/hover-previews.tsx:108-116
    if (activeRef.current === null || reducedMotion) {
      /* Appear where the cursor is, rather than flying in from the last spot. */
      x.jump(left);
      y.jump(top);
    }
    targetX.set(left);
    targetY.set(top);

    if (src !== activeRef.current) show(src);
```

```tsx
// components/hover-previews.tsx:126
      <AnimatePresence>
```

## Target

Track whether the preview DOM node is actually still mounted (including while exiting) using a ref cleared in `<AnimatePresence onExitComplete>`, so `x.jump`/`y.jump` only run when opening from a fully unmounted state:

```tsx
// Beside activeRef:
const isMountedRef = useRef(false);
```

```tsx
// Inside track(event), replacing the jump check:
if (!isMountedRef.current || reducedMotion) {
  /* Appear where the cursor is, rather than flying in from the last spot. */
  x.jump(left);
  y.jump(top);
}
targetX.set(left);
targetY.set(top);

if (src !== activeRef.current) {
  if (src !== null) isMountedRef.current = true;
  show(src);
}
```

```tsx
// On AnimatePresence:
<AnimatePresence
  onExitComplete={() => {
    isMountedRef.current = false;
  }}
>
```

**Why these values:**
- Using `isMountedRef` synced with `onExitComplete` distinguishes "fully closed" (where jumping stops the card from flying across the screen from a stale location) from "mid-exit" (where the springs should smoothly retarget from their live coordinates).
- Keeping `reducedMotion` in the jump guard preserves immediate positioning with no follow-spring travel when reduced motion is enabled.

## Conventions to follow

- `components/ui/hover-blob.tsx:416–422` is the repo exemplar for using `<AnimatePresence onExitComplete={...}>` to reset mounted/exiting lifecycle state cleanly after exit finishes.

## Steps

1. Add `const isMountedRef = useRef(false);` alongside `activeRef` in `components/hover-previews.tsx`.
2. In `track()`, change `if (activeRef.current === null || reducedMotion)` to `if (!isMountedRef.current || reducedMotion)`.
3. In `track()`, set `isMountedRef.current = true` whenever `src !== null` before calling `show(src)`.
4. Add `onExitComplete={() => { isMountedRef.current = false; }}` to `<AnimatePresence>`.

## Out of scope

- Do not alter the enter/exit curves, clip-path, or origin logic (Plan `001`).
- Do not change the `x`/`y` follow spring stiffness/damping/mass.
- Do not touch any file outside `components/hover-previews.tsx`.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Hover row 1, leave the list briefly, and re-enter row 4 within ~100ms (before the exit finishes): the preview smoothly glides/retargets from where it was exiting instead of snapping/teleporting.
- [ ] Hover row 1, leave the list, wait >300ms until the preview has fully unmounted, then hover row 7: the preview appears directly beside row 7 without flying down from row 1.
- [ ] With `prefers-reduced-motion: reduce` enabled, the preview still positions directly beside the cursor with no spring glide.

**Feel**
- [ ] Sweep in, out, and back in rapidly across the edges of the Playground list and scrub a recording frame by frame to confirm zero position teleports during mid-exit re-entry.

## Notes

Plan `001` should be applied before or alongside this plan so the zero-delay `160ms` exit makes rapid re-entry behavior easy to verify.
