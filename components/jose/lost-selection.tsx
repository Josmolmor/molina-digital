'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

import { JoseCursor } from './jose-cursor';
import { SelectionFrame, SelectionKnob, SelectionLabel } from './selection';
import { useJose } from './use-jose';

const KNOBS = [
  '-top-1 -left-1',
  '-top-1 -right-1',
  '-bottom-1 -left-1',
  '-bottom-1 -right-1',
];

/* The 404 page: something was selected here, and Jose can't find it either */
export function LostSelection() {
  const ref = useRef<HTMLDivElement>(null);
  const jose = useJose();
  const { perform } = jose;

  useEffect(() => {
    const id = setTimeout(
      () =>
        perform(async (j) => {
          const { offsetWidth: w, offsetHeight: h } = ref.current!;
          if (j.reduced) j.appear({ x: w * 0.55, y: h * 0.5 });
          else {
            j.appear({ x: w + 60, y: h + 150 });
            await j.glide({ x: w * 0.2, y: h * 0.4 });
            await j.wait(250);
            // Checks the other side too
            await j.glide({ x: w * 0.55, y: h * 0.5 }, 0.45);
            await j.wait(300);
          }
          await j.say('I swear I left it here.', 3000);
          await j.leave();
        }),
      1000,
    );
    return () => clearTimeout(id);
  }, [perform]);

  return (
    <div
      ref={ref}
      data-drawn
      className="selection relative mb-10 h-20 w-64 max-w-full"
      style={{ '--draw-at': '150ms' } as CSSProperties}
    >
      <SelectionFrame />
      {KNOBS.map((at, i) => (
        <span
          key={at}
          aria-hidden
          className={`selection-knob absolute ${at}`}
          style={{ '--i': i } as CSSProperties}
        >
          <SelectionKnob />
        </span>
      ))}
      <SelectionLabel>0 × 0</SelectionLabel>
      <JoseCursor jose={jose} />
    </div>
  );
}
