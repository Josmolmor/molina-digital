import type { ReactNode, RefObject } from 'react';

export const VIEWS = ['drift', 'deep', 'lens'] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_COOKIE = 'stash-view';

export const isView = (value: unknown): value is View =>
  VIEWS.includes(value as View);

export type Card = {
  id: number;
  node: ReactNode;
  /* What Lens draws; the other views render the node */
  face: {
    src?: string;
    video?: boolean;
    aspect?: number;
    title?: string;
    text?: string;
  };
};

/* Indexes into the cards; null is as they come, newest first */
export type Order = number[] | null;

/* What a view lets the page do to it: bring a card to the middle, or go back to the start */
export type Nav = { panTo: (id: number) => void; home: () => void };

export type ViewProps = {
  cards: Card[];
  order: Order;
  reduced: boolean;
  /* The view fills it in once it can pan */
  nav: RefObject<Nav | null>;
  /* Told when the camera moves far from the start, and when it comes back */
  onAway: (away: boolean) => void;
};
