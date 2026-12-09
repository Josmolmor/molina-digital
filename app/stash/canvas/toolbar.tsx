'use client';

import { Shuffle } from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import { useEffect, useRef } from 'react';

import { JoseCursor } from '@/components/jose/jose-cursor';
import { useJose } from '@/components/jose/use-jose';
import { useSpree } from '@/components/jose/use-spree';
import { cn } from '@/lib/utils';

import { VIEWS, type View } from './types';

const LABELS: Record<View, string> = {
  drift: 'Drift',
  deep: 'Deep',
  lens: 'Lens',
};

/* This many shuffles this fast is fidgeting, not looking for something */
const SPREE = 5;
const SPREE_MS = 3000;
/* And only once you've stopped */
const PATIENCE_MS = 900;

const BUTTON =
  'relative h-9 rounded-full px-3.5 text-sm [transition:color_150ms_ease,scale_160ms_cubic-bezier(0.23,1,0.32,1)] focus-visible:z-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] motion-reduce:active:scale-100';
const IDLE = 'text-muted-foreground hover:text-foreground';

export function Toolbar({
  view,
  onViewChange,
  shuffled,
  canShuffle,
  onShuffle,
  onReset,
}: {
  view: View;
  onViewChange: (view: View) => void;
  shuffled: boolean;
  canShuffle: boolean;
  onShuffle: () => void;
  onReset: () => void;
}) {
  const newestRef = useRef<HTMLButtonElement>(null);
  const jose = useJose();
  const isSpree = useSpree(SPREE, SPREE_MS);
  const fedUp = useRef(false);
  const timer = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  /* Any click of yours sends him off: he never fights you for a button */
  const interrupt = () => {
    clearTimeout(timer.current);
    jose.dismiss();
  };

  const tidyUp = () =>
    jose.perform(async (j) => {
      const rect = newestRef.current?.getBoundingClientRect();
      if (!rect) return;
      const target = {
        x: rect.left + rect.width * 0.6,
        y: rect.top + rect.height * 0.5,
      };
      j.appear(j.reduced ? target : { x: target.x + 120, y: target.y - 220 });
      await j.glide(target);
      j.grip(true);
      await j.wait(180);
      onReset();
      j.grip(false);
      await j.say('I had those sorted.');
    });

  const shuffle = () => {
    interrupt();
    onShuffle();
    if (isSpree()) fedUp.current = true;
    if (!fedUp.current) return;
    timer.current = window.setTimeout(() => {
      fedUp.current = false;
      tidyUp();
    }, PATIENCE_MS);
  };

  const reset = () => {
    interrupt();
    fedUp.current = false;
    onReset();
  };

  const changeView = (option: View) => {
    interrupt();
    fedUp.current = false;
    onViewChange(option);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center rounded-full bg-background p-1 pr-1.5 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_8px_24px_rgb(0_0_0/0.12)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_8px_24px_rgb(0_0_0/0.4)]">
        <div role="group" aria-label="View" className="flex">
          {VIEWS.map((option) => {
            const active = option === view;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => !active && changeView(option)}
                className={cn(BUTTON, active ? 'text-background' : IDLE)}
              >
                {active && (
                  <motion.span
                    layoutId="stash-view"
                    // Slides between views only, not when the bar changes width
                    layoutDependency={view}
                    transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
                    className="absolute inset-0 rounded-full bg-foreground"
                  />
                )}
                <span className="relative">{LABELS[option]}</span>
              </button>
            );
          })}
        </div>

        {canShuffle && (
          <>
            <span aria-hidden className="mx-1 h-4 w-px bg-foreground/15" />
            {shuffled && (
              <button
                ref={newestRef}
                type="button"
                onClick={reset}
                aria-label="Show newest first"
                className={cn(BUTTON, IDLE, 'animate-stash-fade')}
              >
                Newest
              </button>
            )}
            <button
              type="button"
              onClick={shuffle}
              aria-label="Shuffle"
              title="Shuffle"
              className={cn(BUTTON, IDLE, 'grid w-9 place-items-center px-0')}
            >
              <Shuffle aria-hidden className="size-4" />
            </button>
          </>
        )}
      </div>
      <JoseCursor jose={jose} fixed />
      <p role="status" className="sr-only">
        {shuffled ? 'Shuffled' : ''}
      </p>
    </MotionConfig>
  );
}
