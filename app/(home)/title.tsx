'use client';

import { RotateCcw } from 'lucide-react';
import { animate } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { JoseCursor } from '@/components/jose/jose-cursor';
import { EASE_IN_OUT, EASE_OUT, type Point } from '@/components/jose/shared';
import { useJose, type Direction } from '@/components/jose/use-jose';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import { NameLayer } from './name-layer';
import { useNameLayer, type Meddling, type Pose } from './use-name-layer';

const PATIENCE_MS = 900;

/*
 * Survives navigating around the site, not a refresh. Only touched in the
 * browser (effects and events), so the server never shares it between visitors.
 */
const memory = {
  visits: 0,
  requests: 0,
  /* What he let you keep */
  kept: null as Pose | null,
};

/* First two visits depend on what you did. Then he's just annoyed, then he gives up */
const LINES: Record<Meddling, [string, string]> = {
  rotated: ['My neck hurts.', 'Zero degrees is also an angle.'],
  mirrored: ['aniloM esoJ?', 'This is not my good side.'],
  upsideDown: [
    "I'm from Seville, not Sydney.",
    "The blood's going to my head.",
  ],
  moved: ['I was comfortable there.', "There's a grid, you know."],
  stretched: ['Have I put on weight?', 'Fonts come in widths, you know.'],
  bigger: ["I'm not that important.", 'It was on the grid.'],
  smaller: ["I'm not that humble.", 'It was on the grid.'],
};
const ANNOYED = ['I can do this all day.', 'Who gave you edit access?'];
const ON_REQUEST = ["Thought you'd never ask.", 'Much better.', 'Good as new.'];
const GIVES_UP = 'Fine. Keep it.';
const LAST_VISIT = 4;

/*
 * The name, as a layer anyone can mess with. "An unreasonable amount of time
 * getting one tiny detail right": touch it and Jose comes to put it back.
 */
export function Title() {
  const layer = useNameLayer(() => memory.kept);
  const jose = useJose();
  const { perform } = jose;
  // Only once everyone's hands are off it, and Jose isn't about to fix it himself
  const [canReset, setCanReset] = useState(false);
  const attempt = useRef(0);
  const fixing = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    // Coming back to a name he let you keep
    setCanReset(layer.meddling() !== null);
    return () => fixing.current?.stop();
  }, [layer]);

  const interrupt = () => {
    jose.dismiss();
    fixing.current?.stop();
    attempt.current++;
    setCanReset(false);
  };

  /* Like perform, then offers the reset if that left the name out of place */
  const act = async (script: (j: Direction) => Promise<void>) => {
    const mine = ++attempt.current;
    setCanReset(false);
    await perform(script);
    if (attempt.current !== mine) return;
    fixing.current?.stop();
    if (!layer.meddling()) return;
    // He may have been called away halfway through
    layer.release();
    setCanReset(layer.meddling() !== null);
  };

  /* By the corner to fix its shape, on the name itself to move it */
  const holds = { shape: layer.corner, place: layer.center };
  const firstHold = () => holds[layer.toUndo().shape ? 'shape' : 'place'];

  /* Undoes one thing, the way you'd do it: takes hold, and drags it right */
  const undo = async (j: Direction, part: 'shape' | 'place') => {
    const hold = holds[part];
    j.grip(true);
    await j.wait(180);
    const wayHome = layer.wayHome(part);
    if (j.reduced) wayHome(1);
    else {
      const follow = (t: number) => {
        wayHome(t);
        const at = hold();
        jose.x.set(at.x);
        jose.y.set(at.y);
      };
      // Overshoots, then nudges it home: of course he does
      let from = 0;
      for (const [to, duration] of [
        [1.05, 0.8],
        [0.985, 0.3],
        [1, 0.25],
      ]) {
        fixing.current = animate(from, to, {
          duration,
          ease: EASE_IN_OUT,
          onUpdate: follow,
        });
        await j.wait(duration * 1000 + 130);
        from = to;
      }
      follow(1);
    }
    j.grip(false);
  };

  /* Shape first, while it's still out there: then the page never has to budge */
  const putBack = async (j: Direction) => {
    const { shape, place } = layer.toUndo();
    if (shape) await undo(j, 'shape');
    if (place) {
      if (shape) await j.glide(holds.place(), 0.4);
      await undo(j, 'place');
    }
    if (j.reduced) return;
    const at = layer.corner();
    animate(jose.x, at.x + 18, { duration: 0.3, ease: EASE_OUT });
    animate(jose.y, at.y + 22, { duration: 0.3, ease: EASE_OUT });
  };

  const comeIn = (j: Direction, hold: () => Point) =>
    j.appear(
      j.reduced
        ? { x: hold().x + 24, y: hold().y + 30 }
        : { x: layer.els.slot!.clientWidth + 60, y: hold().y + 180 },
    );

  const askForHelp = () => {
    const meddling = layer.meddling();
    if (!meddling) return;
    // If he's already around, no need to walk in again
    const from = jose.here ? { x: jose.x.get(), y: jose.y.get() } : null;
    fixing.current?.stop();
    act(async (j) => {
      const hold = firstHold();
      if (from) j.appear(from);
      else comeIn(j, hold);
      await j.glide(hold());
      await putBack(j);
      // Asked for, so it doesn't count as nitpicking. If he'd given up, he still has
      if (memory.kept) memory.kept = layer.pose();
      await j.say(ON_REQUEST[memory.requests++ % ON_REQUEST.length]);
      await j.leave();
    });
  };

  const comeOver = () => {
    if (memory.kept) {
      memory.kept = layer.pose();
      setCanReset(layer.meddling() !== null);
      return;
    }
    const meddling = layer.meddling();
    if (!meddling) return;

    act(async (j) => {
      const { visits } = memory;
      const giveUp = visits === LAST_VISIT;
      const text = giveUp
        ? GIVES_UP
        : visits < 2
          ? LINES[meddling][visits]
          : ANNOYED[visits - 2];
      const hold = firstHold();

      await j.wait(PATIENCE_MS);
      const near = () => ({ x: hold().x + 24, y: hold().y + 30 });
      comeIn(j, hold);
      await j.glide(giveUp ? near() : hold());
      memory.visits++;

      if (giveUp) {
        memory.kept = layer.pose();
        await j.wait(500);
      } else {
        await putBack(j);
      }

      await j.say(text);
      await j.leave();
    });
  };

  return (
    <NameLayer layer={layer} onGrab={interrupt} onRelease={comeOver}>
      {canReset && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              ref={(el) => {
                layer.els.reset = el;
                layer.placeReset();
              }}
              type="button"
              onClick={askForHelp}
              aria-label="Ask for help"
              className="animate-stash-fade absolute top-0 left-0 z-10 grid size-8 cursor-pointer place-items-center rounded-full bg-card text-muted-foreground [transition:color_150ms_ease,background-color_150ms_ease,scale_160ms_cubic-bezier(0.23,1,0.32,1)] hover:bg-card-active hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97]"
            >
              <RotateCcw aria-hidden className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="bg-game text-white dark:bg-game">
            Ask for help
          </TooltipContent>
        </Tooltip>
      )}
      <JoseCursor jose={jose} />
    </NameLayer>
  );
}
