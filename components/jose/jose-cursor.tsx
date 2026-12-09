'use client';

import { motion } from 'motion/react';
import { useLayoutEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

import { EASE_OUT } from './shared';
import type { Jose } from './use-jose';

/* Px from the tip of the arrow to the bubble */
const OFFSET = { x: 14, y: 24 };
const SCREEN_GAP = 8;

/* Positioned by its parent, or by the viewport when `fixed` */
export function JoseCursor({
  jose: { x, y, here, gripping, says },
  fixed = false,
}: {
  jose: Jose;
  fixed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);

  // Off his bottom right, sliding left as far as it takes to stay on screen,
  // or up at the bottom. Follows him: he talks while he moves
  useLayoutEffect(() => {
    const cursor = ref.current;
    const bubble = bubbleRef.current;
    if (!here || !cursor || !bubble) return;

    const place = () => {
      // From the motion values: they reach the DOM a frame late
      const origin = fixed
        ? null
        : cursor.offsetParent?.getBoundingClientRect();
      const left = x.get() + (origin?.left ?? 0);
      const top = y.get() + (origin?.top ?? 0);
      const { offsetWidth: w, offsetHeight: h } = bubble;
      const { clientWidth, clientHeight } = document.documentElement;

      const room = clientWidth - SCREEN_GAP - w - left;
      // But never let go of him, when he's off screen himself
      const dx = Math.max(Math.min(OFFSET.x, room), -w);
      const below = top + OFFSET.y + h + SCREEN_GAP <= clientHeight;
      bubble.style.translate = `${dx}px ${below ? OFFSET.y : -h - 8}px`;
      // The sharp corner points at him
      bubble.style.borderTopLeftRadius = below && dx === OFFSET.x ? '4px' : '';
    };

    place();
    const unsubscribe = [x.on('change', place), y.on('change', place)];
    const observer = new ResizeObserver(place);
    observer.observe(bubble);
    window.addEventListener('resize', place);
    return () => {
      unsubscribe.forEach((off) => off());
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [here, says, fixed, x, y]);

  return (
    <>
      {/* Always mounted: mounting it mid-animation would cancel the animation */}
      <motion.div
        ref={ref}
        aria-hidden
        className={cn(
          'pointer-events-none top-0 left-0 z-50 text-left',
          fixed ? 'fixed' : 'absolute',
          !here && 'invisible [transition:visibility_0s_150ms]',
        )}
        style={{ x, y }}
        initial={false}
        animate={{ opacity: here ? 1 : 0 }}
        transition={{ duration: 0.15 }}
      >
        <JoseArrow
          className={cn(
            'size-5 origin-top-left fill-game stroke-white drop-shadow-sm transition-transform duration-150 ease-out',
            gripping && 'scale-86',
          )}
        />
        <div
          ref={bubbleRef}
          className="absolute top-0 left-0 w-max max-w-[calc(100vw-1rem)] rounded-2xl bg-game px-2.5 py-1 text-sm text-white shadow-md"
        >
          <motion.span
            key={says || 'name'}
            className="block"
            initial={{ opacity: 0, filter: 'blur(2px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
          >
            {says || 'Jose'}
          </motion.span>
        </div>
      </motion.div>
      <p role="status" className="sr-only">
        {says && `Jose: ${says}`}
      </p>
    </>
  );
}

function JoseArrow({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={className}>
      <path
        d="M1 1L7.2 18L9.9 10.9L17.4 8.6Z"
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}
