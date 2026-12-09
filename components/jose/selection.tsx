import type { ReactNode } from 'react';

/* The edges of a selection box. Drawn by .selection in globals.css */
export function SelectionFrame() {
  return (
    <span aria-hidden className="selection-frame">
      <i className="selection-top" />
      <i className="selection-left" />
      <i className="selection-right" />
      <i className="selection-bottom" />
    </span>
  );
}

export function SelectionKnob() {
  return (
    <span className="block size-2 bg-background outline-1 outline-primary transition-[scale,background-color] duration-150 ease-out group-hover:scale-125 group-focus-visible:scale-140 group-focus-visible:bg-primary group-active:bg-primary" />
  );
}

export function SelectionLabel({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden
      className="selection-label pointer-events-none absolute inset-x-0 top-full mt-2 flex justify-center"
    >
      <span className="rounded-sm bg-primary px-1.5 py-0.5 font-mono text-[11px] leading-4 whitespace-nowrap tabular-nums text-primary-foreground">
        {children}
      </span>
    </div>
  );
}
