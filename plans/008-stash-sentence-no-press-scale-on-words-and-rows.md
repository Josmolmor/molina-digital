# 008 — Stop sentence words and menu rows from shrinking when pressed

- **Status**: DONE
- **Commit**: `54c3b55` (plus uncommitted work: `app/stash/canvas/controls.tsx` is new and not yet committed; code below is quoted verbatim from the working tree)
- **Severity**: MEDIUM
- **Category**: Physicality & origin
- **Estimated scope**: 1 file (`app/stash/canvas/controls.tsx`), ~4 lines
- **Depends on**: 007 (same `PRESS` constant; do 007 first)

## Problem

Two kinds of control in the stash sentence get press-scale feedback that looks like a glitch rather than a press:

1. **Words inside the sentence.** The menu triggers ("37 things ▾", "anything ▾", "newest first ▾") are inline text in running copy. Scaling one shrinks a word mid-sentence, so it jiggles against its neighbours:

```tsx
/* app/stash/canvas/controls.tsx:163-168 — current */
        <button
          type="button"
          className={cn(
            PRESS,
            'inline-flex items-baseline gap-0.5 rounded-sm font-medium text-foreground underline decoration-foreground/30 decoration-dotted underline-offset-4 hover:decoration-foreground',
          )}
        >
```

2. **Full-width menu rows.** Each `MenuItem` is `w-full` (about 220px in a dropdown, nearly the screen width in the phone panel). Scaling it pulls both edges inwards, the same squeeze already fixed on the Timeline day headers:

```tsx
/* app/stash/canvas/controls.tsx:202-209 — current */
const className = cn(
  PRESS,
  'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm',
  on
    ? cn(TINT, 'text-foreground')
    : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
  dim && 'pointer-events-none opacity-40',
);
```

Press-scale is right for compact, self-contained buttons (icons, pills), not for words in a sentence or for full-width rows.

## Target

- **Sentence words:** no scale when pressed. Feedback is the underline turning solid, already present as `hover:decoration-foreground`. Add `active:decoration-foreground` so touch (which has no hover) gets it too.
- **Menu rows:** no scale when pressed. Feedback is a background tint, `active:bg-foreground/10` (the same tint the selected row uses, `TINT = 'bg-foreground/10'`).

Both keep `PRESS`'s focus ring and colour transition. Cancelling the scale has to beat `PRESS`'s `active:scale-[0.97]`, which is the same specificity and comes earlier in the class string, so a later `active:scale-100` wins through `cn()` / tailwind-merge.

```tsx
/* target — Phrase trigger */
className={cn(
  PRESS,
  // A word in a sentence: pressing turns the underline solid instead of shrinking it
  'inline-flex items-baseline gap-0.5 rounded-sm font-medium text-foreground underline decoration-foreground/30 decoration-dotted underline-offset-4 hover:decoration-foreground active:scale-100 active:decoration-foreground',
)}
```

```tsx
/* target — MenuItem */
const className = cn(
  PRESS,
  // Full-width rows: a tint says "pressed", scaling would pull both edges in
  'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm active:scale-100 active:bg-foreground/10',
  on
    ? cn(TINT, 'text-foreground')
    : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
  dim && 'pointer-events-none opacity-40',
);
```

## Repo conventions to follow

- `cn()` from `@/lib/utils` is `twMerge(clsx(...))`: a later conflicting utility replaces an earlier one, so `active:scale-100` placed after `PRESS` removes `active:scale-[0.97]`.
- Exemplar of "tint instead of scale" on a full-width row: `app/stash/timeline/timeline.tsx`, the day-header button (`active:transform-none! active:bg-foreground/5`) and its comment.

## Steps

1. In `Phrase` (`controls.tsx:165-168`), append ` active:scale-100 active:decoration-foreground` to the second string in `cn(...)`, and add the comment shown in the target above that string.
2. In `MenuItem` (`controls.tsx:202-209`), append ` active:scale-100 active:bg-foreground/10` to the second string in `cn(...)`, and add the comment shown in the target above it.

## Boundaries

- Do NOT change the `PRESS` constant itself (plan 007 owns it).
- Do NOT touch other buttons (view icons, Timeline, shuffle-again, reset, the phone summary pill): press-scale is right for those.
- Do NOT add dependencies or change markup.
- If the excerpts don't match the code, STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` and `npx eslint app/stash` pass.
- **Feel check** (dev server, `/stash`):
  - Press and hold "37 things" in the sentence (DevTools `:active` toggle works too): computed `scale` is `1`; the dotted underline turns solid; neighbouring words don't move.
  - Open the menu, press and hold "Links": computed `scale` is `1`, the row tints, and its left and right edges don't move.
  - Phone width (DevTools device mode, 390px): open the summary pill's panel, tap and hold a row: the same tint and no squeeze.
- **Done when**: no sentence word or menu row has a computed `scale` other than `1` while pressed, and both still show visible press feedback.
