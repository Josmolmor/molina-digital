# Animation Improvement Plans — `app/(home)/projects.tsx`

Audit baseline commit: `05d2685`

## Recommended Execution Order

Execute plans `001` → `002` → `003` → `006` sequentially on `components/hover-previews.tsx` (each builds cleanly on the same file without merge churn). Plans `004` and `005` touch separate files and can be executed in any order or in parallel.

| # | Plan | Severity | Target file(s) | Dependencies | Status |
| --- | --- | --- | --- | --- | --- |
| 001 | [Origin-aware 3D arc reveal from behind the project row for HoverPreviews](./001-hover-previews-origin-aware-behind-row-reveal.md) | HIGH | `components/hover-previews.tsx` | None | DONE |
| 002 | [Preserve smooth spring retargeting on rapid HoverPreviews re-entry](./002-hover-previews-interruptible-reentry.md) | MEDIUM | `components/hover-previews.tsx` | Recommended after `001` | DONE |
| 003 | [Remove per-frame filter shadow and matchMedia allocation in HoverPreviews](./003-hover-previews-shadow-and-pointer-perf.md) | MEDIUM | `components/hover-previews.tsx` | Recommended after `001` | DONE |
| 004 | [Add tactile :active press feedback and preserve reduced-motion color fade on project rows](./004-projects-row-press-feedback.md) | MEDIUM | `app/(home)/projects.tsx` | None | DONE |
| 005 | [Give BlurIn an explicit ease-out curve and opacity-only reduced-motion fallback](./005-blur-in-easing-and-reduced-motion.md) | LOW | `components/es-time.tsx` | None | DONE |
| 006 | [Directional row-to-row preview swap with subtle blur bridge](./006-hover-previews-directional-image-swap.md) | LOW | `components/hover-previews.tsx` | Recommended after `001` | DONE |
