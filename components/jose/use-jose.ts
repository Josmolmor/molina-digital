'use client';

import { animate, useMotionValue } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { EASE_IN_OUT, type Point } from './shared';

/* Thrown inside a script when the user, or another script, takes over */
const CALLED_OFF = Symbol('called off');

/* One Jose on screen at a time, wherever he is */
let sendAway: (() => void) | null = null;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export type Direction = {
  reduced: boolean;
  wait: (ms: number) => Promise<void>;
  appear: (at: Point) => void;
  /* Seconds per axis. Reduced motion jumps */
  glide: (to: Point, x?: number, y?: number) => Promise<void>;
  grip: (on: boolean) => void;
  say: (text: string, ms?: number) => Promise<void>;
  leave: () => Promise<void>;
};

/*
 * Jose's cursor: he shows up to nitpick. `perform` runs a script of what he
 * does; `dismiss` sends him off mid-act. Render the result with <JoseCursor>.
 */
export function useJose({
  dismissOnScroll = false,
}: { dismissOnScroll?: boolean } = {}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [here, setHere] = useState(false);
  const [gripping, setGripping] = useState(false);
  const [says, setSays] = useState('');
  const turn = useRef(0);

  const dismiss = useCallback(() => {
    turn.current++;
    x.stop();
    y.stop();
    setHere(false);
    setGripping(false);
    setSays('');
  }, [x, y]);

  useEffect(() => dismiss, [dismiss]);

  useEffect(() => {
    if (!here || !dismissOnScroll) return;
    window.addEventListener('scroll', dismiss, { passive: true });
    return () => window.removeEventListener('scroll', dismiss);
  }, [here, dismissOnScroll, dismiss]);

  const perform = useCallback(
    async (script: (jose: Direction) => Promise<void>) => {
      if (sendAway !== dismiss) sendAway?.();
      sendAway = dismiss;
      dismiss();

      const mine = ++turn.current;
      const check = () => {
        if (turn.current !== mine) throw CALLED_OFF;
      };
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const wait = async (ms: number) => {
        await sleep(ms);
        check();
      };
      const jose: Direction = {
        reduced,
        wait,
        appear(at) {
          x.set(at.x);
          y.set(at.y);
          setHere(true);
        },
        // A touch slower down than across: hands don't move in straight lines
        async glide(to, dx = 0.75, dy = dx * 1.2) {
          if (reduced) {
            x.set(to.x);
            y.set(to.y);
            return;
          }
          animate(x, to.x, { duration: dx, ease: EASE_IN_OUT });
          animate(y, to.y, { duration: dy, ease: EASE_IN_OUT });
          await wait(Math.max(dx, dy) * 1000);
        },
        grip: setGripping,
        async say(text, ms = 2200) {
          setSays(text);
          await wait(ms);
          setSays('');
          await wait(150);
        },
        async leave() {
          setTimeout(() => turn.current === mine && setHere(false), 450);
          await jose.glide({ x: x.get() + 140, y: y.get() + 110 }, 0.6, 0.6);
        },
      };

      try {
        await script(jose);
      } catch (error) {
        if (error !== CALLED_OFF) throw error;
      } finally {
        if (turn.current === mine) dismiss();
      }
    },
    [dismiss, x, y],
  );

  return useMemo(
    () => ({ x, y, here, gripping, says, perform, dismiss }),
    [x, y, here, gripping, says, perform, dismiss],
  );
}

export type Jose = ReturnType<typeof useJose>;
