# 011 — Use the existing `--ease-out-quint` token instead of hand-typed copies of the curve

- **Status**: DONE
- **Commit**: `54c3b55` (plus uncommitted work in the stash files)
- **Severity**: LOW
- **Category**: Cohesion & tokens
- **Estimated scope**: 2 files (`app/globals.css`, `app/stash/canvas/controls.tsx`), ~10 lines
- **Depends on**: 009 (it adds more uses of this curve to `globals.css`; do 009 first so they're converted too)

## Problem

The strong ease-out, `cubic-bezier(0.23, 1, 0.32, 1)`, is the curve every stash animation uses: popovers, tooltips, the timeline flash, the card ring flash, and the bar entrance after plan 009. `app/globals.css` already has a token with exactly this value:

```css
/* app/globals.css:94 — current, already defined */
--ease-out-quint: cubic-bezier(0.23, 1, 0.32, 1);
```

But nothing uses it: the curve is typed out by hand everywhere else in the file (9 places today besides the token line; find them with `grep -n "cubic-bezier(0.23, 1, 0.32, 1)" app/globals.css`). It's also typed again in TypeScript as `EASE` in `app/stash/canvas/controls.tsx:77`:

```ts
/* app/stash/canvas/controls.tsx:77 — current */
const EASE = [0.23, 1, 0.32, 1] as const;
```

Hand-typed copies drift; the token exists precisely to prevent that.

## Target

- **No new token.** Use `--ease-out-quint` as it is.
- **CSS:** every `cubic-bezier(0.23, 1, 0.32, 1)` in `app/globals.css`, except the token definition on line 94, becomes `var(--ease-out-quint)`.
- **TypeScript:** the `EASE` array stays (Motion needs a JS array), with a comment pointing at the token so the two stay in sync:

```ts
/* target — app/stash/canvas/controls.tsx */
// Same curve as --ease-out-quint in globals.css: keep the two in sync
const EASE = [0.23, 1, 0.32, 1] as const;
```

## Repo conventions to follow

- Easing tokens live in `app/globals.css`, lines ~84-101 (`--ease-in-*`, `--ease-out-*`, `--ease-in-out-*`). They are custom properties, used as `var(--ease-out-quint)`.

## Steps

1. In `app/globals.css`, replace every `cubic-bezier(0.23, 1, 0.32, 1)` **except** the one on the `--ease-out-quint:` definition line with `var(--ease-out-quint)`.
2. Check: `grep -n "cubic-bezier(0.23, 1, 0.32, 1)" app/globals.css` must print exactly one line: the `--ease-out-quint:` definition.
3. In `app/stash/canvas/controls.tsx:77`, add the comment shown in the target directly above `const EASE`.

## Boundaries

- Do NOT change the token's value, any other curve, or any duration.
- Do NOT add a new token or rename existing ones.
- Do NOT touch Tailwind arbitrary values such as `ease-[cubic-bezier(0.23,1,0.32,1)]` inside `.tsx` files; those are out of scope.
- If line 94 isn't `--ease-out-quint: cubic-bezier(0.23, 1, 0.32, 1);`, STOP and report.

## Verification

- **Mechanical**: `grep -c "cubic-bezier(0.23, 1, 0.32, 1)" app/globals.css` prints `1`. The dev server (or `next build`) compiles `globals.css` without errors.
- **Feel check**: on `/stash`, open a sentence menu, hover a toolbar icon (tooltip), and use the timeline's Find on canvas (ring flash). Each animation looks and times exactly as before. In DevTools → Animations, the easing reads `cubic-bezier(0.23, 1, 0.32, 1)`.
- **Done when**: the curve is defined once in `globals.css` and referenced everywhere else in that file through `var(--ease-out-quint)`.
