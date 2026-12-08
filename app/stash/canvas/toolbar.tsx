'use client';

import { Shuffle } from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';

import { cn } from '@/lib/utils';

import { VIEWS, type View } from './types';

const LABELS: Record<View, string> = {
  drift: 'Drift',
  deep: 'Deep',
  lens: 'Lens',
};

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
                onClick={() => !active && onViewChange(option)}
                className={cn(BUTTON, active ? 'text-background' : IDLE)}
              >
                {active && (
                  <motion.span
                    layoutId="stash-view"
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
                type="button"
                onClick={onReset}
                aria-label="Show newest first"
                className={cn(BUTTON, IDLE, 'animate-stash-fade')}
              >
                Newest
              </button>
            )}
            <button
              type="button"
              onClick={onShuffle}
              aria-label="Shuffle"
              title="Shuffle"
              className={cn(BUTTON, IDLE, 'grid w-9 place-items-center px-0')}
            >
              <Shuffle aria-hidden className="size-4" />
            </button>
          </>
        )}
      </div>
      <p role="status" className="sr-only">
        {shuffled ? 'Shuffled' : ''}
      </p>
    </MotionConfig>
  );
}
