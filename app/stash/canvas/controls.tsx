'use client';

/*
 * The stash's controls, designed as one system. On top, a sentence says
 * what you're looking at, and every part of it is a choice: "Showing 37
 * things about anything, newest first." Below, the views and the Timeline,
 * as icons that explain themselves. Phones fold the sentence into a pill.
 */
import {
  Aperture,
  Check,
  ChevronDown,
  Layers,
  ListOrdered,
  RotateCcw,
  Shuffle,
  Waves,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { VIEWS, type View } from './types';

export type Option = { value: string; label: string; count: number };

/* Every type and tag, counted within the other active filter (see page.tsx) */
export type Filters = {
  types: Option[];
  tags: Option[];
  total: number;
  /* What the active filters leave */
  shown: number;
  active: { type?: string; tag?: string };
};

/* What the controls can do to the canvas */
export type ControlsApi = {
  view: View;
  setView: (view: View) => void;
  shuffled: boolean;
  shuffle: () => void;
  /* Panned far from the start */
  away: boolean;
  /* Everything back to the default: no filters, newest first, the camera home */
  reset: () => void;
  openTimeline: () => void;
  /* Few results, laid out flat: the views have nothing to project */
  few: boolean;
};

function href({ type, tag }: { type?: string; tag?: string }) {
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  if (tag) params.set('tag', tag);
  return params.size ? `/stash?${params}` : '/stash';
}

/* Same surface as today's toolbar */
const SURFACE =
  'bg-background shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_8px_24px_rgb(0_0_0/0.12)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_8px_24px_rgb(0_0_0/0.4)]';
// One press: globals.css also scales every pressed button (transform), which would stack with this (scale); the ! is needed, its selector is more specific
const PRESS =
  'transition-[color,background-color,scale] duration-150 ease-out active:scale-[0.97] active:transform-none! motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const IDLE = 'text-muted-foreground hover:text-foreground';
/* The quieter active state the critique asked for: a tint, not solid white */
const TINT = 'bg-foreground/10';
// Same curve as --ease-out-quint in globals.css: keep the two in sync
const EASE = [0.23, 1, 0.32, 1] as const;

const VIEW_LABEL: Record<View, string> = {
  drift: 'Drift',
  deep: 'Deep',
  lens: 'Lens',
};
const VIEW_ICON: Record<View, typeof Waves> = {
  drift: Waves,
  deep: Layers,
  lens: Aperture,
};
const VIEW_HINT: Record<View, string> = {
  drift: 'A wall that leans as you pan',
  deep: 'Layers you fly through',
  lens: 'The wall through a lens',
};

function Divider() {
  return (
    <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-foreground/15" />
  );
}

/*
 * An icon button that explains itself on hover and focus: the name, then
 * what it does, quieter. The surface is the site's shared tooltip.
 */
function Tip({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" sideOffset={10}>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-muted-foreground">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

const Count = ({ n, className }: { n: number; className?: string }) => (
  <span
    className={cn(
      'font-mono text-xs tabular-nums text-muted-foreground',
      className,
    )}
  >
    {n}
  </span>
);

const BOTTOM =
  'fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2';

/* ─────────────────────────────────────────────────────────
 * 3. SENTENCE: the controls read as what you're looking at
 *    Top:    "Showing 37 things about anything, newest first."
 *            every bold part is a menu
 *    Bottom: icons only, explained by tooltips
 * ───────────────────────────────────────────────────────── */
const lower = (label: string) =>
  label === 'GIFs' ? label : label.toLowerCase();
const plural = (label: string, n: number) =>
  n === 1 ? label.replace(/s$/, '') : label;

function Phrase({
  label,
  children,
  menu,
}: {
  label: ReactNode;
  children?: ReactNode;
  menu: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            PRESS,
            // A word in a sentence: pressing turns the underline solid instead of shrinking it
            'inline-flex items-baseline gap-0.5 rounded-sm font-medium text-foreground underline decoration-foreground/30 decoration-dotted underline-offset-4 hover:decoration-foreground active:scale-100 active:decoration-foreground',
          )}
        >
          {label}
          <ChevronDown
            aria-hidden
            className="size-3.5 self-center opacity-50 mt-1"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className={cn(SURFACE, 'w-56 rounded-2xl border-0 p-1.5')}
      >
        {/* 2px between items, so neighbouring highlights never touch */}
        <div className="flex flex-col gap-0.5">
          {menu(() => setOpen(false))}
        </div>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function MenuItem({
  on,
  dim,
  children,
  count,
  ...rest
}: { on: boolean; dim?: boolean; count?: number; children: ReactNode } & (
  | { href: string; onClick: () => void }
  | { href?: undefined; onClick: () => void }
)) {
  const className = cn(
    PRESS,
    // Full-width rows: a tint says "pressed", scaling would pull both edges in
    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm active:scale-100 active:bg-foreground/10',
    on
      ? cn(TINT, 'text-foreground')
      : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
    dim && 'pointer-events-none opacity-40',
  );
  const body = (
    <>
      <Check aria-hidden className={cn('size-3.5', !on && 'invisible')} />
      <span className="flex-1">{children}</span>
      {count !== undefined && <Count n={count} />}
    </>
  );
  return rest.href ? (
    <Link
      href={rest.href}
      onClick={rest.onClick}
      className={className}
      aria-current={on ? 'page' : undefined}
    >
      {body}
    </Link>
  ) : (
    <button
      type="button"
      onClick={rest.onClick}
      className={className}
      aria-pressed={on}
    >
      {body}
    </button>
  );
}

/*
 * How the reset comes and goes: its slot opens from nothing while the
 * button slides out of it, and closes the same way
 */
const EXPAND = { duration: 0.3, ease: EASE } as const;

const SLIDE = {
  initial: { opacity: 0, x: -8 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -8 },
  transition: EXPAND,
} as const;

function PhoneSummary({
  summary,
  sentence,
  sections,
  reset,
}: {
  summary: string;
  sentence: string;
  sections: [string, (close: () => void) => ReactNode][];
  /* Only when something differs from the default */
  reset?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            SURFACE,
            PRESS,
            'flex h-9 min-w-0 items-center gap-1 rounded-full px-3.5 text-sm text-foreground sm:hidden',
          )}
        >
          <span className="truncate">{summary}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className={cn(
          SURFACE,
          // popover-panel: a bigger surface, so it unfolds a touch slower (globals.css)
          'popover-panel max-h-[calc(100dvh-8rem)] w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border-0 p-1.5',
        )}
      >
        <div className="flex items-start justify-between gap-3 px-2.5 pt-2 pb-1">
          <p className="font-serif text-lg leading-6 text-pretty">{sentence}</p>
          {reset?.(close)}
        </div>
        {sections.map(([title, menu]) => (
          <section key={title}>
            <p className="px-2.5 pt-3 pb-1 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
              {title}
            </p>
            <div className="flex flex-col gap-0.5">{menu(close)}</div>
          </section>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function StashControls({
  api,
  filters,
}: {
  api: ControlsApi;
  filters: Filters;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  // Reduced motion: the slot appears at full width at once; growing it would push the words sideways
  const grow = reduce ? { duration: 0 } : EXPAND;
  const { active } = filters;
  const type = filters.types.find((t) => t.value === active.type);
  const what = type
    ? `${filters.shown} ${plural(lower(type.label), filters.shown)}`
    : `${filters.shown} ${filters.shown === 1 ? 'thing' : 'things'}`;

  /* The three choices, shared by the sentence and the phone panel */
  const typeMenu = (close: () => void) => (
    <>
      <MenuItem
        on={!active.type}
        count={filters.total}
        href={href({ tag: active.tag })}
        onClick={close}
      >
        Everything
      </MenuItem>
      {filters.types.map((t) => (
        <MenuItem
          key={t.value}
          on={active.type === t.value}
          dim={t.count === 0}
          count={t.count}
          href={href({ ...active, type: t.value })}
          onClick={close}
        >
          {t.label}
        </MenuItem>
      ))}
    </>
  );
  const tagMenu = (close: () => void) => (
    <>
      <MenuItem
        on={!active.tag}
        href={href({ type: active.type })}
        onClick={close}
      >
        Anything
      </MenuItem>
      {filters.tags.map((t) => (
        <MenuItem
          key={t.value}
          on={active.tag === t.value}
          dim={t.count === 0}
          count={t.count}
          href={href({ ...active, tag: t.value })}
          onClick={close}
        >
          {t.label}
        </MenuItem>
      ))}
    </>
  );
  const orderMenu = (close: () => void) => (
    <>
      <MenuItem
        on={!api.shuffled}
        onClick={() => {
          api.reset();
          close();
        }}
      >
        Newest first
      </MenuItem>
      <MenuItem
        on={api.shuffled}
        onClick={() => {
          api.shuffle();
          close();
        }}
      >
        {api.shuffled ? 'Shuffle again' : 'Shuffled'}
      </MenuItem>
    </>
  );
  const tagLabel = active.tag ? `#${active.tag}` : 'anything';
  // Anything off the default: a type, a tag, a shuffle, or far from the start
  const filtered = Boolean(active.type || active.tag);
  const changed = filtered || api.shuffled || api.away;
  // Only far from the start: Reset just takes you back, nothing else changes
  const resetHint =
    filtered || api.shuffled ? 'Everything, newest first' : 'Back to the start';
  const orderLabel = api.shuffled ? 'shuffled' : 'newest first';

  return (
    <MotionConfig reducedMotion="user">
      {/* sm and up: the sentence, centered on the way home's line (page.tsx:
          pt-4 plus its height puts it at 34px, half of h-[4.25rem]).
          Punctuation rides with its word, so a wrap never strands a comma */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 hidden h-[4.25rem] items-center justify-center px-28 sm:flex">
        <p
          className={cn(
            SURFACE,
            'stash-bar-top',
            // Its own pill: it reads over any card, like the toolbar does
            'pointer-events-auto w-fit rounded-2xl px-4 py-2 text-center text-[15px] text-balance text-muted-foreground',
          )}
        >
          Showing <Phrase label={what} menu={typeMenu} /> about{' '}
          <span className="whitespace-nowrap">
            <Phrase label={tagLabel} menu={tagMenu} />,
          </span>{' '}
          <span className="whitespace-nowrap">
            <Phrase label={orderLabel} menu={orderMenu} />
            {/* Once shuffled, again is one click: right where it says so */}
            <AnimatePresence initial={false}>
              {api.shuffled && (
                <motion.span
                  key="again"
                  initial={{ width: 0 }}
                  animate={{ width: 'auto' }}
                  exit={{ width: 0 }}
                  transition={grow}
                  className="inline-flex h-[1lh] items-center overflow-clip align-top [overflow-clip-margin:4px]"
                >
                  <Tip label="Shuffle again">
                    <motion.button
                      {...SLIDE}
                      type="button"
                      onClick={api.shuffle}
                      aria-label="Shuffle again"
                      className={cn(
                        PRESS,
                        IDLE,
                        'grid size-6 -my-1 ml-1 shrink-0 place-items-center rounded-full hover:bg-foreground/10',
                      )}
                    >
                      <Shuffle aria-hidden className="size-3.5" />
                    </motion.button>
                  </Tip>
                </motion.span>
              )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {changed && (
                /* Grows sideways only: exactly one line tall (h-[1lh]), so
                   the pill's height never changes as it comes and goes */
                <motion.span
                  key="reset"
                  initial={{ width: 0 }}
                  animate={{ width: 'auto' }}
                  exit={{ width: 0 }}
                  transition={grow}
                  className="inline-flex h-[1lh] items-center overflow-clip align-top [overflow-clip-margin:4px]"
                >
                  <Tip label="Reset" hint={resetHint}>
                    <motion.a
                      {...SLIDE}
                      href={href({})}
                      onClick={(e) => {
                        e.preventDefault();
                        api.reset();
                        // The same URL would only refetch the page
                        if (filtered) router.push(href({}));
                      }}
                      aria-label={`Reset: ${resetHint.toLowerCase()}`}
                      className={cn(
                        PRESS,
                        IDLE,
                        'grid size-6 -my-1 -mr-1 ml-1 shrink-0 place-items-center rounded-full hover:bg-foreground/10',
                      )}
                    >
                      <RotateCcw aria-hidden className="size-3.5" />
                    </motion.a>
                  </Tip>
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </p>
      </div>
      {/* Phones: the sentence would wrap, so it folds into a summary of
          itself that opens into the full sentence and its choices */}
      <div className="stash-bar-top pointer-events-none fixed top-0 right-0 z-30 flex h-[4.25rem] max-w-[calc(100vw-7rem)] items-center gap-2 pr-6 *:pointer-events-auto sm:hidden">
        {/* Phones: shuffling again without opening the panel */}
        <AnimatePresence initial={false}>
          {api.shuffled && (
            <motion.button
              key="again"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2, ease: EASE }}
              type="button"
              onClick={api.shuffle}
              aria-label="Shuffle again"
              className={cn(
                SURFACE,
                PRESS,
                'grid size-9 shrink-0 place-items-center rounded-full text-foreground',
              )}
            >
              <Shuffle aria-hidden className="size-4" />
            </motion.button>
          )}
        </AnimatePresence>
        <PhoneSummary
          summary={[
            what,
            active.tag && `#${active.tag}`,
            api.shuffled ? 'shuffled' : 'newest',
          ]
            .filter(Boolean)
            .join(' · ')}
          sentence={`Showing ${what} about ${tagLabel}, ${orderLabel}.`}
          sections={[
            ['What', typeMenu],
            ['About', tagMenu],
            ['Order', orderMenu],
          ]}
          reset={(close) => (
            <AnimatePresence initial={false}>
              {changed && (
                <motion.div key="reset" {...SLIDE} className="shrink-0">
                  <Link
                    href={href({})}
                    onClick={(e) => {
                      // Only far from the start: no page change, just home
                      if (!filtered) e.preventDefault();
                      api.reset();
                      close();
                    }}
                    className={cn(
                      PRESS,
                      IDLE,
                      // 14px, like every option in the panel
                      'flex h-8 items-center gap-1.5 rounded-full px-3 text-sm hover:bg-foreground/10',
                    )}
                  >
                    <RotateCcw aria-hidden className="size-3.5" />
                    Reset
                  </Link>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        />
      </div>

      <div className={BOTTOM}>
        <div
          className={cn(
            SURFACE,
            'stash-bar-bottom flex items-center rounded-full p-1',
          )}
        >
          <div role="group" aria-label="View" className="flex">
            {VIEWS.map((v) => {
              const Icon = VIEW_ICON[v];
              const on = v === api.view;
              return (
                <Tip
                  key={v}
                  label={VIEW_LABEL[v]}
                  // Few results lie flat: say why, instead of a dead click
                  hint={
                    api.few ? 'Needs more results to explore' : VIEW_HINT[v]
                  }
                >
                  <button
                    type="button"
                    aria-label={VIEW_LABEL[v]}
                    aria-pressed={on}
                    // aria-disabled, not disabled: it still takes hover and focus for the hint
                    aria-disabled={api.few || undefined}
                    onClick={() => !api.few && api.setView(v)}
                    className={cn(
                      PRESS,
                      'relative grid size-9 place-items-center rounded-full',
                      on ? 'text-foreground' : IDLE,
                      api.few && 'cursor-default opacity-40 active:scale-100',
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="s-view"
                        transition={{ duration: 0.25, ease: EASE }}
                        className={cn('absolute inset-0 rounded-full', TINT)}
                      />
                    )}
                    <Icon aria-hidden className="relative size-4" />
                  </button>
                </Tip>
              );
            })}
          </div>
          <Divider />
          <Tip label="Timeline" hint="Read the stash in order">
            <button
              type="button"
              aria-label="Timeline"
              aria-haspopup="dialog"
              onClick={api.openTimeline}
              className={cn(
                PRESS,
                IDLE,
                'grid size-9 place-items-center rounded-full',
              )}
            >
              <ListOrdered aria-hidden className="size-4" />
            </button>
          </Tip>
        </div>
      </div>
    </MotionConfig>
  );
}
