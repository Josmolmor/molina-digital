# 010 — Under reduced motion, show the sentence's reset and shuffle-again buttons without sliding

- **Status**: DONE
- **Commit**: `54c3b55` (plus uncommitted work: `app/stash/canvas/controls.tsx` is new and not yet committed; code below is quoted verbatim from the working tree)
- **Severity**: MEDIUM
- **Category**: Accessibility
- **Estimated scope**: 1 file (`app/stash/canvas/controls.tsx`), ~10 lines

## Problem

The sentence's shuffle-again and reset buttons appear by growing their slot's `width` from 0, then slide in with `x`:

```tsx
/* app/stash/canvas/controls.tsx:431-437 — current (shuffle-again); :461-467 is identical with key="reset" */
                <motion.span
                  key="again"
                  initial={{ width: 0 }}
                  animate={{ width: 'auto' }}
                  exit={{ width: 0 }}
                  transition={EXPAND}
                  className="inline-flex h-[1lh] items-center overflow-clip align-top [overflow-clip-margin:4px]"
                >
```

with `const EXPAND = { duration: 0.3, ease: EASE } as const;` (`:242`).

The controls are wrapped in `<MotionConfig reducedMotion="user">` (`:409`). That setting only disables **transform and layout** animations; `width` is neither, so for people who asked for reduced motion, the slot still grows over 300ms and pushes the following words sideways. That's exactly the movement reduced motion should remove. (The inner button's `x` slide is a transform, so it's already disabled.)

## Target

When the user prefers reduced motion, both slots appear and disappear instantly: `width` uses `duration: 0`. The inner button keeps its opacity fade, which Motion leaves on under `reducedMotion="user"`, so there's still a soft arrival. Default (no preference) is unchanged: 300ms with `EASE`.

```tsx
/* target — inside StashControls */
const reduce = useReducedMotion();
// Reduced motion: the slot appears at full width at once; growing it would push the words sideways
const grow = reduce ? { duration: 0 } : EXPAND;
```

and both slots use `transition={grow}` instead of `transition={EXPAND}`.

## Repo conventions to follow

- `useReducedMotion` comes from `motion/react` (the file already imports `AnimatePresence, motion, MotionConfig` from there). Add it to that import.
- Keep `EXPAND` as the default transition; only branch on the preference.

## Steps

1. Change the import at `controls.tsx:19` to: `import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';`
2. In `StashControls`, right after `const router = useRouter();` (`:326`), add the target lines above (`reduce`, the comment, `grow`).
3. In the shuffle-again slot (`:431-437`), replace `transition={EXPAND}` with `transition={grow}`.
4. In the reset slot (`:461-467`), replace `transition={EXPAND}` with `transition={grow}`.

## Boundaries

- Do NOT change the inner buttons' `{...SLIDE}` props, the phone shuffle-again button, or the phone panel's reset.
- Do NOT change `EXPAND`'s values.
- If an excerpt doesn't match, STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` and `npx eslint app/stash` pass.
- **Feel check** (dev server, `/stash`, desktop width):
  - Default: open the order menu → "Shuffled": the ⇄ and ↺ slots grow over 300ms as before.
  - DevTools → Rendering → `prefers-reduced-motion: reduce`, reload, shuffle: ⇄ and ↺ appear at full width immediately (no 300ms widening), fading in; the words before them don't glide; "Reset" removes them instantly.
- **Done when**: with reduced motion on, neither slot's width animates; without it, behaviour is identical to before.
