# 004 — Add tactile :active press feedback and preserve reduced-motion color fade on project rows

- **Commit:** `05d2685`
- **Severity:** MEDIUM
- **Category:** Physicality & origin (also addresses Accessibility)
- **Estimated scope:** 1 file (`app/(home)/projects.tsx`), ~3 lines

## Problem

Each project row `<Link>` in `app/(home)/projects.tsx:122` uses `hover:bg-card active:bg-card`—the pressed state is visually identical to the hovered state, with no tactile press feedback (`AUDIT.md` Category 3: "Hover with no press response feels dead, as if the action wasn't received"). Meanwhile, `app/globals.css:13, 173` already defines `--card-active` (`bg-card-active`) specifically for pressed card surfaces.

Additionally, `motion-reduce:transition-none` strips even the subtle `background-color` fade under `prefers-reduced-motion: reduce`, whereas `AUDIT.md` Category 6 specifies that reduced motion should remove movement while keeping color and opacity transitions.

## Where

| File | Lines | What's there |
| --- | --- | --- |
| `app/(home)/projects.tsx` | 116–124 | Project row `<Link>` with identical hover/active classes and `motion-reduce:transition-none` |

### Current code

```tsx
// app/(home)/projects.tsx:116-124
            <Link
              key={project.href}
              href={project.href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              data-preview={project.preview}
              className="-mx-4.5 flex-1 flex flex-col hover:bg-card active:bg-card px-4.5 pt-4 pb-4.5 rounded-2xl transition-[background-color] ease-[ease] motion-reduce:transition-none"
            >
```

## Target

Give each row a distinct pressed surface (`active:bg-card-active`), a subtle press scale sized for a full-width list row (`motion-safe:active:scale-[0.99]`), and property-specific transitions that keep the color fade active under `prefers-reduced-motion: reduce`:

```tsx
// app/(home)/projects.tsx:116-124
            <Link
              key={project.href}
              href={project.href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              data-preview={project.preview}
              className="-mx-4.5 flex-1 flex flex-col hover:bg-card active:bg-card-active px-4.5 pt-4 pb-4.5 rounded-2xl [transition:background-color_150ms_ease,scale_150ms_var(--ease-out-quint)] motion-safe:active:scale-[0.99]"
            >
```

**Why these values:**
- `active:bg-card-active`: reuses the existing `--card-active` surface token in `app/globals.css:13, 112, 173` (`--surface-shift-active: -0.04` in light mode, `0.08` in dark mode) for immediate press contrast on both mouse and touch.
- `scale-[0.99]` instead of `0.97`: `AUDIT.md` Category 3 states press feedback should be **felt, not seen**. On a ~730px wide row, `scale(0.97)` shrinks width by ~22px (visibly collapsing the row); `scale(0.99)` trims ~7px, reading as a subtle physical press.
- `background-color 150ms ease`: matches `AUDIT.md` Category 2 (`ease` for hover/background, `100–150ms`).
- `scale 150ms var(--ease-out-quint)` (`cubic-bezier(0.23, 1, 0.32, 1)` from `app/globals.css:86`): crisp `~150ms` press response (`AUDIT.md` Category 2 button press budget) with zero bounce.
- `motion-safe:active:scale-[0.99]` (and removing `motion-reduce:transition-none`): under `prefers-reduced-motion: reduce`, the row does not move/scale, while its background-color transition remains smooth (`AUDIT.md` Category 6).

## Conventions to follow

- Surface and easing tokens live in `app/globals.css:13, 86, 173` (`--card-active`, `--ease-out-quint`).
- `app/stash/tag-bar.tsx:9` is the repo exemplar for per-property `[transition:background-color_150ms_ease,...,scale_...]` combined with `active:scale-[...]`.

## Steps

1. In `app/(home)/projects.tsx:122`, update the `<Link>` `className`:
   - Change `active:bg-card` to `active:bg-card-active`.
   - Replace `transition-[background-color] ease-[ease] motion-reduce:transition-none` with `[transition:background-color_150ms_ease,scale_150ms_var(--ease-out-quint)] motion-safe:active:scale-[0.99]`.

## Out of scope

- Do not modify `app/(home)/work.tsx` (even though its rows have a similar class—keep scope strictly to `app/(home)/projects.tsx`).
- Do not add hover scale (`hover:scale-*`) to the rows.
- Do not change `components/hover-previews.tsx` in this plan.

## Verification

**Build**
- [ ] `pnpm type-check` passes.
- [ ] `pnpm lint` passes.

**Behavior**
- [ ] Press and hold on a project row: background deepens from `--card` to `--card-active` and the row subtly compresses (`scale(0.99)`).
- [ ] Release without navigating (drag off): background and scale smoothly return to rest.
- [ ] With `prefers-reduced-motion: reduce` emulated in DevTools: pressing still deepens `background-color` smoothly, with zero scale movement.

**Feel**
- [ ] Click several rows at normal speed in both light and dark modes: confirm the press is felt immediately without looking squishy or shrinking noticeably away from the horizontal alignment of the section separator.
- [ ] Test tapping on a touch device or mobile DevTools emulation to confirm `active:bg-card-active` responds crisply.

## Notes

If `scale-[0.99]` still reads as slightly too much horizontal movement on wide desktop screens during feel-check, tighten to `scale-[0.995]` (`~3.6px` inset) rather than removing `:active` feedback altogether.
