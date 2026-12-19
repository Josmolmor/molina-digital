'use client';

import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';

import { Few, useFits } from './few';

import { Deep } from './deep';
import { Drift } from './drift';
import { useReducedMotion } from './hooks';
import type { Entry } from '../timeline/entry';
import { EXIT_MS, Timeline } from '../timeline/timeline';
import type { CardItem } from '@/lib/stash-media';

import { StashCard } from '../stash-card';
import { StashControls, type Filters } from './controls';
import { VIEW_COOKIE, type Card, type Nav, type View } from './types';

/* Brings WebGL along, so only for those who pick it */
const Lens = dynamic(() => import('./lens').then((m) => m.Lens), {
  ssr: false,
});

const COMPONENTS = { drift: Drift, deep: Deep, lens: Lens };

const YEAR = 60 * 60 * 24 * 365;

/* Fisher-Yates */
function shuffle(ids: number[]) {
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/* The stash as an endless canvas, in one of three projections */
export function StashCanvas({
  items,
  filter,
  initialView,
  entries,
  filters,
}: {
  /* Newest first: each item's data, and what Lens draws for it */
  items: { item: CardItem; face: Card['face'] }[];
  /* The same items, as the timeline lists them */
  entries: Entry[];
  /* Identifies the active filters */
  filter: string;
  /* What the sentence offers to filter by */
  filters: Filters;
  initialView: View;
}) {
  const [view, setView] = useState(initialView);
  // Cards are built here, from data: much less to send than rendered markup
  const activeTag = filters.active.tag;
  const cards = useMemo<Card[]>(
    () =>
      items.map(({ item, face }) => ({
        id: item.id,
        face,
        node: <StashCard item={item} activeTag={activeTag} />,
      })),
    [items, activeTag],
  );
  /* Null is newest first. Tied to its filter: a new filter starts by date again */
  const [mix, setMix] = useState<{ filter: string; ids: number[] } | null>(
    null,
  );
  const reduced = useReducedMotion();
  const nav = useRef<Nav>(null);
  const [timeline, setTimeline] = useState(false);
  /* Panned (or flown) far from the start: Reset then also brings it home */
  const [away, setAway] = useState(false);
  // The timeline shows the very same cards
  const nodes = useMemo(
    () => new Map(cards.map((card) => [card.id, card.node])),
    [cards],
  );

  const shuffled = mix !== null && mix.filter === filter;
  const order = useMemo(() => {
    if (!shuffled) return null;
    const rank = new Map(mix.ids.map((id, i) => [id, i]));
    return cards
      .map((_, i) => i)
      .sort(
        (a, b) => (rank.get(cards[a].id) ?? -1) - (rank.get(cards[b].id) ?? -1),
      );
  }, [cards, mix, shuffled]);

  const changeView = (next: View) => {
    setView(next);
    document.cookie = `${VIEW_COOKIE}=${next}; path=/stash; max-age=${YEAR}; samesite=lax`;
  };

  const Component = COMPONENTS[view];
  // Every result fits on one screen: just those, no copies, no panning
  const few = useFits(cards.length);

  return (
    <>
      {/* Keyed: a new view or filter starts back at the centre. A new order doesn't:
          the cards stay mounted and move */}
      <main
        key={`${few ? 'few' : view}-${filter}`}
        className="animate-stash-in motion-reduce:animate-stash-fade fixed inset-0"
      >
        <h1 className="sr-only">Stash</h1>
        {few === null ? null : few ? (
          <Few cards={cards} order={order} nav={nav} />
        ) : (
          <Component
            cards={cards}
            order={order}
            reduced={reduced}
            nav={nav}
            onAway={setAway}
          />
        )}
      </main>

      <StashControls
        filters={filters}
        api={{
          view,
          setView: changeView,
          shuffled,
          shuffle: () =>
            setMix({ filter, ids: shuffle(cards.map((card) => card.id)) }),
          away,
          reset: () => {
            setMix(null);
            nav.current?.home();
          },
          openTimeline: () => setTimeline(true),
          few: Boolean(few),
        }}
      />

      <Timeline
        // A new filter is a new list: start it from the top, recent days open
        key={filter}
        entries={entries}
        nodes={nodes}
        open={timeline}
        onOpenChange={setTimeline}
        onFind={(id) => {
          setTimeline(false);
          setTimeout(() => nav.current?.panTo(id), EXIT_MS);
        }}
      />
    </>
  );
}
