import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  getItems,
  isAnimation,
  normalizeTag,
  type StashItem,
} from '@/lib/stash';
import { parseYouTube } from '@/lib/youtube';

import { BackLink } from './back-link';
import { StashCanvas } from './canvas/stash-canvas';
import { isView, VIEW_COOKIE, type Card } from './canvas/types';
import { FilterBar, type FilterOption } from './filter-bar';
import {
  isMediaType,
  MEDIA_TYPES,
  mediaType,
  type MediaType,
} from './media-type';
import { StashCard } from './stash-card';

async function loadItems(): Promise<StashItem[] | null> {
  try {
    return await getItems();
  } catch (error) {
    console.error('[stash] failed to load items', error);
    return null;
  }
}

/*
 * Every type and tag in the stash, so the row stays put, but counted within
 * the other active filter: the number is what a click would show.
 */
function countFilters(items: StashItem[], type?: MediaType, tag?: string) {
  const usedTypes = new Set(items.map(mediaType));
  const withTag = tag ? items.filter((i) => i.tags?.includes(tag)) : items;
  const types = (Object.keys(MEDIA_TYPES) as MediaType[])
    .filter((value) => usedTypes.has(value))
    .map((value): FilterOption => ({
      value,
      label: MEDIA_TYPES[value],
      count: withTag.filter((item) => mediaType(item) === value).length,
    }));

  const totals = new Map<string, number>();
  for (const item of items) {
    for (const t of item.tags ?? []) totals.set(t, (totals.get(t) ?? 0) + 1);
  }
  const ofType = type ? items.filter((i) => mediaType(i) === type) : items;
  // Most used first, alphabetical on ties
  const tags = [...totals]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value]): FilterOption => ({
      value,
      label: `#${value}`,
      count: ofType.filter((item) => item.tags?.includes(value)).length,
    }));

  return { types, tags };
}

/* Just what Lens draws. Sent to the client, so no Telegram fileId */
function toFace(item: StashItem): Card['face'] {
  switch (item.kind) {
    case 'text':
      return { text: item.text };
    case 'image':
      return {
        src: `/api/stash/image/${item.id}`,
        video: isAnimation(item.mimeType),
        aspect: item.width && item.height ? item.width / item.height : 1,
        title: item.note,
      };
    case 'link': {
      const hasImage = item.preview?.image || parseYouTube(item.url);
      return {
        src: hasImage ? `/api/stash/preview/${item.id}` : undefined,
        aspect: 1200 / 630,
        title: item.preview?.title ?? item.url,
      };
    }
  }
}

function Message({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-8">
      <p className="text-muted-foreground text-center">{children}</p>
    </main>
  );
}

export default async function Stash({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string | string[]; type?: string | string[] }>;
}) {
  const { tag: rawTag, type: rawType } = await searchParams;
  const tag =
    typeof rawTag === 'string' ? normalizeTag(rawTag) || undefined : undefined;
  const type = isMediaType(rawType) ? rawType : undefined;
  const storedView = (await cookies()).get(VIEW_COOKIE)?.value;

  const items = await loadItems();
  const visible = items?.filter(
    (item) =>
      (!tag || item.tags?.includes(tag)) && (!type || mediaType(item) === type),
  );

  return (
    <>
      {/* The way home and the tag filter float over the canvas, on a soft scrim */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center gap-8 stash-scrim px-6 pt-4 pb-28 *:pointer-events-auto">
        <BackLink />
        {items && items.length > 0 && (
          <div className="min-w-0">
            <FilterBar
              {...countFilters(items, type, tag)}
              active={{ type, tag }}
              total={items.length}
            />
          </div>
        )}
      </header>

      {!items || !visible ? (
        <Message>
          The stash is unreachable right now. Try again in a bit.
        </Message>
      ) : items.length === 0 ? (
        <Message>Nothing stashed yet.</Message>
      ) : visible.length === 0 ? (
        <Message>
          Nothing here yet with those filters.{' '}
          <Link
            href="/stash"
            className="text-foreground underline underline-offset-2"
          >
            See everything
          </Link>
        </Message>
      ) : (
        <>
          {/* Cards are rendered here, on the server: they reach Redis code */}
          <StashCanvas
            cards={visible.map((item) => ({
              id: item.id,
              face: toFace(item),
              node: <StashCard item={item} activeTag={tag} />,
            }))}
            filter={`${type ?? ''}/${tag ?? ''}`}
            initialView={isView(storedView) ? storedView : 'drift'}
          />
          {/* The canvas lays itself out in the browser; without JS, a plain wall */}
          <noscript>
            <div className="columns-1 gap-4 px-8 pt-24 pb-6 sm:columns-2 lg:columns-4">
              {visible.map((item) => (
                <div key={item.id} className="mb-4 break-inside-avoid">
                  <StashCard item={item} activeTag={tag} />
                </div>
              ))}
            </div>
          </noscript>
        </>
      )}
    </>
  );
}
