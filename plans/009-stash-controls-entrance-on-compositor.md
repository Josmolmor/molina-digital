# 009 — Move the stash bars' entrance from Motion to CSS so it survives page-load work

- **Status**: DONE
- **Commit**: `54c3b55` (plus uncommitted work: `app/stash/canvas/controls.tsx` is new and not yet committed; code below is quoted verbatim from the working tree)
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 2 files (`app/stash/canvas/controls.tsx`, `app/globals.css`), ~40 lines

## Problem

The sentence bar, the phone summary row and the bottom icon bar animate in on first load with Motion's `y` + `filter` shorthands:

```tsx
/* app/stash/canvas/controls.tsx:250-255 — current */
const enter = (from: -1 | 1, delay: number) =>
  ({
    initial: { opacity: 0, y: 10 * from, filter: 'blur(4px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 0.3, ease: EASE, delay },
  }) as const;
```

Used at `controls.tsx:414-415` (`<motion.p {...enter(-1, 0.05)}`), `:496-497` (`<motion.div {...enter(-1, 0.05)}`) and `:563` (`<motion.div {...enter(1, 0.1)} className={cn(BOTTOM, SURFACE)}>`).

The installed `motion` is 12.43.0. Before 14.2, the `x`/`y`/`scale` shorthands are not hardware-accelerated: they're computed on the main thread every frame. This entrance plays exactly while the canvas is building its cards on the main thread (a 143ms long task was measured at ~220 items), so the slide can freeze partway and jump. Predetermined, one-off motion like this belongs in CSS, which runs on the compositor.

## Target

The same motion, in CSS, with identical values:

- opacity 0 → 1
- `translateY(-10px)` → 0 for the top bars, `translateY(10px)` → 0 for the bottom bar
- `blur(4px)` → `blur(0)`
- 300ms, `cubic-bezier(0.23, 1, 0.32, 1)`, `both` fill
- delays: top bars 50ms, bottom bar 100ms
- reduced motion: opacity only, same duration and delay (matches today's `MotionConfig reducedMotion="user"`, which keeps opacity and drops movement)

```css
/* target — app/globals.css, appended after the existing `.popover` block */
/*
 * The stash's control bars arrive like the way home beside them: a short
 * slide from their own edge, a fade, a blur clearing. CSS, not Motion: it
 * plays while the canvas builds on the main thread, and a compositor
 * animation doesn't stall there. Reading order: top at 50ms, bottom at 100ms.
 */
.stash-bar-top,
.stash-bar-bottom {
  /* Longhands: the CSS compiler rewrites a name-less shorthand to none */
  animation-duration: 300ms;
  animation-timing-function: cubic-bezier(0.23, 1, 0.32, 1);
  animation-fill-mode: both;
}
.stash-bar-top {
  animation-name: stash-bar-from-top;
  animation-delay: 50ms;
}
.stash-bar-bottom {
  animation-name: stash-bar-from-bottom;
  animation-delay: 100ms;
}
@keyframes stash-bar-from-top {
  from {
    opacity: 0;
    translate: 0 -10px;
    filter: blur(4px);
  }
}
@keyframes stash-bar-from-bottom {
  from {
    opacity: 0;
    translate: 0 10px;
    filter: blur(4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .stash-bar-top,
  .stash-bar-bottom {
    animation-name: stash-bar-fade;
  }
}
@keyframes stash-bar-fade {
  from {
    opacity: 0;
  }
}
```

Note on `translate`: the bottom bar is centred with Tailwind's `-translate-x-1/2`, which in Tailwind v4 sets the CSS `translate` property. Animating `translate: 0 10px` would overwrite that centring during the animation. So the bottom bar must animate through an **inner wrapper**, not the centred element (see Step 4). The top bars aren't translate-centred, but use the same wrapper approach for consistency only if Step 3's check fails.

## Repo conventions to follow

- Stash CSS animations live in `app/globals.css` next to related blocks, with a comment explaining why. Exemplar: the `.popover` / `.popover-panel` block (search for `Popovers (components/ui/popover.tsx)`), which also handles reduced motion with an opacity-only keyframe.
- Easing is written out as `cubic-bezier(0.23, 1, 0.32, 1)` (plan 011 may later replace it with a token; don't add the token here).

## Steps

1. Append the target CSS above to `app/globals.css`, after the `.popover` reduced-motion block (search for `@keyframes popover-fade-in`; insert after its closing brace).
2. In `app/stash/canvas/controls.tsx`, delete the `enter` helper (lines 244-255: its comment block and the `const enter = ...` declaration).
3. Sentence bar (`controls.tsx:414-420`): change `<motion.p {...enter(-1, 0.05)} className={cn(SURFACE, ...)}>` to a plain `<p className={cn(SURFACE, 'stash-bar-top', ...)}>`, keeping every existing class, and change the closing `</motion.p>` to `</p>`. Check: this `<p>` has no translate-based centring, so animating `translate` on it is safe.
4. Bottom bar (`controls.tsx:563` and its closing `</motion.div>` at `:618`): change the outer element to a plain `<div className={cn(BOTTOM, SURFACE)}>` (it keeps `-translate-x-1/2` centring), and wrap its existing children in a new `<div className="stash-bar-bottom flex items-center">`. Move the `SURFACE` and `rounded-full p-1` look onto that inner wrapper, so the whole pill animates, and keep `BOTTOM`'s positioning (`fixed …left-1/2 -translate-x-1/2`) on the outer element. Resulting shape:
   ```tsx
   <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2">
     <div
       className={cn(
         SURFACE,
         'stash-bar-bottom flex items-center rounded-full p-1',
       )}
     >
       {/* existing children unchanged */}
     </div>
   </div>
   ```
   Update or replace the `BOTTOM` constant accordingly (it's only used here).
5. Phone row (`controls.tsx:496-498`): change `<motion.div {...enter(-1, 0.05)} className="pointer-events-none fixed top-0 right-0 z-30 flex ...">` to a plain `<div>` with the same classes plus `stash-bar-top`. Change `</motion.div>` at `:561` to `</div>`. It's positioned with `right-0`, not translate, so this is safe.
6. Remove `motion` from the `motion/react` import only if nothing else in the file still uses `motion.`; it still does (shuffle-again, reset, view tint), so keep the import as is.

## Boundaries

- Do NOT change the AnimatePresence-based reset and shuffle-again animations, or the view tint `layoutId`.
- Do NOT change durations, delays, distances or blur values. Keep 300ms, 50/100ms, 10px, 4px.
- Do NOT touch `app/stash/back-link.tsx` (the Home link keeps its own Motion entrance).
- If any excerpt doesn't match, STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` and `npx eslint app/stash` pass, and `next build` succeeds.
- **Feel check** (dev server, `/stash`, hard reload):
  - DevTools → Animations panel, playback 10%: the sentence slides down 10px while fading and un-blurring, starting at 50ms; the bottom bar slides up 10px, starting at 100ms; Home's entrance is unchanged.
  - The bottom bar stays horizontally centred for the whole animation (no jump sideways at the start or end).
  - Performance panel, record a reload: the bar animations appear as compositor animations (not as main-thread work), and they keep moving during the canvas's long task.
  - Phone width (390px): the summary pill slides down from above and stays right-aligned.
  - `prefers-reduced-motion: reduce` (Rendering panel): all bars fade in with no movement or blur.
- **Done when**: none of the three bars uses Motion for its entrance, the motion matches the values above, and the bottom bar stays centred throughout.
