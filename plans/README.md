# Animation Improvement Plans — `app/(home)/projects.tsx`

Audit baseline commit: `05d2685`

## Recommended Execution Order

Execute plans `001` → `002` → `003` → `006` sequentially on `components/hover-previews.tsx` (each builds cleanly on the same file without merge churn). Plans `004` and `005` touch separate files and can be executed in any order or in parallel.

| #   | Plan                                                                                                                               | Severity | Target file(s)                  | Dependencies            | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------- | ----------------------- | ------ |
| 001 | [Origin-aware 3D arc reveal from behind the project row for HoverPreviews](./001-hover-previews-origin-aware-behind-row-reveal.md) | HIGH     | `components/hover-previews.tsx` | None                    | DONE   |
| 002 | [Preserve smooth spring retargeting on rapid HoverPreviews re-entry](./002-hover-previews-interruptible-reentry.md)                | MEDIUM   | `components/hover-previews.tsx` | Recommended after `001` | DONE   |
| 003 | [Remove per-frame filter shadow and matchMedia allocation in HoverPreviews](./003-hover-previews-shadow-and-pointer-perf.md)       | MEDIUM   | `components/hover-previews.tsx` | Recommended after `001` | DONE   |
| 004 | [Add tactile :active press feedback and preserve reduced-motion color fade on project rows](./004-projects-row-press-feedback.md)  | MEDIUM   | `app/(home)/projects.tsx`       | None                    | DONE   |
| 005 | [Give BlurIn an explicit ease-out curve and opacity-only reduced-motion fallback](./005-blur-in-easing-and-reduced-motion.md)      | LOW      | `components/es-time.tsx`        | None                    | DONE   |
| 006 | [Directional row-to-row preview swap with subtle blur bridge](./006-hover-previews-directional-image-swap.md)                      | LOW      | `components/hover-previews.tsx` | Recommended after `001` | DONE   |

---

# Animation Improvement Plans — `app/stash/canvas/controls.tsx`

Audit baseline commit: `54c3b55` (plus uncommitted stash work in the working tree; `controls.tsx` itself is not yet committed)

## Recommended Execution Order

`007` → `008` → `009` → `010` → `011`, sequentially. `007` and `008` both edit the press classes in `controls.tsx` (`008` assumes `007`'s `PRESS`). `009` and `010` both edit `controls.tsx` and are independent of each other, but running them in order avoids merge churn. `011` goes last so it also converts the curve that `009` adds to `globals.css`.

| #   | Plan                                                                                                                                      | Severity | Target file(s)                                     | Dependencies                          | Status |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------- | ------------------------------------- | ------ |
| 007 | [Give stash control buttons one eased press instead of two stacked ones](./007-stash-controls-single-press-scale.md)                      | HIGH     | `app/stash/canvas/controls.tsx`                    | None                                  | DONE   |
| 008 | [Stop sentence words and menu rows from shrinking when pressed](./008-stash-sentence-no-press-scale-on-words-and-rows.md)                 | MEDIUM   | `app/stash/canvas/controls.tsx`                    | After `007`                           | DONE   |
| 009 | [Move the stash bars' entrance from Motion to CSS so it survives page-load work](./009-stash-controls-entrance-on-compositor.md)          | MEDIUM   | `app/stash/canvas/controls.tsx`, `app/globals.css` | None (run after `008` to avoid churn) | DONE   |
| 010 | [Under reduced motion, show the sentence's reset and shuffle-again buttons without sliding](./010-stash-sentence-reduced-motion-width.md) | MEDIUM   | `app/stash/canvas/controls.tsx`                    | None (run after `009` to avoid churn) | DONE   |
| 011 | [Use the existing `--ease-out-quint` token instead of hand-typed copies of the curve](./011-ease-out-strong-token.md)                     | LOW      | `app/globals.css`, `app/stash/canvas/controls.tsx` | After `009`                           | DONE   |
