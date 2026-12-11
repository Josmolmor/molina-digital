# 007 — Give stash control buttons one eased press instead of two stacked ones

- **Status**: DONE
- **Commit**: `54c3b55` (plus uncommitted work: `app/stash/canvas/controls.tsx` is new and not yet committed; code below is quoted verbatim from the working tree)
- **Severity**: HIGH
- **Category**: Physicality & origin
- **Estimated scope**: 1 file (`app/stash/canvas/controls.tsx`), 1 line

## Problem

Every button in the stash controls gets two press scales at once:

1. The shared press class in `app/stash/canvas/controls.tsx:72-73` scales with the CSS `scale` property and eases it:

```ts
/* app/stash/canvas/controls.tsx:72-73 — current */
const PRESS =
  'transition-[color,background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
```

2. A site-wide rule in `app/globals.css:499-501` also scales every pressed button, through `transform`:

```css
/* app/globals.css:499-501 — current (inside `@layer utilities`, see line 469) */
button:active:not([data-tile-index]) {
  transform: scale(0.98);
}
```

`scale` and `transform` are separate properties, so they multiply: pressed buttons shrink to ~0.95 (0.97 × 0.98). The `transform` part is not in `PRESS`'s transition list, so it snaps instantly while the `scale` part eases over 150ms. The press feels heavier than intended and slightly uneven. Affected: the three view icons (`:575-588`), Timeline (`:604-613`), the desktop shuffle-again button (`:440-449`), the phone shuffle-again button (`:503-516`), the phone summary pill (`:280-286`), and every `<button>` using `PRESS`.

The global rule is more specific than a Tailwind utility (`button:active:not([data-tile-index])` beats `.class:active`) and lives in the same layer, so a plain `active:transform-none` loses. It must be `!important`.

## Target

Pressed buttons that use `PRESS` scale once, to 0.97, eased over 150ms with `ease-out`. No `transform` from the global rule:

```ts
/* target — app/stash/canvas/controls.tsx */
const PRESS =
  'transition-[color,background-color,scale] duration-150 ease-out active:scale-[0.97] active:transform-none! motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
```

(`active:transform-none!` compiles to `.active\:transform-none\!:active { transform: none !important; }`. It only cancels the global `transform`; the class's own press uses the separate `scale` property, so it is unaffected.)

## Repo conventions to follow

- Tailwind v4 important syntax is a trailing `!` on the utility. Exemplar already in the repo: `app/stash/timeline/timeline.tsx`, day-header button class `active:transform-none! active:bg-foreground/5`, with a comment explaining why. Imitate that comment.
- Keep the change inside `controls.tsx`. Do not edit the global rule in `app/globals.css`: other parts of the site rely on it.

## Steps

1. In `app/stash/canvas/controls.tsx`, replace the `PRESS` constant (lines 72-73) with the target string above.
2. Directly above `const PRESS =`, add a one-line comment: `// One press: globals.css also scales every pressed button (transform), which would stack with this (scale); the ! is needed, its selector is more specific`.

## Boundaries

- Do NOT touch `app/globals.css`.
- Do NOT change any other class in `PRESS`, or any markup.
- Do NOT add dependencies.
- If line 72-73 doesn't match the "current" excerpt above, STOP and report instead of improvising.

## Verification

- **Mechanical**: `npx tsc --noEmit` and `npx eslint app/stash` pass with no output. Grep the served CSS for `transform-none\!:active` and confirm it reads `transform: none !important`.
- **Feel check**: run the dev server, open `/stash`.
  - Press and hold a view icon (bottom bar). In DevTools → Elements → `:hov` → `:active`, computed `transform` must be `none` and computed `scale` must be `0.97`.
  - In DevTools → Animations, set playback to 10%, click the Timeline icon: the icon shrinks smoothly in one motion, with no instant jump first.
  - Toggle `prefers-reduced-motion: reduce` (Rendering panel): pressing no longer scales at all (`motion-reduce:active:scale-100`), and colour feedback remains.
- **Done when**: no button in the stash controls has a computed `transform` other than `none` while pressed, and the pressed `scale` is exactly 0.97.
