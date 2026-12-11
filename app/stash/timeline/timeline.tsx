'use client';

import { ChevronDown, X } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

import { FRESH_DAYS, FreshDot } from '../fresh';
import { groupByDay, type Entry } from './entry';

const EASE = [0.23, 1, 0.32, 1] as const;
/* The dialog's fade out: the canvas pans once it's gone */
export const EXIT_MS = 150;
const PRESS =
  'transition-[color,background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
/* What the spy ignores at the top: the sticky day header's band */
const SPY_OFFSET = 120;
/* Header and breathing room the list must also fit beside */
const FIT_MARGIN = 240;
/* Thumbnails a collapsed day shows */
const PEEK = 5;
/* The most recent days start open; everything older starts folded */
const OPEN_DAYS = 3;

const month = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  timeZone: 'Europe/Madrid',
});

const PEEK_BOX = 'size-5 rounded-[5px] shadow-[0_0_0_2px_var(--background)]';

/*
 * One thumbnail in a folded day's strip. A preview that fails to load (a
 * link whose image is gone) leaves a quiet square of the same size, never
 * the browser's broken-image icon.
 */
function Peek({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  // Opaque: the strip overlaps, so a see-through square shows its neighbor
  if (broken)
    return (
      <span
        className={cn(
          PEEK_BOX,
          'bg-[color-mix(in_oklab,var(--foreground)_10%,var(--background))]',
        )}
      />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- streamed through our proxy
    <img
      src={src}
      alt=""
      onError={() => setBroken(true)}
      className={cn(PEEK_BOX, 'object-cover')}
    />
  );
}

/*
 * The stash in order, as a dialog over the canvas. The rail beside it is its
 * table of contents: it follows the scroll and moves it. Every day folds away
 * to a strip of thumbnails; only the most recent start open.
 */
export function Timeline({
  entries,
  nodes,
  open,
  onOpenChange,
  onFind,
}: {
  /* Newest first */
  entries: Entry[];
  /* The same cards the canvas shows */
  nodes: Map<number, ReactNode>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /* Send someone back to a card on the canvas */
  onFind: (id: number) => void;
}) {
  const setOpen = onOpenChange;
  const [oldestFirst, setOldestFirst] = useState(false);
  // Entries come newest first, so the first days are the recent ones
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () =>
      new Set(
        groupByDay(entries)
          .slice(OPEN_DAYS)
          .map((g) => g.day),
      ),
  );
  const [current, setCurrent] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  // Everything fits on screen (mostly folded): the list is the timeline
  const [fits, setFits] = useState(false);
  const columnRef = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sections = useRef<(HTMLElement | null)[]>([]);
  const ticks = useRef<(HTMLSpanElement | null)[]>([]);
  const triggerRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dragging = useRef(false);
  // Opened from the keyboard: only then does the close button show its ring
  const byKeyboard = useRef(false);

  const groups = useMemo(
    () => groupByDay(oldestFirst ? [...entries].reverse() : entries),
    [entries, oldestFirst],
  );
  const allCollapsed = collapsed.size === groups.length;
  const fresh = entries.filter((e) => e.fresh).length;

  useEffect(() => {
    setReduced(matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    // Whoever opened it gets focus back, and its ring only if it had one
    const opener = document.activeElement as HTMLElement | null;
    triggerRef.current = opener;
    byKeyboard.current = !!opener?.matches(':focus-visible');
    closeRef.current?.focus({
      focusVisible: byKeyboard.current,
    } as FocusOptions);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Only on opening: close is new every render, and re-running would pull
    // focus back to the close button each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /*
   * Scroll spy: the day taking up the most of the screen. Not "whose top
   * passed the header": with days folded, an open one can fill the screen
   * while a folded row above it is technically first
   */
  useEffect(() => {
    const root = scrollRef.current;
    if (!open || !root) return;
    const spy = () => {
      // The held height shrinks with the scroll, never forcing it back
      const column = columnRef.current;
      if (column?.style.minHeight) {
        const top =
          column.getBoundingClientRect().top -
          root.getBoundingClientRect().top +
          root.scrollTop;
        const need = root.scrollTop + root.clientHeight - top;
        if (need < parseFloat(column.style.minHeight))
          column.style.minHeight = `${need}px`;
      }
      const view = root.getBoundingClientRect();
      const top = view.top + SPY_OFFSET;
      let i = 0;
      let most = -1;
      sections.current.forEach((el, j) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const seen = Math.min(r.bottom, view.bottom) - Math.max(r.top, top);
        if (seen > most) {
          most = seen;
          i = j;
        }
      });
      setCurrent(i);
      const first = sections.current[0]?.getBoundingClientRect();
      const last = sections.current.at(-1)?.getBoundingClientRect();
      if (first && last)
        setFits(last.bottom - first.top < root.clientHeight - FIT_MARGIN);
    };
    spy();
    root.addEventListener('scroll', spy, { passive: true });
    // Again once folding settles: heights animate, so the first read is early
    const resize = new ResizeObserver(spy);
    if (columnRef.current) resize.observe(columnRef.current);
    return () => {
      root.removeEventListener('scroll', spy);
      resize.disconnect();
    };
  }, [open, groups, collapsed]);

  /*
   * Folding a day near the end makes the list shorter than where it's
   * scrolled to, and the browser pulls the scroll back: everything slides
   * under the finger. So while it folds, the list keeps at least the height
   * on screen; scrolling up lets that go (see relax in the spy).
   */
  const columnTop = () => {
    const root = scrollRef.current!;
    const column = columnRef.current!;
    return (
      column.getBoundingClientRect().top -
      root.getBoundingClientRect().top +
      root.scrollTop
    );
  };
  const holdHeight = () => {
    const root = scrollRef.current;
    const column = columnRef.current;
    if (!root || !column) return;
    column.style.minHeight = `${root.scrollTop + root.clientHeight - columnTop()}px`;
  };

  const toggle = (day: string) => {
    if (!collapsed.has(day)) holdHeight();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  };

  /* Opens the day if it was folded, then brings its header to the top */
  const goTo = (i: number, instant = false) => {
    const day = groups[i].day;
    setCollapsed((prev) => {
      if (!prev.has(day)) return prev;
      const next = new Set(prev);
      next.delete(day);
      return next;
    });
    requestAnimationFrame(() => {
      const root = scrollRef.current;
      const el = sections.current[i];
      if (!root || !el) return;
      root.scrollTo({
        top: el.offsetTop - 8,
        behavior: instant || reduced ? 'auto' : 'smooth',
      });
    });
  };

  const nearest = (clientY: number) => {
    let best = 0;
    let gap = Infinity;
    ticks.current.forEach((tick, i) => {
      if (!tick) return;
      const r = tick.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - clientY);
      if (d < gap) {
        gap = d;
        best = i;
      }
    });
    return best;
  };

  const shown = hover ?? current;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            ref={scrollRef}
            role="dialog"
            aria-modal="true"
            aria-label="The stash, in order"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: EXIT_MS / 1000 } }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-background/90 backdrop-blur-md saturate-120"
          >
            <motion.div
              initial={{ y: 16 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              // The rail (7rem) and its gap (2rem) sit left of the cards. From md up the
              // same 9rem pads the right, so the cards, not the block, are centered
              className="mx-auto grid w-[min(36rem,100%)] grid-cols-1 gap-x-8 px-4 pt-20 sm:grid-cols-[7rem_1fr] md:w-[45rem] md:pr-40"
            >
              {/* The rail: sticky beside the column, in the column's order */}
              <nav
                aria-label="Days"
                aria-hidden={fits || undefined}
                className={cn(
                  'sticky top-20 hidden h-[calc(100dvh-11rem)] transition-opacity duration-200 ease-out sm:block',
                  fits && 'pointer-events-none opacity-0',
                )}
              >
                <div
                  onPointerDown={(e) => {
                    dragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    goTo(nearest(e.clientY), true);
                  }}
                  onPointerMove={(e) => {
                    const i = nearest(e.clientY);
                    if (dragging.current) goTo(i, true);
                    else setHover(i);
                  }}
                  onPointerUp={() => (dragging.current = false)}
                  onPointerLeave={() => setHover(null)}
                  className="group relative flex h-full cursor-ns-resize touch-none flex-col justify-between py-1 select-none"
                >
                  {/* The spine */}
                  <span
                    aria-hidden
                    className="absolute top-0 right-[5px] bottom-0 w-px bg-foreground/10"
                  />
                  {groups.map((group, i) => {
                    const on = i === shown;
                    const landmark =
                      i === 0 ||
                      i === groups.length - 1 ||
                      month.format(group.entries[0].createdAt) !==
                        month.format(groups[i - 1].entries[0].createdAt);
                    return (
                      <span
                        key={group.day}
                        ref={(el) => {
                          ticks.current[i] = el;
                        }}
                        className="relative flex h-3 items-center justify-end gap-2"
                      >
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-hidden
                          onClick={() => goTo(i)}
                          className={cn(
                            'font-mono text-[10px] whitespace-nowrap tabular-nums transition-[opacity,color] duration-150 ease-out',
                            on
                              ? 'text-foreground opacity-100'
                              : landmark
                                ? 'text-muted-foreground opacity-100'
                                : 'opacity-0',
                          )}
                        >
                          {/* Only month landmarks rest on the month; the rest
                              keep their own day while they fade, never flash one */}
                          {landmark && !on && i !== 0 && i !== groups.length - 1
                            ? month.format(group.entries[0].createdAt)
                            : group.label}
                        </button>
                        <span
                          className={cn(
                            'relative z-1 size-[11px] shrink-0 rounded-full border-2 border-background transition-[background-color,scale] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]',
                            on ? 'bg-foreground' : 'bg-foreground/30',
                            on ? 'scale-125' : 'scale-100',
                          )}
                        />
                      </span>
                    );
                  })}
                </div>
              </nav>

              <div
                ref={columnRef}
                className={cn(
                  'flex min-w-0 flex-col',
                  /*
                   * Scrolled to the end, the last card stops level with the
                   * rail's last mark: the rail ends 6rem above the bottom
                   * (top-20 + 100dvh-11rem), its last mark sits 10px higher,
                   * and below the card come its Find on canvas row (29px) and
                   * the day's pb-2 (8px). No empty tail.
                   */
                  fits ? 'pb-16' : 'pb-[calc(6rem-27px)]',
                )}
              >
                <header className="flex flex-col gap-4 pb-2">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-serif text-3xl leading-none">
                        The stash, in order
                      </h2>
                      {/* The dot explained as a fact about the stash, not a legend */}
                      <p className="ml-1 flex flex-col gap-1.5 mt-2 text-xs text-pretty text-muted-foreground">
                        {entries.length} things over {groups.length} days
                        {fresh > 0 && (
                          <>
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <FreshDot className="size-2" />
                              {fresh} added in the last {FRESH_DAYS} days
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      ref={closeRef}
                      type="button"
                      aria-label="Back to the canvas"
                      onClick={close}
                      className={cn(
                        PRESS,
                        '-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label="Order"
                      className="flex rounded-full bg-foreground/5 p-0.5 text-xs"
                    >
                      {[false, true].map((oldest) => (
                        <button
                          key={String(oldest)}
                          type="button"
                          aria-pressed={oldestFirst === oldest}
                          onClick={() => setOldestFirst(oldest)}
                          className={cn(
                            PRESS,
                            'h-7 rounded-full px-3 whitespace-nowrap',
                            oldestFirst === oldest
                              ? 'bg-background text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.2)]'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {oldest ? 'Oldest first' : 'Newest first'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCollapsed(
                          allCollapsed
                            ? new Set()
                            : new Set(groups.map((g) => g.day)),
                        );
                        // Folding everything leaves nothing below: start over
                        scrollRef.current?.scrollTo({ top: 0 });
                      }}
                      className={cn(
                        PRESS,
                        'h-7 rounded-full px-3 text-xs whitespace-nowrap text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {allCollapsed ? 'Expand all' : 'Collapse all'}
                    </button>
                  </div>
                </header>

                {groups.map((group, i) => {
                  const folded = collapsed.has(group.day);
                  const peek = group.entries.filter((e) => e.thumb);
                  return (
                    <section
                      key={group.day}
                      ref={(el) => {
                        sections.current[i] = el;
                      }}
                      className="flex flex-col"
                    >
                      <h3 className="sticky top-0 z-3 -mx-4 mt-4 bg-background/80 backdrop-blur-md saturate-120">
                        <button
                          type="button"
                          aria-expanded={!folded}
                          aria-controls={`day-${group.day}`}
                          onClick={() => toggle(group.day)}
                          // A full-width row: globals.css presses every button with scale(0.98) (more specific than a utility, hence the !),
                          // which pulls both edges in. Here a tint says "pressed" instead
                          className="flex h-10 w-full items-center gap-2 px-4 text-left font-mono text-[10px] tracking-widest text-muted-foreground uppercase transition-colors duration-150 ease-out hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:transform-none! active:bg-foreground/5"
                        >
                          <ChevronDown
                            aria-hidden
                            className={cn(
                              'size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]',
                              folded && '-rotate-90',
                            )}
                          />
                          {group.label}
                          {/* Folded: a peek at what's inside */}
                          <AnimatePresence initial={false}>
                            {folded && peek.length > 0 && (
                              <motion.span
                                aria-hidden
                                initial={{ opacity: 0, x: -4 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -4 }}
                                transition={{ duration: 0.15, ease: 'easeOut' }}
                                className="ml-1 flex h-5 -space-x-1.5"
                              >
                                {peek.slice(0, PEEK).map((e) => (
                                  <Peek key={e.id} src={e.thumb!} />
                                ))}
                              </motion.span>
                            )}
                          </AnimatePresence>
                          <span className="ml-auto tabular-nums">
                            {group.entries.length}
                          </span>
                        </button>
                      </h3>
                      {/* Measured height: the one place height animates */}
                      <AnimatePresence initial={false}>
                        {!folded && (
                          <motion.div
                            id={`day-${group.day}`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.28, ease: EASE }}
                            className="-mx-2 overflow-hidden px-2"
                          >
                            <div className="flex flex-col gap-4 pt-2 pb-2">
                              {group.entries.map((entry) => (
                                <div
                                  key={entry.id}
                                  className="group/feed flex flex-col gap-1.5"
                                >
                                  {nodes.get(entry.id)}
                                  <button
                                    type="button"
                                    onClick={() => onFind(entry.id)}
                                    className={cn(
                                      PRESS,
                                      'self-end rounded-full px-2 py-1 font-mono text-[10px] text-muted-foreground opacity-0 group-focus-within/feed:opacity-100 group-hover/feed:opacity-100 hover:text-foreground [@media(hover:none)]:opacity-100',
                                    )}
                                  >
                                    Find on canvas →
                                  </button>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
