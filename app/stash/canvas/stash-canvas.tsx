'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';

import { Deep } from './deep';
import { Drift } from './drift';
import { useReducedMotion } from './hooks';
import { Toolbar } from './toolbar';
import { VIEW_COOKIE, type Card, type View } from './types';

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
  cards,
  filter,
  initialView,
}: {
  /* Newest first */
  cards: Card[];
  /* Identifies the active filters */
  filter: string;
  initialView: View;
}) {
  const [view, setView] = useState(initialView);
  /* Null is newest first. Tied to its filter: a new filter starts by date again */
  const [mix, setMix] = useState<{ filter: string; ids: number[] } | null>(
    null,
  );
  const [run, setRun] = useState(0);
  const reduced = useReducedMotion();

  const shuffled = mix !== null && mix.filter === filter;
  const ordered = useMemo(() => {
    if (!shuffled) return cards;
    const rank = new Map(mix.ids.map((id, i) => [id, i]));
    return [...cards].sort(
      (a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1),
    );
  }, [cards, mix, shuffled]);

  const changeView = (next: View) => {
    setView(next);
    document.cookie = `${VIEW_COOKIE}=${next}; path=/stash; max-age=${YEAR}; samesite=lax`;
  };

  const Component = COMPONENTS[view];

  return (
    <>
      {/* Keyed: a new view, filter or order starts back at the centre */}
      <main
        key={`${view}-${run}-${filter}`}
        className="animate-stash-in motion-reduce:animate-stash-fade fixed inset-0"
      >
        <h1 className="sr-only">Stash</h1>
        <Component cards={ordered} reduced={reduced} />
      </main>

      <Toolbar
        view={view}
        onViewChange={changeView}
        shuffled={shuffled}
        canShuffle={cards.length > 1}
        onShuffle={() => {
          setMix({ filter, ids: shuffle(cards.map((card) => card.id)) });
          setRun((r) => r + 1);
        }}
        onReset={() => {
          setMix(null);
          setRun((r) => r + 1);
        }}
      />
    </>
  );
}
