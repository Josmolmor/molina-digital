# 006 — Directional row-to-row preview swap with subtle blur bridge

- **Commit:** `05d2685`
- **Severity:** LOW (audit finding #6 + Category 8 missed opportunity)
- **Category:** Cohesion, hierarchy & spatial consistency (also addresses Easing & duration and Accessibility)
- **Estimated scope:** 1 file (`components/hover-previews.tsx`), ~28 lines

## Problem

`PreviewImages` (`components/hover-previews.tsx:177–196`) swaps between project screenshots using `transition-opacity duration-150 ease-out motion-reduce:transition-none`:
1. Uses built-in `ease-out` rather than the repo's `--ease-out-quint` curve (`AUDIT.md` Category 2).
2. Uses `motion-reduce:transition-none`, snapping images abruptly instead of keeping a gentle opacity crossfade under `prefers-reduced-motion: reduce` (`AUDIT.md` Category 6).
3. Crossfades two completely different project screenshots statically in place with no spatial cue linking the swap to moving up or down the vertical project list (`AUDIT.md` Category 7: a small `8px` directional shift + `~2px` blur bridges distinct states so the preview reads as one continuous surface).

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `components/hover-previews.tsx` | 176–196 | `PreviewImages` stacked `<Image>` crossfade |

### Current code

```tsx
// components/hover-previews.tsx:176-196
/* Every image stacked in one frame; the active one fades in over the rest. */
function PreviewImages({
  images,
  active,
}: {
  images: string[];
  active: string | null;
}) {
  return images.map((src) => (
    <Image
      key={src}
      src={src}
      alt=""
      fill
      sizes="288px"
      loading="eager"
      draggable={false}
      className="object-cover object-top transition-opacity duration-150 ease-out motion-reduce:transition-none"
      style={{ opacity: src === active ? 1 : 0 }}
    />
  ));
}
```

## Target

Position each stacked image relative to `activeIndex = active ? images.indexOf(active) : -1` using pure CSS transitions (100% interruptible mid-flight, zero extra React state or JS animation overhead, and all images stay mounted and decoded):
- Rows **above** the active row (`index < activeIndex`) rest at `-translate-y-2` (`-8px`), `opacity-0`, `blur-[2px]`.
- The **active** row (`index === activeIndex`) rests at `translate-y-0`, `opacity-100`, `blur-none`.
- Rows **below** the active row (`index > activeIndex`) rest at `translate-y-2` (`+8px`), `opacity-0`, `blur-[2px]`.

Moving down the list naturally glides the previous screenshot up by `8px` while the next glides up from `+8px` into place (and moving up reverses direction automatically). On initial card open (`active` already set on mount), the active image starts at `translate-y-0 opacity-100 blur-none` with zero double-entrance (`AUDIT.md` Category 7: "One entrance per container"). Under `prefers-reduced-motion: reduce`, `translate` stays `0` and `blur` stays `none` while `opacity` still transitions smoothly over `150ms`.

```tsx
// components/hover-previews.tsx:176-205
/* Every image stacked in one frame; moving up or down the list glides the
 * incoming shot 8px along the travel direction with a light blur bridge. */
function PreviewImages({
  images,
  active,
}: {
  images: string[];
  active: string | null;
}) {
  const activeIndex = active ? images.indexOf(active) : -1;

  return images.map((src, index) => {
    const isActive = index === activeIndex;
    const offsetClass =
      activeIndex === -1 || isActive
        ? 'translate-y-0'
        : index < activeIndex
          ? 'motion-safe:-translate-y-2'
          : 'motion-safe:translate-y-2';

    return (
      <Image
        key={src}
        src={src}
        alt=""
        fill
        sizes="288px"
        loading="eager"
        draggable={false}
        className={`object-cover object-top transition-[opacity,translate,filter] duration-[180ms] ease-(--ease-out-quint) motion-reduce:transition-[opacity] motion-reduce:duration-150 ${offsetClass} ${
          isActive
            ? 'z-10 opacity-100 blur-none'
            : 'z-0 opacity-0 motion-safe:blur-[2px]'
        }`}
      />
    );
  });
}
```

**Why these values:**
- `translate-y-2` / `-translate-y-2` (`8px` = `0.5rem`) + `blur-[2px]`: exact values from `AUDIT.md` Category 7 ("Crossfade with a small directional hint — an 8px shift, opacity, and a light blur" / "Add ~2px of `filter: blur()` during the transition"). `2px` stays well below Safari's ~20px blur performance cliff (`AUDIT.md` Category 5).
- `180ms` + `ease-(--ease-out-quint)` (`cubic-bezier(0.23, 1, 0.32, 1)` from `app/globals.css:86`): snappy enough to track rapid vertical cursor sweeps across the 7 rows while still giving the 8px glide room to read.
- `motion-reduce:transition-[opacity] motion-reduce:duration-150` + `motion-safe:` gating on translate and blur: keeps a gentle opacity crossfade with zero movement or blur under reduced motion (`AUDIT.md` Category 6).
- CSS transitions instead of `@keyframes` or `AnimatePresence`: retarget immediately mid-flight when scrubbing quickly across multiple rows (`AUDIT.md` Category 4).

## Conventions to follow

- `app/(home)/section-heading.tsx:6` is the exact repo exemplar for `transition-[opacity,translate,filter] ease-(--ease-out-quint)` stacked swaps.
- `app/globals.css:86` defines `--ease-out-quint`.

## Steps

1. Update `PreviewImages` in `components/hover-previews.tsx` to compute `activeIndex`, derive `offsetClass` (`translate-y-0` / `motion-safe:-translate-y-2` / `motion-safe:translate-y-2`), and replace the inline `style={{ opacity }}` + `transition-opacity` classes with the directional crossfade classes shown in **Target**.
2. Confirm the hidden preloader (`components/hover-previews.tsx:161–170`) passes `active={null}` cleanly (`activeIndex === -1` renders all preloaded images at `opacity-0 translate-y-0`).

## Out of scope

- Do not change the outer/inner preview card entrance or exit transitions (Plan `001`).
- Do not change the image preloading strategy or `sizes="288px"`.
- Do not add `scale` to individual images inside the frame.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Hover row 1 (KADO), then move down to row 2 (Glyph grid): KADO glides slightly up (`-8px`) and softens while Glyph grid glides up from `+8px` into sharp focus.
- [ ] Move back up from row 2 to row 1: direction reverses cleanly.
- [ ] Scrub rapidly from row 1 to row 7 and back: transitions retarget mid-flight with no stuck blur or blank frames.
- [ ] Enter row 4 directly from outside the list: row 4's image is already centered and sharp (`translate-y-0 blur-none`) during the card entrance—no nested double-slide.
- [ ] With `prefers-reduced-motion: reduce` emulated in DevTools: images crossfade smoothly via `opacity` over `150ms` with zero vertical shift and zero blur.

**Feel**
- [ ] Scrub a 60fps recording across a row-to-row swap: confirm the `8px` shift + `2px` blur bridges the two screenshots into one continuous card rather than looking smeared or showing background slivers at the top/bottom edges of the frame.
- [ ] Look closely at the top and bottom 8px of the card during the swap: because the images are `fill` (`inset-0`) with `overflow-hidden` on the parent card, translating by `8px` briefly exposes `bg-card` along the trailing edge at low opacity—if that sliver is noticeable on dark/bright screenshots, tighten from `translate-y-2` (`8px`) to `translate-y-1.5` (`6px`) or add `scale-[1.05]` on the images to bleed past the frame edge.

## Notes

Because `PreviewImages` renders `fill` images inside `overflow-hidden bg-card`, whether the `8px` vertical glide exposes a perceptible `bg-card` edge sliver during the brief `180ms` overlap depends on the contrast of the project screenshots and must be checked visually in the browser during the feel-check step.
